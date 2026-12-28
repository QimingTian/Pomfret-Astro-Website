from __future__ import annotations

import math
from dataclasses import dataclass
from typing import Iterable, Optional

from pan_frame_eval.metrics import FrameMetrics, analyze_light_frame
from pathlib import Path


@dataclass(frozen=True)
class GraderConfig:
    """Rolling sigma grader (Target Scheduler–style, simplified)."""

    min_sample: int = 3
    max_sample: int = 25
    sigma_hfr: float = 2.5
    sigma_stars: float = 2.5
    sigma_background: float = 3.0
    sigma_eccentricity: float = 2.5
    min_stars_absolute: int = 20
    max_median_hfr_absolute: float = 12.0
    max_eccentricity_absolute: float = 0.65
    accept_improvements: bool = True
    delay_grading_until_fraction: float = 0.0


@dataclass
class FrameGrade:
    accepted: bool
    reasons: list[str]
    metrics: FrameMetrics
    path: str = ""
    sample_size: int = 0


def _mean_std(values: list[float]) -> tuple[float, float]:
    if not values:
        return 0.0, 0.0
    n = len(values)
    mean = sum(values) / n
    if n < 2:
        return mean, 0.0
    var = sum((v - mean) ** 2 for v in values) / (n - 1)
    return mean, math.sqrt(max(var, 0.0))


class RollingGrader:
    """Grade each frame against recent accepted metrics in the same run."""

    def __init__(self, config: Optional[GraderConfig] = None) -> None:
        self.config = config or GraderConfig()
        self._history: list[FrameMetrics] = []
        self.acquired = 0
        self.valid = 0
        self._planned_total: Optional[int] = None

    def set_planned_total(self, total: int) -> None:
        self._planned_total = max(0, total)

    def grade_path(self, path: Path | str) -> FrameGrade:
        metrics = analyze_light_frame(path)
        return self.grade_metrics(metrics, path=str(path))

    def grade_metrics(self, metrics: FrameMetrics, *, path: str = "") -> FrameGrade:
        self.acquired += 1
        cfg = self.config
        reasons: list[str] = []

        if metrics.star_count < cfg.min_stars_absolute:
            reasons.append(f"star_count {metrics.star_count} < {cfg.min_stars_absolute}")
        if metrics.median_hfr > cfg.max_median_hfr_absolute and metrics.median_hfr > 0:
            reasons.append(f"median_hfr {metrics.median_hfr:.2f} > {cfg.max_median_hfr_absolute}")
        if metrics.median_eccentricity > cfg.max_eccentricity_absolute:
            reasons.append(f"eccentricity {metrics.median_eccentricity:.2f} > {cfg.max_eccentricity_absolute}")

        delay = cfg.delay_grading_until_fraction
        if (
            delay > 0
            and self._planned_total
            and self._planned_total > 0
            and self.acquired / self._planned_total < delay
        ):
            self._history.append(metrics)
            self.valid += 1
            return FrameGrade(
                accepted=True,
                reasons=["delayed_grading"],
                metrics=metrics,
                path=path,
                sample_size=len(self._history),
            )

        sample = self._history[-cfg.max_sample :]
        if len(sample) < cfg.min_sample:
            if not reasons:
                self._history.append(metrics)
                self.valid += 1
                return FrameGrade(
                    accepted=True,
                    reasons=["warmup_sample"],
                    metrics=metrics,
                    path=path,
                    sample_size=len(sample),
                )
            self._history.append(metrics)
            return FrameGrade(
                accepted=False,
                reasons=reasons,
                metrics=metrics,
                path=path,
                sample_size=len(sample),
            )

        def check_sigma(name: str, value: float, history_values: Iterable[float], sigma: float) -> None:
            hv = list(history_values)
            mean, std = _mean_std(hv)
            if std <= 1e-9:
                return
            if cfg.accept_improvements and value < mean:
                return
            if value > mean + sigma * std:
                reasons.append(f"{name} {value:.3f} > {mean:.3f}+{sigma}σ ({mean + sigma * std:.3f})")

        check_sigma("median_hfr", metrics.median_hfr, (m.median_hfr for m in sample), cfg.sigma_hfr)
        check_sigma("star_count", float(metrics.star_count), (float(m.star_count) for m in sample), cfg.sigma_stars)
        check_sigma(
            "background",
            metrics.background_median,
            (m.background_median for m in sample),
            cfg.sigma_background,
        )
        check_sigma(
            "eccentricity",
            metrics.median_eccentricity,
            (m.median_eccentricity for m in sample),
            cfg.sigma_eccentricity,
        )

        accepted = len(reasons) == 0
        self._history.append(metrics)
        if accepted:
            self.valid += 1
        return FrameGrade(
            accepted=accepted,
            reasons=reasons,
            metrics=metrics,
            path=path,
            sample_size=len(sample),
        )