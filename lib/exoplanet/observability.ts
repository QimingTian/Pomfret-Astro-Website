import { altitudeSessionCoverageOk } from '@/lib/target-altitude'
import { getTonightAstronomicalNightWindow, getTonightSchedulingWindow } from '@/lib/sunrise-window'
import {
  EXOPLANET_POST_PAD_SEC,
  EXOPLANET_PRE_PAD_SEC,
  exoplanetTransitWindow,
  nextTransitMidMs,
  type ExoplanetTransitWindow,
} from '@/lib/exoplanet/timing'
import type { ExoplanetRow } from '@/lib/exoplanet/types'

const DAY_MS = 86_400_000

export type ExoplanetShootableNight = ExoplanetTransitWindow & {
  /** Astronomical dusk/dawn for chart axes (same night as the scheduling window). */
  astronomicalDuskMs: number
  astronomicalDawnMs: number
}

export type ExoplanetObservabilityInput = Pick<
  ExoplanetRow,
  'raHours' | 'decDeg' | 'periodDays' | 'transitMidJd' | 'transitDurationHours'
>

/**
 * True when the full imaging session (ingress−30m … egress+10m) fits inside the
 * nautical dusk→dawn scheduling window and altitude stays above the site minimum
 * for the whole session. A transit that only clips dusk/dawn does not count.
 */
export function exoplanetShootableOnNight(
  planet: ExoplanetObservabilityInput,
  nightNow: Date,
  nowMs = Date.now()
): ExoplanetShootableNight | null {
  const periodDays = planet.periodDays
  const transitMidJd = planet.transitMidJd
  const transitDurationHours = planet.transitDurationHours
  if (
    periodDays == null ||
    !(periodDays > 0) ||
    transitMidJd == null ||
    !Number.isFinite(transitMidJd) ||
    transitDurationHours == null ||
    !(transitDurationHours > 0)
  ) {
    return null
  }

  const sched = getTonightSchedulingWindow(nightNow)
  const duskMs = sched.nauticalDuskUtc.getTime()
  const dawnMs = sched.nauticalDawnUtc.getTime()
  if (!(dawnMs > duskMs)) return null

  const astro = getTonightAstronomicalNightWindow(nightNow)
  const astronomicalDuskMs = astro.astronomicalDuskUtc.getTime()
  const astronomicalDawnMs = astro.astronomicalDawnUtc.getTime()

  const halfMs = (transitDurationHours * 3600 * 1000) / 2
  const earliestMidMs = duskMs + halfMs + EXOPLANET_PRE_PAD_SEC * 1000
  const latestMidMs = dawnMs - halfMs - EXOPLANET_POST_PAD_SEC * 1000
  if (!(latestMidMs >= earliestMidMs)) return null

  const periodMs = periodDays * DAY_MS
  let midMs = nextTransitMidMs({
    transitMidJd,
    periodDays,
    nowMs: earliestMidMs,
  })
  if (midMs == null) return null

  // Walk a few periods in case the first candidate fails altitude.
  for (let i = 0; i < 24 && midMs != null && midMs <= latestMidMs + 1; i++) {
    const window = exoplanetTransitWindow({ midMs, transitDurationHours })
    midMs = midMs + periodMs
    if (!window) continue
    if (window.plannedStartMs < duskMs || window.sessionEndMs > dawnMs) continue
    // Tonight: ignore windows that have already ended.
    if (window.sessionEndMs <= nowMs) continue
    if (
      !altitudeSessionCoverageOk(
        planet.raHours,
        planet.decDeg,
        window.plannedStartMs,
        window.sessionEndMs
      )
    ) {
      continue
    }
    return {
      ...window,
      astronomicalDuskMs,
      astronomicalDawnMs,
    }
  }
  return null
}

/** Next shootable night within `withinDays` calendar nights starting tonight. */
export function nextExoplanetShootableNight(
  planet: ExoplanetObservabilityInput,
  now = new Date(),
  withinDays = 7
): ExoplanetShootableNight | null {
  const days = Math.max(1, Math.floor(withinDays))
  const nowMs = now.getTime()
  for (let d = 0; d < days; d++) {
    const nightNow = new Date(nowMs + d * DAY_MS)
    const hit = exoplanetShootableOnNight(planet, nightNow, nowMs)
    if (hit) return hit
  }
  return null
}

export function exoplanetHasShootableTransitTonight(
  planet: ExoplanetObservabilityInput,
  now = new Date()
): boolean {
  return exoplanetShootableOnNight(planet, now, now.getTime()) != null
}

export function exoplanetHasShootableTransitThisWeek(
  planet: ExoplanetObservabilityInput,
  now = new Date()
): boolean {
  return nextExoplanetShootableNight(planet, now, 7) != null
}
