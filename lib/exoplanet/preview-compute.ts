import { currentAltitudeDeg, MIN_ALTITUDE_DEG } from '@/lib/target-altitude'
import { getTonightAstronomicalNightWindow } from '@/lib/sunrise-window'
import { nextTransitMidMs } from '@/lib/exoplanet/timing'
import {
  nextExoplanetShootableNight,
  type ExoplanetShootableNight,
} from '@/lib/exoplanet/observability'
import type { ExoplanetRow } from '@/lib/exoplanet/types'

const DAY_MS = 86_400_000
const DEFAULT_OUT_MAG = 12

export type ExoplanetPreviewInput = Pick<
  ExoplanetRow,
  'name' | 'raHours' | 'decDeg' | 'vMag' | 'depthPct' | 'periodDays' | 'transitMidJd' | 'transitDurationHours'
>

function depthFraction(depthPct: number | null | undefined): number {
  if (depthPct == null || !Number.isFinite(depthPct) || depthPct <= 0) return 0.01
  return Math.min(0.5, depthPct / 100)
}

/** Approximate Δmag for a fractional flux dip. */
export function transitDeltaMag(depthPct: number | null | undefined): number {
  const d = depthFraction(depthPct)
  const delta = -2.5 * Math.log10(Math.max(1e-6, 1 - d))
  return Number.isFinite(delta) && delta > 0 ? delta : 0.01
}

function outOfTransitMag(row: ExoplanetPreviewInput): number {
  return row.vMag != null && Number.isFinite(row.vMag) ? row.vMag : DEFAULT_OUT_MAG
}

/** Trapezoid transit: phase in [0,1), mid at 0. */
export function syntheticTransitMagnitude(
  phase: number,
  outMag: number,
  depthPct: number | null | undefined,
  transitDurationHours: number | null | undefined,
  periodDays: number
): number {
  const delta = transitDeltaMag(depthPct)
  const durH =
    transitDurationHours != null && transitDurationHours > 0 ? transitDurationHours : Math.min(3, periodDays * 24 * 0.05)
  const width = Math.min(0.45, Math.max(0.002, durH / (periodDays * 24)))
  const half = width / 2
  const ingress = width * 0.15
  let p = ((phase % 1) + 1) % 1
  if (p > 0.5) p -= 1
  const a = Math.abs(p)
  if (a >= half) return outMag
  if (a <= half - ingress) return outMag + delta
  const u = (half - a) / Math.max(1e-9, ingress)
  return outMag + delta * Math.max(0, Math.min(1, u))
}

function axisForSpanDays(spanDays: number): { label: string; daysToAxis: (d: number) => number } {
  if (spanDays < 2 / 24) return { label: 'minutes', daysToAxis: (d) => d * 24 * 60 }
  if (spanDays < 3) return { label: 'hours', daysToAxis: (d) => d * 24 }
  if (spanDays < 21) return { label: 'days', daysToAxis: (d) => d }
  if (spanDays < 120) return { label: 'weeks', daysToAxis: (d) => d / 7 }
  if (spanDays < 800) return { label: 'months', daysToAxis: (d) => d / (365.25 / 12) }
  return { label: 'years', daysToAxis: (d) => d / 365.25 }
}

export type TransitLightCurvePreview = {
  mag: number[]
  x: number[]
  xMax: number
  axisLabel: string
  periodTitle: string
  periodDays: number
}

/**
 * Zoomed window around mid-transit (not a full orbit) so the dip is visible.
 * Title shows orbital period P for context.
 */
export function computeTransitLightCurvePreview(
  planet: ExoplanetPreviewInput
): TransitLightCurvePreview | null {
  const periodDays = planet.periodDays
  if (periodDays == null || !(periodDays > 0)) return null
  const durH =
    planet.transitDurationHours != null && planet.transitDurationHours > 0
      ? planet.transitDurationHours
      : Math.min(3, periodDays * 24 * 0.05)
  // ~4× transit duration, clamped so short dips still fill the plot and long ones stay < half orbit
  const halfWindowDays = Math.min(
    periodDays * 0.45,
    Math.max((durH * 2) / 24, 45 / (24 * 60))
  )
  const spanDays = 2 * halfWindowDays
  const { label, daysToAxis } = axisForSpanDays(spanDays)
  const xMax = daysToAxis(spanDays)
  const outMag = outOfTransitMag(planet)
  const n = Math.min(1200, Math.max(320, Math.floor(spanDays * 24 * 60)))
  const x: number[] = new Array(n)
  const mag: number[] = new Array(n)
  for (let i = 0; i < n; i++) {
    const u = n === 1 ? 0 : i / (n - 1)
    const offsetDays = (u - 0.5) * spanDays
    const phase = offsetDays / periodDays
    x[i] = u * xMax
    mag[i] = syntheticTransitMagnitude(
      phase,
      outMag,
      planet.depthPct,
      planet.transitDurationHours,
      periodDays
    )
  }
  return {
    mag,
    x,
    xMax,
    axisLabel: label,
    periodTitle: 'Transit Light Curve',
    periodDays,
  }
}

export type ExoplanetTonightPreview =
  | {
      ok: true
      tMs: number[]
      altDeg: number[]
      mag: number[] | null
      duskMs: number
      dawnMs: number
      faint: number
      bright: number
      hasTransitTonight: boolean
      /** When previewing a shootable night that is not calendar tonight. */
      nightLabel: string | null
      shootable: ExoplanetShootableNight | null
    }
  | { ok: false; reason: string }

function nightChartLabel(shootable: ExoplanetShootableNight, nowMs: number): string | null {
  const tonightDusk = getTonightAstronomicalNightWindow(new Date(nowMs)).astronomicalDuskUtc.getTime()
  // Same astronomical evening as calendar tonight → keep the "Tonight" title.
  if (Math.abs(shootable.astronomicalDuskMs - tonightDusk) < 30 * 60_000) return null
  return new Date(shootable.midMs).toLocaleString([], {
    weekday: 'short',
    month: 'short',
    day: 'numeric',
  })
}

function buildNightPreview(
  planet: ExoplanetPreviewInput,
  duskMs: number,
  dawnMs: number,
  midMs: number | null,
  hasTransit: boolean,
  nightLabel: string | null,
  shootable: ExoplanetShootableNight | null
): ExoplanetTonightPreview {
  if (!(dawnMs > duskMs)) {
    return { ok: false, reason: 'No usable astronomical night window for this date.' }
  }

  const outMag = outOfTransitMag(planet)
  const delta = transitDeltaMag(planet.depthPct)
  const faint = outMag + delta
  const bright = outMag
  const periodDays = planet.periodDays

  const spanMs = dawnMs - duskMs
  const n = Math.min(2500, Math.max(200, Math.floor(spanMs / 60000)))
  const tMs: number[] = new Array(n)
  const altDeg: number[] = new Array(n)
  const mag: number[] | null =
    periodDays != null && periodDays > 0 ? new Array(n) : null

  for (let i = 0; i < n; i++) {
    const u = n === 1 ? 0 : i / (n - 1)
    const ms = duskMs + u * spanMs
    tMs[i] = ms
    altDeg[i] = currentAltitudeDeg(planet.raHours, planet.decDeg, new Date(ms))
    if (mag && periodDays != null) {
      if (hasTransit && midMs != null) {
        const phase = (ms - midMs) / (periodDays * DAY_MS)
        mag[i] = syntheticTransitMagnitude(
          phase,
          outMag,
          planet.depthPct,
          planet.transitDurationHours,
          periodDays
        )
      } else {
        mag[i] = outMag
      }
    }
  }

  const maxAlt = altDeg.length > 0 ? Math.max(...altDeg) : 0
  if (maxAlt < MIN_ALTITUDE_DEG) {
    return { ok: false, reason: 'Target Not Observable Tonight' }
  }
  return {
    ok: true,
    tMs,
    altDeg,
    mag,
    duskMs,
    dawnMs,
    faint,
    bright,
    hasTransitTonight: hasTransit,
    nightLabel,
    shootable,
  }
}

/**
 * Prefer the next fully shootable transit night within 7 days (full T−30…egress+10
 * inside nautical night + altitude). Falls back to calendar tonight (may be No Transit).
 */
export function computeExoplanetTonightPreview(
  planet: ExoplanetPreviewInput,
  now: Date = new Date()
): ExoplanetTonightPreview {
  const shootable = nextExoplanetShootableNight(planet, now, 7)
  if (shootable) {
    return buildNightPreview(
      planet,
      shootable.astronomicalDuskMs,
      shootable.astronomicalDawnMs,
      shootable.midMs,
      true,
      nightChartLabel(shootable, now.getTime()),
      shootable
    )
  }

  const { astronomicalDuskUtc, astronomicalDawnUtc } = getTonightAstronomicalNightWindow(now)
  const duskMs = astronomicalDuskUtc.getTime()
  const dawnMs = astronomicalDawnUtc.getTime()

  const periodDays = planet.periodDays
  const transitMidJd = planet.transitMidJd
  const hasEph =
    periodDays != null &&
    periodDays > 0 &&
    transitMidJd != null &&
    Number.isFinite(transitMidJd) &&
    planet.transitDurationHours != null &&
    planet.transitDurationHours > 0

  const midMs = hasEph
    ? nextTransitMidMs({
        transitMidJd: transitMidJd!,
        periodDays: periodDays!,
        nowMs: duskMs,
      })
    : null

  const durH = planet.transitDurationHours
  const halfTransitMs =
    durH != null && durH > 0 ? (durH * 3600 * 1000) / 2 : 0
  const hasTransitTonight =
    midMs != null &&
    halfTransitMs > 0 &&
    midMs + halfTransitMs >= duskMs &&
    midMs - halfTransitMs <= dawnMs

  return buildNightPreview(planet, duskMs, dawnMs, midMs, hasTransitTonight, null, null)
}
