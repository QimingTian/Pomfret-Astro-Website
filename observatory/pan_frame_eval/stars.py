from __future__ import annotations

import math
from dataclasses import dataclass

import numpy as np
from photutils.detection import DAOStarFinder
from scipy.ndimage import uniform_filter


@dataclass(frozen=True)
class StarMeasure:
    x: float
    y: float
    flux: float
    hfr: float
    eccentricity: float


def _sigma_clipped_background(data: np.ndarray, sigma: float = 3.0, max_iter: int = 5) -> tuple[float, float]:
    flat = data[np.isfinite(data)].astype(np.float64, copy=False)
    if flat.size == 0:
        return 0.0, 1.0
    lo, hi = np.percentile(flat, [10.0, 90.0])
    sample = flat[(flat >= lo) & (flat <= hi)]
    if sample.size < 100:
        sample = flat
    mean = float(np.mean(sample))
    std = float(np.std(sample))
    if std <= 0:
        return mean, 1.0
    for _ in range(max_iter):
        mask = np.abs(sample - mean) < sigma * std
        if not np.any(mask):
            break
        sample = sample[mask]
        mean = float(np.mean(sample))
        std = float(np.std(sample))
        if std <= 0:
            break
    return mean, max(std, 1e-6)


def _hfr_half_flux_radius(
    data: np.ndarray,
    cx: float,
    cy: float,
    inner_r: float,
    outer_r: float,
    background: float,
) -> float:
    """Radius (px) enclosing half the positive flux in [inner_r, outer_r]."""
    h, w = data.shape
    r_int = int(math.ceil(outer_r)) + 1
    ix, iy = int(round(cx)), int(round(cy))
    x0, x1 = max(0, ix - r_int), min(w, ix + r_int + 1)
    y0, y1 = max(0, iy - r_int), min(h, iy + r_int + 1)
    patch = data[y0:y1, x0:x1].astype(np.float64) - background
    patch = np.clip(patch, 0.0, None)
    yy, xx = np.mgrid[y0:y1, x0:x1]
    dist = np.hypot(xx - cx, yy - cy)
    ring = (dist >= inner_r) & (dist <= outer_r)
    if not np.any(ring):
        return 0.0
    d = dist[ring].ravel()
    v = patch[ring].ravel()
    order = np.argsort(d)
    d_sorted = d[order]
    v_sorted = v[order]
    total = float(v_sorted.sum())
    if total <= 0:
        return 0.0
    cum = np.cumsum(v_sorted)
    half = 0.5 * total
    idx = int(np.searchsorted(cum, half))
    idx = min(max(idx, 0), len(d_sorted) - 1)
    return float(d_sorted[idx])


def _eccentricity_from_moments(patch: np.ndarray, background: float) -> float:
    """Eccentricity 0=circle, 1=line, from flux-weighted second moments."""
    p = np.clip(patch.astype(np.float64) - background, 0.0, None)
    s = p.sum()
    if s <= 0:
        return 0.0
    h, w = p.shape
    yy, xx = np.mgrid[0:h, 0:w]
    mx = float((xx * p).sum() / s)
    my = float((yy * p).sum() / s)
    du = xx - mx
    dv = yy - my
    mu20 = float((du * du * p).sum() / s)
    mu02 = float((dv * dv * p).sum() / s)
    mu11 = float((du * dv * p).sum() / s)
    common = math.sqrt((mu20 - mu02) ** 2 + 4.0 * mu11**2)
    lam1 = 0.5 * (mu20 + mu02 + common)
    lam2 = 0.5 * (mu20 + mu02 - common)
    if lam1 <= 0:
        return 0.0
    return float(math.sqrt(max(0.0, 1.0 - lam2 / lam1)))


def measure_stars(
    data: np.ndarray,
    *,
    fwhm_px: float = 3.0,
    threshold_sigma: float = 5.0,
    max_stars: int = 200,
    outer_factor: float = 1.8,
) -> tuple[list[StarMeasure], float, float]:
    """
    Detect stars on a 2-D light frame and measure per-star HFR (half-flux radius).

    Uses DAOStarFinder on a lightly smoothed image; metrics are computed on the original scale.
    """
    if data.ndim != 2:
        raise ValueError("measure_stars expects a 2-D array")
    background, bkg_std = _sigma_clipped_background(data)
    smooth = uniform_filter(data.astype(np.float64), size=3)
    finder = DAOStarFinder(
        fwhm=fwhm_px,
        threshold=threshold_sigma * bkg_std,
        n_brightest=max_stars,
    )
    table = finder(smooth - background)
    if table is None or len(table) == 0:
        return [], background, bkg_std

    stars: list[StarMeasure] = []
    h, w = data.shape
    rough_r = max(2.0, fwhm_px * 0.85)
    outer_r = rough_r * outer_factor
    inner_r = max(0.5, rough_r * 0.35)

    for row in table:
        cx = float(row["x_centroid"])
        cy = float(row["y_centroid"])
        if cx < outer_r + 2 or cy < outer_r + 2 or cx > w - outer_r - 3 or cy > h - outer_r - 3:
            continue
        r_int = int(math.ceil(outer_r)) + 1
        ix, iy = int(round(cx)), int(round(cy))
        x0, x1 = max(0, ix - r_int), min(w, ix + r_int + 1)
        y0, y1 = max(0, iy - r_int), min(h, iy + r_int + 1)
        patch = data[y0:y1, x0:x1]
        hfr = _hfr_half_flux_radius(data, cx, cy, inner_r, outer_r, background)
        if hfr <= 0:
            continue
        ecc = _eccentricity_from_moments(patch, background)
        flux = float(np.clip(patch.astype(np.float64) - background, 0.0, None).sum())
        stars.append(StarMeasure(x=cx, y=cy, flux=flux, hfr=hfr, eccentricity=ecc))

    stars.sort(key=lambda s: s.flux, reverse=True)
    return stars[:max_stars], background, bkg_std