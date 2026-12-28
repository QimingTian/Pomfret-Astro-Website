from __future__ import annotations

import re
from dataclasses import dataclass
from pathlib import Path

from pan_frame_eval.metrics import FrameMetrics, analyze_light_frame


@dataclass(frozen=True)
class SessionGraderConfig:
    """End-of-night batch grading."""

    # Sessions with this many frames or fewer in a filter+exposure group use short_night rules.
    short_night_max_frames: int = 14

    min_stars_absolute: int = 20

    # --- Long night (robust session median / MAD) ---
    hfr_reject_ratio: float = 1.8
    hfr_suspect_ratio: float = 1.3
    stars_reject_vs_median: float = 0.55
    background_reject_ratio: float = 1.35
    background_mad_sigma: float = 3.0
    eccentricity_reject_absolute: float = 0.70
    eccentricity_above_median: float = 0.15
    robust_sigma_reject: float = 3.0
    # NightSift marks groups under 8 as "few"; we require 15+ before MAD σ rules apply.
    min_group_for_mad_rules: int = 15

    # --- Short night (ratio + absolute; no eccentricity MAD) ---
    short_eccentricity_reject: float = 0.55
    short_hfr_reject_ratio: float = 1.12
    short_hfr_with_eccentricity_min: float = 0.48
    short_stars_reject_vs_median: float = 0.50
    short_background_reject_ratio: float = 1.35
    # Detect a low-background "good" cluster vs a brighter tail (clouds); not time-ordered.
    short_bg_gap_ratio: float = 0.20
    short_bg_gap_absolute_adu: float = 55.0
    short_ref_min_low_cluster: int = 2


@dataclass(frozen=True)
class SessionFrameRow:
    path: Path
    metrics: FrameMetrics
    filter_name: str
    exposure_seconds: float


@dataclass(frozen=True)
class SessionFrameVerdict:
    path: Path
    rejected: bool
    suspect: bool
    reasons: list[str]
    metrics: FrameMetrics
    mode: str = "long"


_FILENAME_RE = re.compile(
    r"_([A-Za-z0-9]+)_([+-]?\d+\.\d+)_(\d+(?:\.\d+)?)s_",
)


def _parse_filter_exposure(path: Path) -> tuple[str, float]:
    m = _FILENAME_RE.search(path.name)
    if m:
        return m.group(1), float(m.group(3))
    return "UNKNOWN", 0.0


def _robust_median(values: list[float]) -> float:
    if not values:
        return 0.0
    s = sorted(values)
    n = len(s)
    mid = n // 2
    if n % 2:
        return s[mid]
    return 0.5 * (s[mid - 1] + s[mid])


@dataclass(frozen=True)
class _ShortReference:
    """Indices into `group` that define the good-sky reference."""

    indices: frozenset[int]
    split_background: bool
    ref_bg: float
    ref_hfr: float
    ref_stars: float


def _short_reference_pool(group: list[SessionFrameRow], cfg: SessionGraderConfig) -> _ShortReference:
    """
    Find a good reference set without assuming capture order.

    If background is bimodal (large gap when sorted by ADU), the lower cluster is the reference.
    Otherwise every frame contributes to the reference medians.
    """
    n = len(group)
    all_idx = frozenset(range(n))
    bg_values = [(i, row.metrics.background_median) for i, row in enumerate(group)]
    sorted_bg = sorted(bg_values, key=lambda t: t[1])

    split_at: int | None = None
    if n >= 3:
        best_gap = 0.0
        best_j = -1
        for j in range(n - 1):
            gap = sorted_bg[j + 1][1] - sorted_bg[j][1]
            if gap > best_gap:
                best_gap = gap
                best_j = j
        low_count = best_j + 1
        high_count = n - low_count
        low_med = _robust_median([sorted_bg[k][1] for k in range(low_count)])
        gap_ok = best_gap >= cfg.short_bg_gap_absolute_adu or (
            low_med > 0 and best_gap / low_med >= cfg.short_bg_gap_ratio
        )
        if gap_ok and low_count >= cfg.short_ref_min_low_cluster and high_count >= 1:
            split_at = low_count

    if split_at is not None:
        ref = frozenset(sorted_bg[k][0] for k in range(split_at))
    else:
        ref = all_idx

    def _med_for(field: str, idx: frozenset[int]) -> float:
        vals: list[float] = []
        for i in idx:
            m = group[i].metrics
            if field == "hfr" and m.median_hfr > 0:
                vals.append(m.median_hfr)
            elif field == "stars":
                vals.append(float(m.star_count))
            elif field == "bg":
                vals.append(m.background_median)
        return _robust_median(vals)

    return _ShortReference(
        indices=ref,
        split_background=split_at is not None,
        ref_bg=_med_for("bg", ref),
        ref_hfr=_med_for("hfr", ref),
        ref_stars=_med_for("stars", ref),
    )


def _mad_sigma(values: list[float]) -> tuple[float, float]:
    med = _robust_median(values)
    if not values:
        return med, 0.0
    dev = [abs(v - med) for v in values]
    mad = _robust_median(dev)
    sigma = 1.4826 * mad if mad > 1e-9 else 0.0
    return med, sigma


def _collect_rows(folder: Path) -> list[SessionFrameRow]:
    files = sorted(
        p
        for p in folder.iterdir()
        if p.is_file() and p.suffix.lower() in {".fit", ".fits"} and not p.name.startswith("._")
    )
    rows: list[SessionFrameRow] = []
    for path in files:
        flt, exp = _parse_filter_exposure(path)
        metrics = analyze_light_frame(path)
        rows.append(SessionFrameRow(path=path, metrics=metrics, filter_name=flt, exposure_seconds=exp))
    return rows


def _group_key(row: SessionFrameRow) -> tuple[str, float]:
    return (row.filter_name, row.exposure_seconds)


def accepted_counts_by_filter(paths: list[Path]) -> dict[str, int]:
    """Count non-rejected lights per filter token parsed from filenames."""
    verdicts = grade_light_paths(paths)
    counts: dict[str, int] = {}
    for v in verdicts:
        if v.rejected:
            continue
        flt, _ = _parse_filter_exposure(v.path)
        counts[flt] = counts.get(flt, 0) + 1
    return counts


def grade_light_paths(
    paths: list[Path],
    config: SessionGraderConfig | None = None,
) -> list[SessionFrameVerdict]:
    """Grade only the given light paths (e.g. one session's new FITS), not an entire folder."""
    cfg = config or SessionGraderConfig()
    rows: list[SessionFrameRow] = []
    for path in paths:
        if not path.is_file():
            continue
        if path.suffix.lower() not in {".fit", ".fits"} or path.name.startswith("._"):
            continue
        flt, exp = _parse_filter_exposure(path)
        metrics = analyze_light_frame(path)
        rows.append(SessionFrameRow(path=path, metrics=metrics, filter_name=flt, exposure_seconds=exp))
    return _grade_rows(rows, cfg)


def _grade_rows(rows: list[SessionFrameRow], cfg: SessionGraderConfig) -> list[SessionFrameVerdict]:
    by_group: dict[tuple[str, float], list[SessionFrameRow]] = {}
    for row in rows:
        by_group.setdefault(_group_key(row), []).append(row)

    verdicts: list[SessionFrameVerdict] = []
    for _key, group in by_group.items():
        if len(group) <= cfg.short_night_max_frames:
            verdicts.extend(_grade_group_short(group, cfg))
        else:
            verdicts.extend(_grade_group_long(group, cfg))
    verdicts.sort(key=lambda v: v.path.name)
    return verdicts


def grade_session_folder(
    folder: Path | str,
    config: SessionGraderConfig | None = None,
) -> list[SessionFrameVerdict]:
    cfg = config or SessionGraderConfig()
    rows = _collect_rows(Path(folder))
    return _grade_rows(rows, cfg)


def _grade_group_short(group: list[SessionFrameRow], cfg: SessionGraderConfig) -> list[SessionFrameVerdict]:
    ref = _short_reference_pool(group, cfg)
    index_of = {id(row): i for i, row in enumerate(group)}

    out: list[SessionFrameVerdict] = []
    for row in group:
        m = row.metrics
        idx = index_of[id(row)]
        in_ref = idx in ref.indices
        reasons: list[str] = []

        if m.star_count < cfg.min_stars_absolute:
            reasons.append(f"star_count {m.star_count} < {cfg.min_stars_absolute}")

        if m.median_eccentricity >= cfg.short_eccentricity_reject:
            reasons.append(f"eccentricity {m.median_eccentricity:.3f} >= {cfg.short_eccentricity_reject}")

        if ref.ref_hfr > 0 and m.median_hfr > 0:
            ratio = m.median_hfr / ref.ref_hfr
            if ratio >= cfg.short_hfr_reject_ratio and m.median_eccentricity >= cfg.short_hfr_with_eccentricity_min:
                reasons.append(
                    f"HFR/ref {ratio:.2f} >= {cfg.short_hfr_reject_ratio} "
                    f"with eccentricity {m.median_eccentricity:.3f} >= {cfg.short_hfr_with_eccentricity_min}"
                )

        if ref.ref_stars > 0 and m.star_count / ref.ref_stars < cfg.short_stars_reject_vs_median:
            reasons.append(
                f"stars {m.star_count} < {cfg.short_stars_reject_vs_median:.0%} of reference median {ref.ref_stars:.0f}"
            )

        if ref.ref_bg > 0 and m.background_median / ref.ref_bg >= cfg.short_background_reject_ratio:
            reasons.append(
                f"background/ref {m.background_median / ref.ref_bg:.2f} >= {cfg.short_background_reject_ratio}"
            )

        if ref.split_background and not in_ref:
            reasons.append("background brighter than low-sky reference cluster")

        out.append(
            SessionFrameVerdict(
                path=row.path,
                rejected=len(reasons) > 0,
                suspect=False,
                reasons=reasons,
                metrics=m,
                mode="short",
            )
        )
    return out


def _grade_group_long(group: list[SessionFrameRow], cfg: SessionGraderConfig) -> list[SessionFrameVerdict]:
    hfrs = [r.metrics.median_hfr for r in group if r.metrics.median_hfr > 0]
    stars = [float(r.metrics.star_count) for r in group]
    bgs = [r.metrics.background_median for r in group]
    eccs = [r.metrics.median_eccentricity for r in group]

    med_hfr, sig_hfr = _mad_sigma(hfrs)
    med_stars, _ = _mad_sigma(stars)
    med_bg, sig_bg = _mad_sigma(bgs)
    med_ecc, sig_ecc = _mad_sigma(eccs)

    use_mad = len(group) >= cfg.min_group_for_mad_rules
    out: list[SessionFrameVerdict] = []

    for row in group:
        m = row.metrics
        reasons: list[str] = []
        suspect_reasons: list[str] = []

        if m.star_count < cfg.min_stars_absolute:
            reasons.append(f"star_count {m.star_count} < {cfg.min_stars_absolute}")

        if med_hfr > 0 and m.median_hfr > 0:
            ratio = m.median_hfr / med_hfr
            if ratio > cfg.hfr_reject_ratio:
                reasons.append(f"HFR/median {ratio:.2f} > {cfg.hfr_reject_ratio}")
            elif ratio > cfg.hfr_suspect_ratio:
                suspect_reasons.append(f"HFR/median {ratio:.2f} > {cfg.hfr_suspect_ratio}")
            if use_mad and sig_hfr > 0 and m.median_hfr > med_hfr + cfg.robust_sigma_reject * sig_hfr:
                reasons.append(
                    f"HFR robust σ {m.median_hfr:.3f} > {med_hfr:.3f}+{cfg.robust_sigma_reject}σ"
                )

        if med_stars > 0:
            if m.star_count / med_stars < cfg.stars_reject_vs_median:
                reasons.append(
                    f"stars {m.star_count} < {cfg.stars_reject_vs_median:.0%} of session median {med_stars:.0f}"
                )

        if med_bg > 0:
            bg_ratio = m.background_median / med_bg
            if bg_ratio > cfg.background_reject_ratio:
                reasons.append(f"background/median {bg_ratio:.2f} > {cfg.background_reject_ratio}")
            if use_mad and sig_bg > 0 and m.background_median > med_bg + cfg.background_mad_sigma * sig_bg:
                reasons.append(
                    f"background {m.background_median:.1f} > {med_bg:.1f}+{cfg.background_mad_sigma}×MADσ"
                )

        ecc_floor = max(cfg.eccentricity_reject_absolute, med_ecc + cfg.eccentricity_above_median)
        if m.median_eccentricity > ecc_floor:
            reasons.append(f"eccentricity {m.median_eccentricity:.3f} > {ecc_floor:.3f}")
        elif use_mad and sig_ecc > 0 and m.median_eccentricity > med_ecc + cfg.robust_sigma_reject * sig_ecc:
            reasons.append(f"eccentricity robust σ high ({m.median_eccentricity:.3f})")

        rejected = len(reasons) > 0
        suspect = not rejected and len(suspect_reasons) > 0
        out.append(
            SessionFrameVerdict(
                path=row.path,
                rejected=rejected,
                suspect=suspect,
                reasons=reasons if rejected else suspect_reasons,
                metrics=m,
                mode="long",
            )
        )
    return out