#!/usr/bin/env python3
"""
Minimal NINA polling agent for Windows observatory PC.

This version supports a simple workflow:
  - The website publishes a signed job envelope (coords, filters, exposures, ESTOP/end-night).
  - Agent fills the frozen NINA templates next to this file and launches NINA.
  - Scheduling and weather stay on the server; only sequence JSON is built locally.

Usage:
  1) Copy this file to the observatory PC.
  2) Edit the CONFIG section below (paths only — no secrets in git).
  3) Set Windows environment variables (same names as Vercel where noted):
       IMAGING_QUEUE_SECRET, POMFRET_CRON_SECRET (same as CRON_SECRET),
       OBSERVATORY_SITE_ID (pomfret or cygnus — scopes every request AND the poll schedule),
       R2_ACCOUNT_ID, R2_ACCESS_KEY_ID, R2_SECRET_ACCESS_KEY, R2_BUCKET,
       PDU_USER, PDU_PASSWORD (Digital Loggers PDU at 192.168.121.5).
  4) Run: python nina_agent.py

  Accepted Raw frame evaluation: on startup the agent checks astropy / photutils / scipy /
  numpy and runs pip install automatically when anything is missing (bundled pan_frame_eval
  must sit next to this file).
"""

from __future__ import annotations

import hashlib
import base64
import json
import queue
import shutil
import subprocess
import threading
import time
import traceback
import zipfile
import os
import sys
import urllib.error
import urllib.request
from pathlib import Path
from urllib.parse import parse_qsl, urlencode, urlparse, urlunparse
from typing import Any, Dict, Optional

_AGENT_DIR = Path(__file__).resolve().parent
if str(_AGENT_DIR) not in sys.path:
    sys.path.insert(0, str(_AGENT_DIR))
from nina_sequence_builder import (
    is_estop_job_or_sequence,
    job_fingerprint,
    materialize_poll_payload,
)
from agent_poll_schedule import (
    DAY_POLL_SECONDS,
    NIGHT_POLL_SECONDS,
    agent_poll_interval_seconds,
    known_agent_site_ids,
    resolve_agent_site,
    seconds_until_observatory_phase_change,
)

try:
    import boto3
except ImportError:
    boto3 = None

try:
    from PIL import Image, ImageOps
except ImportError:
    Image = None
    ImageOps = None

try:
    import numpy as np
except ImportError:
    np = None

try:
    from astropy.io import fits
except ImportError:
    fits = None

if Image is not None:
    try:
        RESAMPLE_LANCZOS = Image.Resampling.LANCZOS  # Pillow >= 9
    except AttributeError:
        RESAMPLE_LANCZOS = Image.LANCZOS
else:
    RESAMPLE_LANCZOS = None


# =========================
# CONFIG (edit these values)
# =========================

# Which observatory this PC serves. Sent on every request as ?site= and
# X-Observatory-Site. Without it the server falls back to Pomfret and this
# agent would run Pomfret's imaging job on local hardware.
OBSERVATORY_SITE_ID = (
    os.environ.get("OBSERVATORY_SITE_ID", "pomfret").strip().lower() or "pomfret"
)


def _with_site(url: str) -> str:
    """Append or replace the site query param so the server scopes this observatory."""
    if not url:
        return url
    parts = urlparse(url)
    query = [(k, v) for k, v in parse_qsl(parts.query, keep_blank_values=True) if k != "site"]
    query.append(("site", OBSERVATORY_SITE_ID))
    return urlunparse(parts._replace(query=urlencode(query)))


SEQUENCE_JSON_URL = _with_site("https://www.pomfretastro.org/api/imaging/nina-sequence")
_nina_seq = urlparse(SEQUENCE_JSON_URL)
RECONCILE_QUEUE_URL = _with_site(
    f"{_nina_seq.scheme}://{_nina_seq.netloc}/api/imaging/reconcile-queue-schedule"
    if _nina_seq.scheme and _nina_seq.netloc
    else ""
)
AGENT_PULSE_URL = _with_site(
    f"{_nina_seq.scheme}://{_nina_seq.netloc}/api/imaging/agent-pulse"
    if _nina_seq.scheme and _nina_seq.netloc
    else ""
)
ESTOP_DELIVERY_URL = _with_site(
    f"{_nina_seq.scheme}://{_nina_seq.netloc}/api/imaging/emergency-stop/delivery"
    if _nina_seq.scheme and _nina_seq.netloc
    else ""
)
AGENT_EVENTS_URL = _with_site(
    f"{_nina_seq.scheme}://{_nina_seq.netloc}/api/imaging/agent-events"
    if _nina_seq.scheme and _nina_seq.netloc
    else ""
)
# Server returns 410 — poll-only saves Vercel Fluid hours on Hobby.
AGENT_EVENTS_SSE_ENABLED = False
# Vercel Hobby cannot run sub-daily crons; agent used to trigger reconcile on poll cadence.
# Reconcile is now pushed via agent-events SSE (or fallback poll below).
RECONCILE_EVERY_N_POLLS = 0
# Optional override. Otherwise: env POMFRET_CRON_SECRET (same as Vercel CRON_SECRET), then TOKEN.
RECONCILE_BEARER = ""

# Optional bearer for nina-sequence / uploads. Required for production pomfretastro.org URLs.
TOKEN = ""

# Adaptive idle poll: night 45s, daytime closed window 20min (see agent_poll_schedule.py).
POLL_SECONDS = NIGHT_POLL_SECONDS  # legacy alias; idle polls use agent_poll_interval_seconds()
FALLBACK_POLL_SECONDS = 300
SSE_CONNECTED_WAIT_SECONDS = 60
JOBS_DIR = r"C:\Users\Observatory\Downloads\NinaJobs"
LOCAL_SEQUENCE_FILENAME = "latest_sequence.json"
NINA_INSTALL_DIR = r"C:\Program Files\N.I.N.A. - Nighttime Imaging 'N' Astronomy"
# Re-apply Ascom2X CanHome / PulseGuide flags before each NINA launch (ASCOM profile).
RESTORE_ASCOM2X_SCRIPT = r"C:\Users\Observatory\Downloads\restore-ascom2x-thesky-flags.ps1"

# Pin the observatory equipment profile so NINA auto-update cannot silently
# switch to a new empty Default profile (Ascom2X CanHome flags then look unset).
# Profile: ac60d72d-015e-4360-a70f-cb43a7948cf4 (DESKTOP-OQE4FJS, 2026-08).
NINA_EXTRA_ARGS: list[str] = [
    "--profileid",
    "ac60d72d-015e-4360-a70f-cb43a7948cf4",
    "--exitaftersequence",
]

# If True, do not start a new job when NINA.exe is already running.
SKIP_WHEN_NINA_RUNNING = True

# Poll interval while waiting for started NINA process to exit.
RUNNING_CHECK_SECONDS = 15
RUNNING_PULSE_INTERVAL_SECONDS = 30
# While NINA is running, poll for Emergency STOP sequence at this interval.
ESTOP_POLL_SECONDS = 5

# NINA image output root folder (scan recursively after each run).
NINA_OUTPUT_DIR = r"C:\Users\Observatory\Documents\N.I.N.A"

# Upload image and common processing outputs.
UPLOAD_EXTENSIONS = {
    ".fits",
    ".fit",
    ".xisf",
    ".tif",
    ".tiff",
    ".jpg",
    ".jpeg",
    ".png",
}

# Candidate keys used to map files to one observing session.
SESSION_ID_KEYS = ("sessionId", "session_id", "sessionID")
OUTPUT_MODE_RAW_ZIP = "raw_zip"
OUTPUT_MODE_ACCEPTED_RAW = "accepted_raw"
OUTPUT_MODE_NONE = "none"
ZERO_VALID_FRAMES_FILENAME = "pomfret-zero-valid-frames.json"
FRAME_EVALUATION_FAILED_FILENAME = "pomfret-frame-evaluation-failed.json"

# -------- R2 upload config (optional, but recommended) --------
# Install dependency on observatory PC once: pip install boto3
# Credentials: Windows env R2_* (same values as Vercel). Never commit secrets here.
R2_ENABLED = True
R2_ACCOUNT_ID = ""
R2_ACCESS_KEY_ID = ""
R2_SECRET_ACCESS_KEY = ""
R2_BUCKET = ""
R2_PUBLIC_BASE_URL = ""  # e.g. "https://files.pomfretastro.org"
R2_PREFIX = "imaging"

# Notify backend after each upload batch so website can map queueId -> objectKey.
# Backend endpoint: POST /api/imaging/session-files
# Uses Authorization header from TOKEN (Bearer) if TOKEN is set.
UPLOAD_REPORT_URL = _with_site("https://www.pomfretastro.org/api/imaging/session-files")

# -------- Live preview config (scheme A) --------
# Generate/upload one latest JPEG preview for each session when possible.
PREVIEW_ENABLED = True
PREVIEW_MAX_WIDTH = 1280
PREVIEW_JPEG_QUALITY = 72
PREVIEW_EXTENSIONS = {".jpg", ".jpeg", ".png", ".tif", ".tiff", ".fit", ".fits"}
# API receives latest preview and keeps it until replaced.
PREVIEW_UPLOAD_URL = _with_site("https://www.pomfretastro.org/api/imaging/preview")
# Variable-star sessions: at most one live preview upload per interval (DSO unchanged).
PREVIEW_VARIABLE_STAR_MIN_INTERVAL_SECONDS = 600

# -------- Digital Loggers PDU (mount + camera power) --------
# Credentials: Windows env PDU_USER, PDU_PASSWORD (never commit secrets).
PDU_ENABLED = True
PDU_BASE_URL = "http://192.168.121.5"
# Outlet 1 = Scope (mount), 2 = Camera on Pomfret observatory PDU.
PDU_OUTLETS = (1, 2)
# Seconds to wait after turning outlets ON before starting NINA (cold boot).
PDU_WARMUP_SECONDS = 60


def log(message: str) -> None:
    now = time.strftime("%Y-%m-%d %H:%M:%S")
    print(f"[{now}] {message}", flush=True)


def queue_bearer_token() -> str:
    """Bearer for nina-sequence / uploads. Prefer Windows env IMAGING_QUEUE_SECRET; never commit secrets."""
    return (TOKEN.strip() or os.environ.get("IMAGING_QUEUE_SECRET", "").strip())


def build_headers() -> Dict[str, str]:
    headers: Dict[str, str] = {
        "Accept": "application/json",
        "X-Observatory-Site": OBSERVATORY_SITE_ID,
    }
    bearer = queue_bearer_token()
    if bearer:
        headers["Authorization"] = f"Bearer {bearer}"
    return headers


def pdu_credentials() -> tuple[str, str]:
    user = os.environ.get("PDU_USER", "").strip()
    password = os.environ.get("PDU_PASSWORD", "").strip()
    return user, password


def pdu_configured() -> bool:
    if not PDU_ENABLED:
        return False
    user, password = pdu_credentials()
    return bool(user and password and str(PDU_BASE_URL).strip())


def pdu_request(path: str) -> None:
    """GET a Digital Loggers PDU path (e.g. outlet?1=ON) with HTTP Basic auth."""
    user, password = pdu_credentials()
    base = str(PDU_BASE_URL).rstrip("/")
    url = f"{base}/{path.lstrip('/')}"
    cred = base64.b64encode(f"{user}:{password}".encode("ascii")).decode("ascii")
    req = urllib.request.Request(url, headers={"Authorization": f"Basic {cred}"})
    with urllib.request.urlopen(req, timeout=15) as resp:
        resp.read()


def pdu_set_outlets(state: str, outlets: tuple[int, ...] = PDU_OUTLETS) -> bool:
    """Turn PDU outlets ON or OFF. Returns True if all requests succeeded."""
    state = state.upper()
    if state not in ("ON", "OFF"):
        raise ValueError(f"invalid PDU state: {state}")
    ok = True
    for outlet in outlets:
        try:
            pdu_request(f"outlet?{outlet}={state}")
            log(f"PDU outlet {outlet} -> {state}")
        except Exception as ex:
            ok = False
            log(f"PDU outlet {outlet} {state} failed: {ex}")
    return ok


def power_on_observatory_equipment() -> bool:
    """Turn on mount + camera outlets before NINA. Returns True if PDU control ran."""
    if not pdu_configured():
        if PDU_ENABLED:
            log("PDU enabled but PDU_USER / PDU_PASSWORD not set; skipping power ON.")
        return False
    log(f"PDU: turning ON outlets {PDU_OUTLETS} at {PDU_BASE_URL}")
    if not pdu_set_outlets("ON"):
        log("PDU: one or more outlets failed to turn ON.")
    warmup = max(0, int(PDU_WARMUP_SECONDS))
    if warmup > 0:
        log(f"PDU: waiting {warmup}s for equipment boot before NINA.")
        time.sleep(warmup)
    return True


def power_off_observatory_equipment() -> None:
    """Turn off mount + camera outlets after NINA exits."""
    if not pdu_configured():
        return
    log(f"PDU: turning OFF outlets {PDU_OUTLETS} at {PDU_BASE_URL}")
    pdu_set_outlets("OFF")


def reconcile_queue_bearer_token() -> str:
    return (RECONCILE_BEARER or os.environ.get("POMFRET_CRON_SECRET") or TOKEN or "").strip()


def reconcile_queue_headers() -> Dict[str, str]:
    headers: Dict[str, str] = {
        "Accept": "application/json",
        "X-Observatory-Site": OBSERVATORY_SITE_ID,
    }
    bearer = reconcile_queue_bearer_token()
    if bearer:
        headers["Authorization"] = f"Bearer {bearer}"
    return headers


def _r2_env(name: str, inline: str) -> str:
    return (inline.strip() or os.environ.get(name, "").strip())


def r2_account_id() -> str:
    return _r2_env("R2_ACCOUNT_ID", R2_ACCOUNT_ID)


def r2_access_key_id() -> str:
    return _r2_env("R2_ACCESS_KEY_ID", R2_ACCESS_KEY_ID)


def r2_secret_access_key() -> str:
    return _r2_env("R2_SECRET_ACCESS_KEY", R2_SECRET_ACCESS_KEY)


def r2_bucket_name() -> str:
    return _r2_env("R2_BUCKET", R2_BUCKET)


def r2_public_base_url() -> str:
    return _r2_env("R2_PUBLIC_BASE_URL", R2_PUBLIC_BASE_URL)


def r2_object_prefix() -> str:
    prefix = _r2_env("R2_PREFIX", R2_PREFIX)
    return prefix or "imaging"


def r2_credentials_configured() -> bool:
    return bool(r2_account_id() and r2_access_key_id() and r2_secret_access_key() and r2_bucket_name())


def _close_urllib_response(resp: object) -> None:
    """Always close urllib responses (including HTTPError) to avoid CLOSE_WAIT leaks."""
    close = getattr(resp, "close", None)
    if not callable(close):
        return
    try:
        close()
    except Exception:
        pass


def _http_error_body(ex: urllib.error.HTTPError, limit: int = 500) -> str:
    """Read an HTTPError body and close the socket. Safe for 404/409 paths that used to leak."""
    try:
        raw = ex.read().decode("utf-8", errors="replace").strip() if ex.fp else ""
        return raw[:limit] if raw else ""
    except Exception:
        return ""
    finally:
        _close_urllib_response(ex)


def try_reconcile_queue_schedule() -> None:
    url = str(RECONCILE_QUEUE_URL).strip()
    if not url:
        return
    try:
        req = urllib.request.Request(url, headers=reconcile_queue_headers(), method="GET")
        with urllib.request.urlopen(req, timeout=120) as resp:
            status = resp.status
            raw = resp.read().decode("utf-8", errors="replace").strip()
        log(f"Queue schedule reconcile HTTP {status}: {raw[:300]}")
    except urllib.error.HTTPError as ex:
        code = ex.code
        body = _http_error_body(ex, 300)
        log(f"Queue schedule reconcile HTTP {code}: {body}")
    except Exception as ex:
        log(f"Queue schedule reconcile failed: {ex}")


def download_bytes(url: str) -> bytes:
    req = urllib.request.Request(url, headers=build_headers(), method="GET")
    with urllib.request.urlopen(req, timeout=300) as resp:
        return resp.read()


def post_json(url: str, payload: dict) -> Optional[dict]:
    data = json.dumps(payload).encode("utf-8")
    headers = build_headers()
    headers["Content-Type"] = "application/json"
    req = urllib.request.Request(url, data=data, headers=headers, method="POST")
    with urllib.request.urlopen(req, timeout=120) as resp:
        raw = resp.read().decode("utf-8").strip()
        if not raw:
            return None
        return json.loads(raw)

def report_agent_pulse(nina_running: bool) -> bool:
    url = str(AGENT_PULSE_URL).strip()
    if not url:
        return False
    try:
        post_json(url, {"ninaRunning": nina_running})
        return True
    except urllib.error.HTTPError as ex:
        code = ex.code
        body = _http_error_body(ex, 300)
        log(f"Agent pulse HTTP {code}: {body}")
    except Exception as ex:
        log(f"Agent pulse failed: {ex}")
    return False


def is_nina_running() -> bool:
    # Windows tasklist check
    try:
        result = subprocess.run(
            ["tasklist", "/FI", "IMAGENAME eq NINA.exe"],
            capture_output=True,
            text=True,
            check=False,
        )
        output = (result.stdout or "") + (result.stderr or "")
        return "NINA.exe" in output
    except Exception:
        return False


def restore_ascom2x_thesky_flags() -> None:
    """Rewrite Ascom2X capability flags so FindHome is not rejected after a driver reset."""
    script = Path(RESTORE_ASCOM2X_SCRIPT)
    if not script.is_file():
        log(f"Ascom2X restore script missing: {script}")
        return
    result = subprocess.run(
        [
            "powershell.exe",
            "-NoProfile",
            "-ExecutionPolicy",
            "Bypass",
            "-File",
            str(script),
        ],
        capture_output=True,
        text=True,
        check=False,
        timeout=60,
    )
    if result.returncode != 0:
        log(f"Ascom2X restore failed (code {result.returncode}).")
        if result.stderr:
            log(result.stderr[-800:])
        return
    summary = (result.stdout or "").strip().replace("\r\n", " | ")
    log(f"Ascom2X flags restored. {summary[-500:]}")


def start_nina(sequence_path: Path) -> subprocess.Popen[bytes]:
    restore_ascom2x_thesky_flags()
    nina_exe = str(Path(NINA_INSTALL_DIR) / "NINA.exe")
    args = [nina_exe, "--sequencefile", str(sequence_path), "--runsequence", *NINA_EXTRA_ARGS]
    log(f"Starting NINA with sequence: {sequence_path}")
    return subprocess.Popen(args, cwd=str(Path(NINA_INSTALL_DIR)))


def is_estop_sequence_content(content: bytes) -> bool:
    return is_estop_job_or_sequence(content)


def poll_emergency_stop_sequence() -> Optional[bytes]:
    url = str(ESTOP_DELIVERY_URL or SEQUENCE_JSON_URL).strip()
    if not url:
        return None
    try:
        content = download_bytes(url)
    except urllib.error.HTTPError as ex:
        _close_urllib_response(ex)
        return None
    except Exception as ex:
        log(f"Emergency STOP poll failed: {ex}")
        return None
    if is_estop_job_or_sequence(content):
        return materialize_poll_payload(content)
    return None


_sse_lock = threading.Lock()
_sse_last_connected_at: float = 0.0
_wake_estop = threading.Event()
_wake_sequence = threading.Event()
_wake_reconcile = threading.Event()

_last_reconcile_mono = 0.0
RECONCILE_INTERVAL_SEC = 360.0


def _agent_sse_connected_recently() -> bool:
    with _sse_lock:
        if _sse_last_connected_at <= 0:
            return False
        return (time.monotonic() - _sse_last_connected_at) <= SSE_CONNECTED_WAIT_SECONDS


def _mark_agent_sse_connected() -> None:
    global _sse_last_connected_at
    with _sse_lock:
        _sse_last_connected_at = time.monotonic()


def _handle_agent_sse_payload(raw: str) -> None:
    try:
        payload = json.loads(raw)
    except Exception:
        return
    if not isinstance(payload, dict):
        return
    event_type = payload.get("type")
    if event_type == "estop":
        _wake_estop.set()
    elif event_type == "poll_sequence":
        _wake_sequence.set()
    elif event_type == "reconcile":
        _wake_reconcile.set()
    if event_type in ("connected", "estop", "poll_sequence", "reconcile", "ping"):
        _mark_agent_sse_connected()


def agent_events_reader_loop() -> None:
    if not AGENT_EVENTS_SSE_ENABLED:
        log("Agent events SSE disabled; using nina-sequence polling only.")
        return
    url = str(AGENT_EVENTS_URL).strip()
    if not url:
        log("AGENT_EVENTS_URL not configured; using polling only.")
        return
    while True:
        try:
            req = urllib.request.Request(url, headers=build_headers(), method="GET")
            with urllib.request.urlopen(req, timeout=330) as resp:
                _mark_agent_sse_connected()
                log("Agent events SSE connected.")
                for raw_line in resp:
                    line = raw_line.decode("utf-8", errors="replace").strip()
                    if not line.startswith("data:"):
                        continue
                    data = line[5:].strip()
                    if data:
                        _handle_agent_sse_payload(data)
        except urllib.error.HTTPError as ex:
            code = ex.code
            _close_urllib_response(ex)
            if code == 410:
                log("Agent events SSE disabled by server (410); using poll-only mode.")
                return
            log(f"Agent events SSE disconnected: HTTP {code}")
        except Exception as ex:
            log(f"Agent events SSE disconnected: {ex}")
        time.sleep(5)


def _wait_agent_wake(timeout_sec: float) -> Optional[str]:
    deadline = time.monotonic() + max(0.1, timeout_sec)
    while time.monotonic() < deadline:
        if _wake_estop.is_set():
            _wake_estop.clear()
            return "estop"
        if _wake_sequence.is_set():
            _wake_sequence.clear()
            return "poll_sequence"
        if _wake_reconcile.is_set():
            _wake_reconcile.clear()
            return "reconcile"
        remaining = deadline - time.monotonic()
        if remaining <= 0:
            break
        _wake_estop.wait(timeout=min(1.0, remaining))
    return None


def _agent_observatory_site():
    site_id = os.environ.get("OBSERVATORY_SITE_ID", OBSERVATORY_SITE_ID)
    return resolve_agent_site(site_id)


def idle_poll_timeout_seconds() -> float:
    """Adaptive idle poll, capped so twilight flips reschedule promptly."""
    site = _agent_observatory_site()
    base = agent_poll_interval_seconds(site=site)
    phase_cap = seconds_until_observatory_phase_change(site=site)
    return min(base, phase_cap)


def sleep_between_polls() -> Optional[str]:
    global _last_reconcile_mono
    if _agent_sse_connected_recently():
        timeout = float(SSE_CONNECTED_WAIT_SECONDS)
        now_mono = time.monotonic()
        if now_mono - _last_reconcile_mono >= RECONCILE_INTERVAL_SEC:
            _last_reconcile_mono = now_mono
            try_reconcile_queue_schedule()
    else:
        timeout = idle_poll_timeout_seconds()
        now_mono = time.monotonic()
        if now_mono - _last_reconcile_mono >= RECONCILE_INTERVAL_SEC:
            _last_reconcile_mono = now_mono
            try_reconcile_queue_schedule()
    wake = _wait_agent_wake(timeout)
    if wake == "reconcile":
        try_reconcile_queue_schedule()
        return "reconcile"
    if wake is None and not _agent_sse_connected_recently():
        try_reconcile_queue_schedule()
        return "reconcile"
    n = int(RECONCILE_EVERY_N_POLLS)
    if n > 0 and str(RECONCILE_QUEUE_URL).strip():
        # Legacy reconcile-on-poll (disabled when RECONCILE_EVERY_N_POLLS = 0).
        pass
    return wake


def kill_nina_process(process: Optional[subprocess.Popen[bytes]] = None) -> None:
    if process is not None and process.poll() is None:
        log("Terminating tracked NINA process for Emergency STOP…")
        process.terminate()
        try:
            process.wait(timeout=15)
        except subprocess.TimeoutExpired:
            process.kill()
            try:
                process.wait(timeout=10)
            except subprocess.TimeoutExpired:
                pass
    if is_nina_running():
        log("Force-killing NINA.exe via taskkill for Emergency STOP…")
        subprocess.run(
            ["taskkill", "/F", "/IM", "NINA.exe"],
            capture_output=True,
            text=True,
            check=False,
        )


def wait_for_nina_exit(process: subprocess.Popen[bytes]) -> None:
    log("NINA started; agent will pause URL polling until NINA exits.")
    while True:
        code = process.poll()
        if code is not None:
            log(f"NINA exited with code {code}. Resuming URL polling.")
            return
        time.sleep(RUNNING_CHECK_SECONDS)


def validate_config() -> None:
    known_sites = known_agent_site_ids()
    if OBSERVATORY_SITE_ID not in known_sites:
        raise ValueError(
            f"OBSERVATORY_SITE_ID={OBSERVATORY_SITE_ID!r} is not a known observatory "
            f"({', '.join(known_sites)}). An unknown site silently resolves to Pomfret "
            "server-side, so this agent would run another observatory's job on local hardware."
        )
    if "your-domain.com" in SEQUENCE_JSON_URL:
        raise ValueError("Please set SEQUENCE_JSON_URL.")
    host = (_nina_seq.hostname or "").lower()
    is_production_host = host.endswith("pomfretastro.org")
    if is_production_host and not queue_bearer_token():
        raise ValueError(
            "Production SEQUENCE_JSON_URL requires a bearer token (same as Vercel IMAGING_QUEUE_SECRET). "
            "Set Windows env IMAGING_QUEUE_SECRET on this PC — do not commit secrets into this file."
        )
    if RECONCILE_EVERY_N_POLLS > 0 and not str(RECONCILE_QUEUE_URL).strip():
        raise ValueError("RECONCILE_QUEUE_URL is empty (check SEQUENCE_JSON_URL).")
    if RECONCILE_EVERY_N_POLLS > 0 and str(RECONCILE_QUEUE_URL).strip() and not reconcile_queue_bearer_token():
        log(
            "Queue reconcile is enabled but no bearer token: set Windows env POMFRET_CRON_SECRET "
            "(same as Vercel CRON_SECRET), or RECONCILE_BEARER / TOKEN, if the host returns 401."
        )
    nina_exe = Path(NINA_INSTALL_DIR) / "NINA.exe"
    if not nina_exe.exists():
        raise ValueError(f"NINA.exe not found: {nina_exe}")
    if not Path(NINA_OUTPUT_DIR).exists():
        raise ValueError(f"NINA_OUTPUT_DIR not found: {NINA_OUTPUT_DIR}")
    if R2_ENABLED and boto3 is None:
        raise ValueError("R2_ENABLED is True but boto3 is not installed. Run: pip install boto3")
    if R2_ENABLED and not r2_credentials_configured():
        raise ValueError(
            "R2_ENABLED is True but R2 credentials are missing. Set Windows env "
            "R2_ACCOUNT_ID, R2_ACCESS_KEY_ID, R2_SECRET_ACCESS_KEY, and R2_BUCKET "
            "(same values as Vercel) — do not commit secrets into this file."
        )
    if SIRIL_ENABLED and not Path(SIRIL_CALIBRATION_DIR).exists():
        raise ValueError(f"SIRIL_CALIBRATION_DIR not found: {SIRIL_CALIBRATION_DIR}")
    if PDU_ENABLED and not pdu_configured():
        log(
            "PDU_ENABLED is True but PDU_USER / PDU_PASSWORD are missing; "
            "power control will be skipped until env vars are set."
        )


def sha256_bytes(data: bytes) -> str:
    return hashlib.sha256(data).hexdigest()


def state_file_path(jobs_dir: Path) -> Path:
    return jobs_dir / ".last_sequence_fingerprint"


def read_last_fingerprint(jobs_dir: Path) -> str:
    state_path = state_file_path(jobs_dir)
    if state_path.exists():
        return state_path.read_text(encoding="utf-8").strip()
    return ""


def write_last_fingerprint(jobs_dir: Path, value: str) -> None:
    state_file_path(jobs_dir).write_text(value, encoding="utf-8")


def sequence_fingerprint(content: bytes) -> str:
    """
    Prefer stable task identifiers from JSON to avoid relaunching
    when only volatile fields (e.g. generated timestamp) changed.
    Falls back to full-content SHA256 when no known identifier exists.
    """
    try:
        payload = json.loads(content.decode("utf-8"))
        if isinstance(payload, dict):
            job_fp = job_fingerprint(content)
            if job_fp:
                return job_fp
            pomfret = payload.get("PomfretAstro")
            if isinstance(pomfret, dict):
                session_type = pomfret.get("SessionType")
                queue_id = pomfret.get("QueueId")
                if session_type == "estop" and queue_id not in (None, ""):
                    return f"estop:{queue_id}"
            for key in ("jobId", "requestId", "sequenceId", "id", "version"):
                value = payload.get(key)
                if value not in (None, ""):
                    return f"{key}:{value}"
    except Exception:
        pass
    return f"sha256:{sha256_bytes(content)}"


def extract_sequence_metadata(
    content: bytes,
) -> tuple[Optional[str], str, Optional[str], str]:
    """
    Returns (session_id, output_mode, filter_name, sequence_template) from downloaded JSON.
    output_mode defaults to raw_zip when missing or invalid.
    """
    try:
        payload = json.loads(content.decode("utf-8"))
    except Exception:
        return None, OUTPUT_MODE_RAW_ZIP, None, "dso"

    if not isinstance(payload, dict):
        return None, OUTPUT_MODE_RAW_ZIP, None, "dso"

    output_mode = OUTPUT_MODE_RAW_ZIP
    filter_name: Optional[str] = None
    sequence_template = "dso"
    # Preferred: custom metadata injected by Pomfret API.
    pomfret = payload.get("PomfretAstro")
    if isinstance(pomfret, dict):
        mode = pomfret.get("OutputMode")
        if mode == OUTPUT_MODE_NONE:
            output_mode = OUTPUT_MODE_NONE
        elif mode == OUTPUT_MODE_ACCEPTED_RAW:
            output_mode = OUTPUT_MODE_ACCEPTED_RAW
        elif mode == "stacked_master":
            output_mode = OUTPUT_MODE_RAW_ZIP
        raw_template = pomfret.get("SequenceTemplate")
        if isinstance(raw_template, str) and raw_template.strip():
            sequence_template = raw_template.strip()
        raw_filter = pomfret.get("FilterName")
        if isinstance(raw_filter, str) and raw_filter.strip():
            filter_name = raw_filter.strip()
        queue_id = pomfret.get("QueueId")
        if queue_id not in (None, ""):
            if sequence_template != "dso" and output_mode == OUTPUT_MODE_ACCEPTED_RAW:
                output_mode = OUTPUT_MODE_RAW_ZIP
            return str(queue_id), output_mode, filter_name, sequence_template

    # Backward-compatible fallback keys.
    for key in SESSION_ID_KEYS:
        value = payload.get(key)
        if value not in (None, ""):
            return str(value), output_mode, filter_name, sequence_template
    return None, output_mode, filter_name, sequence_template


_preview_last_upload_monotonic: Dict[str, float] = {}


def _sequence_tree_has_type(node: Any, needle: str) -> bool:
    if isinstance(node, dict):
        t = node.get("$type")
        if isinstance(t, str) and needle in t:
            return True
        for value in node.values():
            if _sequence_tree_has_type(value, needle):
                return True
    elif isinstance(node, list):
        for item in node:
            if _sequence_tree_has_type(item, needle):
                return True
    return False


def is_variable_star_sequence(content: bytes) -> bool:
    """True for variable-star imaging sequences (metadata or template markers)."""
    try:
        payload = json.loads(content.decode("utf-8"))
    except Exception:
        return False
    if not isinstance(payload, dict):
        return False
    pomfret = payload.get("PomfretAstro")
    if isinstance(pomfret, dict):
        if pomfret.get("SequenceTemplate") == "variable_star":
            return True
    return _sequence_tree_has_type(payload, "CalculateExposureTime") or _sequence_tree_has_type(
        payload, "SmartExposure"
    )


def preview_throttle_allows(
    session_id: str,
    *,
    variable_star: bool,
    force: bool = False,
    now_monotonic: Optional[float] = None,
) -> bool:
    if not variable_star or force:
        return True
    if PREVIEW_VARIABLE_STAR_MIN_INTERVAL_SECONDS <= 0:
        return True
    now = time.monotonic() if now_monotonic is None else now_monotonic
    last = _preview_last_upload_monotonic.get(session_id)
    if last is None:
        return True
    return (now - last) >= float(PREVIEW_VARIABLE_STAR_MIN_INTERVAL_SECONDS)


def mark_preview_uploaded(session_id: str, when_monotonic: Optional[float] = None) -> None:
    _preview_last_upload_monotonic[session_id] = (
        time.monotonic() if when_monotonic is None else when_monotonic
    )


def snapshot_output_files(root_dir: Path) -> Dict[str, int]:
    snapshot: Dict[str, int] = {}
    if not root_dir.exists():
        return snapshot
    for p in root_dir.rglob("*"):
        if not p.is_file():
            continue
        if p.suffix.lower() not in UPLOAD_EXTENSIONS:
            continue
        try:
            snapshot[str(p)] = p.stat().st_mtime_ns
        except OSError:
            continue
    return snapshot


def find_new_or_updated_files(before: Dict[str, int], root_dir: Path) -> list[Path]:
    results: list[Path] = []
    for p in root_dir.rglob("*"):
        if not p.is_file():
            continue
        if p.suffix.lower() not in UPLOAD_EXTENSIONS:
            continue
        key = str(p)
        try:
            mtime = p.stat().st_mtime_ns
        except OSError:
            continue
        if key not in before or mtime > before[key]:
            results.append(p)
    results.sort(key=lambda x: str(x))
    return results


def sanitize_for_key(value: str) -> str:
    return "".join(c if c.isalnum() or c in ("-", "_", ".") else "_" for c in value)


def create_r2_client():
    account_id = r2_account_id()
    endpoint = f"https://{account_id}.r2.cloudflarestorage.com"
    return boto3.client(
        "s3",
        endpoint_url=endpoint,
        aws_access_key_id=r2_access_key_id(),
        aws_secret_access_key=r2_secret_access_key(),
        region_name="auto",
    )


def upload_files_to_r2(files: list[Path], run_id: str, output_root: Path) -> list[dict]:
    if not R2_ENABLED:
        log("R2 upload disabled. Skipping upload phase.")
        return []
    if not files:
        log("No new output files found for upload.")
        return []

    client = create_r2_client()
    uploaded_files: list[dict] = []
    uploaded = 0
    for path in files:
        try:
            relative = path.relative_to(output_root)
        except ValueError:
            relative = Path(path.name)
        object_key = f"{r2_object_prefix()}/{run_id}/{str(relative).replace('\\', '/')}"
        bucket = r2_bucket_name()
        client.upload_file(str(path), bucket, object_key)
        uploaded += 1
        uploaded_files.append(
            {
                "fileName": path.name,
                "objectKey": object_key,
                "sizeBytes": path.stat().st_size,
            }
        )
        public_base = r2_public_base_url()
        if public_base:
            public_url = f"{public_base.rstrip('/')}/{object_key}"
            log(f"Uploaded: {path.name} -> {public_url}")
        else:
            log(f"Uploaded: {path.name} -> s3://{bucket}/{object_key}")
    log(f"Upload phase complete. Uploaded {uploaded} files.")
    return uploaded_files


def pick_preview_source(files: list[Path]) -> Optional[Path]:
    candidates: list[Path] = []
    for p in files:
        if p.suffix.lower() in PREVIEW_EXTENSIONS:
            candidates.append(p)
    if not candidates:
        return None
    candidates.sort(key=lambda p: p.stat().st_mtime_ns, reverse=True)
    return candidates[0]


def build_preview_image(source: Path, run_id: str, jobs_dir: Path) -> Optional[Path]:
    if Image is None or ImageOps is None:
        log("Pillow not installed; skipping preview generation. Run: pip install pillow")
        return None
    preview_path = jobs_dir / f"{run_id}_preview.jpg"
    if source.suffix.lower() in {".fit", ".fits"}:
        return build_preview_from_fits(source, preview_path)
    try:
        with Image.open(source) as img:
            oriented = ImageOps.exif_transpose(img)
            rgb = oriented.convert("RGB")
            if rgb.width > PREVIEW_MAX_WIDTH and PREVIEW_MAX_WIDTH > 0:
                scale = PREVIEW_MAX_WIDTH / float(rgb.width)
                new_size = (PREVIEW_MAX_WIDTH, max(1, int(rgb.height * scale)))
                rgb = rgb.resize(new_size, RESAMPLE_LANCZOS)
            rgb.save(preview_path, format="JPEG", quality=PREVIEW_JPEG_QUALITY, optimize=True)
            log(f"Preview generated from {source.name}: {preview_path.name}")
            return preview_path
    except Exception as ex:
        log(f"Failed to build preview from {source.name}: {ex}")
        return None


def build_preview_from_fits(source: Path, preview_path: Path) -> Optional[Path]:
    if fits is None or np is None or Image is None:
        log("FITS preview requires astropy + numpy + pillow. Run: pip install astropy numpy pillow")
        return None
    try:
        with fits.open(source, memmap=False) as hdul:
            frame = None
            for hdu in hdul:
                data = getattr(hdu, "data", None)
                if data is None:
                    continue
                arr = np.asarray(data)
                if arr.size == 0:
                    continue
                frame = arr
                break
            if frame is None:
                log(f"FITS preview skipped; no image data in {source.name}")
                return None
    except Exception as ex:
        log(f"Failed reading FITS {source.name}: {ex}")
        return None

    try:
        frame = np.squeeze(frame)
        if frame.ndim > 2:
            frame = frame[0]
        frame = frame.astype(np.float32, copy=False)
        finite = np.isfinite(frame)
        if not np.any(finite):
            log(f"FITS preview skipped; all pixels invalid in {source.name}")
            return None
        valid = frame[finite]
        lo = float(np.percentile(valid, 1.0))
        hi = float(np.percentile(valid, 99.5))
        if not np.isfinite(lo) or not np.isfinite(hi) or hi <= lo:
            lo = float(np.min(valid))
            hi = float(np.max(valid))
            if hi <= lo:
                hi = lo + 1.0
        stretched = np.clip((frame - lo) / (hi - lo), 0.0, 1.0)
        img_u8 = np.asarray(stretched * 255.0, dtype=np.uint8)
        image = Image.fromarray(img_u8, mode="L").convert("RGB")
        if image.width > PREVIEW_MAX_WIDTH and PREVIEW_MAX_WIDTH > 0:
            scale = PREVIEW_MAX_WIDTH / float(image.width)
            new_size = (PREVIEW_MAX_WIDTH, max(1, int(image.height * scale)))
            image = image.resize(new_size, RESAMPLE_LANCZOS)
        image.save(preview_path, format="JPEG", quality=PREVIEW_JPEG_QUALITY, optimize=True)
        log(f"Preview generated from FITS {source.name}: {preview_path.name}")
        return preview_path
    except Exception as ex:
        log(f"Failed converting FITS preview from {source.name}: {ex}")
        return None


def report_uploaded_files(
    session_id: str,
    files: list[dict],
    accepted_frames_by_filter: list[dict] | None = None,
) -> None:
    if not UPLOAD_REPORT_URL.strip():
        log("UPLOAD_REPORT_URL not set. Skipping upload report callback.")
        return
    payload: dict = {
        "queueId": session_id,
        "bucket": r2_bucket_name(),
        "prefix": r2_object_prefix(),
        "files": files,
    }
    if accepted_frames_by_filter is not None:
        payload["acceptedFramesByFilter"] = accepted_frames_by_filter
    post_json(UPLOAD_REPORT_URL, payload)
    log(f"Reported {len(files)} files to backend for queueId {session_id}.")


def upload_preview_to_api(session_id: str, preview_path: Path) -> bool:
    if not PREVIEW_UPLOAD_URL.strip():
        return False
    try:
        data_base64 = base64.b64encode(preview_path.read_bytes()).decode("ascii")
    except Exception as ex:
        log(f"Preview read failed: {ex}")
        return False
    payload = {
        "queueId": session_id,
        "imageId": session_id,
        "contentType": "image/jpeg",
        "dataBase64": data_base64,
    }
    try:
        post_json(PREVIEW_UPLOAD_URL, payload)
    except Exception as ex:
        log(f"Preview API upload failed: {ex}")
        return False
    log(f"Uploaded latest preview via API for session {session_id}.")
    return True


def try_push_live_preview(session_id: Optional[str], run_id: str, files: list[Path], jobs_dir: Path) -> bool:
    if not PREVIEW_ENABLED or not session_id or not files:
        return False
    source = pick_preview_source(files)
    if not source:
        return False
    preview_path = build_preview_image(source, run_id, jobs_dir)
    if not preview_path:
        return False
    try:
        return upload_preview_to_api(session_id, preview_path)
    finally:
        try:
            preview_path.unlink(missing_ok=True)
        except OSError:
            pass


def maybe_push_live_preview(
    session_id: str,
    run_id: str,
    files: list[Path],
    jobs_dir: Path,
    *,
    variable_star: bool,
    force: bool = False,
) -> bool:
    if not preview_throttle_allows(session_id, variable_star=variable_star, force=force):
        return False
    if not try_push_live_preview(session_id, run_id, files, jobs_dir):
        return False
    mark_preview_uploaded(session_id)
    if variable_star:
        log(
            f"Variable-star live preview uploaded for session {session_id} "
            f"(min interval {PREVIEW_VARIABLE_STAR_MIN_INTERVAL_SECONDS}s)."
        )
    return True


def make_zip_for_session(files: list[Path], run_id: str, jobs_dir: Path, output_root: Path) -> Optional[Path]:
    if not files:
        return None
    zip_path = jobs_dir / f"{run_id}.zip"
    with zipfile.ZipFile(zip_path, "w", compression=zipfile.ZIP_DEFLATED) as zf:
        for path in files:
            try:
                rel = path.relative_to(output_root).as_posix()
            except ValueError:
                rel = path.name
            zf.write(path, arcname=f"{run_id}/{rel}")
    log(f"Packed {len(files)} output file(s) into {zip_path.name}.")
    return zip_path


def _session_light_fits(files: list[Path]) -> list[Path]:
    return [
        p
        for p in files
        if p.is_file() and p.suffix.lower() in {".fit", ".fits"} and not p.name.startswith("._")
    ]


# Match Technology/frame-evaluation/requirements.txt (photutils pulls scipy).
FRAME_EVAL_PIP_SPECS: tuple[str, ...] = (
    "numpy>=1.26",
    "astropy>=6.0",
    "scipy>=1.11",
    "photutils>=1.12",
)
_frame_eval_install_lock = threading.Lock()
_frame_eval_runtime_ready: Optional[bool] = None


def _frame_eval_import_probe() -> bool:
    try:
        import numpy  # noqa: F401
        import astropy  # noqa: F401
        import photutils  # noqa: F401
        from pan_frame_eval.session_grader import grade_light_paths  # noqa: F401
        return True
    except ImportError:
        return False


def _refresh_science_imports_after_pip() -> None:
    """Reload module-level science imports used for FITS preview."""
    global np, fits
    try:
        import numpy as _np

        np = _np
    except ImportError:
        pass
    try:
        from astropy.io import fits as _fits

        fits = _fits
    except ImportError:
        pass


def _pip_install_frame_eval_deps() -> bool:
    cmd = [
        sys.executable,
        "-m",
        "pip",
        "install",
        "--disable-pip-version-check",
        *FRAME_EVAL_PIP_SPECS,
    ]
    log(f"Installing Accepted Raw packages via pip: {', '.join(FRAME_EVAL_PIP_SPECS)}")
    try:
        result = subprocess.run(
            cmd,
            capture_output=True,
            text=True,
            check=False,
            timeout=900,
        )
    except subprocess.TimeoutExpired:
        log("pip install timed out after 900s.")
        return False
    if result.returncode != 0:
        log(f"pip install failed (exit {result.returncode}).")
        if result.stdout:
            log(f"pip stdout (tail):\n{result.stdout[-2500:]}")
        if result.stderr:
            log(f"pip stderr (tail):\n{result.stderr[-2500:]}")
        return False
    if result.stdout and result.stdout.strip():
        log(f"pip stdout (tail):\n{result.stdout[-1500:]}")
    _refresh_science_imports_after_pip()
    return True


def ensure_frame_eval_runtime_ready(*, allow_pip_install: bool = True) -> bool:
    """Probe imports; optionally pip-install missing Accepted Raw stack once per process."""
    global _frame_eval_runtime_ready
    with _frame_eval_install_lock:
        if _frame_eval_runtime_ready is True:
            return True
        if _frame_eval_import_probe():
            _frame_eval_runtime_ready = True
            return True
        if not allow_pip_install:
            return False
        if not _pip_install_frame_eval_deps():
            _frame_eval_runtime_ready = False
            return False
        ok = _frame_eval_import_probe()
        _frame_eval_runtime_ready = ok
        if not ok:
            log(
                "Frame evaluation imports still failing after pip install "
                "(check network, Python environment, and observatory/pan_frame_eval/)."
            )
        return ok


def _grade_accepted_lights(
    light_paths: list[Path],
) -> tuple[list[Path], list[Path], dict[str, int], bool]:
    """Return (accepted_paths, rejected_paths, counts_by_filter, grading_ok)."""
    if not light_paths:
        return [], [], {}, True
    if not ensure_frame_eval_runtime_ready():
        return [], [], {}, False
    try:
        from pan_frame_eval.session_grader import grade_light_paths
        from pan_frame_eval.session_grader import _parse_filter_exposure
    except ImportError as ex:
        log(f"Frame evaluation unavailable ({ex}); retrying pip bootstrap once.")
        global _frame_eval_runtime_ready
        _frame_eval_runtime_ready = None
        if not ensure_frame_eval_runtime_ready():
            return [], [], {}, False
        try:
            from pan_frame_eval.session_grader import grade_light_paths
            from pan_frame_eval.session_grader import _parse_filter_exposure
        except ImportError as ex2:
            log(f"Frame evaluation still unavailable ({ex2}).")
            return [], [], {}, False

    try:
        verdicts = grade_light_paths(light_paths)
    except Exception as ex:
        log(f"Frame evaluation failed ({ex}); Accepted Raw will not upload a raw zip fallback.")
        traceback.print_exc()
        return [], [], {}, False

    accepted: list[Path] = []
    rejected: list[Path] = []
    counts: dict[str, int] = {}
    suspect_count = 0
    for v in verdicts:
        if v.rejected or v.suspect:
            rejected.append(v.path)
            if v.suspect and not v.rejected:
                suspect_count += 1
        else:
            accepted.append(v.path)
            flt, _ = _parse_filter_exposure(v.path)
            counts[flt] = counts.get(flt, 0) + 1
    log(
        f"Frame evaluation: {len(accepted)} accepted, {len(rejected)} rejected/suspect "
        f"({suspect_count} suspect) of {len(light_paths)} light frame(s)."
    )
    return accepted, rejected, counts, True


def _accepted_frames_payload(counts: dict[str, int]) -> list[dict]:
    return [{"filterName": name, "count": count} for name, count in sorted(counts.items())]


def _write_zero_valid_frames_sentinel(jobs_dir: Path, run_id: str, rejected_count: int) -> Path:
    payload = {
        "kind": "pomfret-zero-valid-frames",
        "runId": run_id,
        "rejectedLightCount": rejected_count,
    }
    path = jobs_dir / ZERO_VALID_FRAMES_FILENAME
    path.write_text(json.dumps(payload, indent=2) + "\n", encoding="utf-8")
    return path


def _write_frame_evaluation_failed_sentinel(jobs_dir: Path, run_id: str, reason: str) -> Path:
    payload = {
        "kind": "pomfret-frame-evaluation-failed",
        "runId": run_id,
        "reason": reason[:500],
    }
    path = jobs_dir / FRAME_EVALUATION_FAILED_FILENAME
    path.write_text(json.dumps(payload, indent=2) + "\n", encoding="utf-8")
    return path


def process_finished_session(job: dict) -> None:
    session_id = job["session_id"]
    run_id = job["run_id"]
    output_mode = job["output_mode"]
    session_filter = job.get("session_filter")
    new_files = job["new_files"]
    jobs_dir = Path(job["jobs_dir"])
    output_root = Path(job["output_root"])

    uploaded_files: list[dict] = []
    temp_outputs: list[Path] = []
    try:
        if output_mode == OUTPUT_MODE_NONE:
            log("Output mode is 'none'; skipping all uploads and ending session.")
            return
        if not new_files:
            log("No new output files after NINA; skipping upload.")
            return
        if not R2_ENABLED:
            log("R2 upload disabled; skipping post-processing upload.")
            return

        zip_sources = list(new_files)
        accepted_frames_payload: list[dict] | None = None
        if output_mode == OUTPUT_MODE_ACCEPTED_RAW:
            lights = _session_light_fits(new_files)
            accepted_lights, _rejected, accepted_counts, grading_ok = _grade_accepted_lights(lights)
            accepted_frames_payload = _accepted_frames_payload(accepted_counts)
            if not grading_ok:
                reason = (
                    "missing_dependencies"
                    if not ensure_frame_eval_runtime_ready(allow_pip_install=False)
                    else "grading_error"
                )
                sentinel = _write_frame_evaluation_failed_sentinel(jobs_dir, run_id, reason)
                temp_outputs.append(sentinel)
                uploaded_files = upload_files_to_r2([sentinel], run_id, jobs_dir)
            elif not accepted_lights:
                sentinel = _write_zero_valid_frames_sentinel(
                    jobs_dir, run_id, rejected_count=len(lights)
                )
                temp_outputs.append(sentinel)
                uploaded_files = upload_files_to_r2([sentinel], run_id, jobs_dir)
            else:
                zip_sources = accepted_lights

        if not uploaded_files:
            zip_path = make_zip_for_session(zip_sources, run_id, jobs_dir, output_root)
            if zip_path:
                temp_outputs.append(zip_path)
                uploaded_files = upload_files_to_r2([zip_path], run_id, jobs_dir)

        if session_id and uploaded_files:
            report_uploaded_files(
                session_id,
                uploaded_files,
                accepted_frames_by_filter=accepted_frames_payload,
            )
    finally:
        for p in temp_outputs:
            try:
                p.unlink(missing_ok=True)
            except OSError:
                pass


def wait_for_nina_and_stream_previews(
    process: subprocess.Popen[bytes],
    session_id: Optional[str],
    output_mode: str,
    run_id: str,
    output_root: Path,
    jobs_dir: Path,
    baseline_snapshot: Dict[str, int],
    *,
    variable_star: bool = False,
) -> Optional[bytes]:
    """
    Block until NINA exits. Poll for Emergency STOP every ESTOP_POLL_SECONDS.
    Returns ESTOP sequence bytes when imaging must be interrupted; otherwise None.
    """
    log("NINA started; agent will pause URL polling until NINA exits.")
    rolling_snapshot = dict(baseline_snapshot)
    last_running_pulse_at = 0.0
    last_estop_poll_at = 0.0
    while True:
        code = process.poll()
        if code is not None:
            if PREVIEW_ENABLED and session_id and output_mode != OUTPUT_MODE_NONE and variable_star:
                changed = find_new_or_updated_files(rolling_snapshot, output_root)
                if changed:
                    maybe_push_live_preview(
                        session_id,
                        run_id,
                        changed,
                        jobs_dir,
                        variable_star=True,
                        force=True,
                    )
            log(f"NINA exited with code {code}. Resuming URL polling.")
            return None
        now_monotonic = time.monotonic()
        if now_monotonic - last_estop_poll_at >= ESTOP_POLL_SECONDS:
            estop_content = poll_emergency_stop_sequence()
            last_estop_poll_at = now_monotonic
            if estop_content is not None:
                log("Emergency STOP sequence received — killing NINA to run ESTOP.")
                kill_nina_process(process)
                return estop_content
        if now_monotonic - last_running_pulse_at >= RUNNING_PULSE_INTERVAL_SECONDS:
            report_agent_pulse(True)
            last_running_pulse_at = now_monotonic
        if PREVIEW_ENABLED and session_id and output_mode != OUTPUT_MODE_NONE:
            changed = find_new_or_updated_files(rolling_snapshot, output_root)
            if changed:
                maybe_push_live_preview(
                    session_id,
                    run_id,
                    changed,
                    jobs_dir,
                    variable_star=variable_star,
                )
                for path in changed:
                    try:
                        rolling_snapshot[str(path)] = path.stat().st_mtime_ns
                    except OSError:
                        pass
        time.sleep(RUNNING_CHECK_SECONDS)


def handle_sequence_launch(
    content: bytes,
    jobs_dir: Path,
    sequence_path: Path,
    output_root: Path,
    postprocess_queue: "queue.Queue[dict]",
) -> Optional[bytes]:
    """
    Write sequence JSON, launch NINA, wait for exit.
    Returns ESTOP bytes when interrupted; otherwise queues post-process and returns None.
    """
    sequence_path.write_bytes(content)
    write_last_fingerprint(jobs_dir, sequence_fingerprint(content))
    is_estop = is_estop_sequence_content(content)
    session_id, output_mode, session_filter, _sequence_template = extract_sequence_metadata(content)
    variable_star = is_variable_star_sequence(content)
    if variable_star and session_id:
        _preview_last_upload_monotonic.pop(session_id, None)
        log(
            f"Variable-star session: live preview uploads throttled to "
            f"{PREVIEW_VARIABLE_STAR_MIN_INTERVAL_SECONDS}s."
        )
    if session_id:
        run_id = sanitize_for_key(session_id)
        if is_estop:
            log(f"Emergency STOP sequence ({session_id}); skipping PDU and post-process.")
        else:
            log(f"Using session id for R2 folder: {run_id}")
    else:
        run_id = sanitize_for_key(sequence_fingerprint(content))
        if not is_estop:
            log("Session id not found in JSON, using fingerprint for R2 folder.")
    before_snapshot = snapshot_output_files(output_root)
    pdu_powered = False
    estop_content: Optional[bytes] = None
    try:
        if not is_estop:
            pdu_powered = power_on_observatory_equipment()
        nina_process = start_nina(sequence_path)
        report_agent_pulse(True)
        if is_estop:
            wait_for_nina_exit(nina_process)
        else:
            estop_content = wait_for_nina_and_stream_previews(
                nina_process,
                session_id=session_id,
                output_mode=output_mode,
                run_id=run_id,
                output_root=output_root,
                jobs_dir=jobs_dir,
                baseline_snapshot=before_snapshot,
                variable_star=variable_star,
            )
    finally:
        if pdu_powered:
            power_off_observatory_equipment()
    report_agent_pulse(False)
    if estop_content is not None:
        # ESTOP kills NINA mid-session; still upload frames captured before interrupt.
        if not is_estop:
            new_files = find_new_or_updated_files(before_snapshot, output_root)
            if new_files and output_mode != OUTPUT_MODE_NONE:
                postprocess_queue.put(
                    {
                        "session_id": session_id,
                        "run_id": run_id,
                        "output_mode": output_mode,
                        "session_filter": session_filter,
                        "new_files": new_files,
                        "jobs_dir": str(jobs_dir),
                        "output_root": str(output_root),
                    }
                )
                log(
                    f"Emergency STOP interrupted imaging; queued partial upload for {run_id} "
                    f"({len(new_files)} file(s)); pending jobs: {postprocess_queue.qsize()}."
                )
        return estop_content
    if is_estop:
        return None
    new_files = find_new_or_updated_files(before_snapshot, output_root)
    postprocess_queue.put(
        {
            "session_id": session_id,
            "run_id": run_id,
            "output_mode": output_mode,
            "session_filter": session_filter,
            "new_files": new_files,
            "jobs_dir": str(jobs_dir),
            "output_root": str(output_root),
        }
    )
    log(
        f"Queued post-processing for {run_id} ({output_mode}); pending jobs: {postprocess_queue.qsize()}."
    )
    return None


def run_loop() -> None:
    jobs_dir = Path(JOBS_DIR)
    jobs_dir.mkdir(parents=True, exist_ok=True)
    sequence_path = jobs_dir / LOCAL_SEQUENCE_FILENAME
    output_root = Path(NINA_OUTPUT_DIR)
    postprocess_queue: queue.Queue[dict] = queue.Queue()

    def postprocess_worker() -> None:
        while True:
            job = postprocess_queue.get()
            try:
                process_finished_session(job)
            except Exception as ex:
                log(f"Post-process worker error: {ex}")
                traceback.print_exc()
            finally:
                postprocess_queue.task_done()

    threading.Thread(target=postprocess_worker, name="postprocess-worker", daemon=True).start()
    if AGENT_EVENTS_SSE_ENABLED:
        threading.Thread(target=agent_events_reader_loop, name="agent-events-sse", daemon=True).start()

    log("Agent started.")
    _site = _agent_observatory_site()
    log(
        f"Adaptive poll: site={_site.id} tz={_site.timezone} "
        f"night={NIGHT_POLL_SECONDS}s day={DAY_POLL_SECONDS}s "
        f"(ESTOP while imaging stays {ESTOP_POLL_SECONDS}s)"
    )
    last_pulsed_nina_running: Optional[bool] = None

    while True:
        try:
            if SKIP_WHEN_NINA_RUNNING and is_nina_running():
                estop_content = poll_emergency_stop_sequence()
                if estop_content is not None:
                    log("Emergency STOP armed while NINA is running — killing NINA and launching ESTOP.")
                    kill_nina_process()
                    launch_content = estop_content
                    while launch_content is not None:
                        log(
                            "Launching Emergency STOP sequence."
                            if is_estop_sequence_content(launch_content)
                            else "Relaunching after Emergency STOP interrupt."
                        )
                        launch_content = handle_sequence_launch(
                            launch_content,
                            jobs_dir,
                            sequence_path,
                            output_root,
                            postprocess_queue,
                        )
                    sleep_between_polls()
                    continue
                if report_agent_pulse(True):
                    last_pulsed_nina_running = True
                log("NINA is already running. Skipping this poll.")
                sleep_between_polls()
                continue
            if last_pulsed_nina_running is not False and report_agent_pulse(False):
                last_pulsed_nina_running = False

            try:
                content = download_bytes(SEQUENCE_JSON_URL)
            except urllib.error.HTTPError as ex:
                code = ex.code
                if code == 404:
                    _close_urllib_response(ex)
                    log("No sequence available yet (HTTP 404).")
                    sleep_between_polls()
                    continue
                if code == 409:
                    body = _http_error_body(ex)
                    detail = f" — {body}" if body else ""
                    log(f"Sequence not ready yet (HTTP 409, server-side gate not met){detail}.")
                    sleep_between_polls()
                    continue
                body = _http_error_body(ex)
                raise RuntimeError(f"Sequence poll HTTP {code}: {body or ex.reason}") from None

            current_fingerprint = sequence_fingerprint(content)
            last_fingerprint = read_last_fingerprint(jobs_dir)
            if current_fingerprint == last_fingerprint:
                if is_nina_running():
                    sleep_between_polls()
                    continue
                if last_fingerprint and sequence_path.is_file():
                    log("Sequence unchanged since last download and NINA is not running; re-launching.")
                    content = sequence_path.read_bytes()
                    session_id, output_mode, session_filter, _sequence_template = extract_sequence_metadata(content)
                else:
                    sleep_between_polls()
                    continue
            else:
                log("New sequence job detected; building local NINA JSON and launching.")
                content = materialize_poll_payload(content)
                session_id, output_mode, session_filter, _sequence_template = extract_sequence_metadata(content)
                sequence_path.write_bytes(content)
                write_last_fingerprint(jobs_dir, current_fingerprint)
            launch_content: bytes = content
            while launch_content is not None:
                if is_estop_sequence_content(launch_content):
                    log("Launching Emergency STOP sequence.")
                launch_content = handle_sequence_launch(
                    launch_content,
                    jobs_dir,
                    sequence_path,
                    output_root,
                    postprocess_queue,
                )
                if launch_content is not None and not is_estop_sequence_content(launch_content):
                    log("Imaging interrupted for Emergency STOP; launching ESTOP sequence immediately.")

        except Exception as ex:
            log(f"Error: {ex}")
            traceback.print_exc()

        sleep_between_polls()


def main() -> None:
    validate_config()
    log("Bootstrapping Accepted Raw frame-evaluation dependencies (if needed)…")
    if ensure_frame_eval_runtime_ready():
        log("Accepted Raw frame evaluation is ready.")
    else:
        log(
            "Accepted Raw bootstrap did not complete; will retry on the next Accepted Raw session."
        )
    run_loop()


if __name__ == "__main__":
    main()
