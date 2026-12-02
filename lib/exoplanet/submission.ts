import {
  exoplanetEstimatedDurationSeconds,
  exoplanetTransitWindow,
  nextTransitMidMs,
} from '@/lib/exoplanet/timing'
import {
  resolveExoplanetFrameIntervalSeconds,
  type ExoplanetFrameIntervalSeconds,
} from '@/lib/exoplanet/frame-interval'
import { imagingSequenceTemplate } from '@/lib/imaging/sequence-template'

export type ExoplanetQueueEphemeris = {
  periodDays: number
  transitMidJd: number
  transitDurationHours: number
  depthPct: number | null
  frameIntervalSeconds: ExoplanetFrameIntervalSeconds
  estimatedDurationSeconds: number
}

export function parseExoplanetEphemerisInput(input: {
  sequenceTemplate?: unknown
  exoplanetPeriodDays?: unknown
  exoplanetTransitMidJd?: unknown
  exoplanetTransitDurationHours?: unknown
  exoplanetDepthPct?: unknown
  frameIntervalSeconds?: unknown
}): ExoplanetQueueEphemeris | { error: string } | null {
  if (imagingSequenceTemplate(input.sequenceTemplate) !== 'exoplanet') return null

  const periodDays = Number(input.exoplanetPeriodDays)
  const transitMidJd = Number(input.exoplanetTransitMidJd)
  const transitDurationHours = Number(input.exoplanetTransitDurationHours)
  if (!(periodDays > 0) || !Number.isFinite(periodDays)) {
    return { error: 'Exoplanet orbital period is required.' }
  }
  if (!Number.isFinite(transitMidJd)) {
    return { error: 'Exoplanet transit ephemeris (mid-transit JD) is required.' }
  }
  if (!(transitDurationHours > 0) || !Number.isFinite(transitDurationHours)) {
    return { error: 'Exoplanet transit duration is required.' }
  }
  const depthRaw = input.exoplanetDepthPct
  const depthPct =
    depthRaw == null || depthRaw === ''
      ? null
      : Number.isFinite(Number(depthRaw)) && Number(depthRaw) >= 0
        ? Number(depthRaw)
        : null

  return {
    periodDays,
    transitMidJd,
    transitDurationHours,
    depthPct,
    frameIntervalSeconds: resolveExoplanetFrameIntervalSeconds(input.frameIntervalSeconds),
    estimatedDurationSeconds: exoplanetEstimatedDurationSeconds(transitDurationHours),
  }
}

/** Next transit window at/after now for a stored queue row. */
export function exoplanetWindowFromQueueRow(
  row: {
    exoplanetPeriodDays?: number | null
    exoplanetTransitMidJd?: number | null
    exoplanetTransitDurationHours?: number | null
  },
  nowMs = Date.now()
) {
  const periodDays = row.exoplanetPeriodDays
  const transitMidJd = row.exoplanetTransitMidJd
  const transitDurationHours = row.exoplanetTransitDurationHours
  if (
    periodDays == null ||
    transitMidJd == null ||
    transitDurationHours == null ||
    !(periodDays > 0) ||
    !(transitDurationHours > 0)
  ) {
    return null
  }
  const midMs = nextTransitMidMs({ transitMidJd, periodDays, nowMs })
  if (midMs == null) return null
  return exoplanetTransitWindow({ midMs, transitDurationHours })
}
