import { POMFRET_SITE } from '@/lib/observatory-sites'
import { currentObservatorySite } from '@/lib/observatory-site-scope'
import { currentSchedulingCustomization } from '@/lib/site-scheduling-customization'

export const OBS_LAT_DEG = POMFRET_SITE.observerLatDeg
export const OBS_LON_DEG = POMFRET_SITE.observerLonDeg

export const MIN_ALTITUDE_DEG = 30
/** Fraction of session duration that must have target >= MIN_ALTITUDE_DEG when scheduling a slot. */
export const MIN_ALTITUDE_SESSION_COVERAGE_FRACTION = 1
export const TONIGHT_OBSERVABLE_MIN_COVERAGE_MS = 30 * 60 * 1000

function degToRad(deg: number): number {
  return (deg * Math.PI) / 180
}

function radToDeg(rad: number): number {
  return (rad * 180) / Math.PI
}

function normalizeDegrees(x: number): number {
  let v = x % 360
  if (v < 0) v += 360
  return v
}

function julianDay(date: Date): number {
  return date.getTime() / 86400000 + 2440587.5
}

function gmstDegrees(date: Date): number {
  const jd = julianDay(date)
  const t = (jd - 2451545.0) / 36525
  const gmst =
    280.46061837 +
    360.98564736629 * (jd - 2451545.0) +
    0.000387933 * t * t -
    (t * t * t) / 38710000
  return normalizeDegrees(gmst)
}

export function currentAltitudeDeg(raHours: number, decDeg: number, now = new Date()): number {
  const site = currentObservatorySite()
  const latDeg = site.observerLatDeg
  const lonDeg = site.observerLonDeg
  const raDeg = raHours * 15
  const lstDeg = normalizeDegrees(gmstDegrees(now) + lonDeg)
  const hourAngleDeg = normalizeDegrees(lstDeg - raDeg)

  const latRad = degToRad(latDeg)
  const decRad = degToRad(decDeg)
  const haRad = degToRad(hourAngleDeg > 180 ? hourAngleDeg - 360 : hourAngleDeg)

  const sinAlt =
    Math.sin(decRad) * Math.sin(latRad) +
    Math.cos(decRad) * Math.cos(latRad) * Math.cos(haRad)

  const clamped = Math.max(-1, Math.min(1, sinAlt))
  return radToDeg(Math.asin(clamped))
}

export function isAltitudeAllowed(
  raHours: number,
  decDeg: number,
  minAltitudeDeg = currentSchedulingCustomization().minAltitudeDeg
): {
  ok: boolean
  altitudeDeg: number
  minAltitudeDeg: number
} {
  const altitudeDeg = currentAltitudeDeg(raHours, decDeg)
  return {
    ok: altitudeDeg >= minAltitudeDeg,
    altitudeDeg,
    minAltitudeDeg,
  }
}

/** Upper culmination altitude for a fixed declination at the observatory latitude. */
export function maximumAltitudeDegAtMeridian(
  decDeg: number,
  latDeg = currentObservatorySite().observerLatDeg
): number {
  return 90 - Math.abs(latDeg - decDeg)
}

/** Minimum declination (deg) for meridian altitude >= minAltitudeDeg at the site. */
export function minDecDegForMinAltitudeAtMeridian(
  minAltitudeDeg = MIN_ALTITUDE_DEG,
  latDeg = currentObservatorySite().observerLatDeg
): number {
  return latDeg - (90 - minAltitudeDeg)
}

export function targetNeverRisesAtSite(
  decDeg: number,
  latDeg = currentObservatorySite().observerLatDeg
): boolean {
  return maximumAltitudeDegAtMeridian(decDeg, latDeg) <= 0
}

export function targetObservableFromSite(
  decDeg: number,
  minAltitudeDeg = MIN_ALTITUDE_DEG,
  latDeg = currentObservatorySite().observerLatDeg
): boolean {
  return maximumAltitudeDegAtMeridian(decDeg, latDeg) >= minAltitudeDeg - 1e-6
}

/** Hard reject for targets that cannot meet the selected site's minimum altitude rule. */
export function pomfretTargetObservabilityError(
  decDeg: number,
  minAltitudeDeg = currentSchedulingCustomization().minAltitudeDeg
): string | null {
  if (!Number.isFinite(decDeg)) return 'Invalid declination.'
  const site = currentObservatorySite()
  if (targetNeverRisesAtSite(decDeg, site.observerLatDeg)) {
    return `This target never rises at ${site.name}.`
  }
  if (!targetObservableFromSite(decDeg, minAltitudeDeg, site.observerLatDeg)) {
    const maxAlt = maximumAltitudeDegAtMeridian(decDeg, site.observerLatDeg)
    return `This target only reaches ${maxAlt.toFixed(1)}° altitude at ${site.name} (minimum ${minAltitudeDeg}° required).`
  }
  return null
}

/**
 * Approximate allowed-altitude coverage in [startMs, endMs) using fixed time buckets.
 * A bucket counts as allowed when altitude at its midpoint is >= MIN_ALTITUDE_DEG.
 */
export function altitudeCoverageMsAtMinAltitude(
  raHours: number,
  decDeg: number,
  startMs: number,
  endMs: number,
  minAltitudeDeg: number,
  stepMs = 5 * 60 * 1000
): number {
  if (!Number.isFinite(startMs) || !Number.isFinite(endMs) || endMs <= startMs) return 0
  const step = Math.max(60_000, Math.floor(stepMs))
  let covered = 0
  for (let t = startMs; t < endMs; t += step) {
    const segEnd = Math.min(t + step, endMs)
    const mid = t + (segEnd - t) / 2
    const altitude = currentAltitudeDeg(raHours, decDeg, new Date(mid))
    if (altitude >= minAltitudeDeg) {
      covered += segEnd - t
    }
  }
  return covered
}

export function altitudeAllowedCoverageMs(
  raHours: number,
  decDeg: number,
  startMs: number,
  endMs: number,
  stepMs = 5 * 60 * 1000,
  minAltitudeDeg = currentSchedulingCustomization().minAltitudeDeg
): number {
  return altitudeCoverageMsAtMinAltitude(
    raHours,
    decDeg,
    startMs,
    endMs,
    minAltitudeDeg,
    stepMs
  )
}

export function requiredAltitudeCoverageMs(durationMs: number): number {
  return durationMs * MIN_ALTITUDE_SESSION_COVERAGE_FRACTION
}

export function altitudeSessionCoverageOk(
  raHours: number,
  decDeg: number,
  startMs: number,
  endMs: number,
  minAltitudeDeg = currentSchedulingCustomization().minAltitudeDeg
): boolean {
  const duration = endMs - startMs
  if (!Number.isFinite(duration) || duration <= 0) return false
  return (
    altitudeAllowedCoverageMs(raHours, decDeg, startMs, endMs, undefined, minAltitudeDeg) >=
    requiredAltitudeCoverageMs(duration)
  )
}

/**
 * Sampling grid for altitude boundaries. Anchored to the epoch rather than the query start so the
 * same crossing always maps to the same instant: reconcile re-runs every poll, and a grid that
 * moved with `now` made project reservations and planned starts drift by up to one step each time.
 */
function altitudeGridFloor(ms: number, stepMs: number): number {
  return Math.floor(ms / stepMs) * stepMs
}

/** Contiguous UTC intervals in [startMs, endMs) where target altitude is >= minAltitudeDeg. */
export function intervalsWhereAltitudeAtOrAbove(
  raHours: number,
  decDeg: number,
  startMs: number,
  endMs: number,
  minAltitudeDeg = currentSchedulingCustomization().minAltitudeDeg,
  stepMs = 5 * 60 * 1000
): Array<{ startMs: number; endMs: number }> {
  if (!Number.isFinite(startMs) || !Number.isFinite(endMs) || endMs <= startMs) return []
  const step = Math.max(60_000, Math.floor(stepMs))
  const out: Array<{ startMs: number; endMs: number }> = []
  let runStart: number | null = null

  for (let bucket = altitudeGridFloor(startMs, step); bucket < endMs; bucket += step) {
    const altitude = currentAltitudeDeg(raHours, decDeg, new Date(bucket + step / 2))
    const allowed = altitude >= minAltitudeDeg

    if (allowed) {
      if (runStart == null) runStart = Math.max(bucket, startMs)
    } else if (runStart != null) {
      out.push({ startMs: runStart, endMs: Math.min(bucket, endMs) })
      runStart = null
    }
  }
  if (runStart != null) out.push({ startMs: runStart, endMs })
  return out.filter((interval) => interval.endMs > interval.startMs)
}

/** First time in [startMs, endMs] where altitude is >= minAltitudeDeg. */
export function firstAltitudeAllowedTimeMs(
  raHours: number,
  decDeg: number,
  startMs: number,
  endMs: number,
  stepMs = 5 * 60 * 1000,
  minAltitudeDeg = currentSchedulingCustomization().minAltitudeDeg
): number | null {
  if (!Number.isFinite(startMs) || !Number.isFinite(endMs) || endMs < startMs) return null
  const step = Math.max(60_000, Math.floor(stepMs))
  if (currentAltitudeDeg(raHours, decDeg, new Date(startMs)) >= minAltitudeDeg) return startMs
  for (let t = altitudeGridFloor(startMs, step) + step; t <= endMs; t += step) {
    if (t <= startMs) continue
    if (currentAltitudeDeg(raHours, decDeg, new Date(t)) >= minAltitudeDeg) return t
  }
  return null
}
