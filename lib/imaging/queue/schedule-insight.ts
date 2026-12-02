import { dsoSessionDurationSeconds } from '@/lib/imaging-session-overhead'
import { subtractOccupiedFromFree } from '@/lib/imaging-queue-free-intervals'
import type { ProjectSubSessionOccupancy } from '@/lib/imaging-project-store'
import {
  altitudeSessionCoverageOk,
  firstAltitudeAllowedTimeMs,
  isAltitudeAllowed,
} from '@/lib/target-altitude'
import { PLANNED_START_EPSILON_MS } from '@/lib/imaging/planned-start-stability'
import { getTonightSchedulingWindow } from '@/lib/sunrise-window'
import { weatherPermittedCoverageMs, weatherCoverageOk, type TimeInterval } from '@/lib/tonight-weather-gate'
import { moonBlockedFilters } from '@/lib/moon-avoidance'
import { occultationExposurePlan } from '@/lib/occultation/plan'
import type { ImagingSequenceTemplate } from '@/lib/imaging/sequence-template'
import { exoplanetWindowFromQueueRow } from '@/lib/exoplanet/submission'
import { usesVariableStarSequenceTemplate } from '@/lib/imaging/sequence-template'

export type { ProjectSubSessionOccupancy }

export type ScheduleInsight = {
  status: 'scheduled' | 'unscheduled'
  plannedStartIso: string | null
  reasons: string[]
}

/** Same shape as queue rows used for placement (POST + reconcile). */
export type SchedulePendingRow = {
  id: string
  createdAt: string
  target?: string
  projectMode?: boolean
  raHours?: number | null
  decDeg?: number | null
  exposureSeconds: number
  count: number
  filterPlans?: Array<{ filterName: string; exposureSeconds: number; count: number }>
  estimatedDurationSeconds?: number
  ditherEnabled?: boolean
  status?: string
  plannedStartIso?: string | null
  /** Variable-star / exoplanet / occultation sessions are exempt from moon avoidance. */
  sequenceTemplate?: ImagingSequenceTemplate
  /** Predicted occultation instant. The only legal start is 22 minutes before this. */
  occultationEventIso?: string | null
  occultationDurationSeconds?: number | null
  /** Exoplanet Archive ephemeris for locked transit window. */
  exoplanetPeriodDays?: number | null
  exoplanetTransitMidJd?: number | null
  exoplanetTransitDurationHours?: number | null
}

type FreeInterval = { startMs: number; endMs: number }

type CommittedOccupancy = {
  target: string
  projectMode: boolean
  projectSessionIndex?: number
  startMs: number
  endMs: number
  durationSeconds: number
}

type SimulatedPlacement = {
  target: string
  startMs: number
  endMs: number
}

function formatDurationMs(ms: number): string {
  const totalMin = Math.max(0, Math.round(ms / 60_000))
  const h = Math.floor(totalMin / 60)
  const m = totalMin % 60
  if (h > 0 && m > 0) return `${h}h ${m}m`
  if (h > 0) return `${h}h`
  return `${m}m`
}

function summarizeFreeIntervals(intervals: FreeInterval[]): {
  count: number
  totalMs: number
  longestMs: number
} {
  let totalMs = 0
  let longestMs = 0
  for (const interval of intervals) {
    const len = Math.max(0, interval.endMs - interval.startMs)
    totalMs += len
    if (len > longestMs) longestMs = len
  }
  return { count: intervals.length, totalMs, longestMs }
}

function clipIntervalMs(interval: FreeInterval, windowStartMs: number, deadlineMs: number): number {
  const startMs = Math.max(interval.startMs, windowStartMs)
  const endMs = Math.min(interval.endMs, deadlineMs)
  return Math.max(0, endMs - startMs)
}

function buildUnscheduledReasons(input: {
  durationMs: number
  createdMs: number
  deadlineMs: number
  forecastCutoff: boolean
  queueIndex: number
  committedEarlierBeforeTarget: number
  freeIntervals: FreeInterval[]
  committedOccupancy: CommittedOccupancy[]
  simulatedPlacements: SimulatedPlacement[]
  reservedMsTonight: number
  failedByAltitudeRise: number
  failedByIntervalLength: number
  failedByAltitudeCoverage: number
  failedByWeatherCoverage: number
  failedByMoon: number
  moonBlockedFilterNames: string[]
  hasRaDec: boolean
}): string[] {
  const reasons: string[] = []
  const requiredLabel = formatDurationMs(input.durationMs)
  const free = summarizeFreeIntervals(input.freeIntervals)

  if (input.freeIntervals.length === 0) {
    reasons.push('No free scheduling window remains after earlier commitments and reservations.')
  } else if (free.longestMs < input.durationMs) {
    reasons.push(
      `Session needs ${requiredLabel} contiguous time; longest open slot tonight is ${formatDurationMs(free.longestMs)} (${free.count} gap${free.count === 1 ? '' : 's'}, ${formatDurationMs(free.totalMs)} total free).`
    )
  } else {
    reasons.push(
      `Session needs ${requiredLabel}; ${formatDurationMs(free.totalMs)} free across ${free.count} slot${free.count === 1 ? '' : 's'} but no start time satisfies altitude and weather rules.`
    )
  }

  if (input.reservedMsTonight > 0) {
    reasons.push(
      `${formatDurationMs(input.reservedMsTonight)} tonight is reserved while an in-progress multi-night project target is above 30° altitude.`
    )
  }

  for (const block of input.committedOccupancy) {
    const blockLabel = formatDurationMs(block.endMs - block.startMs)
    const startIso = new Date(block.startMs).toISOString()
    const endIso = new Date(block.endMs).toISOString()
    if (block.projectMode && block.projectSessionIndex != null) {
      reasons.push(
        `Earlier scheduled project "${block.target}" Session ${block.projectSessionIndex} blocks ${startIso}–${endIso} (~${blockLabel}).`
      )
    } else if (block.projectMode) {
      reasons.push(
        `Earlier scheduled project "${block.target}" blocks ${startIso}–${endIso} (~${blockLabel}).`
      )
    } else {
      reasons.push(
        `Earlier scheduled session "${block.target}" blocks ${startIso}–${endIso} (~${blockLabel}).`
      )
    }
  }

  for (const placed of input.simulatedPlacements) {
    reasons.push(
      `Earlier pending "${placed.target}" placed at ${new Date(placed.startMs).toISOString()}–${new Date(placed.endMs).toISOString()} (${formatDurationMs(placed.endMs - placed.startMs)}).`
    )
  }

  if (input.createdMs >= input.deadlineMs) {
    reasons.push(input.forecastCutoff
      ? 'Submitted after the two-hour forecast precipitation safety cutoff.'
      : 'Submitted after nautical-dawn scheduling cutoff.')
  }
  if (input.failedByAltitudeRise > 0) {
    reasons.push('Target does not rise above 30° in any remaining free interval.')
  }
  if (input.failedByAltitudeCoverage > 0) {
    reasons.push('Target altitude coverage is below 100% for required duration in remaining free intervals.')
  }
  if (input.failedByIntervalLength > 0 && input.freeIntervals.length > 0) {
    reasons.push(input.forecastCutoff
      ? 'Every remaining free interval is shorter than the session duration before the two-hour forecast precipitation safety cutoff.'
      : 'Every remaining free interval is shorter than session duration before nautical dawn.')
  }
  if (input.failedByWeatherCoverage > 0) {
    reasons.push('No remaining slot has weather-permitted coverage >= 90% of session duration.')
  }
  if (input.failedByMoon > 0) {
    const filters = input.moonBlockedFilterNames.length > 0 ? input.moonBlockedFilterNames.join(', ') : 'requested filters'
    reasons.push(
      `Moon is too close for filter(s) ${filters} during every otherwise-valid slot tonight (Lorentzian moon avoidance).`
    )
  }
  if (!input.hasRaDec && input.failedByAltitudeRise === 0 && input.failedByAltitudeCoverage === 0) {
    reasons.push('No RA/Dec on request; altitude rules not applied.')
  }

  if (input.queueIndex > 0) {
    if (input.committedEarlierBeforeTarget > 0) {
      reasons.push(
        `Evaluated in queue order after ${input.committedEarlierBeforeTarget} earlier session(s) with a committed start time tonight.`
      )
    } else {
      reasons.push(
        `${input.queueIndex} earlier submission(s) were tried first; unscheduled earlier rows do not consume time.`
      )
    }
  }

  if (reasons.length === 0) reasons.push('No schedulable interval satisfies all constraints.')
  return reasons
}

export function estimateDurationSeconds(
  req: Pick<
    SchedulePendingRow,
    | 'exposureSeconds'
    | 'count'
    | 'filterPlans'
    | 'estimatedDurationSeconds'
    | 'ditherEnabled'
    | 'raHours'
    | 'plannedStartIso'
    | 'sequenceTemplate'
    | 'occultationEventIso'
    | 'occultationDurationSeconds'
    | 'exoplanetPeriodDays'
    | 'exoplanetTransitMidJd'
    | 'exoplanetTransitDurationHours'
  >
): number {
  if (req.sequenceTemplate === 'asteroid_occultation') {
    if (typeof req.estimatedDurationSeconds === 'number' && Number.isFinite(req.estimatedDurationSeconds)) {
      return Math.max(60, req.estimatedDurationSeconds)
    }
    const eventMs = Date.parse(req.occultationEventIso ?? '')
    if (Number.isFinite(eventMs)) {
      return occultationExposurePlan(
        eventMs,
        req.occultationDurationSeconds ?? null,
        req.exposureSeconds
      ).estimatedDurationSeconds
    }
  }
  if (req.sequenceTemplate === 'exoplanet') {
    if (typeof req.estimatedDurationSeconds === 'number' && Number.isFinite(req.estimatedDurationSeconds)) {
      return Math.max(60, req.estimatedDurationSeconds)
    }
    const window = exoplanetWindowFromQueueRow(req)
    if (window) return window.estimatedDurationSeconds
  }
  if (typeof req.estimatedDurationSeconds === 'number' && Number.isFinite(req.estimatedDurationSeconds)) {
    return Math.max(60, req.estimatedDurationSeconds)
  }
  const plans =
    Array.isArray(req.filterPlans) && req.filterPlans.length > 0
      ? req.filterPlans.map((p) => ({
          filterName: p.filterName,
          exposureSeconds: Number(p.exposureSeconds),
          count: Number(p.count),
        }))
      : [
          {
            filterName: 'L',
            exposureSeconds: Number(req.exposureSeconds),
            count: Number(req.count),
          },
        ]
  const startMs =
    req.plannedStartIso != null && Number.isFinite(Date.parse(req.plannedStartIso))
      ? Date.parse(req.plannedStartIso)
      : undefined
  const fromPlans = dsoSessionDurationSeconds({
    filterPlans: plans,
    ditherEnabled:
      req.sequenceTemplate !== 'variable_star' &&
      req.sequenceTemplate !== 'asteroid_occultation' &&
      req.ditherEnabled === true,
    raHours: typeof req.raHours === 'number' ? req.raHours : undefined,
    startMs,
  })
  return Math.max(60, Math.round(fromPlans))
}

function fixedOccultationInsight(
  req: SchedulePendingRow,
  freeIntervals: FreeInterval[],
  weatherPermittedIntervals: TimeInterval[],
  nowMs: number,
  windowStartMs: number,
  deadlineMs: number
): ScheduleInsight {
  const eventMs = Date.parse(req.occultationEventIso ?? '')
  if (!Number.isFinite(eventMs)) {
    return {
      status: 'unscheduled',
      plannedStartIso: null,
      reasons: ['Occultation event time is missing.'],
    }
  }
  const startMs = occultationExposurePlan(eventMs, req.occultationDurationSeconds ?? null).plannedStartMs
  const endMs = startMs + estimateDurationSeconds(req) * 1000
  if (endMs <= nowMs) {
    return {
      status: 'unscheduled',
      plannedStartIso: null,
      reasons: ['The occultation window has already ended.'],
    }
  }
  if (endMs > deadlineMs) {
    return {
      status: 'unscheduled',
      plannedStartIso: null,
      reasons: ['The occultation window ends after the safe scheduling cutoff (nautical dawn or two hours before forecast precipitation).'],
    }
  }
  if (startMs < windowStartMs && nowMs < windowStartMs) {
    return {
      status: 'unscheduled',
      plannedStartIso: null,
      reasons: ["The 30-minute lead starts before tonight's scheduling window."],
    }
  }
  const hasRaDec =
    typeof req.raHours === 'number' &&
    Number.isFinite(req.raHours) &&
    typeof req.decDeg === 'number' &&
    Number.isFinite(req.decDeg)
  if (hasRaDec && !altitudeSessionCoverageOk(req.raHours!, req.decDeg!, startMs, endMs)) {
    return {
      status: 'unscheduled',
      plannedStartIso: null,
      reasons: ['Star altitude stays below 30° for part of the fixed occultation window.'],
    }
  }
  const weatherCoveredMs = weatherPermittedCoverageMs(weatherPermittedIntervals, startMs, endMs)
  const durationMs = endMs - startMs
  if (!weatherCoverageOk(weatherPermittedIntervals, startMs, endMs)) {
    const pct = durationMs > 0 ? (weatherCoveredMs / durationMs) * 100 : 0
    return {
      status: 'unscheduled',
      plannedStartIso: null,
      reasons: [
        `Weather-permitted coverage over the fixed occultation window is ${pct.toFixed(0)}% (required >= 90%).`,
      ],
    }
  }
  const occupyStart = Math.max(startMs, nowMs, windowStartMs)
  const holder = freeIntervals.find((interval) => occupyStart >= interval.startMs && endMs <= interval.endMs)
  if (!holder) {
    return {
      status: 'unscheduled',
      plannedStartIso: null,
      reasons: ['The fixed occultation window is blocked by another session.'],
    }
  }
  return {
    status: 'scheduled',
    plannedStartIso: new Date(startMs).toISOString(),
    reasons: ['Scheduled at the fixed occultation start, 22 minutes before the event.'],
  }
}

function fixedExoplanetInsight(
  req: SchedulePendingRow,
  freeIntervals: FreeInterval[],
  weatherPermittedIntervals: TimeInterval[],
  nowMs: number,
  windowStartMs: number,
  deadlineMs: number
): ScheduleInsight {
  const window = exoplanetWindowFromQueueRow(req, nowMs)
  if (!window) {
    return {
      status: 'unscheduled',
      plannedStartIso: null,
      reasons: ['Exoplanet transit ephemeris is missing or invalid.'],
    }
  }
  const startMs = window.plannedStartMs
  const endMs = window.sessionEndMs
  if (endMs <= nowMs) {
    return {
      status: 'unscheduled',
      plannedStartIso: null,
      reasons: ['The exoplanet transit window has already ended.'],
    }
  }
  if (endMs > deadlineMs) {
    return {
      status: 'unscheduled',
      plannedStartIso: null,
      reasons: [
        'The exoplanet transit window ends after the safe scheduling cutoff (nautical dawn or two hours before forecast precipitation).',
      ],
    }
  }
  if (startMs < windowStartMs && nowMs < windowStartMs) {
    return {
      status: 'unscheduled',
      plannedStartIso: null,
      reasons: ["The T−30m lead starts before tonight's scheduling window."],
    }
  }
  const hasRaDec =
    typeof req.raHours === 'number' &&
    Number.isFinite(req.raHours) &&
    typeof req.decDeg === 'number' &&
    Number.isFinite(req.decDeg)
  if (hasRaDec && !altitudeSessionCoverageOk(req.raHours!, req.decDeg!, startMs, endMs)) {
    return {
      status: 'unscheduled',
      plannedStartIso: null,
      reasons: ['Star altitude stays below 30° for part of the fixed exoplanet transit window.'],
    }
  }
  const weatherCoveredMs = weatherPermittedCoverageMs(weatherPermittedIntervals, startMs, endMs)
  const durationMs = endMs - startMs
  if (!weatherCoverageOk(weatherPermittedIntervals, startMs, endMs)) {
    const pct = durationMs > 0 ? (weatherCoveredMs / durationMs) * 100 : 0
    return {
      status: 'unscheduled',
      plannedStartIso: null,
      reasons: [
        `Weather-permitted coverage over the fixed exoplanet window is ${pct.toFixed(0)}% (required >= 90%).`,
      ],
    }
  }
  const occupyStart = Math.max(startMs, nowMs, windowStartMs)
  const holder = freeIntervals.find((interval) => occupyStart >= interval.startMs && endMs <= interval.endMs)
  if (!holder) {
    return {
      status: 'unscheduled',
      plannedStartIso: null,
      reasons: ['The fixed exoplanet transit window is blocked by another session.'],
    }
  }
  return {
    status: 'scheduled',
    plannedStartIso: new Date(startMs).toISOString(),
    reasons: ['Scheduled at ingress − 30 minutes for the next transit.'],
  }
}

/**
 * Single source of truth for “can this session be placed tonight?” used by POST and reconcile.
 * `targetId` — which row to return insight for. Other pending rows are simulated in submission order.
 */
export type ComputeScheduleInsightOptions = {
  /** Forecast precipitation cutoff, already reduced by the two-hour finish buffer. */
  schedulingEndMs?: number
  /** Time reserved for an in-progress project target while it is ≥30° (other sessions may not use). */
  reservedIntervals?: Array<{ startMs: number; endMs: number }>
  /**
   * Extra time kept free *before* each reserved interval so a session that overruns its estimate
   * cannot push the project past its planned start. Delivery applies the same margin.
   */
  reservedStartMarginMs?: number
  /** Tonight's project sub-sessions (actual start + duration), not full multi-night queue estimate. */
  projectSubSessions?: ProjectSubSessionOccupancy[]
  /**
   * Planned start already published for `targetId`. Kept when it still satisfies every rule, so
   * reconcile does not rewrite an equivalent start (and append an audit line) on every poll.
   */
  preferredStartMsForTarget?: number
}

export function computeScheduleInsight(
  pending: SchedulePendingRow[],
  targetId: string,
  weatherPermittedIntervals: TimeInterval[],
  options?: ComputeScheduleInsightOptions
): ScheduleInsight {
  const now = new Date()
  const nowMs = now.getTime()
  const window = getTonightSchedulingWindow(now)
  const windowStartMs = window.nauticalDuskUtc.getTime()
  const deadlineMs = Math.min(window.nauticalDawnUtc.getTime(), options?.schedulingEndMs ?? Infinity)
  let freeIntervals: FreeInterval[] = [{ startMs: Math.max(nowMs, windowStartMs), endMs: deadlineMs }]
  const reservedIntervals = options?.reservedIntervals ?? []
  const reservedStartMarginMs = Math.max(0, options?.reservedStartMarginMs ?? 0)
  let reservedMsTonight = 0
  for (const occupied of reservedIntervals) {
    /* Report the real reservation, but keep the margin free so an overrun cannot delay it. */
    reservedMsTonight += clipIntervalMs(occupied, windowStartMs, deadlineMs)
    freeIntervals = subtractOccupiedFromFree(freeIntervals, {
      startMs: occupied.startMs - reservedStartMarginMs,
      endMs: occupied.endMs,
    })
  }
  const publishedStartMsForTarget =
    options?.preferredStartMsForTarget != null &&
    Number.isFinite(options.preferredStartMsForTarget)
      ? options.preferredStartMsForTarget
      : null
  const ordered = [...pending].sort((a, b) => a.createdAt.localeCompare(b.createdAt))
  const queueIndex = ordered.findIndex((r) => r.id === targetId)
  const projectSubSessions = options?.projectSubSessions ?? []
  const committedEarlierBeforeTarget = ordered.reduce((acc, r, i) => {
    if (i >= queueIndex || queueIndex < 0) return acc
    if (r.projectMode === true) {
      return projectSubSessions.some((b) => b.projectId === r.id) ? acc + 1 : acc
    }
    if (r.status !== 'scheduled' || r.plannedStartIso == null) return acc
    const t = Date.parse(r.plannedStartIso)
    if (!Number.isFinite(t)) return acc
    return acc + 1
  }, 0)

  const committedOccupancy: CommittedOccupancy[] = []
  for (const block of projectSubSessions) {
    const projectQueueIndex = ordered.findIndex((r) => r.id === block.projectId)
    if (queueIndex >= 0 && projectQueueIndex >= 0 && projectQueueIndex < queueIndex) {
      const durationSeconds = Math.max(60, Math.round((block.endMs - block.startMs) / 1000))
      committedOccupancy.push({
        target: block.target,
        projectMode: true,
        projectSessionIndex: block.nightIndex,
        startMs: block.startMs,
        endMs: block.endMs,
        durationSeconds,
      })
    }
    freeIntervals = subtractOccupiedFromFree(freeIntervals, {
      startMs: block.startMs,
      endMs: block.endMs,
    })
  }

  for (let i = 0; i < ordered.length; i += 1) {
    const r = ordered[i]!
    if (r.projectMode === true) continue
    if (r.status !== 'scheduled' || r.plannedStartIso == null) continue
    const pStart = Date.parse(r.plannedStartIso)
    if (!Number.isFinite(pStart)) continue
    const durationSeconds = estimateDurationSeconds(r)
    const pEnd = pStart + durationSeconds * 1000
    /* Past windows no longer occupy free time — they must be re-placed below. */
    if (pEnd <= nowMs) continue
    const overlapStart = Math.max(pStart, windowStartMs)
    const overlapEnd = Math.min(pEnd, deadlineMs)
    if (overlapEnd <= overlapStart) continue
    if (queueIndex < 0 || i < queueIndex) {
      committedOccupancy.push({
        target: r.target?.trim() || r.id,
        projectMode: false,
        startMs: overlapStart,
        endMs: overlapEnd,
        durationSeconds,
      })
    }
    freeIntervals = subtractOccupiedFromFree(freeIntervals, { startMs: overlapStart, endMs: overlapEnd })
  }

  const occultationRows = ordered
    .filter((row) => row.sequenceTemplate === 'asteroid_occultation')
    .sort((a, b) => {
      const aMs = Date.parse(a.occultationEventIso ?? '')
      const bMs = Date.parse(b.occultationEventIso ?? '')
      if (Number.isFinite(aMs) && Number.isFinite(bMs) && aMs !== bMs) return aMs - bMs
      return a.createdAt.localeCompare(b.createdAt)
    })
  const occultationInsight = new Map<string, ScheduleInsight>()
  for (const row of occultationRows) {
    const committed =
      row.id !== targetId &&
      row.status === 'scheduled' &&
      row.plannedStartIso != null &&
      Number.isFinite(Date.parse(row.plannedStartIso)) &&
      Date.parse(row.plannedStartIso) + estimateDurationSeconds(row) * 1000 > nowMs
    if (committed) {
      occultationInsight.set(row.id, {
        status: 'scheduled',
        plannedStartIso: row.plannedStartIso ?? null,
        reasons: ['Scheduled at the fixed occultation start, 22 minutes before the event.'],
      })
      continue
    }
    const decision = fixedOccultationInsight(
      row,
      freeIntervals,
      weatherPermittedIntervals,
      nowMs,
      windowStartMs,
      deadlineMs
    )
    occultationInsight.set(row.id, decision)
    if (decision.status === 'scheduled' && decision.plannedStartIso) {
      const startMs = Date.parse(decision.plannedStartIso)
      freeIntervals = subtractOccupiedFromFree(freeIntervals, {
        startMs,
        endMs: startMs + estimateDurationSeconds(row) * 1000,
      })
    }
  }

  const exoplanetRows = ordered
    .filter((row) => row.sequenceTemplate === 'exoplanet')
    .sort((a, b) => a.createdAt.localeCompare(b.createdAt))
  const exoplanetInsight = new Map<string, ScheduleInsight>()
  for (const row of exoplanetRows) {
    const publishedStartMs =
      row.id === targetId && publishedStartMsForTarget != null
        ? publishedStartMsForTarget
        : row.plannedStartIso != null && Number.isFinite(Date.parse(row.plannedStartIso))
          ? Date.parse(row.plannedStartIso)
          : null
    const publishedEndMs =
      publishedStartMs != null
        ? publishedStartMs + estimateDurationSeconds(row) * 1000
        : null
    // Keep a still-active locked window. Re-running nextTransitMidMs after mid-transit
    // would jump to the next orbit and unschedule an in-progress / soon-to-start session.
    const keepPublished =
      publishedStartMs != null &&
      publishedEndMs != null &&
      publishedEndMs > nowMs &&
      (row.id === targetId
        ? publishedStartMsForTarget != null
        : row.status === 'scheduled')
    if (keepPublished) {
      exoplanetInsight.set(row.id, {
        status: 'scheduled',
        plannedStartIso: new Date(publishedStartMs!).toISOString(),
        reasons: ['Scheduled at ingress − 30 minutes for the next transit.'],
      })
      if (row.id !== targetId) {
        freeIntervals = subtractOccupiedFromFree(freeIntervals, {
          startMs: publishedStartMs!,
          endMs: publishedEndMs!,
        })
      }
      continue
    }
    const decision = fixedExoplanetInsight(
      row,
      freeIntervals,
      weatherPermittedIntervals,
      nowMs,
      windowStartMs,
      deadlineMs
    )
    exoplanetInsight.set(row.id, decision)
    if (decision.status === 'scheduled' && decision.plannedStartIso) {
      const startMs = Date.parse(decision.plannedStartIso)
      freeIntervals = subtractOccupiedFromFree(freeIntervals, {
        startMs,
        endMs: startMs + estimateDurationSeconds(row) * 1000,
      })
    }
  }

  const targetRow = ordered.find((row) => row.id === targetId)
  if (targetRow?.sequenceTemplate === 'asteroid_occultation') {
    return (
      occultationInsight.get(targetId) ?? {
        status: 'unscheduled',
        plannedStartIso: null,
        reasons: ['Occultation event time is missing.'],
      }
    )
  }
  if (targetRow?.sequenceTemplate === 'exoplanet') {
    return (
      exoplanetInsight.get(targetId) ?? {
        status: 'unscheduled',
        plannedStartIso: null,
        reasons: ['Exoplanet transit ephemeris is missing or invalid.'],
      }
    )
  }

  const simulatedPlacements: SimulatedPlacement[] = []

  for (let reqIndex = 0; reqIndex < ordered.length; reqIndex += 1) {
    const req = ordered[reqIndex]!
    if (req.projectMode === true) continue
    if (req.sequenceTemplate === 'asteroid_occultation') continue
    if (req.sequenceTemplate === 'exoplanet') continue
    if (
      req.status === 'scheduled' &&
      req.plannedStartIso != null &&
      Number.isFinite(Date.parse(req.plannedStartIso))
    ) {
      const existingStart = Date.parse(req.plannedStartIso!)
      const existingEnd = existingStart + estimateDurationSeconds(req) * 1000
      /* Keep only still-future (or overlapping now) commitments; past slots replan. */
      if (Number.isFinite(existingEnd) && existingEnd > nowMs) continue
    }
    const durationMs = estimateDurationSeconds(req) * 1000
    const createdMs = Number.isFinite(Date.parse(req.createdAt)) ? Date.parse(req.createdAt) : nowMs
    let placement: { startMs: number; endMs: number } | null = null
    let placementContext:
      | {
          intervalStartMs: number
          baselineStartMs: number
          riseAtMs: number | null
          weatherCoveragePct: number
        }
      | null = null
    let failedByAltitudeRise = 0
    let failedByIntervalLength = 0
    let failedByAltitudeCoverage = 0
    let failedByWeatherCoverage = 0
    let failedByMoon = 0
    const moonBlockedFilterNames = new Set<string>()
    const hasRaDec =
      typeof req.raHours === 'number' &&
      Number.isFinite(req.raHours) &&
      typeof req.decDeg === 'number' &&
      Number.isFinite(req.decDeg)
    const moonExempt = usesVariableStarSequenceTemplate(req.sequenceTemplate)

    const moonBlockedForWindow = (startMs: number, endMs: number): string[] => {
      if (moonExempt || !hasRaDec || !req.filterPlans?.length) return []
      return moonBlockedFilters(req.filterPlans, req.raHours!, req.decDeg!, startMs, endMs)
    }

    const tryStartCandidateMs = (
      interval: { startMs: number; endMs: number },
      candidateStartMs: number
    ): {
      startMs: number
      endMs: number
      riseAtMs: number | null
      weatherCoveragePct: number
      baselineStartMs: number
    } | null => {
      const baselineStartMs = Math.max(interval.startMs, createdMs, nowMs, windowStartMs)
      if (candidateStartMs < baselineStartMs) return null
      let startMs = candidateStartMs
      let riseAtMs: number | null = null
      if (hasRaDec) {
        const riseAt = firstAltitudeAllowedTimeMs(req.raHours!, req.decDeg!, startMs, interval.endMs)
        if (riseAt == null) return null
        riseAtMs = riseAt > candidateStartMs ? riseAt : null
        startMs = riseAt
      }
      const endMs = startMs + durationMs
      if (endMs > interval.endMs || endMs > deadlineMs) return null
      const weatherCoveredMs = weatherPermittedCoverageMs(weatherPermittedIntervals, startMs, endMs)
      const weatherCoveragePct = durationMs > 0 ? (weatherCoveredMs / durationMs) * 100 : 0
      if (!weatherCoverageOk(weatherPermittedIntervals, startMs, endMs)) return null
      if (hasRaDec && !altitudeSessionCoverageOk(req.raHours!, req.decDeg!, startMs, endMs)) return null
      if (moonBlockedForWindow(startMs, endMs).length > 0) return null
      return { startMs, endMs, riseAtMs, weatherCoveragePct, baselineStartMs }
    }

    /**
     * Validate an already-published planned start so a still-valid placement is not rewritten every
     * poll. Only starts that have not come due yet qualify: the schedule strip and the occupancy of
     * later rows are both derived from this value, so an overdue start would understate when the
     * session actually ends and must be re-placed.
     */
    const keepPublishedStartMs = (
      publishedStartMs: number
    ): { startMs: number; endMs: number; weatherCoveragePct: number } | null => {
      if (publishedStartMs < nowMs - PLANNED_START_EPSILON_MS) return null
      const startMs = Math.max(publishedStartMs, nowMs)
      const endMs = startMs + durationMs
      if (endMs > deadlineMs) return null
      const holder = freeIntervals.find((i) => startMs >= i.startMs && endMs <= i.endMs)
      if (!holder) return null
      const weatherCoveredMs = weatherPermittedCoverageMs(weatherPermittedIntervals, startMs, endMs)
      if (!weatherCoverageOk(weatherPermittedIntervals, startMs, endMs)) return null
      if (hasRaDec && !altitudeSessionCoverageOk(req.raHours!, req.decDeg!, startMs, endMs)) {
        return null
      }
      if (moonBlockedForWindow(startMs, endMs).length > 0) return null
      return {
        startMs: publishedStartMs,
        endMs: publishedStartMs + durationMs,
        weatherCoveragePct: durationMs > 0 ? (weatherCoveredMs / durationMs) * 100 : 0,
      }
    }

    for (const interval of freeIntervals) {
      const baselineStartMs = Math.max(interval.startMs, createdMs, nowMs, windowStartMs)
      const intervalDeadline = Math.min(interval.endMs, deadlineMs)
      const lastStartMs = intervalDeadline - durationMs
      if (lastStartMs < baselineStartMs) {
        failedByIntervalLength += 1
        continue
      }

      const searchStepMs = 5 * 60 * 1000
      let chosen: ReturnType<typeof tryStartCandidateMs> = null
      for (let cand = baselineStartMs; cand <= lastStartMs; cand += searchStepMs) {
        const trial = tryStartCandidateMs(interval, cand)
        if (trial) {
          chosen = trial
          break
        }
      }

      if (chosen) {
        placement = { startMs: chosen.startMs, endMs: chosen.endMs }
        placementContext = {
          intervalStartMs: interval.startMs,
          baselineStartMs: chosen.baselineStartMs,
          riseAtMs: chosen.riseAtMs,
          weatherCoveragePct: chosen.weatherCoveragePct,
        }
        break
      }

      if (!chosen) {
        let startMs = baselineStartMs
        if (hasRaDec) {
          const riseAt = firstAltitudeAllowedTimeMs(req.raHours!, req.decDeg!, startMs, interval.endMs)
          if (riseAt == null) {
            failedByAltitudeRise += 1
            continue
          }
          startMs = riseAt
        }
        const endMs = startMs + durationMs
        if (endMs > interval.endMs || endMs > deadlineMs) {
          failedByIntervalLength += 1
          continue
        }
        if (!weatherCoverageOk(weatherPermittedIntervals, startMs, endMs)) {
          failedByWeatherCoverage += 1
          continue
        }
        if (hasRaDec && !altitudeSessionCoverageOk(req.raHours!, req.decDeg!, startMs, endMs)) {
          failedByAltitudeCoverage += 1
          continue
        }
        const blocked = moonBlockedForWindow(startMs, endMs)
        if (blocked.length > 0) {
          failedByMoon += 1
          blocked.forEach((f) => moonBlockedFilterNames.add(f))
        }
      }
    }

    if (req.id === targetId && publishedStartMsForTarget != null) {
      const kept = keepPublishedStartMs(publishedStartMsForTarget)
      /* Only give up the published start when the fresh search found a materially earlier slot. */
      if (kept && (placement == null || kept.startMs <= placement.startMs + PLANNED_START_EPSILON_MS)) {
        placement = { startMs: kept.startMs, endMs: kept.endMs }
        placementContext = {
          intervalStartMs: kept.startMs,
          baselineStartMs: kept.startMs,
          riseAtMs: null,
          weatherCoveragePct: kept.weatherCoveragePct,
        }
      }
    }

    if (req.id === targetId) {
      if (!placement) {
        return {
          status: 'unscheduled',
          plannedStartIso: null,
          reasons: buildUnscheduledReasons({
            durationMs,
            createdMs,
            deadlineMs,
            forecastCutoff: deadlineMs < window.nauticalDawnUtc.getTime(),
            queueIndex,
            committedEarlierBeforeTarget,
            freeIntervals,
            committedOccupancy,
            simulatedPlacements,
            reservedMsTonight,
            failedByAltitudeRise,
            failedByIntervalLength,
            failedByAltitudeCoverage,
            failedByWeatherCoverage,
            failedByMoon,
            moonBlockedFilterNames: Array.from(moonBlockedFilterNames),
            hasRaDec,
          }),
        }
      }

      const reasons: string[] = []
      if (queueIndex > 0 && committedEarlierBeforeTarget > 0) {
        reasons.push(
          `Placed after ${committedEarlierBeforeTarget} earlier session(s) with a committed scheduled time tonight.`
        )
      }
      if (placementContext) {
        if (placementContext.intervalStartMs > nowMs) {
          reasons.push(`Earliest free queue slot opens at ${new Date(placementContext.intervalStartMs).toISOString()}.`)
        }
        if (placementContext.riseAtMs != null && placementContext.riseAtMs > placementContext.baselineStartMs) {
          reasons.push(`Target reaches 30° at ${new Date(placementContext.riseAtMs).toISOString()}.`)
        }
        reasons.push(
          `Weather-permitted coverage over session window is ${placementContext.weatherCoveragePct.toFixed(0)}% (required >= 90%).`
        )
      }
      if (typeof req.raHours === 'number' && Number.isFinite(req.raHours) && typeof req.decDeg === 'number' && Number.isFinite(req.decDeg)) {
        const altNow = isAltitudeAllowed(req.raHours, req.decDeg)
        if (!altNow.ok) reasons.push(`Target currently below 30° (${altNow.altitudeDeg.toFixed(1)}°).`)
      }
      if (reasons.length === 0) reasons.push('Scheduled at earliest available slot under current rules.')
      return { status: 'scheduled', plannedStartIso: new Date(placement.startMs).toISOString(), reasons }
    }

    if (!placement) continue
    if (queueIndex >= 0 && reqIndex < queueIndex) {
      simulatedPlacements.push({
        target: req.target?.trim() || req.id,
        startMs: placement.startMs,
        endMs: placement.endMs,
      })
    }
    freeIntervals = subtractOccupiedFromFree(freeIntervals, placement)
  }

  return {
    status: 'unscheduled',
    plannedStartIso: null,
    reasons: ['Could not compute schedule placement for this session.'],
  }
}
