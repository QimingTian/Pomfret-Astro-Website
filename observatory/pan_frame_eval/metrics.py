from __future__ import annotations

from dataclasses import dataclass
from pathlib import Path

import numpy as np
from astropy.io import fits

from pan_frame_eval.stars import measure_stars


@dataclass(frozen=True)
class FrameMetrics:
    star_count: int
    median_hfr: float
    median_eccentricity: float
    background_median: float
    background_std: float
    stars_used_for_hfr: int
    """Central crop fraction (1.0 = full frame) used for detection."""
    analysis_scale: float


def _load_fits_2d(path: Path) -> np.ndarray:
    with fits.open(path, memmap=False) as hdul:
        for hdu in hdul:
            data = getattr(hdu, "data", None)
            if data is None:
                continue
            arr = np.asarray(data)
            if arr.size == 0:
                continue
            arr = np.squeeze(arr)
            if arr.ndim == 2:
                return arr
            if arr.ndim == 3:
                return arr[0]
    raise ValueError(f"No 2-D image in {path}")


def _central_crop(data: np.ndarray, fraction: float) -> tuple[np.ndarray, float]:
    if fraction >= 0.999:
        return data, 1.0
    h, w = data.shape
    ch = max(32, int(h * fraction))
    cw = max(32, int(w * fraction))
    y0 = (h - ch) // 2
    x0 = (w - cw) // 2
    return data[y0 : y0 + ch, x0 : x0 + cw], fraction


def analyze_light_frame(
    path: Path | str,
    *,
    crop_fraction: float = 0.65,
    bin_factor: int = 2,
    fwhm_px: float = 3.0,
    hfr_star_count: int = 40,
) -> FrameMetrics:
    """
    Compute frame-level quality metrics for one light FITS.

    crop_fraction: analyze the central region (faster, less vignette edge noise).
    bin_factor: integer binning before detection (metrics reported in binned pixels).
    """
    data = _load_fits_2d(Path(path))
    cropped, scale_crop = _central_crop(data, crop_fraction)
    if bin_factor > 1:
        b = bin_factor
        h = cropped.shape[0] // b
        w = cropped.shape[1] // b
        cropped = cropped[: h * b, : w * b].reshape(h, b, w, b).mean(axis=(1, 3))
        fwhm_px = fwhm_px / b

    stars, background, bkg_std = measure_stars(cropped, fwhm_px=fwhm_px)
    if not stars:
        return FrameMetrics(
            star_count=0,
            median_hfr=0.0,
            median_eccentricity=0.0,
            background_median=background,
            background_std=bkg_std,
            stars_used_for_hfr=0,
            analysis_scale=scale_crop / max(bin_factor, 1),
        )

    bright = stars[: min(hfr_star_count, len(stars))]
    hfrs = np.array([s.hfr for s in bright], dtype=np.float64)
    eccs = np.array([s.eccentricity for s in bright], dtype=np.float64)
    # Report HFR in unbinned pixels if we binned.
    pixel_scale = float(bin_factor)
    return FrameMetrics(
        star_count=len(stars),
        median_hfr=float(np.median(hfrs)) * pixel_scale,
        median_eccentricity=float(np.median(eccs)),
        background_median=background,
        background_std=bkg_std,
        stars_used_for_hfr=len(bright),
        analysis_scale=scale_crop / max(bin_factor, 1),
    )