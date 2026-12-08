import { NextRequest, NextResponse } from 'next/server'
import { appendAuditLog } from '@/lib/imaging-audit-log'
import { sendSessionStartedEmail } from '@/lib/imaging-completion-email'
import { projectSubSessionEmailTarget } from '@/lib/imaging-project-night-email'
import { runWithRequestSite } from '@/lib/imaging/run-with-request-site'
import { currentObservatorySiteId } from '@/lib/observatory-site-scope'
import {
  imagingCorsHeadersResolved,
  imagingCorsOptions,
  imagingQueueAuthorized,
  imagingUnauthorized,
} from '@/lib/imaging-queue-auth'
import { buildNinaSequenceJson } from '@/lib/build-nina-sequence-json'
import { scheduledSessionEndMs } from '@/lib/imaging/nina/sequence-json'
import { variableStarTargetAduFromAmplitude } from '@/lib/imaging/nina/variable-star-target-adu'
import { resolveVariableStarFrameIntervalMinutes } from '@/lib/imaging/nina/variable-star-frame-interval'
import { exoplanetTargetAduFromDepthPct } from '@/lib/imaging/nina/exoplanet-target-adu'
import { resolveExoplanetFrameIntervalSeconds } from '@/lib/exoplanet/frame-interval'
import {
  imagingSequenceTemplate,
  usesVariableStarSequenceTemplate,
} from '@/lib/imaging/sequence-template'
import {
  endNightJob,
  ninaAgentJobResponse,
  runJobFromProjectNight,
  runJobFromQueueRequest,
} from '@/lib/imaging/nina/agent-job'
import {
  getActiveOnBoardProject,
  getDeliverableNight,
  getNightForNinaDelivery,
  getProjectAwaitingSubSessionDelivery,
  getProjectById,
  getProjectByNightSubId,
  hasInProgressSessionTonight,
  listFifoPeersForYield,
  listProjects,
  markNightInProgress,
  markProjectOnBoard,
  patchProject,
  projectHoldsQueueTonight,
  projectMustYieldToEarlierFifo,
  releaseOnBoardProjectIfNothingDeliverable,
  remainingFramesTotal,
  projectTargetCoords,
  projectTargetCoordsForPanel,
  tonightDurationSecondsFromPlans,
  type ImagingProject,
  type ProjectNight,
} from '@/lib/imaging-project-store'
import { publishProgress } from '@/lib/imaging-progress-live'
import { failInProgressBoardSessions } from '@/lib/imaging-session-failure'
import { boardMarkDownloaded, boardUpsertInProgress, listBoardEntries } from '@/lib/imaging-session-board'
import {
  consumeRequestById,
  listPending,
  type ImagingRequest,
} from '@/lib/imaging-queue-store'
import type { ObservatoryStatus } from '@/lib/observatory-status-store'
import {
  getObservatoryStatus,
  isNinaReportedRunningNow,
  isObservatoryReady,
  touchObservatoryPoll,
} from '@/lib/observatory-status-store'
import { isAltitudeAllowed } from '@/lib/target-altitude'
import {
  PROJECT_HOLD_START_MARGIN_MS,
  getActiveProjectForAltitudeHold,
  nextProjectReservationStartMs,
  projectAltitudeHoldIntervals,
  sessionFitsBeforeProjectReservation,
} from '@/lib/imaging-project-altitude-hold'
import { estimateDurationSeconds } from '@/lib/imaging-queue-schedule-insight'
import { hasRemainingTonightImagingWork } from '@/lib/imaging-tonight-complete'
import { getTonightScheduleStrip } from '@/lib/schedule-strip'
import { getTonightSchedulingWindow } from '@/lib/sunrise-window'
import { collectInProgressBoardOccupancy } from '@/lib/imaging/queue/in-progress-board-occupancy'
import { deliveryWeatherBlockReason, getTonightWeatherPermittedIntervals } from '@/lib/tonight-weather-gate'
import { logEndNightDelivered, logEndNightDue } from '@/lib/imaging-end-night-audit'
import {
  isEndNightDue,
  isEndNightSuppressedAfterEstop,
  markEndNightAfterSessionsSent,
  markEndNightDawnSent,
  wasEndNightAfterSessionsSent,
  wasEndNightDawnSent,
} from '@/lib/end-night-state'
import { getAdminClosedWindowAt } from '@/lib/admin-closed-window-store'
import { tryDeliverActiveAdminForceRun } from '@/lib/imaging/admin-force-run'
import { isEmergencyStopBlocking } from '@/lib/imaging-emergency-stop'
import '@/lib/site-scheduling-customization-als'
import { getSiteSchedulingCustomizationSettings } from '@/lib/site-policies'
import { runWithSchedulingCustomizationAsync } from '@/lib/site-scheduling-customization'
import { tryDeliverEmergencyStop } from '@/lib/imaging/session/estop-delivery'
import { plannedStartIsDue } from '@/lib/imaging/planned-start-due'
import {
  END_NIGHT_DISCORD_AFTER_SESSIONS,
  END_NIGHT_DISCORD_DAWN,
  patchNinaDiscordMessageText,
} from '@/lib/imaging/nina-discord-message'
import endNightTemplate from '@/End Night Session.json'

export const runtime = 'nodejs'

/** Recheck the site forecast before a fresh NINA handoff; submission and reconcile can race a poll. */
async function latestDeliveryWeatherBlockReason(startMs: number, durationSeconds: number): Promise<string | null> {
  const weather = await getTonightWeatherPermittedIntervals()
  return deliveryWeatherBlockReason(weather, startMs, durationSeconds)
}

async function latestProjectNightWeatherBlockReason(
  project: ImagingProject,
  night: ProjectNight
): Promise<string | null> {
  const startMs = Math.max(Date.now(), Date.parse(night.plannedStartIso ?? ''))
  if (!Number.isFinite(startMs)) return 'Project sub-session has no valid planned start.'
  const sky = night.mosaicPanelIndex != null
    ? projectTargetCoordsForPanel(project, night.mosaicPanelIndex)
    : projectTargetCoords(project)
  const durationSeconds = tonightDurationSecondsFromPlans(night.filterPlansTonight, {
    startMs,
    raHours: sky.raHours,
    ditherEnabled: project.ditherEnabled,
    cameraCoolingTempC: project.cameraCoolingTempC,
  })
  return latestDeliveryWeatherBlockReason(startMs, durationSeconds)
}
const END_NIGHT_TEMPLATE = endNightTemplate as Record<string, unknown>

export function OPTIONS() {
  return imagingCorsOptions()
}

function sequenceJsonFor(r: ImagingRequest): string | null {
  if (r.ninaSequenceJson && !usesVariableStarSequenceTemplate(r.sequenceTemplate)) return r.ninaSequenceJson
  if (r.raHours != null && r.decDeg != null && r.filter) {
    const templateKind = imagingSequenceTemplate(r.sequenceTemplate)
    return buildNinaSequenceJson({
      raHoursDecimal: r.raHours,
      decDegDecimal: r.decDeg,
      filterName: r.filter,
      exposureSeconds: r.exposureSeconds,
      exposureCount: r.count,
      pomfretQueueId: r.id,
      templateKind,
      outputMode: r.outputMode,
      ditherEnabled: r.ditherEnabled === true,
      cameraCoolingTempC: r.cameraCoolingTempC,
      targetName: r.target ?? undefined,
      variableStarSessionEndMs: scheduledSessionEndMs(r) ?? undefined,
      variableStarTargetAdu:
        templateKind === 'variable_star'
          ? variableStarTargetAduFromAmplitude(r.variableStarAmplitudeMag)
          : templateKind === 'exoplanet'
            ? exoplanetTargetAduFromDepthPct(r.exoplanetDepthPct)
            : undefined,
      variableStarFrameIntervalMinutes:
        templateKind === 'variable_star'
          ? resolveVariableStarFrameIntervalMinutes(r.variableStarFrameIntervalMinutes)
          : undefined,
      frameIntervalSeconds:
        templateKind === 'exoplanet'
          ? resolveExoplanetFrameIntervalSeconds(r.frameIntervalSeconds)
          : undefined,
    })
  }
  return null
}

/** After the queue row is consumed, deliver sub-sessions by sub-session id (same path for every session index). */
function shouldDeliverProjectSubSessionDirect(
  project: ImagingProject,
  pending: ImagingRequest[],
  nightKey: string,
  fifoPeers: Array<{ id: string; createdAt: string }>
): boolean {
  // Move Session demotion: do not jump ahead of earlier FIFO peers unless already imaging.
  if (projectMustYieldToEarlierFifo(project, fifoPeers, nightKey)) return false
  if (project.onBoard || hasInProgressSessionTonight(project, nightKey)) return true
  return !pending.some((r) => r.id === project.id)
}

/** Collects why a project sub-session was skipped, so the pass-through still reports a reason. */
function noteProjectDeferral(deferReasons: string[] | undefined, reason: string): void {
  if (!deferReasons || deferReasons.includes(reason)) return
  deferReasons.push(reason)
}

/**
 * Try delivering the next schedulable project sub-session for tonight (on-board projects first).
 *
 * `null` means "nothing to deliver for this project right now" — the caller keeps evaluating the
 * normal queue. A project that is merely waiting for its planned start, or whose target is below
 * 30°, must not end the request: the gap belongs to whichever session can use it.
 */
async function tryDeliverProjectSubSessionTonight(
  status: ObservatoryStatus,
  nightKey: string,
  project: ImagingProject,
  activeOnBoard: ImagingProject | undefined,
  allowRedeliverInProgress: boolean,
  nowMs: number,
  deferReasons?: string[]
): Promise<NextResponse | null> {
  const night = getNightForNinaDelivery(project, nightKey, { allowRedeliverInProgress })
  if (!night?.ninaSequenceJson) {
    if (activeOnBoard && activeOnBoard.id === project.id) {
      return deliverNextEligibleInProgressProjectSubSession(
        status,
        activeOnBoard.id,
        nightKey,
        allowRedeliverInProgress,
        deferReasons
      )
    }
    return null
  }
  if (night.status === 'scheduled' && !plannedStartIsDue(night.plannedStartIso, nowMs)) {
    noteProjectDeferral(
      deferReasons,
      `Project sub-session is scheduled for ${night.plannedStartIso ?? 'unknown'}; delivery waits until planned start.`
    )
    // Earlier project is waiting on its clock — let a later project use the gap (altitude/moon cut-in).
    const cutIn = await deliverNextEligibleInProgressProjectSubSession(
      status,
      project.id,
      nightKey,
      allowRedeliverInProgress,
      deferReasons
    )
    if (cutIn) return cutIn
    return null
  }
  if (!isObservatoryReady(status)) {
    return NextResponse.json(
      { error: 'Observatory is closed' },
      { status: 409, headers: imagingCorsHeadersResolved() }
    )
  }
  const altCheck = isAltitudeAllowed(project.raHours, project.decDeg)
  if (!altCheck.ok) {
    noteProjectDeferral(
      deferReasons,
      `Target altitude ${altCheck.altitudeDeg.toFixed(2)}° is below ${altCheck.minAltitudeDeg}° (${project.target}).`
    )
    // FIFO head is still below 30° — shoot a later project that is up now, then come back.
    const cutIn = await deliverNextEligibleInProgressProjectSubSession(
      status,
      project.id,
      nightKey,
      allowRedeliverInProgress,
      deferReasons
    )
    if (cutIn) return cutIn
    return null
  }
  const redeliver = night.status === 'in_progress'
  return deliverProjectSubSessionJson(
    project,
    night,
    redeliver
      ? `NINA project sub-session re-delivered: ${project.target} Session ${night.nightIndex} (${night.id}).`
      : `NINA project sub-session delivered: ${project.target} Session ${night.nightIndex} (${night.id}).`,
    { redeliver, deferReasons }
  )
}

/**
 * Cut-in: FIFO head cannot shoot right now (too low / not due yet), so try later projects
 * in Current Sessions order that are due and above 30°. Yield is intentionally ignored here —
 * that is the altitude/moon gap the earlier project left open.
 */
async function deliverNextEligibleInProgressProjectSubSession(
  status: Awaited<ReturnType<typeof getObservatoryStatus>>,
  skipProjectId: string,
  stripNightKey: string,
  allowRedeliverInProgress: boolean,
  deferReasons?: string[]
): Promise<NextResponse | null> {
  const nowMs = Date.now()
  const projects = (await listProjects())
    .filter((p) => {
      if (p.id === skipProjectId) return false
      if (p.adminApprovalPending === true) return false
      if (
        p.status !== 'in_progress' &&
        p.status !== 'pending' &&
        p.status !== 'scheduled'
      ) {
        return false
      }
      return remainingFramesTotal(p) > 0
    })
    .sort((a, b) => a.createdAt.localeCompare(b.createdAt))
  for (const project of projects) {
    const night = getNightForNinaDelivery(project, stripNightKey, { allowRedeliverInProgress })
    if (!night?.ninaSequenceJson) continue
    if (night.status === 'scheduled' && !plannedStartIsDue(night.plannedStartIso, nowMs)) {
      continue
    }
    const altCheck = isAltitudeAllowed(project.raHours, project.decDeg)
    if (!altCheck.ok) continue
    if (!isObservatoryReady(status)) {
      return NextResponse.json(
        { error: 'Observatory is closed' },
        { status: 409, headers: imagingCorsHeadersResolved() }
      )
    }
    const onBoard = await getActiveOnBoardProject()
    // Switch telescope claim without rewriting the previous project's night lifecycle.
    if (onBoard && onBoard.id !== project.id) {
      await patchProject(onBoard.id, { onBoard: false })
    }
    await markProjectOnBoard(project.id)
    const redeliver = night.status === 'in_progress'
    return deliverProjectSubSessionJson(
      project,
      night,
      redeliver
        ? `NINA project sub-session re-delivered: ${project.target} Session ${night.nightIndex} (${night.id}).`
        : `NINA project sub-session delivered: ${project.target} Session ${night.nightIndex} (${night.id}).`,
      { redeliver, deferReasons }
    )
  }
  return null
}

async function deliverProjectSubSessionJson(
  project: ImagingProject,
  night: ProjectNight,
  auditMessage: string,
  options?: { redeliver?: boolean; deferReasons?: string[] }
): Promise<NextResponse | null> {
  const match = await getProjectByNightSubId(night.id)
  const projectRef = match?.project ?? project
  const nightRef = match?.night ?? night
  const redeliver = options?.redeliver === true
  if (nightRef.status === 'scheduled' && !plannedStartIsDue(nightRef.plannedStartIso, Date.now())) {
    noteProjectDeferral(
      options?.deferReasons,
      `Project sub-session is scheduled for ${nightRef.plannedStartIso ?? 'unknown'}; delivery waits until planned start.`
    )
    return null
  }
  if (nightRef.status !== 'scheduled') {
    if (!(redeliver && nightRef.status === 'in_progress')) {
      return NextResponse.json(
        { error: 'Project sub-session sequence already delivered; not available for re-download.' },
        { status: 409, headers: imagingCorsHeadersResolved() }
      )
    }
  }

  const weatherBlock = await latestProjectNightWeatherBlockReason(projectRef, nightRef)
  if (weatherBlock) {
    noteProjectDeferral(options?.deferReasons, weatherBlock)
    return NextResponse.json({ error: weatherBlock }, { status: 409, headers: imagingCorsHeadersResolved() })
  }

  if (!projectRef.onBoard) {
    await markProjectOnBoard(projectRef.id)
  }
  if (!redeliver) {
    await markNightInProgress(projectRef.id, nightRef.id)

    const startedAtIso = new Date().toISOString()
    await boardUpsertInProgress({
      id: projectRef.id,
      target: projectRef.target,
      createdAt: projectRef.createdAt,
      firstName: projectRef.firstName ?? null,
      lastName: projectRef.lastName ?? null,
      email: projectRef.email ?? null,
      raHours: projectRef.raHours,
      decDeg: projectRef.decDeg,
      filter: nightRef.filterPlansTonight[0]?.filterName ?? projectRef.filterPlansTotal[0]?.filterName ?? null,
      exposureSeconds:
        nightRef.filterPlansTonight[0]?.exposureSeconds ??
        projectRef.filterPlansTotal[0]?.exposureSeconds,
      count: nightRef.filterPlansTonight[0]?.count ?? 0,
      outputMode: projectRef.outputMode,
      filterPlans: projectRef.filterPlansTotal,
      estimatedDurationSeconds: (() => {
        const startMs =
          nightRef.plannedStartIso != null && Number.isFinite(Date.parse(nightRef.plannedStartIso))
            ? Date.parse(nightRef.plannedStartIso)
            : undefined
        const sky =
          nightRef.mosaicPanelIndex != null
            ? projectTargetCoordsForPanel(projectRef, nightRef.mosaicPanelIndex)
            : projectTargetCoords(projectRef)
        return tonightDurationSecondsFromPlans(nightRef.filterPlansTonight, {
          startMs,
          raHours: sky.raHours,
          ditherEnabled: projectRef.ditherEnabled,
          cameraCoolingTempC: projectRef.cameraCoolingTempC,
        })
      })(),
      plannedStartIso: nightRef.plannedStartIso ?? null,
      ditherEnabled: projectRef.ditherEnabled === true,
      ...(projectRef.cameraCoolingTempC === null ||
      (typeof projectRef.cameraCoolingTempC === 'number' && Number.isFinite(projectRef.cameraCoolingTempC))
        ? { cameraCoolingTempC: projectRef.cameraCoolingTempC }
        : {}),
      sessionPasswordHash: projectRef.sessionPasswordHash,
      userId: projectRef.userId,
      projectMode: true,
    })
    await boardMarkDownloaded(projectRef.id)

    void sendSessionStartedEmail({
      queueId: nightRef.id,
      target: projectSubSessionEmailTarget(projectRef.target, nightRef),
      email: projectRef.email,
      firstName: projectRef.firstName,
      startedAtIso,
    }).then((result) => {
      if (!result.sent) {
        return appendAuditLog({
          kind: 'session.progress',
          message: `Start email skipped/failed for ${nightRef.id}: ${result.reason ?? 'unknown reason'}`,
          detail: { queueId: nightRef.id, projectId: projectRef.id, reason: result.reason ?? null },
        })
      }
      return appendAuditLog({
        kind: 'session.progress',
        message: `Start email sent for ${nightRef.id}.`,
        detail: { queueId: nightRef.id, projectId: projectRef.id, email: projectRef.email ?? null },
      })
    })

    publishProgress(nightRef.id, { type: 'status', queueStatus: 'in_progress' })
  } else {
    await boardMarkDownloaded(projectRef.id)
  }

  void appendAuditLog({
    kind: redeliver ? 'nina.redelivered' : 'nina.delivered',
    message: auditMessage,
    detail: {
      projectId: projectRef.id,
      subSessionId: nightRef.id,
      sessionIndex: nightRef.nightIndex,
      redeliver,
    },
  })

  const job = runJobFromProjectNight(projectRef, nightRef)
  if (!job) {
    return NextResponse.json(
      { error: 'Project sub-session sequence parameters are not available' },
      { status: 404, headers: imagingCorsHeadersResolved() }
    )
  }
  return ninaAgentJobResponse(job)
}

function endNightSequenceJson(
  queueId: string,
  trigger: 'after_sessions' | 'dawn',
): string {
  const root = structuredClone(END_NIGHT_TEMPLATE) as Record<string, unknown>
  root['PomfretAstro'] = {
    QueueId: queueId,
    SessionType: 'end_night',
    EndNightTrigger: trigger,
    SessionProgressHint:
      'POST JSON to /api/imaging/session-progress with { "queueId": "<QueueId>", ... }',
  }
  patchNinaDiscordMessageText(
    root,
    trigger === 'dawn' ? END_NIGHT_DISCORD_DAWN : END_NIGHT_DISCORD_AFTER_SESSIONS,
  )
  return JSON.stringify(root, null, 2)
}

/**
 * Fixed URL for observatory computer.
 * Returns the next **scheduled** pending session's NINA sequence JSON in `plannedStartIso` order.
 * Schedule feasibility (weather, full-night altitude coverage, dawn window, etc.) is handled by reconcile /
 * `computeScheduleInsight`; this endpoint enforces observatory readiness (for user sessions only), admin
 * closed windows, current target altitude ≥ 30°, and `now >= plannedStartIso` before handing JSON to NINA.
 * Early starts come only from reconcile moving planned start earlier — not from transient Ready windows.
 * End-night shutdown JSON bypasses observatory readiness; empty nights are offered at nautical dawn only.
 * While agent pulse reports NINA running, polls deliver Emergency STOP only (409 for all other work).
 */
export async function GET(request: NextRequest) {
  return runWithRequestSite(request, async (site) => {
  const schedulingCustomization = await getSiteSchedulingCustomizationSettings(site.id)
  return runWithSchedulingCustomizationAsync(schedulingCustomization, async () => {
  if (!imagingQueueAuthorized(request)) {
    return imagingUnauthorized()
  }

  await touchObservatoryPoll()
  const now = new Date()
  const nowMs = now.getTime()
  const status = await getObservatoryStatus()
  const emergencyDelivered = await tryDeliverEmergencyStop()
  if (emergencyDelivered) return emergencyDelivered
  if (await isEmergencyStopBlocking()) {
    return NextResponse.json(
      { error: 'Emergency STOP active; no imaging sequences are available.' },
      { status: 409, headers: imagingCorsHeadersResolved() }
    )
  }
  // Agent polls while NINA is imaging (ESTOP only). Do not deliver queue/project/end-night JSON.
  if (await isNinaReportedRunningNow(nowMs)) {
    return NextResponse.json(
      { error: 'NINA is running; poll for Emergency STOP only until imaging stops.' },
      { status: 409, headers: imagingCorsHeadersResolved() }
    )
  }

  const forceRunDelivered = await tryDeliverActiveAdminForceRun(status, nowMs)
  if (forceRunDelivered) return forceRunDelivered

  const adminWindowNow = await getAdminClosedWindowAt(nowMs)
  if (adminWindowNow) {
    const msg =
      typeof adminWindowNow.description === 'string' && adminWindowNow.description.trim()
        ? adminWindowNow.description.trim()
        : 'Closed by admin schedule control'
    return NextResponse.json({ error: msg }, { status: 409, headers: imagingCorsHeadersResolved() })
  }
  const allowRedeliverInProgress = true
  const pending = await listPending()
  const fifoPeers = await listFifoPeersForYield()
  const schedulingWindow = getTonightSchedulingWindow(now)
  const strip = getTonightScheduleStrip(now)
  const nauticalDawnMs = schedulingWindow.nauticalDawnUtc.getTime()
  const deadlineMs = nauticalDawnMs
  const nightStartMs = schedulingWindow.nauticalDuskUtc.getTime()
  /** Match project planner + Remote strip (4pm-local day), not UTC calendar day of nautical dusk. */
  const nightKey = strip.nightKey

  const occupyingSingleNight = collectInProgressBoardOccupancy(
    await listBoardEntries(), nightKey, nightStartMs, deadlineMs, nowMs
  ).find((occupied) => occupied.endMs > nowMs)
  if (occupyingSingleNight) {
    return NextResponse.json(
      { error: `Session "${occupyingSingleNight.target}" is still in progress; new NINA delivery waits for completion.` },
      { status: 409, headers: imagingCorsHeadersResolved() }
    )
  }

  const activeOnBoard = await getActiveOnBoardProject()
  if (activeOnBoard) {
    await releaseOnBoardProjectIfNothingDeliverable(activeOnBoard.id, nightKey)
  }
  const activeOnBoardAfterRelease = await getActiveOnBoardProject()
  const projectForSubDeliveryFresh = await getProjectAwaitingSubSessionDelivery(nightKey)

  /** Reasons a project sub-session was passed over; used only if nothing else can be delivered. */
  const projectDeferReasons: string[] = []

  const directProject = projectForSubDeliveryFresh ?? activeOnBoardAfterRelease
  if (directProject && shouldDeliverProjectSubSessionDirect(directProject, pending, nightKey, fifoPeers)) {
    const delivered = await tryDeliverProjectSubSessionTonight(
      status,
      nightKey,
      directProject,
      activeOnBoardAfterRelease,
      allowRedeliverInProgress,
      nowMs,
      projectDeferReasons
    )
    if (delivered) return delivered
  }

  const scheduledTonight = pending
    .filter(
      (r) =>
        r.status === 'scheduled' &&
        r.plannedStartIso != null &&
        Number.isFinite(Date.parse(r.plannedStartIso))
    )
    .sort((a, b) => Date.parse(a.plannedStartIso!) - Date.parse(b.plannedStartIso!))

  let selected: ImagingRequest | null = null
  let blockingError: string | null = null

  /**
   * A session delivered into the gap before a project reservation must finish before it opens —
   * estimates run long, so keep a fixed margin. Scheduling subtracts the same margin, so a session
   * reconcile placed in the gap stays deliverable.
   */
  const holdProject = await getActiveProjectForAltitudeHold(now)
  const nextReservedStartMs = holdProject
    ? nextProjectReservationStartMs(projectAltitudeHoldIntervals(holdProject, now), nowMs)
    : null

  for (const candidate of scheduledTonight) {
    if (!plannedStartIsDue(candidate.plannedStartIso, nowMs)) {
      if (!blockingError) {
        blockingError = `Session "${candidate.target}" is scheduled for ${candidate.plannedStartIso}; delivery waits until planned start.`
      }
      continue
    }
    const onBoardPausedForFifo =
      activeOnBoardAfterRelease != null &&
      projectMustYieldToEarlierFifo(activeOnBoardAfterRelease, fifoPeers, nightKey)
    // Altitude hold only protects a project against sessions behind it in Current Sessions order.
    const onBoardHoldsEarlierThanCandidate =
      !!activeOnBoardAfterRelease &&
      candidate.id !== activeOnBoardAfterRelease.id &&
      activeOnBoardAfterRelease.createdAt.localeCompare(candidate.createdAt) < 0
    if (
      activeOnBoardAfterRelease &&
      onBoardHoldsEarlierThanCandidate &&
      !onBoardPausedForFifo &&
      projectHoldsQueueTonight(activeOnBoardAfterRelease, nightKey)
    ) {
      const projectAlt = isAltitudeAllowed(
        activeOnBoardAfterRelease.raHours,
        activeOnBoardAfterRelease.decDeg
      )
      if (projectAlt.ok) {
        if (!candidate.projectMode) {
          blockingError = `Multi-night project target is above 30° (${activeOnBoardAfterRelease.target}); other sessions run when it is below 30°.`
          continue
        }
        if (candidate.projectMode) {
          blockingError = `Multi-night project "${activeOnBoardAfterRelease.target}" is above 30°; the next project runs when it is below 30°.`
          continue
        }
      }
    }
    const hasRaDec =
      typeof candidate.raHours === 'number' &&
      Number.isFinite(candidate.raHours) &&
      typeof candidate.decDeg === 'number' &&
      Number.isFinite(candidate.decDeg)
    if (hasRaDec) {
      const altitudeCheck = isAltitudeAllowed(candidate.raHours!, candidate.decDeg!)
      if (!altitudeCheck.ok) {
        blockingError = `Target altitude ${altitudeCheck.altitudeDeg.toFixed(2)}° is below ${altitudeCheck.minAltitudeDeg}° (${candidate.target}).`
        continue
      }
    }

    const holdEarlierThanCandidate =
      !!holdProject &&
      candidate.id !== holdProject.id &&
      holdProject.createdAt.localeCompare(candidate.createdAt) < 0
    if (nextReservedStartMs != null && holdEarlierThanCandidate) {
      const estimatedDurationSeconds = estimateDurationSeconds(candidate)
      if (
        !sessionFitsBeforeProjectReservation({
          nowMs,
          estimatedDurationSeconds,
          reservedStartMs: nextReservedStartMs,
        })
      ) {
        const finishMs =
          nowMs + estimatedDurationSeconds * 1000 + PROJECT_HOLD_START_MARGIN_MS
        blockingError = `Session "${candidate.target}" would run until ${new Date(finishMs).toISOString()}, past the ${new Date(nextReservedStartMs).toISOString()} reservation for multi-night project "${holdProject?.target}".`
        continue
      }
    }

    selected = candidate
    break
  }

  if (!selected) {
    const remainingTonight = await hasRemainingTonightImagingWork(
      nightKey,
      nightStartMs,
      deadlineMs,
      activeOnBoardAfterRelease ?? projectForSubDeliveryFresh
    )

    if (projectForSubDeliveryFresh && shouldDeliverProjectSubSessionDirect(projectForSubDeliveryFresh, pending, nightKey, fifoPeers)) {
      const delivered = await tryDeliverProjectSubSessionTonight(
        status,
        nightKey,
        projectForSubDeliveryFresh,
        activeOnBoardAfterRelease,
        allowRedeliverInProgress,
        nowMs,
        projectDeferReasons
      )
      if (delivered) return delivered
    }

    if (scheduledTonight.length > 0 && remainingTonight) {
      if (activeOnBoardAfterRelease) {
        const onBoardNight = getNightForNinaDelivery(activeOnBoardAfterRelease, nightKey, {
          allowRedeliverInProgress,
        })
        if (onBoardNight?.ninaSequenceJson) {
          const delivered = await tryDeliverProjectSubSessionTonight(
            status,
            nightKey,
            activeOnBoardAfterRelease,
            activeOnBoardAfterRelease,
            allowRedeliverInProgress,
            nowMs,
            projectDeferReasons
          )
          if (delivered) return delivered
        }
      }
      return NextResponse.json(
        {
          error:
            blockingError ??
            projectDeferReasons[0] ??
            'No scheduled pending session available for download. Only sessions with status=scheduled and a valid plannedStartIso are delivered, in planned-start order.',
        },
        { status: 409, headers: imagingCorsHeadersResolved() }
      )
    }

    if (remainingTonight) {
      const stuckProject = activeOnBoardAfterRelease ?? projectForSubDeliveryFresh
      if (
        stuckProject &&
        allowRedeliverInProgress &&
        shouldDeliverProjectSubSessionDirect(stuckProject, pending, nightKey, fifoPeers)
      ) {
        const delivered = await tryDeliverProjectSubSessionTonight(
          status,
          nightKey,
          stuckProject,
          activeOnBoardAfterRelease,
          allowRedeliverInProgress,
          nowMs,
          projectDeferReasons
        )
        if (delivered) return delivered
      }
      return NextResponse.json(
        {
          error:
            projectDeferReasons[0] ??
            'Imaging still scheduled for tonight; end night runs after the last session completes.',
        },
        { status: 409, headers: imagingCorsHeadersResolved() }
      )
    }

    const board = await listBoardEntries()
    const hasTonightActivity = board.some((b) => {
      const markers = [b.downloadedAt, b.updatedAt, b.completedAt, b.createdAt].filter(
        (m): m is string => typeof m === 'string' && m.length > 0
      )
      return markers.some((m) => {
        const ms = Date.parse(m)
        return Number.isFinite(ms) && ms >= nightStartMs && ms < deadlineMs
      })
    })
    const endNightDue = await isEndNightDue(nightKey)
    const estopSuppressesActivityFallback = await isEndNightSuppressedAfterEstop(nightKey)
    const afterSessionsEligible =
      endNightDue || (hasTonightActivity && !estopSuppressesActivityFallback)

    if (afterSessionsEligible && !(await wasEndNightAfterSessionsSent(nightKey))) {
      const queueId = `${currentObservatorySiteId()}:end-night-${nightKey}-${Date.now()}`
      await markEndNightAfterSessionsSent(nightKey)
      void logEndNightDelivered({ nightKey, queueId, trigger: 'after_sessions' })
      return ninaAgentJobResponse(endNightJob(queueId, 'after_sessions'))
    }

    if (nowMs >= nauticalDawnMs && !(await wasEndNightDawnSent(nightKey))) {
      const queueId = `${currentObservatorySiteId()}:end-night-${nightKey}-dawn`
      await markEndNightDawnSent(nightKey)
      void logEndNightDelivered({ nightKey, queueId, trigger: 'nautical_dawn' })
      return ninaAgentJobResponse(endNightJob(queueId, 'dawn'))
    }

    return NextResponse.json(
      {
        error:
          blockingError ??
          'No scheduled pending session available for download. Only sessions with status=scheduled and a valid plannedStartIso are delivered, in planned-start order.',
      },
      { status: 409, headers: imagingCorsHeadersResolved() }
    )
  }

  if (!isObservatoryReady(status)) {
    return NextResponse.json(
      { error: 'Observatory is closed' },
      { status: 409, headers: imagingCorsHeadersResolved() }
    )
  }

  const exceptBoardId = selected.projectMode ? selected.id : undefined
  let weatherBlock: string | null
  if (selected.projectMode) {
    const project = await getProjectById(selected.id)
    const night = project ? getDeliverableNight(project, nightKey) : undefined
    weatherBlock = project && night
      ? await latestProjectNightWeatherBlockReason(project, night)
      : 'Project sub-session sequence not available for download.'
  } else {
    weatherBlock = await latestDeliveryWeatherBlockReason(nowMs, estimateDurationSeconds(selected))
  }
  if (weatherBlock) {
    return NextResponse.json({ error: weatherBlock }, { status: 409, headers: imagingCorsHeadersResolved() })
  }
  await failInProgressBoardSessions(exceptBoardId, 'interrupted_before_new_nina_delivery')

  const consumed = await consumeRequestById(selected.id)
  if (!consumed) {
    if (selected.projectMode) {
      const project = await getProjectById(selected.id)
      if (project && shouldDeliverProjectSubSessionDirect(project, pending, nightKey, fifoPeers)) {
        const delivered = await tryDeliverProjectSubSessionTonight(
          status,
          nightKey,
          project,
          activeOnBoardAfterRelease,
          allowRedeliverInProgress,
          nowMs
        )
        if (delivered) return delivered
      }
    }
    return NextResponse.json(
      {
        error:
          'No scheduled pending session available for download (queue may have changed). Only status=scheduled rows are consumed.',
      },
      { status: 409, headers: imagingCorsHeadersResolved() }
    )
  }

  const stillScheduled = (await listPending()).filter(
    (r) =>
      r.status === 'scheduled' &&
      r.plannedStartIso != null &&
      Number.isFinite(Date.parse(r.plannedStartIso))
  )
  if (stillScheduled.length === 0) {
    void logEndNightDue(nightKey, 'last scheduled queue row consumed')
  }

  if (consumed.projectMode) {
    const project = await getProjectById(consumed.id)
    const night = project ? getDeliverableNight(project, nightKey) : undefined
    if (!night?.ninaSequenceJson) {
      return NextResponse.json(
        { error: 'Project sub-session sequence not available for download' },
        { status: 404, headers: imagingCorsHeadersResolved() }
      )
    }
    const delivered = await deliverProjectSubSessionJson(
      project!,
      night,
      `NINA project sub-session delivered: ${project!.target} Session ${night.nightIndex} (${night.id}).`
    )
    if (delivered) return delivered
    /* The queue row was already consumed, so there is nothing else to fall through to. */
    return NextResponse.json(
      {
        error: `Project sub-session is scheduled for ${night.plannedStartIso ?? 'unknown'}; delivery waits until planned start.`,
      },
      { status: 409, headers: imagingCorsHeadersResolved() }
    )
  }

  const job = runJobFromQueueRequest(consumed)
  if (!job) {
    return NextResponse.json(
      { error: 'NINA sequence not available for latest session' },
      { status: 404, headers: imagingCorsHeadersResolved() }
    )
  }

  await boardUpsertInProgress({
    id: consumed.id,
    target: consumed.target,
    createdAt: consumed.createdAt,
    firstName: consumed.firstName ?? null,
    lastName: consumed.lastName ?? null,
    email: consumed.email ?? null,
    raHours: consumed.raHours ?? null,
    decDeg: consumed.decDeg ?? null,
    filter: consumed.filter ?? null,
    exposureSeconds: consumed.exposureSeconds,
    count: consumed.count,
    outputMode: consumed.outputMode,
    filterPlans: consumed.filterPlans,
    estimatedDurationSeconds: consumed.estimatedDurationSeconds,
    ditherEnabled: consumed.ditherEnabled === true,
    ...(typeof consumed.cameraCoolingTempC === 'number' && Number.isFinite(consumed.cameraCoolingTempC)
      ? { cameraCoolingTempC: consumed.cameraCoolingTempC }
      : {}),
    plannedStartIso: consumed.plannedStartIso ?? null,
    sessionPasswordHash: consumed.sessionPasswordHash,
    userId: consumed.userId,
    sequenceTemplate: imagingSequenceTemplate(consumed.sequenceTemplate),
    ...(consumed.sequenceTemplate === 'variable_star' &&
    typeof consumed.variableStarAmplitudeMag === 'number' &&
    Number.isFinite(consumed.variableStarAmplitudeMag)
      ? { variableStarAmplitudeMag: consumed.variableStarAmplitudeMag }
      : {}),
    ...(consumed.sequenceTemplate === 'variable_star' &&
    typeof consumed.variableStarFrameIntervalMinutes === 'number' &&
    Number.isFinite(consumed.variableStarFrameIntervalMinutes)
      ? { variableStarFrameIntervalMinutes: consumed.variableStarFrameIntervalMinutes }
      : {}),
    ...(consumed.sequenceTemplate === 'exoplanet'
      ? {
          ...(typeof consumed.exoplanetPeriodDays === 'number' &&
          Number.isFinite(consumed.exoplanetPeriodDays)
            ? { exoplanetPeriodDays: consumed.exoplanetPeriodDays }
            : {}),
          ...(typeof consumed.exoplanetTransitMidJd === 'number' &&
          Number.isFinite(consumed.exoplanetTransitMidJd)
            ? { exoplanetTransitMidJd: consumed.exoplanetTransitMidJd }
            : {}),
          ...(typeof consumed.exoplanetTransitDurationHours === 'number' &&
          Number.isFinite(consumed.exoplanetTransitDurationHours)
            ? { exoplanetTransitDurationHours: consumed.exoplanetTransitDurationHours }
            : {}),
          ...(consumed.exoplanetDepthPct === null ||
          (typeof consumed.exoplanetDepthPct === 'number' && Number.isFinite(consumed.exoplanetDepthPct))
            ? { exoplanetDepthPct: consumed.exoplanetDepthPct }
            : {}),
          ...(typeof consumed.frameIntervalSeconds === 'number' &&
          Number.isFinite(consumed.frameIntervalSeconds)
            ? { frameIntervalSeconds: consumed.frameIntervalSeconds }
            : {}),
        }
      : {}),
  })

  const startedAtIso = new Date().toISOString()
  void sendSessionStartedEmail({
    queueId: consumed.id,
    target: consumed.target,
    email: consumed.email,
    firstName: consumed.firstName,
    startedAtIso,
  }).then((result) => {
    if (!result.sent) {
      return appendAuditLog({
        kind: 'session.progress',
        message: `Start email skipped/failed for ${consumed.id}: ${result.reason ?? 'unknown reason'}`,
        detail: { queueId: consumed.id, reason: result.reason ?? null },
      })
    }
    return appendAuditLog({
      kind: 'session.progress',
      message: `Start email sent for ${consumed.id}.`,
      detail: { queueId: consumed.id, email: consumed.email ?? null },
    })
  })

  void appendAuditLog({
    kind: 'nina.delivered',
    message: `NINA sequence delivered (scheduled queue, planned-start order) and removed from queue: ${consumed.target} (${consumed.id}).`,
    detail: {
      id: consumed.id,
      target: consumed.target,
      exposureSeconds: consumed.exposureSeconds,
      count: consumed.count,
      projectMode: false,
    },
  })

  return ninaAgentJobResponse(job)
  })
  })
}
