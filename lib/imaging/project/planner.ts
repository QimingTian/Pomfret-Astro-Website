import { appendAuditLog } from '@/lib/imaging-audit-log'
import { currentObservatorySite } from '@/lib/observatory-site-scope'
import {
  ensureFailedSubTonightAutoHoldAckLoaded,
  isFailedSubTonightAutoHoldAcknowledged,
} from '@/lib/imaging/session/failed-sub-auto-hold-ack'
import {
  logSessionImagingPlanChanged,
  logSessionStatusChange,
  projectNightStatusToAuditStatus,
} from '@/lib/imaging/session/status-audit'
import { plannedStartsEquivalent } from '@/lib/imaging/planned-start-stability'
import { projectNightSubId } from '@/lib/imaging-project-ids'
import {
  buildNightNinaJson,
  collectTonightProjectSubSessionOccupancy,
  compactOrphanProjects,
  compactStaleProjectNights,
  dropUndeliveredSubsBeforeNightKey,
  getBlockingInProgressProject,
  getDeliverableNight,
  getProjectById,
  listProjects,
  nextProjectSessionIndex,
  projectHasOpenSessionsForNightKey,
  remainingFramesTotal,
  replaceScheduledSubsForNightKey,
  projectMustYieldToEarlierFifo,
  projectHasUnaccountedAcceptedRawSubSession,
  tonightDurationSecondsFromPlans,
  patchProject,
  type FilterPlanRow,
  type FilterRemainingRow,
  type ImagingProject,
  type ProjectNight,
  projectTargetCoords,
  projectTargetCoordsForPanel,
  ensureMosaicPanelRemaining,
  remainingFramesForPanel,
} from '@/lib/imaging-project-store'
import { projectAltitudeHoldIntervals } from '@/lib/imaging-project-altitude-hold'
import { applyAdminClosedWindowsToFree } from '@/lib/admin-closed-window-store'
import { listBoardEntries } from '@/lib/imaging-session-board'
import { collectInProgressBoardOccupancy } from '@/lib/imaging/queue/in-progress-board-occupancy'
import {
  DSO_DITHER_OVERHEAD_SEC,
  dsoCoolingOverheadSeconds,
  dsoSessionBaseOverheadSeconds,
  dsoSessionOverheadSeconds,
} from '@/lib/imaging-session-overhead'
import { patchRequestScheduleInsight } from '@/lib/imaging-queue-store'
import { subtractOccupiedFromFree } from '@/lib/imaging-queue-free-intervals'
import { isAdminForceRunActive } from '@/lib/imaging/admin-force-run'
import { getTonightScheduleStrip } from '@/lib/schedule-strip'
import {
  altitudeAllowedCoverageMs,
  altitudeSessionCoverageOk,
  currentAltitudeDeg,
  firstAltitudeAllowedTimeMs,
  intervalsWhereAltitudeAtOrAbove,
} from '@/lib/target-altitude'
import { getTonightSchedulingWindow } from '@/lib/sunrise-window'
import {
  weatherCoverageOk,
  weatherPermittedCoverageMs,
  type TimeInterval,
} from '@/lib/tonight-weather-gate'
import { moonFilterOkAt, moonFilterSessionOk, normalizeFilterName } from '@/lib/moon-avoidance'
import { currentSchedulingCustomization } from '@/lib/site-scheduling-customization'

type SkyCoords = { raHours: number; decDeg: number }

function resolveSkyCoords(project: ImagingProject, sky?: SkyCoords): SkyCoords {
  if (sky) return sky
  const c = projectTargetCoords(project)
  return { raHours: c.raHours, decDeg: c.decDeg }
}

export type ProjectTonightPlan = {
  nightKey: string
  nightIndex: number
  filterPlansTonight: FilterPlanRow[]
  plannedStartIso: string
  plannedEndIso: string
  durationSeconds: number
  scheduleReasons: string[]
  mosaicPanelIndex?: number
  mosaicSubIndex?: number
}

function sessionBaseOverheadMs(project: ImagingProject, imagingSec: number): number {
  return (
    (dsoSessionBaseOverheadSeconds(imagingSec) +
      dsoCoolingOverheadSeconds(project.cameraCoolingTempC) +
      (project.ditherEnabled === true ? DSO_DITHER_OVERHEAD_SEC : 0)) *
    1000
  )
}
const PLACEMENT_STEP_MS = 5 * 60 * 1000
function formatScheduleEt(ms: number): string {
  return new Date(ms).toLocaleString('en-US', {
    timeZone: currentObservatorySite().timezone,
    month: 'short',
    day: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  })
}

function formatScheduleEtRange(startMs: number, endMs: number): string {
  return `${formatScheduleEt(startMs)} – ${formatScheduleEt(endMs)} local`
}

function minAltitudeDeg(): number {
  return currentSchedulingCustomization().minAltitudeDeg
}

function weatherRequirementPct(): number {
  return Math.round(currentSchedulingCustomization().weatherCoverageFraction * 100)
}

function hoursLabel(ms: number): string {
  return `${(Math.max(0, ms) / 3600000).toFixed(1)} hours`
}

function coveragePct(coveredMs: number, durationMs: number): number {
  if (durationMs <= 0) return 0
  return (coveredMs / durationMs) * 100
}

/** Why one candidate start cannot hold this run. Null when that start passes the checks. */
function explainWhyStartRejected(input: {
  sky: SkyCoords
  startMs: number
  durationMs: number
  windowEndMs: number
  deadlineMs: number
  weatherPermittedIntervals: TimeInterval[]
}): string | null {
  const { sky, startMs, durationMs, windowEndMs, deadlineMs, weatherPermittedIntervals } = input
  const endMs = startMs + durationMs
  const minAlt = minAltitudeDeg()
  const needWeather = weatherRequirementPct()
  const startLabel = formatScheduleEt(startMs)

  if (endMs > deadlineMs) {
    return `It did not start at ${startLabel}. That run would end at ${formatScheduleEt(endMs)}, after the scheduling cutoff at ${formatScheduleEt(deadlineMs)}.`
  }
  if (endMs > windowEndMs) {
    return `It did not start at ${startLabel}. That run needs until ${formatScheduleEt(endMs)}, and this open window ends at ${formatScheduleEt(windowEndMs)}.`
  }

  const altAtStart = currentAltitudeDeg(sky.raHours, sky.decDeg, new Date(startMs))
  const riseAt = firstAltitudeAllowedTimeMs(sky.raHours, sky.decDeg, startMs, windowEndMs)
  if (riseAt == null || altAtStart + 1e-6 < minAlt) {
    if (riseAt != null) {
      return `It did not start at ${startLabel}. The target was at ${altAtStart.toFixed(1)}°, below ${minAlt}°. It reaches ${minAlt}° at ${formatScheduleEt(riseAt)}.`
    }
    return `It did not start at ${startLabel}. The target was at ${altAtStart.toFixed(1)}°, below ${minAlt}°, and it does not reach ${minAlt}° before this window ends.`
  }

  const weatherPct = coveragePct(
    weatherPermittedCoverageMs(weatherPermittedIntervals, startMs, endMs),
    durationMs
  )
  const altPct = coveragePct(altitudeAllowedCoverageMs(sky.raHours, sky.decDeg, startMs, endMs), durationMs)
  const failed: string[] = []
  if (!weatherCoverageOk(weatherPermittedIntervals, startMs, endMs)) {
    failed.push(`clear weather covers ${weatherPct.toFixed(0)}% of that run, and the requirement is ${needWeather}%`)
  }
  if (!altitudeSessionCoverageOk(sky.raHours, sky.decDeg, startMs, endMs)) {
    failed.push(
      `the target stays above ${minAlt}° for ${altPct.toFixed(0)}% of that run, and the requirement is 100%`
    )
  }
  if (failed.length === 0) return null
  return `It did not start at ${startLabel}. For a run starting then, ${failed.join('; ')}.`
}

/** Why no start in this window can hold a run of this length. */
function explainWhyDurationCannotFit(input: {
  sky: SkyCoords
  cursorMs: number
  planningEndMs: number
  durationMs: number
  deadlineMs: number
  weatherPermittedIntervals: TimeInterval[]
  label: string
}): string[] {
  const { sky, cursorMs, planningEndMs, durationMs, deadlineMs, weatherPermittedIntervals, label } = input
  const windowEndMs = Math.min(planningEndMs, deadlineMs)
  const minAlt = minAltitudeDeg()
  const needWeather = weatherRequirementPct()
  const out: string[] = []

  if (windowEndMs - cursorMs < durationMs) {
    out.push(
      `${label}: this open time is ${hoursLabel(windowEndMs - cursorMs)}. The session needs ${hoursLabel(durationMs)} including setup.`
    )
    return out
  }

  const riseAt = firstAltitudeAllowedTimeMs(sky.raHours, sky.decDeg, cursorMs, windowEndMs)
  const altAtOpen = currentAltitudeDeg(sky.raHours, sky.decDeg, new Date(cursorMs))
  if (riseAt == null) {
    out.push(
      `${label}: the target is at ${altAtOpen.toFixed(1)}° when this window opens and does not reach ${minAlt}° before the window ends.`
    )
    return out
  }
  if (riseAt > cursorMs + 60_000) {
    out.push(
      `${label}: the target is at ${altAtOpen.toFixed(1)}° when this window opens. It reaches ${minAlt}° at ${formatScheduleEt(riseAt)}.`
    )
  }

  const lastStartMs = windowEndMs - durationMs
  let tried = 0
  let lengthFailures = 0
  let bestWeather = 0
  let bestAlt = 0
  let anyWeatherOk = false
  let anyAltOk = false
  let anyBoth = false
  for (let cand = Math.max(cursorMs, riseAt); cand <= lastStartMs; cand += PLACEMENT_STEP_MS) {
    tried += 1
    const endMs = cand + durationMs
    if (endMs > windowEndMs || endMs > deadlineMs) {
      lengthFailures += 1
      continue
    }
    const weatherOk = weatherCoverageOk(weatherPermittedIntervals, cand, endMs)
    const altOk = altitudeSessionCoverageOk(sky.raHours, sky.decDeg, cand, endMs)
    const weatherPct = coveragePct(weatherPermittedCoverageMs(weatherPermittedIntervals, cand, endMs), durationMs)
    const altPct = coveragePct(altitudeAllowedCoverageMs(sky.raHours, sky.decDeg, cand, endMs), durationMs)
    if (weatherPct > bestWeather) bestWeather = weatherPct
    if (altPct > bestAlt) bestAlt = altPct
    if (weatherOk) anyWeatherOk = true
    if (altOk) anyAltOk = true
    if (weatherOk && altOk) anyBoth = true
  }

  if (tried === 0 || lengthFailures === tried) {
    out.push(
      `${label}: after the target reaches ${minAlt}°, the remaining time is shorter than the ${hoursLabel(durationMs)} this session needs.`
    )
    return out
  }
  if (anyBoth) return out
  if (!anyWeatherOk) {
    out.push(
      `${label}: clear weather covers at most ${bestWeather.toFixed(0)}% of a run in this window. The requirement is ${needWeather}%.`
    )
  }
  if (!anyAltOk) {
    out.push(
      `${label}: the target stays above ${minAlt}° for at most ${bestAlt.toFixed(0)}% of a run in this window. The requirement is 100%.`
    )
  }
  if (anyWeatherOk && anyAltOk) {
    out.push(
      `${label}: clear weather and altitude each held on some starts, but no single start kept both. Best clear-weather coverage was ${bestWeather.toFixed(0)}%, and the requirement is ${needWeather}%. Best altitude coverage was ${bestAlt.toFixed(0)}%, and the requirement is 100% above ${minAlt}°.`
    )
  }
  return out
}

function formatWeatherPermittedSpansForRun(
  startMs: number,
  endMs: number,
  weatherPermittedIntervals: TimeInterval[]
): string {
  const spans: string[] = []
  for (const iv of weatherPermittedIntervals) {
    const overlapStart = Math.max(startMs, iv.startMs)
    const overlapEnd = Math.min(endMs, iv.endMs)
    if (overlapEnd > overlapStart) {
      spans.push(formatScheduleEtRange(overlapStart, overlapEnd))
    }
  }
  return spans.length > 0 ? spans.join('; ') : 'none'
}

function buildProjectSubSessionScheduleReasons(input: {
  project: ImagingProject
  cursorMs: number
  planningEndMs: number
  placedStart: number
  placedEnd: number
  finalPlans: FilterPlanRow[]
  workingRemainingBefore: FilterRemainingRow[]
  weatherPermittedIntervals: TimeInterval[]
  nowMs: number
  windowStartMs: number
  deadlineMs: number
  mosaicPanelIndex?: number
}): string[] {
  const {
    project,
    cursorMs,
    planningEndMs,
    placedStart,
    placedEnd,
    finalPlans,
    workingRemainingBefore,
    weatherPermittedIntervals,
    nowMs,
    windowStartMs,
    deadlineMs,
  } = input
  const reasons: string[] = []
  const createdMs = Number.isFinite(Date.parse(project.createdAt))
    ? Date.parse(project.createdAt)
    : nowMs
  const durationMs = placedEnd - placedStart

  reasons.push(
    `Clear weather covering this run: ${formatWeatherPermittedSpansForRun(placedStart, placedEnd, weatherPermittedIntervals)}.`
  )

  const frameParts = finalPlans.map((p) => `${p.filterName} ${p.count} × ${p.exposureSeconds}s`)
  const frameTotal = finalPlans.reduce((s, p) => s + p.count, 0)
  reasons.push(`Frames in this session: ${frameParts.join(', ')} (${frameTotal} frame${frameTotal === 1 ? '' : 's'}).`)

  const sky = input.mosaicPanelIndex != null
    ? projectTargetCoordsForPanel(project, input.mosaicPanelIndex)
    : projectTargetCoords(project)

  const moonBlocked = moonBlockedFiltersForWindow(
    project,
    workingRemainingBefore,
    placedStart,
    placedEnd,
    { raHours: sky.raHours, decDeg: sky.decDeg },
  )
  if (moonBlocked.length > 0) {
    reasons.push(
      `The Moon is too close for ${moonBlocked.join(', ')}, so those frames wait for a later window.`
    )
  }

  const altAtStart = currentAltitudeDeg(sky.raHours, sky.decDeg, new Date(placedStart))
  const riseAt = firstAltitudeAllowedTimeMs(sky.raHours, sky.decDeg, cursorMs, planningEndMs)
  if (riseAt != null && riseAt > placedStart + 60_000) {
    reasons.push(
      `Starts at ${formatScheduleEt(placedStart)}. The target reaches 30° at ${formatScheduleEt(riseAt)}, and is at ${altAtStart.toFixed(1)}° at the start.`
    )
  } else {
    reasons.push(
      `Starts at ${formatScheduleEt(placedStart)}, with the target at ${altAtStart.toFixed(1)}°. The minimum altitude is 30°.`
    )
  }

  const earliestMs = Math.max(cursorMs, createdMs, nowMs, windowStartMs)
  if (placedStart > earliestMs + 5 * 60_000) {
    const delayed = explainWhyStartRejected({
      sky,
      startMs: earliestMs,
      durationMs,
      windowEndMs: planningEndMs,
      deadlineMs,
      weatherPermittedIntervals,
    })
    reasons.push(
      delayed ??
        `It did not start at ${formatScheduleEt(earliestMs)}. The scheduler used ${formatScheduleEt(placedStart)}.`
    )
  }

  const virtualProject: ImagingProject = { ...project, remainingByFilter: workingRemainingBefore }
  const maxPack = planTonightFilterFrames(
    virtualProject,
    cursorMs,
    planningEndMs,
    workingRemainingBefore,
    { raHours: sky.raHours, decDeg: sky.decDeg },
  )
  const maxFrames = maxPack.filterPlansTonight.reduce((s, p) => s + p.count, 0)
  if (frameTotal < maxFrames) {
    const longerStart = findPlacementStart(
      virtualProject,
      [{ startMs: cursorMs, endMs: planningEndMs }],
      maxPack.durationMs,
      weatherPermittedIntervals,
      nowMs,
      windowStartMs,
      deadlineMs,
      sky
    )
    if (longerStart == null) {
      reasons.push(
        `This session takes ${frameTotal} frame${frameTotal === 1 ? '' : 's'}. The open window could hold ${maxFrames} frames, and that longer run could not be placed.`
      )
      reasons.push(
        ...explainWhyDurationCannotFit({
          sky,
          cursorMs,
          planningEndMs,
          durationMs: maxPack.durationMs,
          deadlineMs,
          weatherPermittedIntervals,
          label: 'Longer run',
        })
      )
    } else {
      const moonAtStart = moonBlockedFiltersForWindow(
        project,
        workingRemainingBefore,
        placedStart,
        placedEnd,
        { raHours: sky.raHours, decDeg: sky.decDeg }
      )
      if (moonAtStart.length > 0) {
        reasons.push(
          `This session takes ${frameTotal} frame${frameTotal === 1 ? '' : 's'}. The open window could hold ${maxFrames} frames, but the Moon is too close for ${moonAtStart.join(', ')} at the chosen start.`
        )
      } else {
        reasons.push(
          `This session takes ${frameTotal} frame${frameTotal === 1 ? '' : 's'}. The open window could hold ${maxFrames} frames from ${formatScheduleEt(cursorMs)}, but the chosen start leaves less time before ${formatScheduleEt(planningEndMs)}.`
        )
      }
    }
  }

  const exposureMs = finalPlans.reduce((s, p) => s + p.count * p.exposureSeconds, 0) * 1000
  const overheadMin = Math.round((durationMs - exposureMs) / 60000)
  reasons.push(
    `Ends at ${formatScheduleEt(placedEnd)}, after ${(exposureMs / 3600000).toFixed(2)} hours of exposure and ${overheadMin} minutes of setup. The reserved block is ${(durationMs / 3600000).toFixed(2)} hours.`
  )

  if (placedEnd >= planningEndMs - 2 * 60_000) {
    reasons.push('The session ends when the free scheduling window ends.')
  }
  if (placedEnd >= deadlineMs - 2 * 60_000) {
    reasons.push('The session ends at the nautical-dawn cutoff.')
  }

  const weatherPct =
    durationMs > 0
      ? (weatherPermittedCoverageMs(weatherPermittedIntervals, placedStart, placedEnd) / durationMs) * 100
      : 0
  const altPct =
    durationMs > 0
      ? (altitudeAllowedCoverageMs(sky.raHours, sky.decDeg, placedStart, placedEnd) / durationMs) * 100
      : 0
  reasons.push(
    `Clear weather covers ${weatherPct.toFixed(0)}% of the run. The requirement is 90%. The target stays above 30° for ${altPct.toFixed(0)}% of the run. The requirement is 100%.`
  )

  return reasons
}

function scheduledSubScheduleFingerprint(
  plannedStartIso: string | null | undefined,
  filterPlansTonight: FilterPlanRow[] | undefined
): string {
  const plans = filterPlansTonight ?? []
  return `${plannedStartIso ?? ''}|${tonightDurationSecondsFromPlans(plans)}|${JSON.stringify(plans)}`
}

/** Fill a time window in filter order (cap each filter by remaining count). */
export function planTonightFilterFrames(
  project: ImagingProject,
  usableStartMs: number,
  usableEndMs: number,
  remainingByFilter?: FilterRemainingRow[],
  sky?: SkyCoords,
): { filterPlansTonight: FilterPlanRow[]; durationMs: number } {
  const remaining = remainingByFilter ?? project.remainingByFilter
  const coords = resolveSkyCoords(project, sky)
  const filterPlansTonight: FilterPlanRow[] = []
  let imagingMs = 0

  for (const total of project.filterPlansTotal) {
    const row = remaining.find((r) => r.filterName === total.filterName)
    const countRemaining = row?.countRemaining ?? 0
    if (countRemaining <= 0) continue

    // Skip filters that fail moon avoidance for THIS window. Leftover time is not
    // backfilled with this filter; its frames carry to a later night/window.
    if (!moonFilterSessionOk(total.filterName, coords.raHours, coords.decDeg, usableStartMs, usableEndMs)) {
      continue
    }

    const exposureMs = total.exposureSeconds * 1000
    const windowMs = Math.max(0, usableEndMs - usableStartMs)

    // Overhead grows with each additional filter; size against a one-frame trial first.
    const trialOne: FilterPlanRow[] = [
      ...filterPlansTonight,
      { filterName: total.filterName, exposureSeconds: total.exposureSeconds, count: 1 },
    ]
    const ohOneSec = dsoSessionOverheadSeconds({
      filterPlans: trialOne,
      ditherEnabled: project.ditherEnabled,
      cameraCoolingTempC: project.cameraCoolingTempC,
      raHours: coords.raHours,
      startMs: usableStartMs,
      imagingSeconds: (imagingMs + exposureMs) / 1000,
    })
    if (windowMs < imagingMs + exposureMs + ohOneSec * 1000) break

    // A meridian flip depends on the frames actually scheduled in this window.
    // Sizing overhead against all remaining project frames can add a flip that
    // this short session never reaches, leaving room for a later filter instead.
    let low = 1
    let high = Math.min(countRemaining, Math.floor((windowMs - imagingMs) / exposureMs))
    let framesTonight = 0
    while (low <= high) {
      const candidateCount = Math.floor((low + high) / 2)
      const candidateImagingMs = imagingMs + candidateCount * exposureMs
      const candidatePlans: FilterPlanRow[] = [
        ...filterPlansTonight,
        { filterName: total.filterName, exposureSeconds: total.exposureSeconds, count: candidateCount },
      ]
      const overheadSec = dsoSessionOverheadSeconds({
        filterPlans: candidatePlans,
        ditherEnabled: project.ditherEnabled,
        cameraCoolingTempC: project.cameraCoolingTempC,
        raHours: coords.raHours,
        startMs: usableStartMs,
        imagingSeconds: candidateImagingMs / 1000,
      })
      if (candidateImagingMs + overheadSec * 1000 <= windowMs) {
        framesTonight = candidateCount
        low = candidateCount + 1
      } else {
        high = candidateCount - 1
      }
    }
    if (framesTonight <= 0) continue

    filterPlansTonight.push({
      filterName: total.filterName,
      exposureSeconds: total.exposureSeconds,
      count: framesTonight,
    })
    imagingMs += framesTonight * exposureMs
  }

  const durationMs =
    imagingMs +
    dsoSessionOverheadSeconds({
      filterPlans: filterPlansTonight,
      ditherEnabled: project.ditherEnabled,
      cameraCoolingTempC: project.cameraCoolingTempC,
      raHours: coords.raHours,
      startMs: usableStartMs,
      imagingSeconds: imagingMs / 1000,
    }) *
      1000
  return { filterPlansTonight, durationMs }
}

/** Filters with frames still to shoot that fail moon avoidance for [startMs, endMs]. */
function moonBlockedFiltersForWindow(
  project: ImagingProject,
  remaining: FilterRemainingRow[],
  startMs: number,
  endMs: number,
  sky?: SkyCoords,
): string[] {
  const coords = resolveSkyCoords(project, sky)
  const blocked: string[] = []
  for (const total of project.filterPlansTotal) {
    const row = remaining.find((r) => r.filterName === total.filterName)
    if ((row?.countRemaining ?? 0) <= 0) continue
    if (!moonFilterSessionOk(total.filterName, coords.raHours, coords.decDeg, startMs, endMs)) {
      blocked.push(normalizeFilterName(total.filterName) || total.filterName)
    }
  }
  return blocked
}

function minExposureMs(project: ImagingProject): number {
  let min = Infinity
  for (const p of project.filterPlansTotal) {
    if (p.exposureSeconds > 0) min = Math.min(min, p.exposureSeconds * 1000)
  }
  return Number.isFinite(min) ? min : 60_000
}

function shrinkFilterPlansByOneFrame(plans: FilterPlanRow[]): FilterPlanRow[] | null {
  for (let i = plans.length - 1; i >= 0; i--) {
    const row = plans[i]!
    if (row.count > 1) {
      return plans.map((p, j) => (j === i ? { ...p, count: p.count - 1 } : p))
    }
  }
  if (plans.length <= 1) return null
  return plans.slice(0, -1)
}

function subtractRemaining(
  remaining: FilterRemainingRow[],
  shot: FilterPlanRow[]
): FilterRemainingRow[] {
  return remaining.map((r) => {
    const used = shot.find((p) => p.filterName === r.filterName)
    if (!used) return r
    return {
      ...r,
      countRemaining: Math.max(0, r.countRemaining - used.count),
    }
  })
}

/** Frames already assigned to tonight's in_progress sub-sessions are not re-planned. */
function remainingAfterInProgressSubsTonight(
  project: ImagingProject,
  nightKey: string,
  remaining: FilterRemainingRow[],
  mosaicPanelIndex?: number,
): FilterRemainingRow[] {
  let working = remaining.map((r) => ({ ...r }))
  for (const n of project.nights) {
    if (n.nightKey !== nightKey || n.status !== 'in_progress') continue
    if (mosaicPanelIndex != null && n.mosaicPanelIndex !== mosaicPanelIndex) continue
    working = subtractRemaining(working, n.filterPlansTonight)
  }
  return working
}

/**
 * Next P-S index for a mosaic panel. Exclude `scheduled` — reconcile replaces those
 * tonight rows, so counting them would bump 1-1 → 1-2 on every replan.
 */
export function mosaicSubBaseForPanel(project: ImagingProject, panelIndex: number): number {
  const durable = project.nights.filter(
    (n) =>
      n.mosaicPanelIndex === panelIndex &&
      (n.status === 'completed' ||
        n.status === 'in_progress' ||
        n.status === 'failed' ||
        n.status === 'on_hold'),
  )
  if (durable.length === 0) return 1
  const maxSub = Math.max(
    0,
    ...durable.map((n) => (typeof n.mosaicSubIndex === 'number' ? n.mosaicSubIndex : 0)),
  )
  return Math.max(durable.length, maxSub) + 1
}

function intersectTimeIntervals(
  a: TimeInterval,
  b: { startMs: number; endMs: number }
): TimeInterval | null {
  const startMs = Math.max(a.startMs, b.startMs)
  const endMs = Math.min(a.endMs, b.endMs)
  if (endMs <= startMs) return null
  return { startMs, endMs }
}

/** Free queue slices inside [windowStartMs, windowEndMs] long enough to place a session. */
function freeSlicesInWindow(
  freeIntervals: Array<{ startMs: number; endMs: number }>,
  windowStartMs: number,
  windowEndMs: number,
  minWindowMs: number
): TimeInterval[] {
  const out: TimeInterval[] = []
  for (const free of freeIntervals) {
    const hit = intersectTimeIntervals(free, { startMs: windowStartMs, endMs: windowEndMs })
    if (hit && hit.endMs - hit.startMs >= minWindowMs) out.push(hit)
  }
  out.sort((a, b) => a.startMs - b.startMs)
  return out
}

/** Merge hourly (or overlapping) weather segments into continuous clear spells. */
export function mergeAdjacentIntervals(
  intervals: TimeInterval[],
  maxGapMs = 60_000
): TimeInterval[] {
  if (intervals.length === 0) return []
  const sorted = [...intervals].sort((a, b) => a.startMs - b.startMs)
  const merged: TimeInterval[] = [{ ...sorted[0]! }]
  for (let i = 1; i < sorted.length; i++) {
    const cur = sorted[i]!
    const last = merged[merged.length - 1]!
    if (cur.startMs <= last.endMs + maxGapMs) {
      last.endMs = Math.max(last.endMs, cur.endMs)
    } else {
      merged.push({ ...cur })
    }
  }
  return merged
}

/** Weather-permitted windows for tonight, clipped to nautical dusk→dawn and free queue intervals. */
export function buildTonightWeatherWindows(
  freeIntervals: Array<{ startMs: number; endMs: number }>,
  weatherPermittedIntervals: TimeInterval[],
  windowStartMs: number,
  deadlineMs: number,
  minWindowMs: number
): TimeInterval[] {
  const out: TimeInterval[] = []
  for (const weather of weatherPermittedIntervals) {
    const w = intersectTimeIntervals(weather, { startMs: windowStartMs, endMs: deadlineMs })
    if (!w || w.endMs - w.startMs < minWindowMs) continue
    for (const free of freeIntervals) {
      const hit = intersectTimeIntervals(w, free)
      if (hit && hit.endMs - hit.startMs >= minWindowMs) out.push(hit)
    }
  }
  out.sort((a, b) => a.startMs - b.startMs)
  return mergeAdjacentIntervals(out)
}

function findPlacementStart(
  project: ImagingProject,
  freeIntervals: Array<{ startMs: number; endMs: number }>,
  durationMs: number,
  weatherPermittedIntervals: TimeInterval[],
  nowMs: number,
  windowStartMs: number,
  deadlineMs: number,
  sky?: SkyCoords,
): number | null {
  const coords = resolveSkyCoords(project, sky)
  const createdMs = Number.isFinite(Date.parse(project.createdAt))
    ? Date.parse(project.createdAt)
    : nowMs

  for (const interval of freeIntervals) {
    const baselineStartMs = Math.max(interval.startMs, createdMs, nowMs, windowStartMs)
    const lastStartMs = Math.min(interval.endMs, deadlineMs) - durationMs
    if (lastStartMs < baselineStartMs) continue

    for (let cand = baselineStartMs; cand <= lastStartMs; cand += PLACEMENT_STEP_MS) {
      let startMs = cand
      const riseAt = firstAltitudeAllowedTimeMs(
        coords.raHours,
        coords.decDeg,
        startMs,
        Math.min(interval.endMs, deadlineMs),
      )
      if (riseAt == null) continue
      startMs = riseAt
      const endMs = startMs + durationMs
      if (endMs > interval.endMs || endMs > deadlineMs) continue
      if (!weatherCoverageOk(weatherPermittedIntervals, startMs, endMs)) continue
      if (!altitudeSessionCoverageOk(coords.raHours, coords.decDeg, startMs, endMs)) continue
      return startMs
    }
  }
  return null
}

/** Place one sub-session in free time; may span multiple clear spells when ≥90% weather coverage holds. */
function placeSubSessionInFreeWindow(
  virtualProject: ImagingProject,
  usableFree: TimeInterval[],
  cursorMs: number,
  planningEndMs: number,
  workingRemaining: FilterRemainingRow[],
  weatherPermittedIntervals: TimeInterval[],
  nowMs: number,
  windowStartMs: number,
  deadlineMs: number,
  sky?: SkyCoords,
): { finalPlans: FilterPlanRow[]; placedStart: number; actualDurationMs: number } | null {
  const coords = resolveSkyCoords(virtualProject, sky)
  let { filterPlansTonight: draftPlans } = planTonightFilterFrames(
    virtualProject,
    cursorMs,
    planningEndMs,
    workingRemaining,
    coords,
  )
  if (draftPlans.length === 0) return null

  for (let attempt = 0; attempt < 400; attempt++) {
    const durationMs =
      tonightDurationSecondsFromPlans(draftPlans, {
        raHours: coords.raHours,
        startMs: cursorMs,
        ditherEnabled: virtualProject.ditherEnabled,
        cameraCoolingTempC: virtualProject.cameraCoolingTempC,
      }) * 1000
    const startMs = findPlacementStart(
      virtualProject,
      usableFree,
      durationMs,
      weatherPermittedIntervals,
      nowMs,
      windowStartMs,
      deadlineMs,
      coords,
    )
    if (startMs == null) {
      const shrunk = shrinkFilterPlansByOneFrame(draftPlans)
      if (!shrunk) return null
      draftPlans = shrunk
      continue
    }

    const { filterPlansTonight: finalPlans } = planTonightFilterFrames(
      virtualProject,
      startMs,
      Math.min(startMs + durationMs, planningEndMs, deadlineMs),
      workingRemaining,
      coords,
    )
    if (finalPlans.length === 0) {
      const shrunk = shrinkFilterPlansByOneFrame(draftPlans)
      if (!shrunk) return null
      draftPlans = shrunk
      continue
    }

    const actualDurationMs =
      tonightDurationSecondsFromPlans(finalPlans, {
        raHours: coords.raHours,
        startMs,
        ditherEnabled: virtualProject.ditherEnabled,
        cameraCoolingTempC: virtualProject.cameraCoolingTempC,
      }) * 1000
    const refinedStart = findPlacementStart(
      virtualProject,
      usableFree,
      actualDurationMs,
      weatherPermittedIntervals,
      nowMs,
      windowStartMs,
      deadlineMs,
      coords,
    )
    const placedStart = refinedStart ?? startMs
    return {
      finalPlans,
      placedStart,
      actualDurationMs:
        tonightDurationSecondsFromPlans(finalPlans, {
          raHours: coords.raHours,
          startMs: placedStart,
          ditherEnabled: virtualProject.ditherEnabled,
          cameraCoolingTempC: virtualProject.cameraCoolingTempC,
        }) * 1000,
    }
  }
  return null
}

type PlacedCandidate = {
  finalPlans: FilterPlanRow[]
  placedStart: number
  actualDurationMs: number
  cursorMs: number
  planningEndMs: number
}

/** Exposure time a plan actually captures — the objective when comparing tonight's options. */
function planExposureSeconds(plans: FilterPlanRow[]): number {
  return plans.reduce((sum, p) => sum + p.count * p.exposureSeconds, 0)
}

/**
 * An extra session costs a full slew, focus and settle cycle, so it has to earn it: at least as
 * much exposure as the overhead it burns. Without this a short clear spell would be worth
 * opening a whole session for one 5-minute frame.
 */
function earnsItsOverhead(candidate: PlacedCandidate): boolean {
  return planExposureSeconds(candidate.finalPlans) * 2000 >= candidate.actualDurationMs
}

function placeInWindow(
  virtualProject: ImagingProject,
  window: { startMs: number; endMs: number },
  workingRemaining: FilterRemainingRow[],
  weatherPermittedIntervals: TimeInterval[],
  nowMs: number,
  windowStartMs: number,
  deadlineMs: number,
  sky?: SkyCoords,
): PlacedCandidate | null {
  const placed = placeSubSessionInFreeWindow(
    virtualProject,
    [{ startMs: window.startMs, endMs: window.endMs }],
    window.startMs,
    window.endMs,
    workingRemaining,
    weatherPermittedIntervals,
    nowMs,
    windowStartMs,
    deadlineMs,
    sky,
  )
  if (!placed) return null
  return { ...placed, cursorMs: window.startMs, planningEndMs: window.endMs }
}

const altitudeWindowCache = new Map<string, Array<{ startMs: number; endMs: number }>>()

function altitudeWindowsFor(
  coords: SkyCoords,
  startMs: number,
  endMs: number
): Array<{ startMs: number; endMs: number }> {
  const key = `${coords.raHours.toFixed(6)},${coords.decDeg.toFixed(6)},${startMs},${endMs}`
  const hit = altitudeWindowCache.get(key)
  if (hit) return hit
  const windows = intervalsWhereAltitudeAtOrAbove(coords.raHours, coords.decDeg, startMs, endMs)
  if (altitudeWindowCache.size > 64) altitudeWindowCache.clear()
  altitudeWindowCache.set(key, windows)
  return windows
}

/**
 * Sizing runs before placement: a draft sized against the whole remaining night shrinks one frame
 * at a time until it fits *somewhere*, and the loop stops at the first size that fits. So a big
 * block late in the night beats a smaller one that could have started hours earlier, and the
 * forward cursor then skips that earlier clear spell for the rest of the night.
 *
 * Offer each clear spell and altitude window as its own sizing window so the smaller-but-earlier
 * block is at least on the table. These are hypotheses, not constraints — the full-interval
 * candidate stays, so a run may still span several clear spells at ≥90% coverage.
 *
 * Production weather arrives as hourly slices. Merge them into continuous clear spells first —
 * otherwise every hour is shorter than session overhead (60 min + dither) and gets discarded,
 * which silently undoes the v8.2.0 "use the clear evening" fix.
 */
function earlierSizingWindows(
  cursorMs: number,
  limitMs: number,
  weatherPermittedIntervals: TimeInterval[],
  altitudeWindows: Array<{ startMs: number; endMs: number }>,
  minWindowMs: number
): Array<{ startMs: number; endMs: number }> {
  const out: Array<{ startMs: number; endMs: number }> = []
  const clearSpells = mergeAdjacentIntervals(weatherPermittedIntervals)
  const push = (rawStartMs: number, rawEndMs: number) => {
    const startMs = Math.max(rawStartMs, cursorMs)
    const endMs = Math.min(rawEndMs, limitMs)
    if (endMs - startMs < minWindowMs) return
    if (out.some((w) => w.startMs === startMs && w.endMs === endMs)) return
    out.push({ startMs, endMs })
  }
  for (const alt of altitudeWindows) {
    push(alt.startMs, alt.endMs)
    for (const spell of clearSpells) {
      push(Math.max(alt.startMs, spell.startMs), Math.min(alt.endMs, spell.endMs))
    }
  }
  return out.sort((a, b) => a.startMs - b.startMs)
}

/**
 * Contiguous spans where a still-remaining filter clears moon avoidance (5-minute samples).
 * Used when sizing against the whole free night moon-vetoes every filter (e.g. O-only with a
 * mid-night moon gap): shorter moon-ok subwindows can still hold a valid session.
 */
function moonOkSizingWindows(
  project: ImagingProject,
  remaining: FilterRemainingRow[],
  startMs: number,
  endMs: number,
  minWindowMs: number,
  sky?: SkyCoords
): Array<{ startMs: number; endMs: number }> {
  const coords = resolveSkyCoords(project, sky)
  const step = PLACEMENT_STEP_MS
  const filterNames = project.filterPlansTotal
    .map((t) => t.filterName)
    .filter((name) => (remaining.find((r) => r.filterName === name)?.countRemaining ?? 0) > 0)
  if (filterNames.length === 0 || endMs - startMs < minWindowMs) return []

  const out: Array<{ startMs: number; endMs: number }> = []
  const push = (a: number, b: number) => {
    if (b - a < minWindowMs) return
    if (out.some((w) => w.startMs === a && w.endMs === b)) return
    out.push({ startMs: a, endMs: b })
  }

  for (const filterName of filterNames) {
    let runStart: number | null = null
    const gridStart = Math.floor(startMs / step) * step
    for (let bucket = gridStart; bucket < endMs; bucket += step) {
      const segStart = Math.max(bucket, startMs)
      const segEnd = Math.min(bucket + step, endMs)
      if (segEnd <= segStart) continue
      const mid = segStart + (segEnd - segStart) / 2
      const ok = moonFilterOkAt(filterName, coords.raHours, coords.decDeg, new Date(mid))
      if (ok) {
        if (runStart == null) runStart = segStart
      } else if (runStart != null) {
        push(runStart, segStart)
        runStart = null
      }
    }
    if (runStart != null) push(runStart, endMs)
  }

  return out.sort((a, b) => a.startMs - b.startMs || a.endMs - b.endMs)
}

/** Subwindows to retry when a full free-interval placement yields nothing. */
function fallbackSizingWindows(
  project: ImagingProject,
  remaining: FilterRemainingRow[],
  cursorMs: number,
  limitMs: number,
  weatherPermittedIntervals: TimeInterval[],
  sky: SkyCoords,
  windowStartMs: number,
  deadlineMs: number,
  minWindowMs: number
): Array<{ startMs: number; endMs: number }> {
  const merged = [
    ...earlierSizingWindows(
      cursorMs,
      limitMs,
      weatherPermittedIntervals,
      altitudeWindowsFor(sky, windowStartMs, deadlineMs),
      minWindowMs
    ),
    ...moonOkSizingWindows(project, remaining, cursorMs, limitMs, minWindowMs, sky),
  ]
  const out: Array<{ startMs: number; endMs: number }> = []
  for (const w of merged) {
    if (out.some((x) => x.startMs === w.startMs && x.endMs === w.endMs)) continue
    out.push(w)
  }
  return out.sort((a, b) => a.startMs - b.startMs || a.endMs - b.endMs)
}

/**
 * Exposure the rest of the night still yields after committing a block, swept the plain way (one
 * full-interval candidate per step). Keeping the tail greedy bounds the search: only the next block
 * branches, everything behind it is evaluated once.
 */
function tailExposureSeconds(
  project: ImagingProject,
  remaining: FilterRemainingRow[],
  free: Array<{ startMs: number; endMs: number }>,
  cursorMs: number,
  weatherPermittedIntervals: TimeInterval[],
  nowMs: number,
  windowStartMs: number,
  deadlineMs: number,
  minWindowMs: number,
  sky?: SkyCoords,
): number {
  let workingRemaining = remaining.map((r) => ({ ...r }))
  let workingFree = [...free]
  let cursor = cursorMs
  let exposureSeconds = 0

  while (workingRemaining.reduce((s, r) => s + r.countRemaining, 0) > 0) {
    let best: PlacedCandidate | null = null
    for (const interval of workingFree) {
      const windowStart = Math.max(interval.startMs, cursor)
      const windowEnd = Math.min(interval.endMs, deadlineMs)
      if (windowEnd - windowStart < minWindowMs) continue
      const placed = placeInWindow(
        { ...project, remainingByFilter: workingRemaining },
        { startMs: windowStart, endMs: windowEnd },
        workingRemaining,
        weatherPermittedIntervals,
        nowMs,
        windowStartMs,
        deadlineMs,
        sky,
      )
      if (!placed) continue
      if (!best || placed.placedStart < best.placedStart) best = placed
    }
    if (!best) break
    exposureSeconds += planExposureSeconds(best.finalPlans)
    workingRemaining = subtractRemaining(workingRemaining, best.finalPlans)
    workingFree = subtractOccupiedFromFree(workingFree, {
      startMs: best.placedStart,
      endMs: best.placedStart + best.actualDurationMs,
    })
    cursor = Math.max(cursor, best.placedStart + best.actualDurationMs)
  }
  return exposureSeconds
}

/**
 * Pick between the historical choice (earliest placement of the largest block that fits anywhere)
 * and any candidate that starts earlier, by the exposure each yields over the whole remaining
 * night. Ties go to the earlier start, so a night with nothing to gain plans exactly as before.
 */
function chooseByNightExposure(
  project: ImagingProject,
  baseline: PlacedCandidate,
  alternatives: PlacedCandidate[],
  workingRemaining: FilterRemainingRow[],
  workingFree: Array<{ startMs: number; endMs: number }>,
  weatherPermittedIntervals: TimeInterval[],
  nowMs: number,
  windowStartMs: number,
  deadlineMs: number,
  minWindowMs: number,
  sky?: SkyCoords,
): PlacedCandidate {
  const score = (candidate: PlacedCandidate): number => {
    const endMs = candidate.placedStart + candidate.actualDurationMs
    return (
      planExposureSeconds(candidate.finalPlans) +
      tailExposureSeconds(
        project,
        subtractRemaining(workingRemaining, candidate.finalPlans),
        subtractOccupiedFromFree(workingFree, { startMs: candidate.placedStart, endMs }),
        endMs,
        weatherPermittedIntervals,
        nowMs,
        windowStartMs,
        deadlineMs,
        minWindowMs,
        sky,
      )
    )
  }

  let best = baseline
  let bestScore = score(baseline)
  for (const candidate of alternatives) {
    const candidateScore = score(candidate)
    if (
      candidateScore > bestScore ||
      (candidateScore === bestScore && candidate.placedStart < best.placedStart)
    ) {
      best = candidate
      bestScore = candidateScore
    }
  }
  return best
}

function hasSchedulableFreeTonight(
  freeIntervals: Array<{ startMs: number; endMs: number }>,
  weatherPermittedIntervals: TimeInterval[],
  windowStartMs: number,
  deadlineMs: number,
  minWindowMs: number
): boolean {
  for (const free of freeIntervals) {
    const startMs = Math.max(free.startMs, windowStartMs)
    const endMs = Math.min(free.endMs, deadlineMs)
    if (endMs - startMs < minWindowMs) continue
    if (weatherPermittedCoverageMs(weatherPermittedIntervals, startMs, endMs) >= minWindowMs) {
      return true
    }
  }
  return false
}

/**
 * Keep tonight's scheduled subs when replan is empty but each subs still passes the same
 * weather + FIFO checks used for a new placement (not merely “some clear hour exists tonight”).
 */
export function shouldKeepExistingDeliverableTonight(
  project: ImagingProject,
  freeIntervals: Array<{ startMs: number; endMs: number }>,
  weatherPermittedIntervals: TimeInterval[],
  nightKey: string,
  now = new Date()
): boolean {
  const scheduledTonight = project.nights.filter(
    (n) => n.nightKey === nightKey && n.status === 'scheduled' && n.plannedStartIso
  )
  if (scheduledTonight.length === 0) return false

  const nowMs = now.getTime()
  for (const existing of scheduledTonight) {
    const startMs = Date.parse(existing.plannedStartIso!)
    if (!Number.isFinite(startMs)) return false
    const sky =
      existing.mosaicPanelIndex != null
        ? projectTargetCoordsForPanel(project, existing.mosaicPanelIndex)
        : projectTargetCoords(project)
    const endMs =
      startMs +
      tonightDurationSecondsFromPlans(existing.filterPlansTonight, {
        startMs,
        raHours: sky.raHours,
        ditherEnabled: project.ditherEnabled,
        cameraCoolingTempC: project.cameraCoolingTempC,
      }) *
        1000
    if (endMs <= startMs) return false
    if (endMs <= nowMs) return false

    const stillInFree = freeIntervals.some((iv) => startMs >= iv.startMs && endMs <= iv.endMs)
    if (!stillInFree) return false
    if (!weatherCoverageOk(weatherPermittedIntervals, startMs, endMs)) return false
  }
  return true
}

export function projectTonightScheduleInsight(
  project: ImagingProject,
  plans: ProjectTonightPlan[],
  freeIntervals: Array<{ startMs: number; endMs: number }>,
  weatherPermittedIntervals: TimeInterval[],
  nightKey: string,
  now = new Date()
): ProjectScheduleInsight {
  if (plans.length > 0) {
    return {
      status: 'scheduled',
      plannedStartIso: plans[0]!.plannedStartIso,
      reasons: [
        `Multi-night project: ${plans.length} session(s) tonight (${plans.reduce((s, p) => s + p.filterPlansTonight.reduce((t, f) => t + f.count, 0), 0)} frame(s)).`,
      ],
    }
  }

  const existingDeliverable = getDeliverableNight(project, nightKey)
  if (
    existingDeliverable &&
    shouldKeepExistingDeliverableTonight(project, freeIntervals, weatherPermittedIntervals, nightKey, now)
  ) {
    return {
      status: 'scheduled',
      plannedStartIso: existingDeliverable.plannedStartIso ?? null,
      reasons: [
        'The session already on tonight’s schedule still sits inside free time, and clear weather still covers the run, so it stays.',
      ],
    }
  }

  return {
    status: 'unscheduled',
    plannedStartIso: null,
    reasons: explainWhyNoPlansTonight(project, freeIntervals, weatherPermittedIntervals, now),
  }
}

/** Mosaic: moon-aware cross-panel scheduling — when Panel 1's next filter is moon-blocked, try other panels. */
function planMosaicInterleavedSubSessions(
  project: ImagingProject,
  freeIntervals: Array<{ startMs: number; endMs: number }>,
  weatherPermittedIntervals: TimeInterval[],
  now = new Date(),
): ProjectTonightPlan[] {
  const panelCount = project.mosaicPanels!.length
  const nowMs = now.getTime()
  const window = getTonightSchedulingWindow(now)
  const windowStartMs = window.nauticalDuskUtc.getTime()
  const deadlineMs = window.nauticalDawnUtc.getTime()
  const strip = getTonightScheduleStrip(now)
  const minExpMs = minExposureMs(project)
  const minWindowMs = minExpMs + sessionBaseOverheadMs(project, minExpMs / 1000)

  if (!hasSchedulableFreeTonight(freeIntervals, weatherPermittedIntervals, windowStartMs, deadlineMs, minWindowMs)) {
    return []
  }

  const panelRemaining = ensureMosaicPanelRemaining(project).map((rows, i) =>
    remainingAfterInProgressSubsTonight(project, strip.nightKey, rows.map((r) => ({ ...r })), i + 1),
  )

  const mosaicSubNext = new Map<number, number>()
  const nextMosaicSubIndex = (panelIndex: number): number => {
    if (!mosaicSubNext.has(panelIndex)) {
      mosaicSubNext.set(panelIndex, mosaicSubBaseForPanel(project, panelIndex))
    }
    const n = mosaicSubNext.get(panelIndex)!
    mosaicSubNext.set(panelIndex, n + 1)
    return n
  }

  let sessionIndex = nextProjectSessionIndex(project)
  const plans: ProjectTonightPlan[] = []
  let workingFree = [...freeIntervals].sort((a, b) => a.startMs - b.startMs)
  let globalCursorMs = Math.max(nowMs, windowStartMs)

  const totalFramesLeft = () =>
    panelRemaining.reduce(
      (sum, rows) => sum + rows.reduce((s, r) => s + Math.max(0, r.countRemaining), 0),
      0,
    )

  while (totalFramesLeft() > 0) {
    type MosaicCandidate = PlacedCandidate & {
      panelIndex: number
      remainingBefore: FilterRemainingRow[]
    }
    let best: MosaicCandidate | null = null
    const panelWindows: Array<{
      panelIndex: number
      sky: SkyCoords
      virtualProject: ImagingProject
      workingRemaining: FilterRemainingRow[]
      free: Array<{ startMs: number; endMs: number }>
    }> = []

    for (let pi = 0; pi < panelCount; pi++) {
      const panelIndex = pi + 1
      const workingRemaining = panelRemaining[pi]!
      const framesLeft = workingRemaining.reduce((s, r) => s + r.countRemaining, 0)
      if (framesLeft <= 0) continue

      const panelSky = projectTargetCoordsForPanel(project, panelIndex)
      const sky: SkyCoords = { raHours: panelSky.raHours, decDeg: panelSky.decDeg }
      const virtualProject: ImagingProject = { ...project, remainingByFilter: workingRemaining }
      panelWindows.push({ panelIndex, sky, virtualProject, workingRemaining, free: workingFree })

      for (const free of workingFree) {
        const cursorMs = Math.max(free.startMs, globalCursorMs)
        const planningEndMs = Math.min(free.endMs, deadlineMs)
        if (planningEndMs - cursorMs < minWindowMs) continue

        const placed = placeInWindow(
          virtualProject,
          { startMs: cursorMs, endMs: planningEndMs },
          workingRemaining,
          weatherPermittedIntervals,
          nowMs,
          windowStartMs,
          deadlineMs,
          sky,
        )
        if (!placed) continue

        const frameCount = placed.finalPlans.reduce((s, p) => s + p.count, 0)
        const pick =
          !best ||
          placed.placedStart < best.placedStart ||
          (placed.placedStart === best.placedStart && frameCount > best.finalPlans.reduce((s, p) => s + p.count, 0))
        if (pick) {
          best = {
            panelIndex,
            ...placed,
            remainingBefore: workingRemaining.map((r) => ({ ...r })),
          }
        }
      }
    }

    if (!best) {
      for (const panel of panelWindows) {
        for (const free of panel.free) {
          const cursorMs = Math.max(free.startMs, globalCursorMs)
          const limitMs = Math.min(free.endMs, deadlineMs)
          if (limitMs - cursorMs < minWindowMs) continue
          for (const window of fallbackSizingWindows(
            panel.virtualProject,
            panel.workingRemaining,
            cursorMs,
            limitMs,
            weatherPermittedIntervals,
            panel.sky,
            windowStartMs,
            deadlineMs,
            minWindowMs
          )) {
            const placed = placeInWindow(
              panel.virtualProject,
              window,
              panel.workingRemaining,
              weatherPermittedIntervals,
              nowMs,
              windowStartMs,
              deadlineMs,
              panel.sky,
            )
            if (!placed) continue
            const frameCount = placed.finalPlans.reduce((s, p) => s + p.count, 0)
            const pick =
              !best ||
              placed.placedStart < best.placedStart ||
              (placed.placedStart === best.placedStart &&
                frameCount > best.finalPlans.reduce((s, p) => s + p.count, 0))
            if (pick) {
              best = {
                panelIndex: panel.panelIndex,
                ...placed,
                remainingBefore: panel.workingRemaining.map((r) => ({ ...r })),
              }
            }
          }
        }
      }
    }

    if (!best) break

    // Same sizing-before-placement flaw as the single-target sweep, but a mosaic tail would have to
    // be swept per panel to be scored. Take only blocks that finish before the chosen one starts:
    // that block stays placeable where it was, so tonight's total can only go up.
    let prefix: MosaicCandidate | null = null
    for (const panel of panelWindows) {
      for (const free of panel.free) {
        const cursorMs = Math.max(free.startMs, globalCursorMs)
        const limitMs = Math.min(free.endMs, best.placedStart)
        if (limitMs - cursorMs < minWindowMs) continue
        for (const window of earlierSizingWindows(
          cursorMs,
          limitMs,
          weatherPermittedIntervals,
          altitudeWindowsFor(panel.sky, windowStartMs, deadlineMs),
          minWindowMs
        )) {
          const placed = placeInWindow(
            panel.virtualProject,
            window,
            panel.workingRemaining,
            weatherPermittedIntervals,
            nowMs,
            windowStartMs,
            deadlineMs,
            panel.sky,
          )
          if (!placed) continue
          if (placed.placedStart + placed.actualDurationMs > best.placedStart) continue
          if (!earnsItsOverhead(placed)) continue
          const better =
            !prefix ||
            planExposureSeconds(placed.finalPlans) > planExposureSeconds(prefix.finalPlans) ||
            (planExposureSeconds(placed.finalPlans) === planExposureSeconds(prefix.finalPlans) &&
              placed.placedStart < prefix.placedStart)
          if (better) {
            prefix = {
              panelIndex: panel.panelIndex,
              ...placed,
              remainingBefore: panel.workingRemaining.map((r) => ({ ...r })),
            }
          }
        }
      }
    }
    if (prefix) best = prefix

    const { panelIndex, finalPlans, placedStart, actualDurationMs, cursorMs, planningEndMs, remainingBefore } =
      best
    const placedEnd = placedStart + actualDurationMs

    plans.push({
      nightKey: strip.nightKey,
      nightIndex: sessionIndex++,
      filterPlansTonight: finalPlans,
      plannedStartIso: new Date(placedStart).toISOString(),
      plannedEndIso: new Date(placedEnd).toISOString(),
      durationSeconds: tonightDurationSecondsFromPlans(finalPlans, {
        startMs: placedStart,
        raHours: projectTargetCoordsForPanel(project, panelIndex).raHours,
        ditherEnabled: project.ditherEnabled,
        cameraCoolingTempC: project.cameraCoolingTempC,
      }),
      scheduleReasons: buildProjectSubSessionScheduleReasons({
        project,
        cursorMs,
        planningEndMs,
        placedStart,
        placedEnd,
        finalPlans,
        workingRemainingBefore: remainingBefore,
        weatherPermittedIntervals,
        nowMs,
        windowStartMs,
        deadlineMs,
        mosaicPanelIndex: panelIndex,
      }),
      mosaicPanelIndex: panelIndex,
      mosaicSubIndex: nextMosaicSubIndex(panelIndex),
    })

    panelRemaining[panelIndex - 1] = subtractRemaining(panelRemaining[panelIndex - 1]!, finalPlans)
    workingFree = subtractOccupiedFromFree(workingFree, {
      startMs: placedStart,
      endMs: placedEnd,
    })
    globalCursorMs = Math.max(globalCursorMs, placedEnd)
  }

  return plans
}

/** One sub-session plan per schedulable free interval tonight (global session indices). */
export function planTonightSubSessions(
  project: ImagingProject,
  freeIntervals: Array<{ startMs: number; endMs: number }>,
  weatherPermittedIntervals: TimeInterval[],
  now = new Date()
): ProjectTonightPlan[] {
  return reusePublishedSubStarts(
    project,
    planFreshTonightSubSessions(project, freeIntervals, weatherPermittedIntervals, now),
    weatherPermittedIntervals,
    now.getTime()
  )
}

/**
 * Placement walks a 5-minute grid, so a target that crosses 30° mid-step can yield a start that
 * drifts by up to one step between polls. Reuse the start already published for the same frame plan
 * when the fresh placement only drifted forward within one step: an earlier validated start stays
 * valid while the target keeps rising, and the sub-session stops churning. A start that has already
 * come due is never reused — the strip and the frame plan must follow the time actually left.
 *
 * When Open-Meteo hour edges toggle frame counts by one exposure, keep the published start if it
 * still satisfies weather and altitude for the fresh frame plan — that stops reconcile churn
 * without hiding a genuinely new placement.
 */
function projectPlanValidAtStartMs(
  project: ImagingProject,
  plan: ProjectTonightPlan,
  startMs: number,
  weatherPermittedIntervals: TimeInterval[]
): boolean {
  const coords =
    plan.mosaicPanelIndex != null
      ? projectTargetCoordsForPanel(project, plan.mosaicPanelIndex)
      : projectTargetCoords(project)
  const durationSeconds = tonightDurationSecondsFromPlans(plan.filterPlansTonight, {
    startMs,
    raHours: coords.raHours,
    ditherEnabled: project.ditherEnabled,
    cameraCoolingTempC: project.cameraCoolingTempC,
  })
  const endMs = startMs + durationSeconds * 1000
  if (endMs <= startMs) return false
  return (
    weatherCoverageOk(weatherPermittedIntervals, startMs, endMs) &&
    altitudeSessionCoverageOk(coords.raHours, coords.decDeg, startMs, endMs)
  )
}

function reusePublishedSubStarts(
  project: ImagingProject,
  plans: ProjectTonightPlan[],
  weatherPermittedIntervals: TimeInterval[],
  nowMs: number
): ProjectTonightPlan[] {
  const nightKey = plans[0]?.nightKey
  if (!nightKey) return plans
  const publishedByNightIndex = new Map(
    project.nights
      .filter((n) => n.nightKey === nightKey && (n.status === 'scheduled' || n.status === 'planned'))
      .map((n) => [n.nightIndex, n] as const)
  )
  const publishedByOrder = Array.from(publishedByNightIndex.values()).sort((a, b) => {
    const ta = Date.parse(a.plannedStartIso ?? '')
    const tb = Date.parse(b.plannedStartIso ?? '')
    if (Number.isFinite(ta) && Number.isFinite(tb)) return ta - tb
    return a.nightIndex - b.nightIndex
  })

  return plans.map((plan, i) => {
    const prior = publishedByNightIndex.get(plan.nightIndex) ?? publishedByOrder[i]
    if (!prior?.plannedStartIso) return plan
    const priorStartMs = Date.parse(prior.plannedStartIso)
    const freshStartMs = Date.parse(plan.plannedStartIso)
    if (!Number.isFinite(priorStartMs) || !Number.isFinite(freshStartMs)) return plan
    if (priorStartMs <= nowMs) return plan
    const absDrift = Math.abs(freshStartMs - priorStartMs)
    if (absDrift > PLACEMENT_STEP_MS) return plan
    const sameFrames =
      filterPlansFingerprint(prior.filterPlansTonight) ===
      filterPlansFingerprint(plan.filterPlansTonight)
    if (!sameFrames && !projectPlanValidAtStartMs(project, plan, priorStartMs, weatherPermittedIntervals)) {
      return plan
    }
    const coords =
      plan.mosaicPanelIndex != null
        ? projectTargetCoordsForPanel(project, plan.mosaicPanelIndex)
        : projectTargetCoords(project)
    const durationSeconds = tonightDurationSecondsFromPlans(plan.filterPlansTonight, {
      startMs: priorStartMs,
      raHours: coords.raHours,
      ditherEnabled: project.ditherEnabled,
      cameraCoolingTempC: project.cameraCoolingTempC,
    })
    return {
      ...plan,
      plannedStartIso: prior.plannedStartIso,
      plannedEndIso: new Date(priorStartMs + durationSeconds * 1000).toISOString(),
      durationSeconds,
    }
  })
}

function planFreshTonightSubSessions(
  project: ImagingProject,
  freeIntervals: Array<{ startMs: number; endMs: number }>,
  weatherPermittedIntervals: TimeInterval[],
  now = new Date()
): ProjectTonightPlan[] {
  if (remainingFramesTotal(project) <= 0) return []

  if (project.mosaicMode && project.mosaicPanels && project.mosaicPanels.length > 0) {
    return planMosaicInterleavedSubSessions(project, freeIntervals, weatherPermittedIntervals, now)
  }

  const nowMs = now.getTime()
  const window = getTonightSchedulingWindow(now)
  const windowStartMs = window.nauticalDuskUtc.getTime()
  const deadlineMs = window.nauticalDawnUtc.getTime()
  const strip = getTonightScheduleStrip(now)
  const minExpMs = minExposureMs(project)
  const minWindowMs = minExpMs + sessionBaseOverheadMs(project, minExpMs / 1000)

  if (!hasSchedulableFreeTonight(freeIntervals, weatherPermittedIntervals, windowStartMs, deadlineMs, minWindowMs)) {
    return []
  }

  let workingRemaining = remainingAfterInProgressSubsTonight(
    project,
    strip.nightKey,
    project.remainingByFilter.map((r) => ({ ...r }))
  )
  let sessionIndex = nextProjectSessionIndex(project)
  const plans: ProjectTonightPlan[] = []
  let workingFree = [...freeIntervals].sort((a, b) => a.startMs - b.startMs)
  let globalCursorMs = Math.max(nowMs, windowStartMs)

  const coords = projectTargetCoords(project)
  const sky: SkyCoords = { raHours: coords.raHours, decDeg: coords.decDeg }

  while (true) {
    const framesLeft = workingRemaining.reduce((s, r) => s + r.countRemaining, 0)
    if (framesLeft <= 0) break

    const virtualProject: ImagingProject = { ...project, remainingByFilter: workingRemaining }
    let baseline: PlacedCandidate | null = null
    const alternatives: PlacedCandidate[] = []

    for (const free of workingFree) {
      const cursorMs = Math.max(free.startMs, globalCursorMs)
      const planningEndMs = Math.min(free.endMs, deadlineMs)
      if (planningEndMs - cursorMs < minWindowMs) continue

      const placed = placeInWindow(
        virtualProject,
        { startMs: cursorMs, endMs: planningEndMs },
        workingRemaining,
        weatherPermittedIntervals,
        nowMs,
        windowStartMs,
        deadlineMs
      )
      if (!placed) continue
      if (!baseline || placed.placedStart < baseline.placedStart) baseline = placed
    }

    // Full free-interval sizing can moon-veto every remaining filter (O-only with a mid-night
    // moon gap). Retry clear / altitude / moon-ok subwindows before abandoning the night.
    if (!baseline) {
      for (const free of workingFree) {
        const cursorMs = Math.max(free.startMs, globalCursorMs)
        const limitMs = Math.min(free.endMs, deadlineMs)
        if (limitMs - cursorMs < minWindowMs) continue
        for (const window of fallbackSizingWindows(
          virtualProject,
          workingRemaining,
          cursorMs,
          limitMs,
          weatherPermittedIntervals,
          sky,
          windowStartMs,
          deadlineMs,
          minWindowMs
        )) {
          const placed = placeInWindow(
            virtualProject,
            window,
            workingRemaining,
            weatherPermittedIntervals,
            nowMs,
            windowStartMs,
            deadlineMs
          )
          if (!placed) continue
          if (!baseline || placed.placedStart < baseline.placedStart) baseline = placed
        }
      }
    }

    if (!baseline) break

    // Only clear spells and altitude windows that beat the baseline start are worth scoring; a
    // night with nothing earlier on offer costs nothing extra and plans exactly as it always did.
    for (const free of workingFree) {
      const cursorMs = Math.max(free.startMs, globalCursorMs)
      const limitMs = Math.min(free.endMs, deadlineMs)
      if (limitMs - cursorMs < minWindowMs) continue
      for (const window of earlierSizingWindows(
        cursorMs,
        limitMs,
        weatherPermittedIntervals,
        altitudeWindowsFor(sky, windowStartMs, deadlineMs),
        minWindowMs
      )) {
        if (window.startMs >= baseline.placedStart) break
        const placed = placeInWindow(
          virtualProject,
          window,
          workingRemaining,
          weatherPermittedIntervals,
          nowMs,
          windowStartMs,
          deadlineMs
        )
        if (placed && placed.placedStart < baseline.placedStart && earnsItsOverhead(placed)) {
          alternatives.push(placed)
        }
      }
    }

    const best =
      alternatives.length === 0
        ? baseline
        : chooseByNightExposure(
            project,
            baseline,
            alternatives,
            workingRemaining,
            workingFree,
            weatherPermittedIntervals,
            nowMs,
            windowStartMs,
            deadlineMs,
            minWindowMs
          )

    const { finalPlans, placedStart, actualDurationMs, cursorMs, planningEndMs } = best
    const placedEnd = placedStart + actualDurationMs

    // An extra session on the same night has to earn its own overhead; otherwise skip the
    // leftover stub (e.g. a 1-frame tail after a <1h overhead cliff). Do not reserve the stub's
    // time: nothing will shoot it, and a later filter that clears moon or weather inside that
    // span still needs the window. Step the cursor forward so the same stub is not retried.
    if (plans.length > 0 && !earnsItsOverhead(best)) {
      const nextCursorMs = Math.max(globalCursorMs, placedStart) + PLACEMENT_STEP_MS
      if (nextCursorMs <= globalCursorMs) break
      globalCursorMs = nextCursorMs
      continue
    }

    const remainingBefore = workingRemaining.map((r) => ({ ...r }))

    plans.push({
      nightKey: strip.nightKey,
      nightIndex: sessionIndex++,
      filterPlansTonight: finalPlans,
      plannedStartIso: new Date(placedStart).toISOString(),
      plannedEndIso: new Date(placedEnd).toISOString(),
      durationSeconds: tonightDurationSecondsFromPlans(finalPlans, {
        startMs: placedStart,
        raHours: projectTargetCoords(project).raHours,
        ditherEnabled: project.ditherEnabled,
        cameraCoolingTempC: project.cameraCoolingTempC,
      }),
      scheduleReasons: buildProjectSubSessionScheduleReasons({
        project,
        cursorMs,
        planningEndMs,
        placedStart,
        placedEnd,
        finalPlans,
        workingRemainingBefore: remainingBefore,
        weatherPermittedIntervals,
        nowMs,
        windowStartMs,
        deadlineMs,
      }),
    })

    workingRemaining = subtractRemaining(workingRemaining, finalPlans)
    workingFree = subtractOccupiedFromFree(workingFree, {
      startMs: placedStart,
      endMs: placedEnd,
    })
    globalCursorMs = Math.max(globalCursorMs, placedEnd)
  }

  return plans
}

/** @deprecated Use planTonightSubSessions; returns first plan if any. */
export function computeProjectTonightPlan(
  project: ImagingProject,
  freeIntervals: Array<{ startMs: number; endMs: number }>,
  weatherPermittedIntervals: TimeInterval[],
  now = new Date()
): ProjectTonightPlan | null {
  const plans = planTonightSubSessions(project, freeIntervals, weatherPermittedIntervals, now)
  return plans[0] ?? null
}

function shouldRefreshTonightSubs(project: ImagingProject, nightKey: string): boolean {
  const tonight = project.nights.filter((n) => n.nightKey === nightKey)
  if (tonight.length === 0) return true
  if (tonight.some((n) => isAdminForceRunActive(n))) return false
  if (tonight.some((n) => n.status === 'on_hold')) return false
  if (projectHasUnaccountedAcceptedRawSubSession(project, nightKey)) return false
  // Re-plan or clear `scheduled` subs when weather changes. in_progress/completed are kept by replaceScheduledSubsForNightKey.
  if (
    tonight.some(
      (n) => n.status === 'scheduled' || n.status === 'failed' || n.status === 'planned'
    )
  ) {
    return true
  }
  if (
    tonight.every((n) => n.status === 'completed' || n.status === 'failed') &&
    remainingFramesTotal(project) > 0
  ) {
    return true
  }
  return false
}

function subtractProjectSubsTonight(
  project: ImagingProject,
  freeIntervals: Array<{ startMs: number; endMs: number }>,
  nightKey: string,
  statuses: Array<'scheduled' | 'in_progress'>
): Array<{ startMs: number; endMs: number }> {
  let free = freeIntervals
  for (const n of project.nights) {
    if (n.nightKey !== nightKey) continue
    if (n.status !== 'scheduled' && n.status !== 'in_progress') continue
    if (!statuses.includes(n.status)) continue
    if (!n.plannedStartIso) continue
    const startMs = Date.parse(n.plannedStartIso)
    if (!Number.isFinite(startMs)) continue
    const sky =
      n.mosaicPanelIndex != null
        ? projectTargetCoordsForPanel(project, n.mosaicPanelIndex)
        : projectTargetCoords(project)
    const endMs =
      startMs +
      tonightDurationSecondsFromPlans(n.filterPlansTonight, {
        startMs,
        raHours: sky.raHours,
        ditherEnabled: project.ditherEnabled,
        cameraCoolingTempC: project.cameraCoolingTempC,
      }) *
        1000
    if (endMs <= startMs) continue
    free = subtractOccupiedFromFree(free, { startMs, endMs })
  }
  return free
}

function subtractInProgressSubsTonight(
  project: ImagingProject,
  freeIntervals: Array<{ startMs: number; endMs: number }>,
  nightKey: string
): Array<{ startMs: number; endMs: number }> {
  return subtractProjectSubsTonight(project, freeIntervals, nightKey, ['in_progress'])
}

/** Free time for the next pending project while another project is in progress (≥30° windows reserved for active target). */
export function plannerFreeIntervalsBehindInProgressProject(
  active: ImagingProject,
  freeIntervals: Array<{ startMs: number; endMs: number }>,
  nightKey: string,
  now = new Date()
): Array<{ startMs: number; endMs: number }> {
  let free = freeIntervals
  for (const hold of projectAltitudeHoldIntervals(active, now)) {
    free = subtractOccupiedFromFree(free, hold)
  }
  return subtractProjectSubsTonight(active, free, nightKey, ['scheduled', 'in_progress'])
}

/**
 * Free intervals for planning a project on submit/edit.
 *
 * Must match reconcile's leftover free time — never the full night. A brand-new last-FIFO
 * project used to be planned against dusk→dawn minus only board occupancy, so it jumped to
 * `scheduled` starting "now" while an earlier in_progress project still held the ≥30° window.
 */
export async function buildFreeIntervalsForProjectPlacement(
  now = new Date(),
  options?: { exceptProjectId?: string; schedulingEndMs?: number }
): Promise<Array<{ startMs: number; endMs: number }>> {
  const window = getTonightSchedulingWindow(now)
  const nowMs = now.getTime()
  const duskMs = window.nauticalDuskUtc.getTime()
  const dawnMs = window.nauticalDawnUtc.getTime()
  const endMs = Math.min(dawnMs, options?.schedulingEndMs ?? Infinity)
  const nightKey = getTonightScheduleStrip(now).nightKey
  if (!(endMs > Math.max(nowMs, duskMs))) return []

  let free: Array<{ startMs: number; endMs: number }> = [
    { startMs: Math.max(nowMs, duskMs), endMs },
  ]

  const board = await listBoardEntries()
  for (const occupied of collectInProgressBoardOccupancy(board, nightKey, duskMs, endMs, nowMs)) {
    free = subtractOccupiedFromFree(free, occupied)
  }

  free = await applyAdminClosedWindowsToFree(free, duskMs, endMs)

  const active = await getBlockingInProgressProject(options?.exceptProjectId, nightKey)
  if (active && projectHasOpenSessionsForNightKey(active, nightKey)) {
    free = plannerFreeIntervalsBehindInProgressProject(active, free, nightKey, now)
  }

  // Other projects' tonight subs (active already subtracted above).
  const occupancy = collectTonightProjectSubSessionOccupancy(
    await listProjects(),
    nightKey,
    duskMs,
    dawnMs
  ).filter((occ) => occ.projectId !== options?.exceptProjectId && occ.projectId !== active?.id)
  for (const occ of occupancy) {
    free = subtractOccupiedFromFree(free, { startMs: occ.startMs, endMs: occ.endMs })
  }

  return free
}

function hasScheduledSubsTonight(project: ImagingProject, nightKey: string): boolean {
  return project.nights.some((n) => n.nightKey === nightKey && n.status === 'scheduled')
}

async function applyTonightPlansOrClearScheduled(
  projectId: string,
  nightKey: string,
  plans: ProjectTonightPlan[],
  freeIntervals: Array<{ startMs: number; endMs: number }>,
  weatherPermittedIntervals: TimeInterval[],
  now: Date
): Promise<void> {
  if (plans.length > 0) {
    await applyProjectTonightPlans(projectId, plans)
    return
  }
  const project = await getProjectById(projectId)
  if (!project || !hasScheduledSubsTonight(project, nightKey)) return
  // Use this project's FIFO free slice (not the full night). Otherwise a later project
  // keeps an overlapping slot that an earlier project already claimed when weather is
  // still open somewhere tonight.
  if (shouldKeepExistingDeliverableTonight(project, freeIntervals, weatherPermittedIntervals, nightKey, now)) {
    return
  }
  await replaceScheduledSubsForNightKey(projectId, nightKey, [], {
    clearReasons: explainWhyNoPlansTonight(project, freeIntervals, weatherPermittedIntervals, now),
  })
}

export type ProjectScheduleInsight = {
  status: 'scheduled' | 'unscheduled'
  plannedStartIso: string | null
  reasons: string[]
}

export function explainWhyNoPlansTonight(
  project: ImagingProject,
  freeIntervals: Array<{ startMs: number; endMs: number }>,
  weatherPermittedIntervals: TimeInterval[],
  now = new Date()
): string[] {
  if (remainingFramesTotal(project) <= 0) return ['This project has no frames left to take.']

  const nowMs = now.getTime()
  const window = getTonightSchedulingWindow(now)
  const windowStartMs = window.nauticalDuskUtc.getTime()
  const deadlineMs = window.nauticalDawnUtc.getTime()
  const minExpMs = minExposureMs(project)
  const minWindowMs = minExpMs + sessionBaseOverheadMs(project, minExpMs / 1000)
  if (!hasSchedulableFreeTonight(freeIntervals, weatherPermittedIntervals, windowStartMs, deadlineMs, minWindowMs)) {
    const freeLongEnough = freeIntervals.some((free) => {
      const startMs = Math.max(free.startMs, windowStartMs)
      const endMs = Math.min(free.endMs, deadlineMs)
      return endMs - startMs >= minWindowMs
    })
    if (!freeLongEnough) {
      return [
        `No free time of ${hoursLabel(minWindowMs)} remains tonight. Earlier sessions, reservations, and closed windows are already taken out of the night, and one exposure plus the session setup needs that long.`,
      ]
    }
    return [
      `Free time remains tonight, but clear weather does not cover ${hoursLabel(minWindowMs)} inside that free time. One exposure and the session setup need that much clear time.`,
    ]
  }

  const reasons: string[] = []
  let workingRemaining = project.remainingByFilter.map((r) => ({ ...r }))
  let globalCursorMs = Math.max(nowMs, windowStartMs)
  const sortedFree = [...freeIntervals].sort((a, b) => a.startMs - b.startMs)

  for (let i = 0; i < sortedFree.length; i++) {
    const free = sortedFree[i]!
    const cursorMs = Math.max(free.startMs, globalCursorMs)
    const planningEndMs = Math.min(free.endMs, deadlineMs)
    const tz = currentObservatorySite().timezone
    const label = `Open time ${new Date(cursorMs).toLocaleString('en-US', { timeZone: tz, hour: 'numeric', minute: '2-digit' })}–${new Date(planningEndMs).toLocaleString('en-US', { timeZone: tz, hour: 'numeric', minute: '2-digit' })}`
    const framesLeft = workingRemaining.reduce((s, r) => s + r.countRemaining, 0)
    if (framesLeft <= 0) break
    if (planningEndMs - cursorMs < minWindowMs) continue

    const virtualProject: ImagingProject = { ...project, remainingByFilter: workingRemaining }
    const { filterPlansTonight: draftPlans } = planTonightFilterFrames(
      virtualProject,
      cursorMs,
      planningEndMs,
      workingRemaining
    )
    if (draftPlans.length === 0) {
      const moonBlocked = moonBlockedFiltersForWindow(project, workingRemaining, cursorMs, planningEndMs)
      const remainingFilterCount = project.filterPlansTotal.filter((t) => {
        const row = workingRemaining.find((r) => r.filterName === t.filterName)
        return (row?.countRemaining ?? 0) > 0
      }).length
      if (moonBlocked.length > 0 && moonBlocked.length >= remainingFilterCount) {
        reasons.push(
          `${label}: the Moon is too close for every remaining filter (${moonBlocked.join(', ')}).`
        )
      } else {
        reasons.push(`${label}: too short for one exposure and the session setup time.`)
      }
      continue
    }

    const durationMs =
      tonightDurationSecondsFromPlans(draftPlans, {
        startMs: cursorMs,
        raHours: projectTargetCoords(project).raHours,
        ditherEnabled: project.ditherEnabled,
        cameraCoolingTempC: project.cameraCoolingTempC,
      }) * 1000
    const riseAt = firstAltitudeAllowedTimeMs(projectTargetCoords(project).raHours, projectTargetCoords(project).decDeg, cursorMs, planningEndMs)
    if (riseAt == null) {
      const altAtStart = currentAltitudeDeg(projectTargetCoords(project).raHours, projectTargetCoords(project).decDeg, new Date(cursorMs))
      reasons.push(
        `${label}: the target stays below 30°, about ${altAtStart.toFixed(0)}° at the start of this window.`
      )
      continue
    }

    const startMs = findPlacementStart(
      virtualProject,
      [{ startMs: cursorMs, endMs: free.endMs }],
      durationMs,
      weatherPermittedIntervals,
      nowMs,
      windowStartMs,
      deadlineMs
    )
    if (startMs == null) {
      const frames = draftPlans.reduce((s, p) => s + p.count, 0)
      reasons.push(
        `${label}: ${frames} frame${frames === 1 ? '' : 's'} need ${hoursLabel(durationMs)} including setup.`
      )
      reasons.push(
        ...explainWhyDurationCannotFit({
          sky: projectTargetCoords(project),
          cursorMs,
          planningEndMs,
          durationMs,
          deadlineMs,
          weatherPermittedIntervals,
          label,
        })
      )
      continue
    }

    workingRemaining = subtractRemaining(workingRemaining, draftPlans)
    globalCursorMs = Math.max(globalCursorMs, startMs + durationMs)
  }

  if (reasons.length === 0) {
    return [
      'The next session was not placed, and the checks of free time, target altitude, clear weather, and the Moon did not record which rule failed.',
    ]
  }
  return reasons
}

export function computeProjectScheduleInsight(
  project: ImagingProject,
  freeIntervals: Array<{ startMs: number; endMs: number }>,
  weatherPermittedIntervals: TimeInterval[],
  now = new Date()
): ProjectScheduleInsight {
  const plans = planTonightSubSessions(project, freeIntervals, weatherPermittedIntervals, now)
  if (plans.length === 0) {
    return {
      status: 'unscheduled',
      plannedStartIso: null,
      reasons: explainWhyNoPlansTonight(project, freeIntervals, weatherPermittedIntervals, now),
    }
  }
  const totalFrames = plans.reduce(
    (s, p) => s + p.filterPlansTonight.reduce((t, f) => t + f.count, 0),
    0
  )
  return {
    status: 'scheduled',
    plannedStartIso: plans[0]!.plannedStartIso,
    reasons: [
      `Project: ${plans.length} session(s) tonight (${totalFrames} frame(s)); remaining frames carry to later nights.`,
    ],
  }
}

function filterPlansFingerprint(filterPlansTonight: FilterPlanRow[]): string {
  return JSON.stringify(filterPlansTonight)
}

/** Frame plan only — planned start may move with reconcile without rewriting NINA JSON. */
function subSessionScheduleFingerprint(input: { filterPlansTonight: FilterPlanRow[] }): string {
  return filterPlansFingerprint(input.filterPlansTonight)
}

async function logProjectSubSessionScheduleAudit(
  project: ImagingProject,
  plan: ProjectTonightPlan,
  nightSubId: string,
  prevNight: ProjectNight | undefined
): Promise<void> {
  const subject = {
    id: nightSubId,
    target: project.target,
    projectMode: true as const,
    projectId: project.id,
    nightSubId,
    nightIndex: plan.nightIndex,
    nightKey: plan.nightKey,
  }
  const previousStatus = projectNightStatusToAuditStatus(prevNight?.status ?? 'planned')
  const wasScheduled = prevNight?.status === 'scheduled'
  const previousPlannedStartIso = prevNight?.plannedStartIso ?? null
  const prevFp = prevNight
    ? subSessionScheduleFingerprint({ filterPlansTonight: prevNight.filterPlansTonight })
    : null
  const nextFp = subSessionScheduleFingerprint({ filterPlansTonight: plan.filterPlansTonight })

  if (!wasScheduled) {
    await logSessionStatusChange({
      subject,
      previousStatus,
      nextStatus: 'scheduled',
      reasons: plan.scheduleReasons,
      previousPlannedStartIso,
      plannedStartIso: plan.plannedStartIso,
      source: 'applyProjectTonightPlans',
    })
    return
  }

  if (prevFp !== nextFp || !plannedStartsEquivalent(previousPlannedStartIso, plan.plannedStartIso)) {
    await logSessionImagingPlanChanged({
      subject,
      previousPlannedStartIso,
      plannedStartIso: plan.plannedStartIso,
      plannedEndIso: plan.plannedEndIso,
      filterPlansTonight: plan.filterPlansTonight,
      reasons: plan.scheduleReasons,
      source: 'applyProjectTonightPlans',
    })
  }
}

function hasFailedSubTonight(project: ImagingProject, nightKey: string): boolean {
  return project.nights.some((n) => n.nightKey === nightKey && n.status === 'failed')
}

/** Build persisted sub-session rows from tonight plans (exported for tests). */
export function plansToScheduledNights(
  project: ImagingProject,
  plans: ProjectTonightPlan[]
): ProjectNight[] {
  const nightKey = plans[0]?.nightKey
  if (!nightKey) return []
  // After ESTOP clear, ack suppresses sticky auto-hold so the night can resume.
  const autoHoldAfterFailed =
    hasFailedSubTonight(project, nightKey) && !isFailedSubTonightAutoHoldAcknowledged(nightKey)
  // Reuse tonight scheduled *and* planned rows. Unhold restores remaining
  // subs to planned; treating them as new would mint a later index and skip
  // the operator-released session.
  const existingReusable = project.nights
    .filter(
      (n) => n.nightKey === nightKey && (n.status === 'scheduled' || n.status === 'planned')
    )
    .sort((a, b) => {
      const ta = Date.parse(a.plannedStartIso ?? '')
      const tb = Date.parse(b.plannedStartIso ?? '')
      if (Number.isFinite(ta) && Number.isFinite(tb)) return ta - tb
      return a.nightIndex - b.nightIndex
    })

  const reusableIds = new Set(existingReusable.map((n) => n.id))
  const nonReusableMaxIndex = Math.max(
    0,
    ...project.nights.filter((n) => !reusableIds.has(n.id)).map((n) => n.nightIndex)
  )
  const reusedMaxIndex = Math.max(
    0,
    ...existingReusable.slice(0, plans.length).map((n) => n.nightIndex)
  )
  let nextFreshIndex = Math.max(nonReusableMaxIndex, reusedMaxIndex) + 1

  const subs = plans.map((plan, i) => {
    const reuse = existingReusable[i]
    const nightIndex = reuse?.nightIndex ?? nextFreshIndex++
    const nightId = reuse?.id ?? projectNightSubId(project.id, nightIndex)
    const forceRunReuse = reuse != null && isAdminForceRunActive(reuse)
    const resumeReleased = reuse?.status === 'planned'
    if (autoHoldAfterFailed && !forceRunReuse && !resumeReleased) {
      return {
        id: nightId,
        nightKey: plan.nightKey,
        nightIndex,
        status: 'on_hold' as const,
        onHoldFromStatus: 'scheduled' as const,
        filterPlansTonight: plan.filterPlansTonight,
        ninaSequenceJson: buildNightNinaJson(
          project,
          nightId,
          plan.filterPlansTonight,
          plan.mosaicPanelIndex,
        ),
        plannedStartIso: null,
        adminForceRunUntilIso: null,
        scheduleStripNightKey: null,
        scheduleBarStartMs: null,
        scheduleBarEndMs: null,
        ...(plan.mosaicPanelIndex != null ? { mosaicPanelIndex: plan.mosaicPanelIndex } : {}),
        ...(plan.mosaicSubIndex != null ? { mosaicSubIndex: plan.mosaicSubIndex } : {}),
      }
    }
    return {
      id: nightId,
      nightKey: plan.nightKey,
      nightIndex,
      status: 'scheduled' as const,
      filterPlansTonight: plan.filterPlansTonight,
      ninaSequenceJson: buildNightNinaJson(
        project,
        nightId,
        plan.filterPlansTonight,
        plan.mosaicPanelIndex,
      ),
      plannedStartIso: plan.plannedStartIso,
      scheduleStripNightKey: null,
      scheduleBarStartMs: null,
      scheduleBarEndMs: null,
      ...(plan.mosaicPanelIndex != null ? { mosaicPanelIndex: plan.mosaicPanelIndex } : {}),
      ...(plan.mosaicSubIndex != null ? { mosaicSubIndex: plan.mosaicSubIndex } : {}),
    }
  })

  // Fix any nightIndex gaps left by previous bugs (e.g. [1, 3] → [1, 2])
  subs.sort((a, b) => a.nightIndex - b.nightIndex)
  for (let i = 1; i < subs.length; i++) {
    const expected = subs[i - 1]!.nightIndex + 1
    if (subs[i]!.nightIndex > expected) {
      subs[i]!.nightIndex = expected
      subs[i]!.id = projectNightSubId(project.id, expected)
      subs[i]!.ninaSequenceJson = buildNightNinaJson(
        project,
        subs[i]!.id,
        subs[i]!.filterPlansTonight,
        subs[i]!.mosaicPanelIndex,
      )
    }
  }

  return subs
}

export function subtractProjectTonightPlansFromFree(
  freeIntervals: Array<{ startMs: number; endMs: number }>,
  plans: ProjectTonightPlan[]
): Array<{ startMs: number; endMs: number }> {
  let free = freeIntervals
  for (const plan of plans) {
    const startMs = Date.parse(plan.plannedStartIso)
    if (!Number.isFinite(startMs)) continue
    const endMs = startMs + plan.durationSeconds * 1000
    if (endMs <= startMs) continue
    free = subtractOccupiedFromFree(free, { startMs, endMs })
  }
  return free
}

/**
 * Persist all tonight sub-session plans. The project parent stays pending here;
 * it is promoted to in_progress only when NINA actually receives a sub-session
 * (markNightInProgress / markProjectOnBoard on delivery), so a freshly submitted
 * project cannot preempt earlier-submitted sessions via altitude holds before it
 * has started imaging.
 */
export async function applyProjectTonightPlans(
  projectId: string,
  plans: ProjectTonightPlan[]
): Promise<void> {
  if (plans.length === 0) return
  const project = await getProjectById(projectId)
  if (!project) return
  const nightKey = plans[0]!.nightKey
  await ensureFailedSubTonightAutoHoldAckLoaded()
  const prevNightById = new Map(
    project.nights.filter((n) => n.nightKey === nightKey).map((n) => [n.id, n] as const)
  )
  const prevScheduledIds = new Set(
    project.nights.filter((n) => n.nightKey === nightKey && n.status === 'scheduled').map((n) => n.id)
  )
  const subs = plansToScheduledNights(project, plans)

  const existingSorted = project.nights
    .filter(
      (n) =>
        n.nightKey === nightKey &&
        (n.status === 'scheduled' || n.status === 'planned' || n.status === 'on_hold')
    )
    .sort((a, b) => a.nightIndex - b.nightIndex)
  const unchanged =
    subs.length === existingSorted.length &&
    subs.every((s, i) => {
      const e = existingSorted[i]!
      return (
        s.id === e.id &&
        s.status === e.status &&
        plannedStartsEquivalent(s.plannedStartIso, e.plannedStartIso) &&
        filterPlansFingerprint(s.filterPlansTonight) === filterPlansFingerprint(e.filterPlansTonight)
      )
    })

  if (!unchanged) {
    await replaceScheduledSubsForNightKey(projectId, nightKey, subs, {
      clearReason: 'Replaced by updated tonight sub-session plan.',
    })
    for (let i = 0; i < plans.length; i++) {
      const plan = plans[i]!
      const sub = subs[i]
      if (!sub) continue
      if (sub.status === 'on_hold') {
        if (!prevScheduledIds.has(sub.id)) {
          void appendAuditLog({
            kind: 'queue.on_hold',
            message: `Project sub-session placed on hold: ${project.target} Session ${sub.nightIndex} (${sub.id}). Auto-held after failed sub-session tonight.`,
            detail: {
              sessionId: sub.id,
              projectId,
              nightIndex: sub.nightIndex,
              previousStatus: 'scheduled',
              reason: 'failed_sub_tonight',
            },
          })
        }
        continue
      }
      await logProjectSubSessionScheduleAudit(
        project,
        { ...plan, nightIndex: sub.nightIndex },
        sub.id,
        prevNightById.get(sub.id)
      )
    }
  }
}

/** @deprecated Use applyProjectTonightPlans */
export async function applyProjectTonightPlan(
  projectId: string,
  plan: ProjectTonightPlan
): Promise<void> {
  await applyProjectTonightPlans(projectId, [plan])
}

/** Compute insight and persist tonight's sub-sessions when schedulable (parent stays pending until delivery). */
export async function planAndScheduleProjectTonight(
  projectId: string,
  freeIntervals: Array<{ startMs: number; endMs: number }>,
  weatherPermittedIntervals: TimeInterval[],
  now = new Date()
): Promise<ProjectScheduleInsight> {
  const project = await getProjectById(projectId)
  if (!project) {
    return {
      status: 'unscheduled',
      plannedStartIso: null,
      reasons: ['Project record not found.'],
    }
  }
  const strip = getTonightScheduleStrip(now)
  // Callers must pass leftover free time (see buildFreeIntervalsForProjectPlacement /
  // reconcile fifoFree). Cut-in into moon/altitude gaps is fine; planning against the
  // full night while an earlier in_progress project holds ≥30° is not.
  const insight = computeProjectScheduleInsight(
    project,
    freeIntervals,
    weatherPermittedIntervals,
    now
  )
  if (insight.status !== 'scheduled') return insight

  const plans = planTonightSubSessions(project, freeIntervals, weatherPermittedIntervals, now)
  if (plans.length === 0) return insight

  if (shouldRefreshTonightSubs(project, strip.nightKey)) {
    await applyProjectTonightPlans(projectId, plans)
  }
  return insight
}

export async function reconcileOneProjectTonight(
  project: ImagingProject,
  projectFree: Array<{ startMs: number; endMs: number }>,
  weatherPermittedIntervals: TimeInterval[],
  nightKey: string,
  now: Date
): Promise<{ plans: ProjectTonightPlan[]; insight: ProjectScheduleInsight }> {
  const plannerFree = subtractInProgressSubsTonight(project, projectFree, nightKey)
  const plans = planTonightSubSessions(project, plannerFree, weatherPermittedIntervals, now)
  const insight = projectTonightScheduleInsight(
    project,
    plans,
    plannerFree,
    weatherPermittedIntervals,
    nightKey,
    now
  )

  await patchRequestScheduleInsight(project.id, insight)

  if (shouldRefreshTonightSubs(project, nightKey)) {
    await applyTonightPlansOrClearScheduled(
      project.id,
      nightKey,
      plans,
      plannerFree,
      weatherPermittedIntervals,
      now
    )
  }

  return { plans, insight }
}

export type ReconcileActiveProjectOptions = {
  /**
   * Waiting queue rows (FIFO). When the active project must yield to an earlier
   * `createdAt`, clear undelivered tonight subs and skip pre-FIFO placement.
   */
  pendingForFifo?: Array<{ id: string; createdAt: string }>
}

/** Refresh tonight sub-sessions for the one in-progress project (full night; not altitude-gapped). */
export async function reconcileActiveInProgressProjectTonight(
  freeIntervals: Array<{ startMs: number; endMs: number }>,
  weatherPermittedIntervals: TimeInterval[],
  now = new Date(),
  options?: ReconcileActiveProjectOptions
): Promise<ImagingProject | undefined> {
  await compactStaleProjectNights()
  await compactOrphanProjects()
  const nightKey = getTonightScheduleStrip(now).nightKey
  await dropUndeliveredSubsBeforeNightKey(nightKey)
  const projects = await listProjects()

  // Multiple in_progress projects are valid after Move Session (an earlier peer can
  // sit ahead of a project that already imaged). FIFO yield pauses placement — never
  // rewrite lifecycle status back to pending (queue row is already gone; demoting
  // breaks NINA delivery until something restores in_progress).
  // FIFO head among in_progress projects (createdAt), not whichever happens to be onBoard.
  const active =
    [...projects]
      .filter((p) => p.status === 'in_progress' && remainingFramesTotal(p) > 0)
      .sort((a, b) => a.createdAt.localeCompare(b.createdAt))[0] ??
    (await getBlockingInProgressProject())
  if (!active || remainingFramesTotal(active) <= 0) return undefined

  const pendingForFifo = options?.pendingForFifo
  if (pendingForFifo && projectMustYieldToEarlierFifo(active, pendingForFifo, nightKey)) {
    // Yield placement to earlier FIFO peers in the main reconcile pass.
    // Do not wipe planned/scheduled/on_hold — that undoes admin unhold and
    // prevents the in-order project step from reclaiming tonight's slot.
    return undefined
  }

  const activeFree = subtractInProgressSubsTonight(active, freeIntervals, nightKey)
  await reconcileOneProjectTonight(active, activeFree, weatherPermittedIntervals, nightKey, now)
  // Re-read after persist so callers subtract the newly scheduled tonight subs (stale
  // `active` still has pre-reconcile nights and lets the next FIFO project double-book).
  return (await getProjectById(active.id)) ?? active
}

/** Reconcile in-progress project own subs only; queue FIFO runs in reconcilePendingScheduleStatus. */
export async function reconcileProjectSchedules(
  freeIntervals: Array<{ startMs: number; endMs: number }>,
  weatherPermittedIntervals: TimeInterval[],
  now = new Date()
): Promise<void> {
  await reconcileActiveInProgressProjectTonight(freeIntervals, weatherPermittedIntervals, now)
}
