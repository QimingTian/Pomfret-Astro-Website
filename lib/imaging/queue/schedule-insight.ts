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
import type { ImagingSequenceTemplate } from '@/lib/imaging/sequence-template'
import { exoplanetWindowFromQueueRow } from '@/lib/exoplanet/submission'
import { usesVariableStarSequenceTemplate } from '@/lib/imaging/sequence-template'
import { currentObservatorySite } from '@/lib/observatory-site-scope'
import { currentSchedulingCustomization } from '@/lib/site-scheduling-customization'

function siteClock(ms: number): string {
  return new Date(ms).toLocaleString('en-US', {
    timeZone: currentObservatorySite().timezone,
    month: 'short',
    day: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  })
}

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
  /** Target °C, or `null` for No Cooling (−10 min overhead when recomputing from plans). */
  cameraCoolingTempC?: number | null
  status?: string
  plannedStartIso?: string | null
  /** Variable-star / exoplanet sessions are exempt from moon avoidance. */
  sequenceTemplate?: ImagingSequenceTemplate
  /** Legacy occultation fields kept for old queue rows; scheduling treats them as unavailable. */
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
    reasons.push('No free time remains tonight after earlier sessions and reservations.')
  } else if (free.longestMs < input.durationMs) {
    reasons.push(
      `This session needs ${requiredLabel} in one block. The longest open slot tonight is ${formatDurationMs(free.longestMs)}. There ${free.count === 1 ? 'is' : 'are'} ${free.count} gap${free.count === 1 ? '' : 's'}, ${formatDurationMs(free.totalMs)} free in total.`
    )
  } else {
    reasons.push(
      `This session needs ${requiredLabel}. Tonight has ${formatDurationMs(free.totalMs)} free across ${free.count} slot${free.count === 1 ? '' : 's'}.`
    )
  }

  if (input.reservedMsTonight > 0) {
    reasons.push(
      `${formatDurationMs(input.reservedMsTonight)} tonight is held while a project already imaging stays above 30°.`
    )
  }

  for (const block of input.committedOccupancy) {
    const blockLabel = formatDurationMs(block.endMs - block.startMs)
    if (block.projectMode && block.projectSessionIndex != null) {
      reasons.push(
        `${block.target} Session ${block.projectSessionIndex} is already scheduled and occupies ${siteClock(block.startMs)} to ${siteClock(block.endMs)}, about ${blockLabel}.`
      )
    } else if (block.projectMode) {
      reasons.push(
        `${block.target} is already scheduled and occupies ${siteClock(block.startMs)} to ${siteClock(block.endMs)}, about ${blockLabel}.`
      )
    } else {
      reasons.push(
        `${block.target} is already scheduled and occupies ${siteClock(block.startMs)} to ${siteClock(block.endMs)}, about ${blockLabel}.`
      )
    }
  }

  for (const placed of input.simulatedPlacements) {
    reasons.push(
      `${placed.target} is earlier in the queue and is placed from ${siteClock(placed.startMs)} to ${siteClock(placed.endMs)}, about ${formatDurationMs(placed.endMs - placed.startMs)}.`
    )
  }

  if (input.createdMs >= input.deadlineMs) {
    reasons.push(input.forecastCutoff
      ? 'This session was submitted after the two-hour cutoff before forecast rain or snow.'
      : 'This session was submitted after the nautical-dawn cutoff.')
  }
  if (input.failedByAltitudeRise > 0) {
    reasons.push('The target does not rise above 30° in any remaining free time.')
  }
  if (input.failedByAltitudeCoverage > 0) {
    reasons.push('The target does not stay above 30° for the whole session in the remaining free time.')
  }
  if (input.failedByIntervalLength > 0 && input.freeIntervals.length > 0) {
    reasons.push(input.forecastCutoff
      ? 'Every remaining free slot before the rain cutoff is shorter than this session.'
      : 'Every remaining free slot before nautical dawn is shorter than this session.')
  }
  if (input.failedByWeatherCoverage > 0) {
    const need = Math.round(currentSchedulingCustomization().weatherCoverageFraction * 100)
    reasons.push(`No remaining slot has clear weather for at least ${need}% of the session.`)
  }
  if (input.failedByMoon > 0) {
    const filters = input.moonBlockedFilterNames.length > 0 ? input.moonBlockedFilterNames.join(', ') : 'requested filters'
    reasons.push(
      `The Moon is too close for ${filters} in every slot that would otherwise work tonight.`
    )
  }
  if (!input.hasRaDec && input.failedByAltitudeRise === 0 && input.failedByAltitudeCoverage === 0) {
    reasons.push('This session has no coordinates, so the altitude rule was not applied.')
  }

  if (input.queueIndex > 0) {
    if (input.committedEarlierBeforeTarget > 0) {
      reasons.push(
        `Checked after ${input.committedEarlierBeforeTarget} earlier session${input.committedEarlierBeforeTarget === 1 ? '' : 's'} that already had a start time tonight.`
      )
    } else {
      reasons.push(
        `${input.queueIndex} earlier submission${input.queueIndex === 1 ? ' was' : 's were'} checked first. An earlier session that is not scheduled does not take time.`
      )
    }
  }

  if (reasons.length === 0) {
    reasons.push(
      `This session needs ${requiredLabel}. No remaining start was accepted, and the altitude, weather, and Moon checks did not record which rule failed.`
    )
  }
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
    | 'cameraCoolingTempC'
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
      req.ditherEnabled === true,
    cameraCoolingTempC: req.cameraCoolingTempC,
    raHours: typeof req.raHours === 'number' ? req.raHours : undefined,
    startMs,
  })
  return Math.max(60, Math.round(fromPlans))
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
        deadlineMs < getTonightSchedulingWindow(new Date(nowMs)).nauticalDawnUtc.getTime()
          ? 'The exoplanet transit window ends after the two-hour cutoff before forecast rain or snow.'
          : 'The exoplanet transit window ends after the nautical-dawn cutoff.',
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
        `Clear weather covers ${pct.toFixed(0)}% of the exoplanet window. The requirement is ${Math.round(currentSchedulingCustomization().weatherCoverageFraction * 100)}%.`,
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
    // FIFO: only earlier queue peers (or on-board projects not in this pending list) occupy
    // free time. A later-scheduled row must not block a higher-priority target.
    const occupiesForTarget =
      projectQueueIndex < 0 || queueIndex < 0 || projectQueueIndex < queueIndex
    if (!occupiesForTarget) continue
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
    // Later FIFO peers are re-placed after this target — ignore their old slots.
    if (queueIndex >= 0 && i >= queueIndex) continue
    const pStart = Date.parse(r.plannedStartIso)
    if (!Number.isFinite(pStart)) continue
    const durationSeconds = estimateDurationSeconds(r)
    const pEnd = pStart + durationSeconds * 1000
    /* Past windows no longer occupy free time — they must be re-placed below. */
    if (pEnd <= nowMs) continue
    const overlapStart = Math.max(pStart, windowStartMs)
    const overlapEnd = Math.min(pEnd, deadlineMs)
    if (overlapEnd <= overlapStart) continue
    committedOccupancy.push({
      target: r.target?.trim() || r.id,
      projectMode: false,
      startMs: overlapStart,
      endMs: overlapEnd,
      durationSeconds,
    })
    freeIntervals = subtractOccupiedFromFree(freeIntervals, { startMs: overlapStart, endMs: overlapEnd })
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
    const exoIndex = ordered.findIndex((r) => r.id === row.id)
    const exoOccupiesForTarget =
      row.id === targetId || queueIndex < 0 || exoIndex < 0 || exoIndex < queueIndex
    if (keepPublished) {
      exoplanetInsight.set(row.id, {
        status: 'scheduled',
        plannedStartIso: new Date(publishedStartMs!).toISOString(),
        reasons: ['Scheduled at ingress − 30 minutes for the next transit.'],
      })
      if (row.id !== targetId && exoOccupiesForTarget) {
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
    if (decision.status === 'scheduled' && decision.plannedStartIso && exoOccupiesForTarget) {
      const startMs = Date.parse(decision.plannedStartIso)
      freeIntervals = subtractOccupiedFromFree(freeIntervals, {
        startMs,
        endMs: startMs + estimateDurationSeconds(row) * 1000,
      })
    }
  }

  const targetRow = ordered.find((row) => row.id === targetId)
  if (targetRow?.sequenceTemplate === 'asteroid_occultation') {
    return {
      status: 'unscheduled',
      plannedStartIso: null,
      reasons: ['Asteroid occultation sessions are unavailable.'],
    }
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
          `Placed after ${committedEarlierBeforeTarget} earlier session${committedEarlierBeforeTarget === 1 ? '' : 's'} that already had a start time tonight.`
        )
      }
      if (placementContext) {
        if (placementContext.intervalStartMs > nowMs) {
          reasons.push(`The earliest free time opens at ${siteClock(placementContext.intervalStartMs)}.`)
        }
        if (placementContext.riseAtMs != null && placementContext.riseAtMs > placementContext.baselineStartMs) {
          reasons.push(`The target reaches 30° at ${siteClock(placementContext.riseAtMs)}.`)
        }
        reasons.push(
          `Clear weather covers ${placementContext.weatherCoveragePct.toFixed(0)}% of this session. The requirement is ${Math.round(currentSchedulingCustomization().weatherCoverageFraction * 100)}%.`
        )
      }
      if (typeof req.raHours === 'number' && Number.isFinite(req.raHours) && typeof req.decDeg === 'number' && Number.isFinite(req.decDeg)) {
        const altNow = isAltitudeAllowed(req.raHours, req.decDeg)
        if (!altNow.ok) reasons.push(`The target is currently at ${altNow.altitudeDeg.toFixed(1)}°, below the 30° minimum.`)
      }
      if (reasons.length === 0) reasons.push('Placed at the earliest time that meets tonight’s rules.')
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
