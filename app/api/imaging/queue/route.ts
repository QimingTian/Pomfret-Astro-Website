import { NextRequest } from 'next/server'
import { appendAuditLog } from '@/lib/imaging-audit-log'
import {
  appendSessionApprovalTerminalLine,
  SESSION_APPROVAL_TERMINAL,
} from '@/lib/imaging/session-approval-progress'
import { memberSessionHistoryRowFromQueue } from '@/lib/member-session-history'
import { recordMemberSessionHistory } from '@/lib/member-session-history-archive'
import { canSubmitImagingForSite, maybeCreateGuestAccessRequest } from '@/lib/member-access'
import { requireUser } from '@/lib/member-auth'
import { runWithRequestSite } from '@/lib/imaging/run-with-request-site'
import {
  imagingCorsOptions,
  imagingQueueReadable,
  imagingUnauthorized,
  withImagingCors,
} from '@/lib/imaging-queue-auth'
import {
  createRequest,
  deleteRequestById,
  getRequestById,
  markQueueRejected,
  listAll,
  listPending,
  patchRequestScheduleInsight,
  setRequestAdminApprovalPending,
  toPublicImagingRequest,
  type CreateImagingInput,
  type ImagingRequest,
} from '@/lib/imaging-queue-store'
import {
  collectTonightProjectSubSessionOccupancy,
  createImagingProject,
  getProjectById,
  listProjects,
  setProjectAdminApprovalPending,
} from '@/lib/imaging-project-store'
import {
  defaultSessionGatePolicy,
  isAllowedOtherObservatoryMember,
  sessionNeedsAdminApproval,
  type SessionGatePolicy,
} from '@/lib/site-access-control'
import { getSiteAccessControlSettings } from '@/lib/site-policies'
import { isPomfretAstroAdmin, membershipForSite } from '@/lib/member-roles'
import { getTonightScheduleStrip } from '@/lib/schedule-strip'
import { planAndScheduleProjectTonight } from '@/lib/imaging-project-planner'
import {
  PROJECT_HOLD_START_MARGIN_MS,
  getScheduleReservedIntervalsForActiveProject,
} from '@/lib/imaging-project-altitude-hold'
import { computeScheduleInsight } from '@/lib/imaging-queue-schedule-insight'
import { imagingSequenceTemplate } from '@/lib/imaging/sequence-template'
import { getObservatoryStatus, isObservatoryReady } from '@/lib/observatory-status-store'
import { getTonightSchedulingWindow } from '@/lib/sunrise-window'
import { getTonightWeatherPermittedIntervals } from '@/lib/tonight-weather-gate'
import { listBoardEntries } from '@/lib/imaging-session-board'
import { applyAdminClosedWindowsToFree, getAdminClosedWindowsInRange } from '@/lib/admin-closed-window-store'
import { subtractOccupiedFromFree } from '@/lib/imaging-queue-free-intervals'
import { collectInProgressBoardOccupancy } from '@/lib/imaging/queue/in-progress-board-occupancy'
import { holdSubmittedSessionIfEmergencyStopBlocking } from '@/lib/imaging-emergency-stop-holds'

export const runtime = 'nodejs'

function queueCreatedAuditDetail(result: ImagingRequest): Record<string, unknown> {
  const vsLike =
    result.sequenceTemplate === 'variable_star' || result.sequenceTemplate === 'exoplanet'
  const base: Record<string, unknown> = {
    id: result.id,
    target: result.target,
    filter: vsLike ? 'G' : result.filter,
    estimatedDurationSeconds: result.estimatedDurationSeconds ?? null,
    outputMode: result.outputMode ?? 'raw_zip',
    ditherEnabled: result.ditherEnabled === true,
    firstName: result.firstName ?? null,
    lastName: result.lastName ?? null,
    email: result.email ?? null,
  }
  if (vsLike) {
    return base
  }
  return {
    ...base,
    exposureSeconds: result.exposureSeconds,
    count: result.count,
  }
}

export function OPTIONS() {
  return imagingCorsOptions()
}

/**
 * GET — NINA / observatory poller: pending requests only (default).
 * ?scope=all — full queue (member or IMAGING_QUEUE_SECRET only).
 */
export async function GET(request: NextRequest) {
  return runWithRequestSite(request, async () => {
  if (!(await imagingQueueReadable(request))) {
    return imagingUnauthorized()
  }

  const scope = request.nextUrl.searchParams.get('scope')
  if (scope === 'all') {
    const requests = (await listAll())
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
      .map((r) => toPublicImagingRequest(r, { redactContact: true }))
    return withImagingCors({ ok: true as const, scope: 'all' as const, requests })
  }

  const requests = (await listPending()).map((r) => toPublicImagingRequest(r, { redactContact: true }))
  return withImagingCors({ ok: true as const, scope: 'pending' as const, requests })
  })
}

export async function POST(request: NextRequest) {
  return runWithRequestSite(request, async (site) => {
  const auth = await requireUser(request)
  if (!auth.ok) {
    return withImagingCors(auth.body, auth.status)
  }

  const imagingAccess = await canSubmitImagingForSite(auth.user, site.id)
  if (!imagingAccess.ok) {
    await maybeCreateGuestAccessRequest(auth.user, site.id)
    return withImagingCors({ ok: false as const, error: imagingAccess.error }, 403)
  }

  let body: unknown
  try {
    body = await request.json()
  } catch {
    return withImagingCors({ ok: false as const, error: 'Invalid JSON' }, 400)
  }

  if (!body || typeof body !== 'object') {
    return withImagingCors({ ok: false as const, error: 'Expected JSON object' }, 400)
  }

  const b = body as Record<string, unknown>
  const parsedFilterPlans = Array.isArray(b.filterPlans)
    ? b.filterPlans
        .map((x) => {
          if (!x || typeof x !== 'object') return null
          const rec = x as Record<string, unknown>
          return {
            filterName: typeof rec.filterName === 'string' ? rec.filterName : '',
            exposureSeconds: rec.exposureSeconds as number | string,
            count: rec.count as number | string,
          }
        })
        .filter((x): x is { filterName: string; exposureSeconds: number | string; count: number | string } => x !== null)
    : undefined
  const firstPlan = parsedFilterPlans && parsedFilterPlans.length > 0 ? parsedFilterPlans[0] : null

  const payload: CreateImagingInput = {
    target: typeof b.target === 'string' ? b.target : b.target == null ? null : String(b.target),
    raHours: b.raHours as CreateImagingInput['raHours'],
    decDeg: b.decDeg as CreateImagingInput['decDeg'],
    filter:
      typeof b.filter === 'string'
        ? b.filter
        : firstPlan
          ? firstPlan.filterName
          : b.filter == null
            ? null
            : String(b.filter),
    exposureSeconds:
      b.exposureSeconds != null
        ? (b.exposureSeconds as CreateImagingInput['exposureSeconds'])
        : firstPlan
          ? firstPlan.exposureSeconds
          : '',
    count:
      b.count != null
        ? (b.count as CreateImagingInput['count'])
        : firstPlan
          ? firstPlan.count
          : '',
    sessionPassword:
      typeof b.sessionPassword === 'string'
        ? b.sessionPassword
        : b.sessionPassword == null
          ? ''
          : String(b.sessionPassword),
    outputMode:
      b.outputMode === 'stacked_master'
        ? 'stacked_master'
        : b.outputMode === 'none'
          ? 'none'
          : 'raw_zip',
    ditherEnabled: imagingSequenceTemplate(b.sessionType) === 'dso' && b.ditherEnabled === true,
    cameraCoolingTempC:
      b.cameraCoolingTempC === null
        ? null
        : b.cameraCoolingTempC === -10 || b.cameraCoolingTempC === 0
          ? b.cameraCoolingTempC
          : -10,
    filterPlans: parsedFilterPlans,
    firstName: auth.user.firstName.trim() || null,
    lastName: auth.user.lastName.trim() || null,
    email: auth.user.email,
    sequenceTemplate: imagingSequenceTemplate(b.sessionType),
    occultationEventIso: typeof b.occultationEventIso === 'string' ? b.occultationEventIso : undefined,
    occultationDurationSeconds:
      typeof b.occultationDurationSeconds === 'number' && Number.isFinite(b.occultationDurationSeconds)
        ? b.occultationDurationSeconds
        : b.occultationDurationSeconds === null
          ? null
          : undefined,
    occultationEventId: typeof b.occultationEventId === 'string' ? b.occultationEventId : undefined,
    occultationStarMagnitude:
      typeof b.occultationStarMagnitude === 'number' && Number.isFinite(b.occultationStarMagnitude)
        ? b.occultationStarMagnitude
        : undefined,
    estimatedDurationSeconds:
      typeof b.estimatedDurationSeconds === 'number' && Number.isFinite(b.estimatedDurationSeconds)
        ? b.estimatedDurationSeconds
        : undefined,
    projectMode: b.projectMode === true || b.mosaicMode === true,
    mosaicMode: b.mosaicMode === true,
    mosaicPanels: Array.isArray(b.mosaicPanels)
      ? (b.mosaicPanels as CreateImagingInput['mosaicPanels'])
      : undefined,
    mosaicFilterPlansByPanel: Array.isArray(b.mosaicFilterPlansByPanel)
      ? (b.mosaicFilterPlansByPanel as CreateImagingInput['mosaicFilterPlansByPanel'])
      : undefined,
    userId: auth.user.id,
    variableStarAmplitudeMag:
      typeof b.variableStarAmplitudeMag === 'number' && Number.isFinite(b.variableStarAmplitudeMag)
        ? b.variableStarAmplitudeMag
        : b.variableStarAmplitudeMag === null
          ? null
          : undefined,
    variableStarFrameIntervalMinutes:
      typeof b.variableStarFrameIntervalMinutes === 'number' &&
      Number.isFinite(b.variableStarFrameIntervalMinutes)
        ? b.variableStarFrameIntervalMinutes
        : b.variableStarFrameIntervalMinutes === null
          ? null
          : undefined,
    exoplanetPeriodDays:
      typeof b.exoplanetPeriodDays === 'number' && Number.isFinite(b.exoplanetPeriodDays)
        ? b.exoplanetPeriodDays
        : undefined,
    exoplanetTransitMidJd:
      typeof b.exoplanetTransitMidJd === 'number' && Number.isFinite(b.exoplanetTransitMidJd)
        ? b.exoplanetTransitMidJd
        : undefined,
    exoplanetTransitDurationHours:
      typeof b.exoplanetTransitDurationHours === 'number' &&
      Number.isFinite(b.exoplanetTransitDurationHours)
        ? b.exoplanetTransitDurationHours
        : undefined,
    exoplanetDepthPct:
      typeof b.exoplanetDepthPct === 'number' && Number.isFinite(b.exoplanetDepthPct)
        ? b.exoplanetDepthPct
        : b.exoplanetDepthPct === null
          ? null
          : undefined,
    frameIntervalSeconds:
      typeof b.frameIntervalSeconds === 'number' && Number.isFinite(b.frameIntervalSeconds)
        ? b.frameIntervalSeconds
        : undefined,
  }

  const whenClosedBehavior =
    b.whenClosedBehavior === 'queue_until_ready' ? 'queue_until_ready' : 'reject'
  const obsStatus = await getObservatoryStatus()
  if (!isObservatoryReady(obsStatus) && whenClosedBehavior !== 'queue_until_ready') {
    void appendAuditLog({
      kind: 'queue.rejected',
      message: 'Imaging submit rejected: observatory not ready (closed or busy).',
      detail: { observatoryStatus: obsStatus },
    })
    return withImagingCors(
      {
        ok: false as const,
        error: 'Observatory is closed. Choose queue-until-ready to submit anyway.',
      },
      409
    )
  }

  const result = await createRequest(payload)

  if ('error' in result) {
    void appendAuditLog({
      kind: 'queue.create_failed',
      message: `Imaging submit failed: ${result.error}`,
      detail: { error: result.error },
    })
    return withImagingCors({ ok: false as const, error: result.error }, 400)
  }

  if (result.projectMode && result.raHours != null && result.decDeg != null) {
    await createImagingProject({
      id: result.id,
      target: result.target,
      raHours: result.raHours,
      decDeg: result.decDeg,
      outputMode: result.outputMode ?? 'raw_zip',
      ditherEnabled: result.ditherEnabled === true,
      ...(result.cameraCoolingTempC === null || typeof result.cameraCoolingTempC === 'number'
        ? { cameraCoolingTempC: result.cameraCoolingTempC }
        : {}),
      filterPlans: result.filterPlans ?? [],
      estimatedDurationSeconds: result.estimatedDurationSeconds ?? 0,
      firstName: result.firstName,
      lastName: result.lastName,
      email: result.email,
      ...(result.sessionPasswordHash ? { sessionPasswordHash: result.sessionPasswordHash } : {}),
      ...(result.userId ? { userId: result.userId } : {}),
      ...(result.mosaicMode
        ? {
            mosaicMode: true,
            mosaicPanels: result.mosaicPanels,
            ...(result.mosaicFilterPlansByPanel
              ? { mosaicFilterPlansByPanel: result.mosaicFilterPlansByPanel }
              : {}),
          }
        : {}),
    })
  }

  const accessSettings = await getSiteAccessControlSettings(site.id)
  const isSiteAffiliated = Boolean(membershipForSite(auth.user.memberships, site.id))
  const isCrossObs =
    !isSiteAffiliated &&
    accessSettings.openToOtherObservatoryMembers &&
    isAllowedOtherObservatoryMember({
      memberships: auth.user.memberships ?? [],
      currentSiteId: site.id,
      scope: accessSettings.otherObservatoryMemberScope,
    })

  let sessionPolicy: SessionGatePolicy
  let approvalKind: 'member_project' | 'guest_session' | 'other_obs_session' = 'member_project'
  if (auth.user.role === 'admin' || isPomfretAstroAdmin(auth.user.systemRole)) {
    sessionPolicy = defaultSessionGatePolicy('direct')
  } else if (isSiteAffiliated) {
    sessionPolicy = {
      mode: 'duration_limit',
      durationLimitHours: accessSettings.memberProjectDurationLimitHours,
    }
    approvalKind = 'member_project'
  } else if (isCrossObs) {
    sessionPolicy = accessSettings.otherMemberSessionPolicy
    approvalKind = 'other_obs_session'
  } else {
    sessionPolicy = accessSettings.guestSessionPolicy
    approvalKind = 'guest_session'
  }

  // Site members: only project-mode over limit (legacy large-project rule).
  // Guest / other-obs: any session matching their gate policy.
  const needsSessionApproval =
    auth.user.role !== 'admin' &&
    (isSiteAffiliated
      ? result.projectMode === true &&
        sessionNeedsAdminApproval(sessionPolicy, result.estimatedDurationSeconds)
      : sessionNeedsAdminApproval(sessionPolicy, result.estimatedDurationSeconds))

  if (needsSessionApproval) {
    await setRequestAdminApprovalPending(result.id, true)
    if (result.projectMode) {
      await setProjectAdminApprovalPending(result.id, true)
    }
    const limitLabel =
      sessionPolicy.mode === 'always_approve'
        ? 'requires administrator approval'
        : `exceeds ${sessionPolicy.durationLimitHours} hours and requires administrator approval`
    void appendAuditLog({
      kind: 'queue.admin_approval_pending',
      message: `Session awaiting admin approval (${approvalKind}): ${result.target} (${result.id}).`,
      detail: {
        id: result.id,
        target: result.target,
        estimatedDurationSeconds: result.estimatedDurationSeconds ?? null,
        userId: result.userId ?? null,
        approvalKind,
        sessionPolicy,
      },
    })
    void appendSessionApprovalTerminalLine(result.id, SESSION_APPROVAL_TERMINAL.pending)
    const pendingRow = await getRequestById(result.id)
    const finalRow = pendingRow ?? result
    if (finalRow.userId) {
      void recordMemberSessionHistory(finalRow.userId, memberSessionHistoryRowFromQueue(finalRow))
    }
    return withImagingCors(
      {
        ok: true as const,
        adminApprovalPending: true as const,
        request: toPublicImagingRequest(finalRow),
        message: `This session ${limitLabel} before it can be scheduled.`,
      },
      201
    )
  }

  const estopHold = await holdSubmittedSessionIfEmergencyStopBlocking(result.id)
  if (estopHold.held) {
    void appendAuditLog({
      kind: 'queue.created',
      message: `Imaging session queued: ${result.target} (${result.id}).`,
      detail: queueCreatedAuditDetail(result),
    })
    void appendAuditLog({
      kind: 'queue.on_hold',
      message: `Session held on submit: ${result.target} (${result.id}) — emergency stop active.`,
      detail: { id: result.id, target: result.target, reason: 'emergency_stop_active' },
    })
    const finalRow = estopHold.row ?? (await getRequestById(result.id)) ?? result
    if (finalRow.userId) {
      void recordMemberSessionHistory(finalRow.userId, memberSessionHistoryRowFromQueue(finalRow))
    }
    return withImagingCors({ ok: true as const, request: toPublicImagingRequest(finalRow) }, 201)
  }

  const [pendingNow, weatherIntervals, board] = await Promise.all([
    listPending(),
    getTonightWeatherPermittedIntervals(),
    listBoardEntries(),
  ])
  const occupancyNow = new Date()
  const occupancyWindow = getTonightSchedulingWindow(occupancyNow)
  const boardOccupancy = collectInProgressBoardOccupancy(
    board,
    getTonightScheduleStrip(occupancyNow).nightKey,
    occupancyWindow.nauticalDuskUtc.getTime(),
    Math.min(occupancyWindow.nauticalDawnUtc.getTime(), weatherIntervals.schedulingEndMs ?? Infinity),
    occupancyNow.getTime()
  )

  let insight:
    | { status: 'scheduled' | 'unscheduled'; plannedStartIso: string | null; reasons: string[] }
    | undefined

  if (weatherIntervals.status === 'ok' && !weatherIntervals.globalHardBlocked && result.projectMode) {
    const project = await getProjectById(result.id)
    if (project) {
      const now = new Date()
      const window = getTonightSchedulingWindow(now)
      const nowMs = now.getTime()
      let freeIntervals = [
        {
          startMs: Math.max(nowMs, window.nauticalDuskUtc.getTime()),
          endMs: Math.min(window.nauticalDawnUtc.getTime(), weatherIntervals.schedulingEndMs ?? Infinity),
        },
      ]
      for (const occupied of boardOccupancy) {
        freeIntervals = subtractOccupiedFromFree(freeIntervals, occupied)
      }
      freeIntervals = await applyAdminClosedWindowsToFree(
        freeIntervals,
        window.nauticalDuskUtc.getTime(),
        Math.min(window.nauticalDawnUtc.getTime(), weatherIntervals.schedulingEndMs ?? Infinity)
      )
      insight = await planAndScheduleProjectTonight(
        project.id,
        freeIntervals,
        weatherIntervals.permittedIntervals,
        now
      )
    }
  }

  if (!insight) {
    const now = new Date()
    const window = getTonightSchedulingWindow(now)
    const reservedIntervals =
      weatherIntervals.status === 'ok'
        ? await getScheduleReservedIntervalsForActiveProject(now)
        : []
    const strip = getTonightScheduleStrip(now)
    const projectSubSessions =
      weatherIntervals.status === 'ok'
        ? collectTonightProjectSubSessionOccupancy(
            await listProjects(),
            strip.nightKey,
            window.nauticalDuskUtc.getTime(),
            window.nauticalDawnUtc.getTime()
          )
        : []
    insight =
      weatherIntervals.status === 'ok' && !weatherIntervals.globalHardBlocked
        ? computeScheduleInsight(pendingNow, result.id, weatherIntervals.permittedIntervals, {
            schedulingEndMs: weatherIntervals.schedulingEndMs,
            reservedIntervals: [
              ...reservedIntervals,
              ...boardOccupancy,
              ...(await getAdminClosedWindowsInRange(
                window.nauticalDuskUtc.getTime(),
                window.nauticalDawnUtc.getTime()
              )),
            ],
            reservedStartMarginMs: PROJECT_HOLD_START_MARGIN_MS,
            projectSubSessions,
          })
        : {
            status: 'unscheduled' as const,
            plannedStartIso: null,
            reasons: [
              weatherIntervals.status === 'ok'
                ? weatherIntervals.globalHardBlockReason ?? 'Tonight blocked by global weather trigger.'
                : weatherIntervals.reason ?? 'Unable to evaluate tonight weather.',
            ],
          }
  }

  const unscheduledByWeather =
    weatherIntervals.status !== 'ok' ||
    weatherIntervals.globalHardBlocked === true ||
    insight.reasons.some((r) => r.toLowerCase().includes('weather'))
  // Moon avoidance is transient (the Moon moves night to night): keep the session
  // pending/unscheduled instead of rejecting it, mirroring the weather posture.
  const unscheduledByMoon = insight.reasons.some((r) => r.toLowerCase().includes('moon'))

  await patchRequestScheduleInsight(result.id, insight)

  if (
    insight.status === 'unscheduled' &&
    !result.projectMode &&
    isObservatoryReady(obsStatus) &&
    whenClosedBehavior !== 'queue_until_ready' &&
    !unscheduledByWeather &&
    !unscheduledByMoon
  ) {
    await markQueueRejected(result.id, insight.reasons)
    const rejectedRow = await getRequestById(result.id)
    if (rejectedRow?.userId) {
      void recordMemberSessionHistory(rejectedRow.userId, memberSessionHistoryRowFromQueue(rejectedRow))
    }
    const reasonLine = insight.reasons.length > 0 ? insight.reasons.join(' ') : 'No schedulable slot tonight.'
    void appendAuditLog({
      kind: 'queue.rejected',
      message: `Imaging submit rejected: not schedulable tonight while observatory is Ready (${result.id}).`,
      detail: {
        id: result.id,
        target: result.target,
        scheduleStatus: insight.status,
        reasons: insight.reasons,
      },
    })
    return withImagingCors(
      {
        ok: false as const,
        error: `This session does not fit tonight's schedule. ${reasonLine}`,
      },
      409
    )
  }

  void appendAuditLog({
    kind: 'queue.created',
    message: `Imaging session queued: ${result.target} (${result.id}).`,
    detail: queueCreatedAuditDetail(result),
  })

  const scheduleMessage =
    insight.status === 'scheduled'
      ? `Scheduling decision for ${result.id}: planned ${insight.plannedStartIso ?? 'unknown'}`
      : `Scheduling decision for ${result.id}: not schedulable tonight`
  void appendAuditLog({
    kind: 'queue.schedule_decision',
    message: scheduleMessage,
    detail: {
      id: result.id,
      target: result.target,
      status: insight.status,
      plannedStartIso: insight.plannedStartIso,
      reasons: insight.reasons,
      weatherPermittedHoursApprox: Math.round(
        weatherIntervals.permittedIntervals.reduce((sum, x) => sum + (x.endMs - x.startMs), 0) / 3600000
      ),
      forecastPrecipitationHourIso: weatherIntervals.precipitationHourStartMs == null
        ? null
        : new Date(weatherIntervals.precipitationHourStartMs).toISOString(),
      nightwideSeverePrecipitationHourIso: weatherIntervals.severePrecipitationHourStartMs == null
        ? null
        : new Date(weatherIntervals.severePrecipitationHourStartMs).toISOString(),
      nightwideSeverePrecipitationProbability: weatherIntervals.severePrecipitationProbability ?? null,
      latestSafeFinishIso: weatherIntervals.schedulingEndMs == null
        ? null
        : new Date(weatherIntervals.schedulingEndMs).toISOString(),
    },
  })

  const persisted = await getRequestById(result.id)
  const finalRow = persisted ?? result
  if (finalRow.userId) {
    void recordMemberSessionHistory(finalRow.userId, memberSessionHistoryRowFromQueue(finalRow))
  }
  return withImagingCors({ ok: true as const, request: toPublicImagingRequest(finalRow) }, 201)
  })
}
