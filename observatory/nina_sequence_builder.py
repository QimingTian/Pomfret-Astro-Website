#!/usr/bin/env python3
"""Build NINA sequence JSON from frozen templates + a signed Pomfret job envelope."""

from __future__ import annotations

import copy
import hashlib
import hmac
import json
import os
import re
import sys
from pathlib import Path
from typing import Any, Optional

TYPE_KEY = "$type"
ID_KEY = "$id"
REF_KEY = "$ref"

JOB_KIND = "pomfret-nina-job"
JOB_VERSION = 7

_TEMPLATES = Path(__file__).resolve().parent / "nina_templates"


def _load_template(name: str) -> dict[str, Any]:
    path = _TEMPLATES / name
    with path.open(encoding="utf-8") as f:
        data = json.load(f)
    if not isinstance(data, dict):
        raise ValueError(f"Template {name} is not an object")
    return data


def _as_record(value: Any) -> dict[str, Any]:
    if not isinstance(value, dict):
        raise ValueError("Expected object")
    return value


def _as_array(value: Any) -> list[Any]:
    if not isinstance(value, list):
        raise ValueError("Expected array")
    return value


def _has_type(node: Any, prefix: str) -> bool:
    if not isinstance(node, dict):
        return False
    t = node.get(TYPE_KEY)
    return isinstance(t, str) and t.startswith(prefix)


def _find_first_by_type(node: Any, prefix: str) -> Optional[dict[str, Any]]:
    if isinstance(node, list):
        for item in node:
            hit = _find_first_by_type(item, prefix)
            if hit is not None:
                return hit
        return None
    if not isinstance(node, dict):
        return None
    if _has_type(node, prefix):
        return node
    for child in node.values():
        hit = _find_first_by_type(child, prefix)
        if hit is not None:
            return hit
    return None


def _find_last_by_type(node: Any, prefix: str) -> Optional[dict[str, Any]]:
    if isinstance(node, list):
        for item in reversed(node):
            hit = _find_last_by_type(item, prefix)
            if hit is not None:
                return hit
        return None
    if not isinstance(node, dict):
        return None
    for child in reversed(list(node.values())):
        hit = _find_last_by_type(child, prefix)
        if hit is not None:
            return hit
    return node if _has_type(node, prefix) else None


def _find_target_container(node: Any) -> Optional[dict[str, Any]]:
    for prefix in (
        "NINA.Sequencer.Container.DeepSkyObjectContainer",
        "NINA.Plugin.ExoPlanets.Sequencer.Container.ExoPlanetObjectContainer",
        "NINA.Plugin.ExoPlanets.Sequencer.Container.VariableStarObjectContainer",
    ):
        hit = _find_first_by_type(node, prefix)
        if hit is not None:
            return hit
    return None


def _resolve_target(dso: dict[str, Any]) -> dict[str, Any]:
    base = _as_record(dso.get("Target"))
    if base.get("InputCoordinates") is not None:
        return base
    ref_id = base.get(REF_KEY)
    if not isinstance(ref_id, str):
        raise ValueError("Template: Target has no InputCoordinates and no $ref")
    for value in dso.values():
        if isinstance(value, dict) and value.get(ID_KEY) == ref_id and value.get("InputCoordinates") is not None:
            return value
    raise ValueError(f'Template: could not resolve Target $ref "{ref_id}"')


def _collect_numeric_ids(node: Any, out: list[int]) -> None:
    if isinstance(node, list):
        for item in node:
            _collect_numeric_ids(item, out)
        return
    if not isinstance(node, dict):
        return
    raw = node.get(ID_KEY)
    if isinstance(raw, str) and raw.isdigit():
        out.append(int(raw))
    for child in node.values():
        _collect_numeric_ids(child, out)


def _next_id(root: dict[str, Any], used: set[int]) -> str:
    if not used:
        all_ids: list[int] = []
        _collect_numeric_ids(root, all_ids)
        used.update(all_ids)
    nxt = (max(used) if used else 0) + 1
    used.add(nxt)
    return str(nxt)


def _add_dither_trigger(root: dict[str, Any], target: dict[str, Any], used: set[int]) -> None:
    """Attach NINA's exported dither-after-three-exposures trigger to the target."""
    triggers = _as_array(_as_record(target.get("Triggers")).get("$values"))
    if any(_has_type(t, "NINA.Sequencer.Trigger.Guider.DitherAfterExposures") for t in triggers):
        return
    target_id = target.get(ID_KEY)
    if not isinstance(target_id, str):
        raise ValueError("Template: target container has no $id")
    trigger_id = _next_id(root, used)
    runner_id = _next_id(root, used)
    triggers.append({
        ID_KEY: trigger_id,
        TYPE_KEY: "NINA.Sequencer.Trigger.Guider.DitherAfterExposures, NINA.Sequencer",
        "AfterExposures": 3,
        "Parent": {REF_KEY: target_id},
        "TriggerRunner": {
            ID_KEY: runner_id,
            TYPE_KEY: "NINA.Sequencer.Container.SequentialContainer, NINA.Sequencer",
            "Strategy": {
                TYPE_KEY: "NINA.Sequencer.Container.ExecutionStrategy.SequentialStrategy, NINA.Sequencer",
            },
            "Name": None,
            "Conditions": {
                ID_KEY: _next_id(root, used),
                TYPE_KEY: "System.Collections.ObjectModel.ObservableCollection`1[[NINA.Sequencer.Conditions.ISequenceCondition, NINA.Sequencer]], System.ObjectModel",
                "$values": [],
            },
            "IsExpanded": True,
            "Items": {
                ID_KEY: _next_id(root, used),
                TYPE_KEY: "System.Collections.ObjectModel.ObservableCollection`1[[NINA.Sequencer.SequenceItem.ISequenceItem, NINA.Sequencer]], System.ObjectModel",
                "$values": [{
                    ID_KEY: _next_id(root, used),
                    TYPE_KEY: "NINA.Sequencer.SequenceItem.Guider.Dither, NINA.Sequencer",
                    "Parent": {REF_KEY: runner_id},
                    "ErrorBehavior": 0,
                    "Attempts": 1,
                }],
            },
            "Triggers": {
                ID_KEY: _next_id(root, used),
                TYPE_KEY: "System.Collections.ObjectModel.ObservableCollection`1[[NINA.Sequencer.Trigger.ISequenceTrigger, NINA.Sequencer]], System.ObjectModel",
                "$values": [],
            },
            "Parent": None,
            "ErrorBehavior": 0,
            "Attempts": 1,
        },
    })


def _build_filter_info(root: dict[str, Any], used: set[int], filter_name: str) -> dict[str, Any]:
    return {
        ID_KEY: _next_id(root, used),
        TYPE_KEY: "NINA.Core.Model.Equipment.FilterInfo, NINA.Core",
        "_name": filter_name,
        "_focusOffset": 0,
        "_position": 0,
        "_autoFocusExposureTime": -1.0,
        "_autoFocusFilter": False,
        "FlatWizardFilterSettings": {
            ID_KEY: _next_id(root, used),
            TYPE_KEY: "NINA.Core.Model.Equipment.FlatWizardFilterSettings, NINA.Core",
            "FlatWizardMode": 0,
            "HistogramMeanTarget": 0.5,
        },
    }


def _remap_ids_in_clone(root: dict[str, Any], used: set[int], node: Any) -> Any:
    cloned = copy.deepcopy(node)
    id_map: dict[str, str] = {}

    def collect(value: Any) -> None:
        if isinstance(value, list):
            for item in value:
                collect(item)
            return
        if not isinstance(value, dict):
            return
        raw = value.get(ID_KEY)
        if isinstance(raw, str) and raw not in id_map:
            id_map[raw] = _next_id(root, used)
        for child in value.values():
            collect(child)

    def rewrite(value: Any) -> None:
        if isinstance(value, list):
            for item in value:
                rewrite(item)
            return
        if not isinstance(value, dict):
            return
        raw = value.get(ID_KEY)
        if isinstance(raw, str) and raw in id_map:
            value[ID_KEY] = id_map[raw]
        raw_ref = value.get(REF_KEY)
        if isinstance(raw_ref, str) and raw_ref in id_map:
            value[REF_KEY] = id_map[raw_ref]
        for child in value.values():
            rewrite(child)

    collect(cloned)
    rewrite(cloned)
    return cloned


def _index_by_type(values: list[Any], prefix: str) -> int:
    for i, item in enumerate(values):
        if _has_type(item, prefix):
            return i
    return -1


def _index_http_post_body(values: list[Any], post_body: str) -> int:
    for i, item in enumerate(values):
        if not isinstance(item, dict):
            continue
        if not _has_type(item, "DaleGhent.NINA.GroundStation.HTTP.HttpClient"):
            continue
        if item.get("HttpPostBody") == post_body:
            return i
    return -1


def _round_seconds(x: float) -> float:
    return round(x * 1e6) / 1e6


def ra_decimal_to_nina(ra_hours: float) -> dict[str, Any]:
    h = ra_hours % 24
    if h < 0:
        h += 24
    total = h * 3600
    hours = int(total // 3600)
    total -= hours * 3600
    minutes = int(total // 60)
    seconds = _round_seconds(total - minutes * 60)
    return {"RAHours": hours, "RAMinutes": minutes, "RASeconds": seconds}


def dec_decimal_to_nina(dec_deg: float) -> dict[str, Any]:
    negative = dec_deg < 0
    absv = abs(dec_deg)
    degrees = int(absv)
    absv = (absv - degrees) * 60
    minutes = int(absv)
    seconds = _round_seconds((absv - minutes) * 60)
    return {
        "NegativeDec": negative,
        "DecDegrees": degrees,
        "DecMinutes": minutes,
        "DecSeconds": seconds,
    }


def _assert_json_refs_clean(node: Any, path: str = "$") -> None:
    if isinstance(node, list):
        for i, item in enumerate(node):
            _assert_json_refs_clean(item, f"{path}[{i}]")
        return
    if not isinstance(node, dict):
        return
    if REF_KEY in node and any(k != REF_KEY for k in node):
        raise ValueError(f"NINA $ref object has extra keys at {path}: {sorted(node)}")
    for key, child in node.items():
        _assert_json_refs_clean(child, f"{path}.{key}")


def _apply_nina_coords(coords: dict[str, Any], ra_hours: float, dec_deg: float) -> None:
    if REF_KEY in coords:
        raise ValueError("Refusing to write coordinates onto a $ref object")
    coords.update(ra_decimal_to_nina(ra_hours))
    coords.update(dec_decimal_to_nina(dec_deg))


def _apply_exo_coords(coords: dict[str, Any], ra_hours: float, dec_deg: float) -> None:
    if REF_KEY in coords:
        raise ValueError("Refusing to write ExoPlanet coordinates onto a $ref object")
    ra = ra_decimal_to_nina(ra_hours)
    dec = dec_decimal_to_nina(dec_deg)
    ra_h = ra["RAHours"] + ra["RAMinutes"] / 60 + ra["RASeconds"] / 3600
    dec_abs = dec["DecDegrees"] + dec["DecMinutes"] / 60 + dec["DecSeconds"] / 3600
    dec_signed = -dec_abs if dec["NegativeDec"] else dec_abs
    sign = "-" if dec["NegativeDec"] else "+"
    pad2 = lambda n: str(int(abs(n))).zfill(2)
    ra_sec = f"{ra['RASeconds']:.3f}".rjust(6, "0")
    dec_sec = f"{dec['DecSeconds']:.2f}".rjust(5, "0")
    coords["RA"] = ra_h
    coords["RADegrees"] = ra_h * 15
    coords["Dec"] = dec_signed
    coords["RAString"] = f"{pad2(ra['RAHours'])}:{pad2(ra['RAMinutes'])}:{ra_sec}"
    coords["DecString"] = f"{sign}{pad2(dec['DecDegrees'])}° {pad2(dec['DecMinutes'])}' {dec_sec}\""


def _apply_variable_star_window(dso: dict[str, Any], window: dict[str, Any]) -> None:
    end = window.get("end") or {}
    cond = _find_last_by_type(dso, "NINA.Sequencer.Conditions.TimeCondition")
    if cond is None:
        cond = _find_last_by_type(dso, "NINA.Plugin.ExoPlanets.Sequencer.Conditions.TransitCondition")
    if cond is not None:
        cond["Hours"] = end.get("hours", 0)
        cond["Minutes"] = end.get("minutes", 0)
        cond["Seconds"] = end.get("seconds", 0)
        cond["MinutesOffset"] = 0


def _apply_variable_star_target_adu(dso: dict[str, Any], target_adu: Any) -> None:
    try:
        adu = float(target_adu)
    except (TypeError, ValueError):
        return
    if not (adu > 0):
        return
    calc = _find_first_by_type(dso, "NINA.Plugin.ExoPlanets.Sequencer.Utility.CalculateExposureTime")
    if calc is not None:
        calc["TargetADU"] = adu


_VARIABLE_STAR_FRAME_INTERVAL_MINUTES = frozenset(range(2, 11))
_VARIABLE_STAR_FRAME_INTERVAL_DEFAULT_MINUTES = 5


def _resolve_variable_star_frame_interval_minutes(raw: Any) -> int:
    try:
        minutes = int(round(float(raw)))
    except (TypeError, ValueError):
        return _VARIABLE_STAR_FRAME_INTERVAL_DEFAULT_MINUTES
    if minutes in _VARIABLE_STAR_FRAME_INTERVAL_MINUTES:
        return minutes
    return _VARIABLE_STAR_FRAME_INTERVAL_DEFAULT_MINUTES


def _apply_wait_for_time_span_seconds(dso: dict[str, Any], seconds: float) -> None:
    wait = _find_first_by_type(dso, "NINA.Sequencer.SequenceItem.Utility.WaitForTimeSpan")
    if wait is None:
        raise ValueError("Template: WaitForTimeSpan not found")
    wait["Time"] = float(seconds)


def _apply_variable_star_frame_interval(dso: dict[str, Any], interval_minutes: Any) -> None:
    minutes = _resolve_variable_star_frame_interval_minutes(interval_minutes)
    _apply_wait_for_time_span_seconds(dso, float(minutes) * 60.0)


_EXOPLANET_FRAME_INTERVAL_SECONDS = frozenset({10, 30, 60, 120, 180})
_EXOPLANET_FRAME_INTERVAL_DEFAULT_SECONDS = 30


def _resolve_exoplanet_frame_interval_seconds(raw: Any) -> int:
    try:
        seconds = int(round(float(raw)))
    except (TypeError, ValueError):
        return _EXOPLANET_FRAME_INTERVAL_DEFAULT_SECONDS
    if seconds in _EXOPLANET_FRAME_INTERVAL_SECONDS:
        return seconds
    return _EXOPLANET_FRAME_INTERVAL_DEFAULT_SECONDS


def _apply_exoplanet_frame_interval(dso: dict[str, Any], interval_seconds: Any) -> None:
    _apply_wait_for_time_span_seconds(dso, float(_resolve_exoplanet_frame_interval_seconds(interval_seconds)))


def _is_cool_camera(node: Any) -> bool:
    if not isinstance(node, dict):
        return False
    t = node.get(TYPE_KEY)
    return isinstance(t, str) and "CoolCamera" in t


def _apply_cooling(node: Any, temp_c: float) -> None:
    if isinstance(node, list):
        for item in node:
            _apply_cooling(item, temp_c)
        return
    if not isinstance(node, dict):
        return
    if _is_cool_camera(node) and "Temperature" in node:
        node["Temperature"] = float(temp_c)
    for child in node.values():
        _apply_cooling(child, temp_c)


_COOLING_PROGRESS_TEXTS = frozenset({"Cooling Camera", "Camera Cooled"})


def _session_progress_http_text(node: Any) -> Optional[str]:
    if not isinstance(node, dict):
        return None
    t = node.get(TYPE_KEY)
    if not isinstance(t, str) or "HTTP.HttpClient" not in t:
        return None
    uri = node.get("HttpUri")
    if not isinstance(uri, str) or "/api/imaging/session-progress" not in uri:
        return None
    raw = node.get("HttpPostBody")
    if not isinstance(raw, str):
        return None
    trimmed = raw.replace("\r\n", "\n").strip()
    if not trimmed:
        return None
    try:
        parsed = json.loads(trimmed)
    except json.JSONDecodeError:
        return trimmed
    if isinstance(parsed, dict) and isinstance(parsed.get("text"), str):
        return parsed["text"].replace("\r\n", "\n").strip()
    return trimmed


def _is_cooling_related_step(node: Any) -> bool:
    if _is_cool_camera(node):
        return True
    text = _session_progress_http_text(node)
    return text in _COOLING_PROGRESS_TEXTS


def _remove_cool_camera(node: Any) -> None:
    """Strip CoolCamera + Cooling Camera / Camera Cooled progress posts for No Cooling."""
    if isinstance(node, list):
        keep = [item for item in node if not _is_cooling_related_step(item)]
        node[:] = keep
        for item in node:
            _remove_cool_camera(item)
        return
    if not isinstance(node, dict):
        return
    items = node.get("Items")
    if isinstance(items, dict):
        values = items.get("$values")
        if isinstance(values, list):
            items["$values"] = [item for item in values if not _is_cooling_related_step(item)]
            for item in items["$values"]:
                _remove_cool_camera(item)
    for key, child in list(node.items()):
        if key == "Items":
            continue
        _remove_cool_camera(child)


def _with_site_query(url: str, site_id: str) -> str:
    """Append or replace ?site= on an HttpUri."""
    sid = (site_id or "pomfret").strip().lower() or "pomfret"
    if re.search(r"[?&]site=", url):
        return re.sub(r"([?&])site=[^&]*", rf"\1site={sid}", url, count=1)
    join = "&" if "?" in url else "?"
    return f"{url}{join}site={sid}"


def _apply_session_progress_site(node: Any, site_id: str) -> None:
    if isinstance(node, list):
        for item in node:
            _apply_session_progress_site(item, site_id)
        return
    if not isinstance(node, dict):
        return
    t = node.get(TYPE_KEY)
    if isinstance(t, str) and "HTTP.HttpClient" in t:
        uri = node.get("HttpUri")
        if isinstance(uri, str) and "/api/imaging/session-progress" in uri:
            node["HttpUri"] = _with_site_query(uri, site_id)
    for child in node.values():
        _apply_session_progress_site(child, site_id)


def _apply_session_progress_queue_id(node: Any, queue_id: str) -> None:
    if isinstance(node, list):
        for item in node:
            _apply_session_progress_queue_id(item, queue_id)
        return
    if not isinstance(node, dict):
        return
    t = node.get(TYPE_KEY)
    if isinstance(t, str) and "GroundStation.HTTP.HttpClient" in t:
        uri = node.get("HttpUri")
        if isinstance(uri, str) and "/api/imaging/session-progress" in uri:
            raw = node.get("HttpPostBody")
            text = (raw.replace("\r\n", "\n").strip() if isinstance(raw, str) else "")
            node["HttpPostContentType"] = "application/json"
            node["HttpPostBody"] = json.dumps({"queueId": queue_id, "text": text}, separators=(",", ":"))
    for child in node.values():
        _apply_session_progress_queue_id(child, queue_id)


def _apply_http_auth(node: Any, username: str, password: str) -> None:
    if isinstance(node, list):
        for item in node:
            _apply_http_auth(item, username, password)
        return
    if not isinstance(node, dict):
        return
    for user_key in ("HttpAuthUsername", "HttpAuthUsername"):
        if user_key in node:
            node[user_key] = username
    for pass_key in ("HttpAuthPassword", "HttpAuthPassword"):
        if pass_key in node:
            node[pass_key] = password
    for child in node.values():
        _apply_http_auth(child, username, password)


def _patch_discord_text(node: Any, text: str) -> None:
    if isinstance(node, list):
        for item in node:
            _patch_discord_text(item, text)
        return
    if not isinstance(node, dict):
        return
    t = node.get(TYPE_KEY)
    if isinstance(t, str) and "DiscordMessageInstruction" in t:
        node["Text"] = text
    for child in node.values():
        _patch_discord_text(child, text)


def _walk_http_clients(node: Any, fn) -> None:
    if isinstance(node, list):
        for item in node:
            _walk_http_clients(item, fn)
        return
    if not isinstance(node, dict):
        return
    t = node.get(TYPE_KEY)
    if isinstance(t, str) and "HTTP.HttpClient" in t:
        fn(node)
    for child in node.values():
        _walk_http_clients(child, fn)


def build_run_sequence(params: dict[str, Any]) -> dict[str, Any]:
    plans = params.get("filterPlans")
    if not isinstance(plans, list) or not plans:
        plans = [
            {
                "filterName": params["filterName"],
                "exposureSeconds": params["exposureSeconds"],
                "exposureCount": params["exposureCount"],
            }
        ]
    raw_kind = params.get("templateKind")
    if raw_kind == "variable_star":
        kind = "variable_star"
    elif raw_kind == "exoplanet":
        kind = "exoplanet"
    elif raw_kind == "asteroid_occultation":
        raise ValueError("Asteroid occultation sessions are unavailable.")
    else:
        kind = "dso"
    vs_like = kind in ("variable_star", "exoplanet")
    if kind == "exoplanet":
        root = _load_template("Exoplanet Sequence.json")
    elif kind == "variable_star":
        root = _load_template("Variable Star Sequence.json")
    elif len(plans) > 1:
        root = _load_template("Classic DSO Imaging Sequence Multi Filter.json")
    else:
        root = _load_template("Classic DSO Imaging Sequence.json")
    used: set[int] = set()
    target_area = _find_first_by_type(root, "NINA.Sequencer.Container.TargetAreaContainer")
    if target_area is None:
        raise ValueError("Template: TargetAreaContainer not found")
    dso = _find_target_container(target_area)
    if dso is None:
        raise ValueError("Template: target instruction container not found")
    target = _resolve_target(dso)
    name = params.get("targetName")
    if isinstance(name, str) and name.strip():
        target["TargetName"] = name.strip()
    input_coords = _as_record(target.get("InputCoordinates"))
    if not _has_type(input_coords, "NINA.Astrometry.InputCoordinates"):
        raise ValueError("Template: target InputCoordinates not found")
    ra = float(params["raHoursDecimal"])
    dec = float(params["decDegDecimal"])
    _apply_nina_coords(input_coords, ra, dec)
    center = _find_first_by_type(dso, "NINA.Sequencer.SequenceItem.Platesolving.Center")
    if center is not None:
        center_coords = _as_record(center.get("Coordinates"))
        if not _has_type(center_coords, "NINA.Astrometry.InputCoordinates"):
            raise ValueError("Template: Center coordinates not found")
        _apply_nina_coords(center_coords, ra, dec)
    exo = dso.get("ExoPlanetDSO")
    if isinstance(exo, dict):
        exo_coords = exo.get("Coordinates")
        if isinstance(exo_coords, dict) and REF_KEY not in exo_coords:
            _apply_exo_coords(exo_coords, ra, dec)

    dso_items = _as_record(dso.get("Items"))
    values = _as_array(dso_items.get("$values"))

    if vs_like:
        window = params.get("variableStarWindow")
        if isinstance(window, dict):
            _apply_variable_star_window(dso, window)
        if "variableStarTargetAdu" in params:
            _apply_variable_star_target_adu(dso, params.get("variableStarTargetAdu"))
        if kind == "exoplanet":
            _apply_exoplanet_frame_interval(dso, params.get("frameIntervalSeconds"))
        else:
            _apply_variable_star_frame_interval(dso, params.get("variableStarFrameIntervalMinutes"))
        switch = _find_first_by_type(values, "NINA.Sequencer.SequenceItem.FilterWheel.SwitchFilter")
        if switch is None:
            raise ValueError("Template: SwitchFilter not found")
        filter_info = switch.get("Filter")
        if not isinstance(filter_info, dict) or str(filter_info.get("_name") or "") != "G":
            raise ValueError("Template: variable star SwitchFilter must stay G")
    elif len(plans) == 1:
        switch_i = _index_by_type(values, "NINA.Sequencer.SequenceItem.FilterWheel.SwitchFilter")
        take_i = _index_by_type(values, "NINA.Sequencer.SequenceItem.Imaging.TakeManyExposures")
        if switch_i < 0 or take_i < 0:
            raise ValueError("Template: SwitchFilter or TakeManyExposures not found")
        _as_record(values[switch_i])["Filter"] = _build_filter_info(root, used, plans[0]["filterName"])
        take_many = _as_record(values[take_i])
        cond_values = _as_array(_as_record(take_many.get("Conditions")).get("$values"))
        loop = next((v for v in cond_values if _has_type(v, "NINA.Sequencer.Conditions.LoopCondition")), None)
        if not isinstance(loop, dict):
            raise ValueError("Template: LoopCondition not found")
        loop["Iterations"] = plans[0]["exposureCount"]
        loop["CompletedIterations"] = 0
        take_exp = _find_first_by_type(take_many, "NINA.Sequencer.SequenceItem.Imaging.TakeExposure")
        if take_exp is None:
            raise ValueError("Template: TakeExposure not found")
        take_exp["ExposureTime"] = float(plans[0]["exposureSeconds"])
    else:
        centered = _index_http_post_body(values, "Target Centered")
        first_switch = _index_by_type(values, "NINA.Sequencer.SequenceItem.FilterWheel.SwitchFilter")
        first_take = _index_by_type(values, "NINA.Sequencer.SequenceItem.Imaging.TakeManyExposures")
        stop_g = _index_by_type(values, "NINA.Sequencer.SequenceItem.Guider.StopGuiding")
        if min(centered, first_switch, first_take, stop_g) < 0:
            raise ValueError("Template: multi-filter anchors missing")
        second_rel = _index_by_type(values[stop_g + 1 :], "NINA.Sequencer.SequenceItem.Imaging.TakeManyExposures")
        if second_rel < 0:
            raise ValueError("Template: second TakeManyExposures not found")
        second_abs = stop_g + 1 + second_rel
        prefix = values[: centered + 1]
        first_block = values[first_switch : first_take + 1]
        repeat_block = values[stop_g : second_abs + 1]
        suffix = values[second_abs + 1 :]
        rebuilt: list[Any] = list(prefix)
        for i, plan in enumerate(plans):
            segment = copy.deepcopy(first_block if i == 0 else repeat_block)
            # Later template blocks refer to the first exposure's binning $id.
            # Preserve the first block's IDs; remap only additional copies.
            if i > 0:
                segment = _remap_ids_in_clone(root, used, segment)
            seg_switch = next((v for v in segment if _has_type(v, "NINA.Sequencer.SequenceItem.FilterWheel.SwitchFilter")), None)
            seg_take = next((v for v in segment if _has_type(v, "NINA.Sequencer.SequenceItem.Imaging.TakeManyExposures")), None)
            if not isinstance(seg_switch, dict) or not isinstance(seg_take, dict):
                raise ValueError("Template: cloned segment missing filter/exposure")
            seg_switch["Filter"] = _build_filter_info(root, used, plan["filterName"])
            cond_values = _as_array(_as_record(seg_take.get("Conditions")).get("$values"))
            loop = next((v for v in cond_values if _has_type(v, "NINA.Sequencer.Conditions.LoopCondition")), None)
            if not isinstance(loop, dict):
                raise ValueError("Template: LoopCondition not found")
            loop["Iterations"] = plan["exposureCount"]
            loop["CompletedIterations"] = 0
            take_exp = _find_first_by_type(seg_take, "NINA.Sequencer.SequenceItem.Imaging.TakeExposure")
            if take_exp is None:
                raise ValueError("Template: TakeExposure not found")
            take_exp["ExposureTime"] = float(plan["exposureSeconds"])
            rebuilt.extend(segment)
        rebuilt.extend(suffix)
        dso_items["$values"] = rebuilt

    if vs_like:
        smart_exposure = _find_first_by_type(dso, "NINA.Sequencer.SequenceItem.Imaging.SmartExposure")
        if smart_exposure is None:
            raise ValueError("Template: variable star SmartExposure not found")
        triggers = _as_array(_as_record(smart_exposure.get("Triggers")).get("$values"))
        existing = next((t for t in triggers if _has_type(t, "NINA.Sequencer.Trigger.Guider.DitherAfterExposures")), None)
        if existing is None:
            raise ValueError("Template: variable star dither trigger not found")
        triggers.remove(existing)
    elif kind == "dso" and params.get("ditherEnabled") is True:
        _add_dither_trigger(root, dso, used)

    queue_id = str(params.get("pomfretQueueId") or "").strip()
    site_id = str(params.get("siteId") or os.environ.get("OBSERVATORY_SITE_ID") or "pomfret").strip().lower() or "pomfret"
    if queue_id:
        root["PomfretAstro"] = {
            "QueueId": queue_id,
            "SiteId": site_id,
            "OutputMode": params.get("outputMode") or "raw_zip",
            "SequenceTemplate": kind,
            "FilterName": "G" if vs_like else plans[0]["filterName"],
            "FilterPlans": plans,
            "SessionProgressHint": 'POST JSON to /api/imaging/session-progress?site=<SiteId> with { "queueId": "<QueueId>", ... }',
        }
        _apply_session_progress_queue_id(root, queue_id)
    _apply_session_progress_site(root, site_id)
    if "cameraCoolingTempC" in params:
        cooling = params.get("cameraCoolingTempC")
        if cooling is None:
            _remove_cool_camera(root)
        else:
            _apply_cooling(root, float(cooling))
    _assert_json_refs_clean(root)
    return root


def build_estop_sequence(queue_id: str, discord_text: str, site_id: Optional[str] = None) -> dict[str, Any]:
    sid = (site_id or os.environ.get("OBSERVATORY_SITE_ID") or "pomfret").strip().lower() or "pomfret"
    root = _load_template("EStop.json")
    root["Name"] = "Emergency Stop"
    root["PomfretAstro"] = {
        "QueueId": queue_id,
        "SiteId": sid,
        "SessionType": "estop",
        "OutputMode": "none",
        "SessionProgressHint": "POST to /api/imaging/session-progress?site=<SiteId> with queueId when dome is closed to clear ESTOP.",
    }
    body = json.dumps(
        {"text": "Dome Closed", "queueId": queue_id, "PomfretAstro": {"QueueId": queue_id, "SessionType": "estop"}},
        separators=(",", ":"),
    )

    def patch(client: dict[str, Any]) -> None:
        client["HttpPostBody"] = body
        client["HttpPostContentType"] = "application/json"

    _walk_http_clients(root, patch)
    _apply_session_progress_site(root, sid)
    _patch_discord_text(root, discord_text)
    return root


def build_end_night_sequence(queue_id: str, trigger: str, discord_text: str) -> dict[str, Any]:
    root = _load_template("End Night Session.json")
    root["PomfretAstro"] = {
        "QueueId": queue_id,
        "SessionType": "end_night",
        "EndNightTrigger": trigger,
        "SessionProgressHint": 'POST JSON to /api/imaging/session-progress with { "queueId": "<QueueId>", ... }',
    }
    _patch_discord_text(root, discord_text)
    return root


def stable_stringify(value: Any) -> str:
    if value is None:
        return "null"
    if isinstance(value, bool):
        return "true" if value else "false"
    if isinstance(value, (int, float)) and not isinstance(value, bool):
        if isinstance(value, float) and not (value == value and abs(value) != float("inf")):
            raise ValueError("non-finite number")
        return json.dumps(value)
    if isinstance(value, str):
        return json.dumps(value, ensure_ascii=False)
    if isinstance(value, list):
        return "[" + ",".join(stable_stringify(v) for v in value) + "]"
    if isinstance(value, dict):
        keys = sorted(value.keys())
        inner = ",".join(json.dumps(k, ensure_ascii=False) + ":" + stable_stringify(value[k]) for k in keys)
        return "{" + inner + "}"
    raise ValueError(f"cannot stringify {type(value)}")


def parse_job_envelope(payload: Any) -> Optional[dict[str, Any]]:
    if not isinstance(payload, dict):
        return None
    job = payload.get("PomfretAstroJob")
    if not isinstance(job, dict):
        return None
    if job.get("kind") != JOB_KIND:
        return None
    return job


def verify_job_signature(job: dict[str, Any], secret: str) -> bool:
    if not secret:
        return True
    sig = job.get("signature")
    unsigned = {k: v for k, v in job.items() if k != "signature"}
    expected = hmac.new(secret.encode("utf-8"), stable_stringify(unsigned).encode("utf-8"), hashlib.sha256).hexdigest()
    return isinstance(sig, str) and hmac.compare_digest(sig, expected)


def materialize_job(job: dict[str, Any]) -> dict[str, Any]:
    command = job.get("command")
    queue_id = str(job.get("queueId") or "")
    site_id = str(job.get("siteId") or os.environ.get("OBSERVATORY_SITE_ID") or "pomfret").strip().lower() or "pomfret"
    if command == "run":
        params = job.get("params")
        if not isinstance(params, dict):
            raise ValueError("run job missing params")
        merged = dict(params)
        merged.setdefault("siteId", site_id)
        root = build_run_sequence(merged)
    elif command == "estop":
        estop = job.get("estop") if isinstance(job.get("estop"), dict) else {}
        root = build_estop_sequence(queue_id, str(estop.get("discordText") or "ESTOPPED"), site_id=site_id)
    elif command == "end_night":
        end = job.get("endNight") if isinstance(job.get("endNight"), dict) else {}
        root = build_end_night_sequence(
            queue_id,
            str(end.get("trigger") or "after_sessions"),
            str(end.get("discordText") or "Tonight's Session Completed."),
        )
    else:
        raise ValueError(f"unknown job command: {command}")
    auth = job.get("httpAuth")
    if isinstance(auth, dict) and auth.get("password"):
        _apply_http_auth(root, str(auth.get("username") or "pomfretastro"), str(auth["password"]))
    return root


def materialize_poll_payload(content: bytes, secret: Optional[str] = None) -> bytes:
    try:
        payload = json.loads(content.decode("utf-8"))
    except Exception:
        return content
    job = parse_job_envelope(payload)
    if job is None:
        return content
    sec = secret if secret is not None else os.environ.get("IMAGING_QUEUE_SECRET", "").strip()
    if sec and not verify_job_signature(job, sec):
        raise ValueError("Nina job signature mismatch")
    sequence = materialize_job(job)
    return json.dumps(sequence, indent=2, ensure_ascii=False).encode("utf-8")


def is_estop_job_or_sequence(content: bytes) -> bool:
    try:
        payload = json.loads(content.decode("utf-8"))
    except Exception:
        return False
    if not isinstance(payload, dict):
        return False
    job = parse_job_envelope(payload)
    if job is not None:
        return job.get("command") == "estop"
    pomfret = payload.get("PomfretAstro")
    return isinstance(pomfret, dict) and pomfret.get("SessionType") == "estop"


def job_fingerprint(content: bytes) -> Optional[str]:
    try:
        payload = json.loads(content.decode("utf-8"))
    except Exception:
        return None
    job = parse_job_envelope(payload)
    if job is None:
        return None
    return f"job:{job.get('command')}:{job.get('queueId')}"


if __name__ == "__main__":
    payload = json.load(sys.stdin)
    job = parse_job_envelope(payload) or payload
    print(json.dumps(materialize_job(job), indent=2, ensure_ascii=False))
