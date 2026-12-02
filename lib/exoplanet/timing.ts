/** Start imaging this long before predicted ingress. */
export const EXOPLANET_PRE_PAD_SEC = 30 * 60

/** Keep looping until this long after predicted egress. */
export const EXOPLANET_POST_PAD_SEC = 10 * 60

export const EXOPLANET_SESSION_PAD_SEC = EXOPLANET_PRE_PAD_SEC + EXOPLANET_POST_PAD_SEC

/** Unix ms for Julian Date (UTC approximation; fine for school T±pads). */
export function julianDateToUtcMs(jd: number): number {
  return (jd - 2440587.5) * 86_400_000
}

export function utcMsToJulianDate(ms: number): number {
  return ms / 86_400_000 + 2440587.5
}

/**
 * Next mid-transit at or after `nowMs` from Archive ephemeris (`pl_tranmid` ≈ BJD/JD days,
 * `pl_orbper` days). Returns null when inputs are unusable.
 */
export function nextTransitMidMs(opts: {
  transitMidJd: number
  periodDays: number
  nowMs?: number
}): number | null {
  const periodDays = opts.periodDays
  const t0 = opts.transitMidJd
  if (!(periodDays > 0) || !Number.isFinite(periodDays) || !Number.isFinite(t0)) return null
  const nowMs = opts.nowMs ?? Date.now()
  const nowJd = utcMsToJulianDate(nowMs)
  const n = Math.ceil((nowJd - t0) / periodDays - 1e-12)
  const nextJd = t0 + Math.max(0, n) * periodDays
  const ms = julianDateToUtcMs(nextJd)
  return Number.isFinite(ms) ? ms : null
}

export type ExoplanetTransitWindow = {
  midMs: number
  ingressMs: number
  egressMs: number
  plannedStartMs: number
  sessionEndMs: number
  estimatedDurationSeconds: number
  transitDurationSeconds: number
}

/** Fixed session window: ingress−30m … egress+10m. */
export function exoplanetTransitWindow(opts: {
  midMs: number
  transitDurationHours: number
}): ExoplanetTransitWindow | null {
  const midMs = opts.midMs
  const durH = opts.transitDurationHours
  if (!Number.isFinite(midMs) || !(durH > 0) || !Number.isFinite(durH)) return null
  const transitDurationSeconds = Math.round(durH * 3600)
  const halfMs = (transitDurationSeconds * 1000) / 2
  const ingressMs = midMs - halfMs
  const egressMs = midMs + halfMs
  const plannedStartMs = ingressMs - EXOPLANET_PRE_PAD_SEC * 1000
  const sessionEndMs = egressMs + EXOPLANET_POST_PAD_SEC * 1000
  const estimatedDurationSeconds = Math.max(
    60,
    Math.round((sessionEndMs - plannedStartMs) / 1000)
  )
  return {
    midMs,
    ingressMs,
    egressMs,
    plannedStartMs,
    sessionEndMs,
    estimatedDurationSeconds,
    transitDurationSeconds,
  }
}

export function exoplanetEstimatedDurationSeconds(transitDurationHours: number): number {
  if (!(transitDurationHours > 0) || !Number.isFinite(transitDurationHours)) {
    return EXOPLANET_SESSION_PAD_SEC + 3600
  }
  return Math.max(60, Math.round(transitDurationHours * 3600) + EXOPLANET_SESSION_PAD_SEC)
}
