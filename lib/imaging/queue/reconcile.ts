import {
  PROJECT_HOLD_START_MARGIN_MS,
  projectAltitudeHoldIntervals,
} from '@/lib/imaging-project-altitude-hold'
import {
  collectActiveAdminForceRunOccupancies,
  collectActiveAdminForceRunSubSessionOccupancy,
  isAdminForceRunActive,
  subtractAdminForceRunsFromFree,
} from '@/lib/imaging/admin-force-run'
import {
  plannerFreeIntervalsBehindInProgressProject,
  reconcileActiveInProgressProjectTonight,
  reconcileOneProjectTonight,
  subtractProjectTonightPlansFromFree,
} from '@/lib/imaging-project-planner'
import {
  collectFifoPeersForYield,
  collectTonightProjectSubSessionOccupancy,
  dropUndeliveredSubsBeforeNightKey,
  getProjectById,
  hasInProgressSessionTonight,
  listProjects,
  projectHasOpenSessionsForNightKey,
  projectMustYieldToEarlierFifo,
  remainingFramesTotal,
  replaceScheduledSubsForNightKey,
  type ImagingProject,
} from '@/lib/imaging-project-store'
import {
  computeScheduleInsight,
  estimateDurationSeconds,
} from '@/lib/imaging-queue-schedule-insight'
import { applyAdminClosedWindowsToFree, getAdminClosedWindowsInRange } from '@/lib/admin-closed-window-store'
import { subtractOccupiedFromFree } from '@/lib/imaging-queue-free-intervals'
import { listBoardEntries } from '@/lib/imaging-session-board'
import { collectInProgressBoardOccupancy } from '@/lib/imaging/queue/in-progress-board-occupancy'
import { listPending, patchRequestScheduleInsight, type ImagingRequest } from '@/lib/imaging-queue-store'
import { logQueueScheduleInsightChange } from '@/lib/imaging/queue/schedule-audit'
import {
  plannedStartsBothDue,
  plannedStartsEquivalent,
} from '@/lib/imaging/planned-start-stability'
import { getTonightScheduleStrip } from '@/lib/schedule-strip'
import { getTonightSchedulingWindow } from '@/lib/sunrise-window'
import { isEmergencyStopBlocking } from '@/lib/imaging-emergency-stop'
import {
  getTonightWeatherPermittedIntervals,
  type TimeInterval,
  type TonightWeatherIntervalsResult,
} from '@/lib/tonight-weather-gate'
import { kvEnabled, kvGetJson, kvSetJson } from '@/lib/kv-rest'
import { currentObservatorySiteId, scopedKvKey } from '@/lib/observatory-site-scope'
import '@/lib/site-scheduling-customization-als'
import { getSiteSchedulingCustomizationSettings } from '@/lib/site-policies'
import { runWithSchedulingCustomizationAsync } from '@/lib/site-scheduling-customization'

const RECONCILE_DEBOUNCE_BASE = 'imaging-reconcile-last-at'
/** Skip back-to-back full reconciles (SSE agent loop + overlapping serverless). */
const RECONCILE_DEBOUNCE_MS = 15_000

function reconcileDebounceKey(): string {
  return scopedKvKey(RECONCILE_DEBOUNCE_BASE)
}

type GlobalWithReconcile = typeof globalThis & {
  __pomfret_last_reconcile_ms__?: Record<string, number>
}

function reconcileMemory(): Record<string, number> {
  const g = globalThis as GlobalWithReconcile
  if (!g.__pomfret_last_reconcile_ms__) g.__pomfret_last_reconcile_ms__ = {}
  return g.__pomfret_last_reconcile_ms__
}

async function reconcileRecentlyRan(force?: boolean): Promise<boolean> {
  if (force) return false
  const now = Date.now()
  const siteId = currentObservatorySiteId()
  if (kvEnabled()) {
    const remote = await kvGetJson<{ at: string }>(reconcileDebounceKey())
    if (remote?.at) {
      const ms = Date.parse(remote.at)
      if (Number.isFinite(ms) && now - ms < RECONCILE_DEBOUNCE_MS) return true
    }
  } else {
    const last = reconcileMemory()[siteId]
    if (last != null && now - last < RECONCILE_DEBOUNCE_MS) return true
  }
  return false
}

async function markReconcileRan(): Promise<void> {
  const now = Date.now()
  if (kvEnabled()) {
    await kvSetJson(reconcileDebounceKey(), { at: new Date(now).toISOString() })
  }
  reconcileMemory()[currentObservatorySiteId()] = now
}

/**
 * Project IDs whose tonight subs are fully re-planned on this reconcile pass.
 * Their prior scheduled occupancy must be omitted from fifo free so a project cannot
 * dig a hole around its own previous slot (early session + gap + late session).
 */
export function projectIdsReplannedTonight(
  pending: Array<{ id: string; projectMode?: boolean }>,
  projects: ImagingProject[],
  activeProjectId?: string | null
): Set<string> {
  const pendingIds = new Set(pending.map((p) => p.id))
  const ids = new Set(
    pending.filter((row) => row.projectMode === true).map((row) => row.id)
  )
  for (const project of projects) {
    if (pendingIds.has(project.id)) continue
    if (activeProjectId && project.id === activeProjectId) continue
    if (project.status !== 'pending' && project.status !== 'scheduled') continue
    if (project.adminApprovalPending === true) continue
    if (remainingFramesTotal(project) <= 0) continue
    ids.add(project.id)
  }
  return ids
}

export type ReconcileScheduleOptions = {
  /** Admin / explicit schedule mutations bypass the debounce window. */
  force?: boolean
  /** Reuse the exact forecast snapshot that triggered a weather-column reconciliation. */
  weatherIntervals?: TonightWeatherIntervalsResult
}

/**
 * Recompute schedule for all pending queue rows (normal + project) in strict submission order.
 * Admin closed windows and active force-run windows are subtracted from free time like
 * sessions, so later work starts after them instead of overlapping.
 */
export async function reconcilePendingScheduleStatus(options?: ReconcileScheduleOptions): Promise<void> {
  if (await reconcileRecentlyRan(options?.force)) return
  if (await isEmergencyStopBlocking()) return
  const schedulingCustomization = await getSiteSchedulingCustomizationSettings(currentObservatorySiteId())
  await runWithSchedulingCustomizationAsync(schedulingCustomization, async () => {
  const pending = await listPending()
  const weatherIntervals = options?.weatherIntervals ?? await getTonightWeatherPermittedIntervals()
  const now = new Date()
  const window = getTonightSchedulingWindow(now)
  const nowMs = now.getTime()
  const windowStartMs = window.nauticalDuskUtc.getTime()
  const deadlineMs = Math.min(window.nauticalDawnUtc.getTime(), weatherIntervals.schedulingEndMs ?? Infinity)
  const inProgressBoardOccupancy = collectInProgressBoardOccupancy(
    await listBoardEntries(),
    getTonightScheduleStrip(now).nightKey,
    windowStartMs,
    deadlineMs,
    nowMs
  )
  let fullNightFree: Array<{ startMs: number; endMs: number }> = [
    {
      startMs: Math.max(nowMs, windowStartMs),
      endMs: deadlineMs,
    },
  ]
  for (const occupied of inProgressBoardOccupancy) {
    fullNightFree = subtractOccupiedFromFree(fullNightFree, occupied)
  }
  fullNightFree = await applyAdminClosedWindowsToFree(fullNightFree, windowStartMs, deadlineMs)

  const strip = getTonightScheduleStrip(now)
  const nightKey = strip.nightKey
  await dropUndeliveredSubsBeforeNightKey(nightKey)

  const nextById = new Map<
    string,
    { status: 'scheduled' | 'unscheduled'; plannedStartIso: string | null; reasons: string[] }
  >()

  // Do not return when pending is empty: multi-night projects whose queue row was
  // consumed after the first NINA delivery still need reconcileActiveInProgressProjectTonight.

  async function clearTonightScheduledProjectSubs(clearReason: string): Promise<void> {
    const projects = await listProjects()
    await Promise.all(
      projects
        .filter((p) => p.nights.some((n) => n.nightKey === nightKey && n.status === 'scheduled'))
        .map((p) => replaceScheduledSubsForNightKey(p.id, nightKey, [], { clearReason }))
    )
  }

  if (weatherIntervals.status !== 'ok') {
    for (const r of pending) {
      nextById.set(r.id, {
        status: 'unscheduled',
        plannedStartIso: null,
        reasons: [weatherIntervals.reason ?? 'Unable to evaluate tonight weather.'],
      })
    }
    await clearTonightScheduledProjectSubs(
      weatherIntervals.reason ?? 'Unable to evaluate tonight weather.'
    )
  } else if (weatherIntervals.globalHardBlocked === true) {
    for (const r of pending) {
      nextById.set(r.id, {
        status: 'unscheduled',
        plannedStartIso: null,
        reasons: [weatherIntervals.globalHardBlockReason ?? 'Tonight blocked by global weather trigger.'],
      })
    }
    await clearTonightScheduledProjectSubs(
      weatherIntervals.globalHardBlockReason ?? 'Tonight blocked by global weather trigger.'
    )
  } else {
    const permitted = weatherIntervals.permittedIntervals as TimeInterval[]

    const forceRunOccupancy = await collectActiveAdminForceRunOccupancies(
      nightKey,
      windowStartMs,
      deadlineMs,
      nowMs
    )

    const fifoMinusForceRun = subtractAdminForceRunsFromFree(fullNightFree, forceRunOccupancy)

    // Pre-place only when this project is already FIFO head (not yielding). If it must
    // yield to earlier peers, place it in-order inside the FIFO loop below so later
    // sessions cannot jump ahead of it.
    const projectsBeforeActive = await listProjects()
    // After queue consume, pending projects only live in the project store — include them
    // so Move Session can pause an on-board peer behind an earlier unfinished project.
    const fifoPeers = collectFifoPeersForYield(pending, projectsBeforeActive)
    const onBoardPeek = projectsBeforeActive.find((p) => p.status === 'in_progress' && p.onBoard)
    const activePeek = onBoardPeek ?? projectsBeforeActive.find((p) => p.status === 'in_progress')
    const activeMustYield =
      !!activePeek &&
      remainingFramesTotal(activePeek) > 0 &&
      projectMustYieldToEarlierFifo(activePeek, fifoPeers, nightKey)

    let activeProject = activeMustYield
      ? undefined
      : await reconcileActiveInProgressProjectTonight(fifoMinusForceRun, permitted, now, {
          pendingForFifo: fifoPeers,
        })

    let reservedIntervals = activeProject ? projectAltitudeHoldIntervals(activeProject, now) : []
    const adminClosedOccupancy = await getAdminClosedWindowsInRange(windowStartMs, deadlineMs)

    let fifoFree = fullNightFree
    if (activeProject && projectHasOpenSessionsForNightKey(activeProject, nightKey)) {
      fifoFree = plannerFreeIntervalsBehindInProgressProject(activeProject, fullNightFree, nightKey, now)
    }
    fifoFree = subtractAdminForceRunsFromFree(fifoFree, forceRunOccupancy)

    const forceRunSubOccupancy = await collectActiveAdminForceRunSubSessionOccupancy(
      windowStartMs,
      deadlineMs,
      nowMs
    )
    // Projects re-placed in the FIFO loop below (queue projectMode rows and pending/scheduled
    // projects with no queue row) must not keep their old scheduled subs in free time ahead of
    // their own step — otherwise a project plans around its prior slot, leaves a fake weather
    // gap between early/late sub-sessions, and later peers also inherit that hole.
    const projectsAfterActive = await listProjects()
    const pendingProjectIds = projectIdsReplannedTonight(
      pending,
      projectsAfterActive,
      activePeek?.id
    )
    const occupancyForFifoFree = collectTonightProjectSubSessionOccupancy(
      projectsAfterActive,
      nightKey,
      windowStartMs,
      deadlineMs
    ).filter((occ) => !pendingProjectIds.has(occ.projectId))
    for (const occ of occupancyForFifoFree) {
      fifoFree = subtractOccupiedFromFree(fifoFree, { startMs: occ.startMs, endMs: occ.endMs })
    }
    let projectSubSessions = [
      ...occupancyForFifoFree,
      ...forceRunSubOccupancy,
    ]

    type FifoItem =
      | { kind: 'queue'; row: ImagingRequest }
      | { kind: 'active_project'; project: ImagingProject }
      | { kind: 'pending_project'; project: ImagingProject }

    const pendingIds = new Set(pending.map((p) => p.id))
    const fifoItems: FifoItem[] = pending.map((row) => ({ kind: 'queue', row }))
    if (
      activePeek &&
      remainingFramesTotal(activePeek) > 0 &&
      !pendingIds.has(activePeek.id)
    ) {
      fifoItems.push({ kind: 'active_project', project: activePeek })
    }
    // Pending projects whose queue row was consumed (or never re-queued) still need a
    // tonight placement pass; without this, Move Session ahead of an on-board peer is a no-op.
    for (const project of projectsBeforeActive) {
      if (pendingIds.has(project.id)) continue
      if (activePeek?.id === project.id) continue
      if (project.status !== 'pending' && project.status !== 'scheduled') continue
      if (project.adminApprovalPending === true) continue
      if (remainingFramesTotal(project) <= 0) continue
      fifoItems.push({ kind: 'pending_project', project })
    }
    fifoItems.sort((a, b) => {
      const ca = a.kind === 'queue' ? a.row.createdAt : a.project.createdAt
      const cb = b.kind === 'queue' ? b.row.createdAt : b.project.createdAt
      return ca.localeCompare(cb)
    })

    // Full FIFO replan: clear prior slots (except active admin force-runs) so a later
    // scheduled row cannot block an earlier peer on this pass.
    let working: ImagingRequest[] = pending.map((p) => {
      if (
        isAdminForceRunActive(p, nowMs) &&
        p.status === 'scheduled' &&
        p.plannedStartIso != null &&
        Number.isFinite(Date.parse(p.plannedStartIso))
      ) {
        return { ...p }
      }
      return { ...p, status: 'pending' as const, plannedStartIso: null }
    })

    const refreshProjectReservations = async (projectId: string): Promise<void> => {
      const fresh = await getProjectById(projectId)
      if (!fresh) return
      activeProject = fresh
      reservedIntervals = projectHasOpenSessionsForNightKey(fresh, nightKey)
        ? projectAltitudeHoldIntervals(fresh, now)
        : []
      if (projectHasOpenSessionsForNightKey(fresh, nightKey)) {
        fifoFree = plannerFreeIntervalsBehindInProgressProject(fresh, fullNightFree, nightKey, now)
        fifoFree = subtractAdminForceRunsFromFree(fifoFree, forceRunOccupancy)
      }
      projectSubSessions = [
        ...collectTonightProjectSubSessionOccupancy(
          await listProjects(),
          nightKey,
          windowStartMs,
          deadlineMs
        ),
        ...forceRunSubOccupancy,
      ]
      for (const occ of projectSubSessions) {
        fifoFree = subtractOccupiedFromFree(fifoFree, { startMs: occ.startMs, endMs: occ.endMs })
      }
    }

    for (const item of fifoItems) {
      if (item.kind === 'active_project') {
        // Already placed in the pre-FIFO head pass with full-night free. Re-running here
        // against altitude-hold-gapped fifoFree can produce zero plans and clear the
        // scheduled subs that pass just created (e.g. mosaic after first panel completed).
        if (activeProject?.id === item.project.id) {
          await refreshProjectReservations(item.project.id)
          continue
        }
        if (hasInProgressSessionTonight(item.project, nightKey)) {
          await refreshProjectReservations(item.project.id)
          continue
        }
        const { plans } = await reconcileOneProjectTonight(
          item.project,
          fifoFree,
          permitted,
          nightKey,
          now
        )
        fifoFree = subtractProjectTonightPlansFromFree(fifoFree, plans)
        await refreshProjectReservations(item.project.id)
        continue
      }

      if (item.kind === 'pending_project') {
        if (activeProject && item.project.id === activeProject.id) continue
        const project = await getProjectById(item.project.id)
        if (!project || (project.status !== 'pending' && project.status !== 'scheduled')) continue

        const { plans } = await reconcileOneProjectTonight(
          project,
          fifoFree,
          permitted,
          nightKey,
          now
        )
        fifoFree = subtractProjectTonightPlansFromFree(fifoFree, plans)
        projectSubSessions = [
          ...collectTonightProjectSubSessionOccupancy(
            await listProjects(),
            nightKey,
            windowStartMs,
            deadlineMs
          ),
          ...forceRunSubOccupancy,
        ]
        continue
      }

      const r = item.row
      if (r.projectMode) {
        if (activeProject && r.id === activeProject.id) continue
        if (activePeek && r.id === activePeek.id) {
          // Queue row for the same in-progress project: place via active_project item.
          continue
        }
        const project = await getProjectById(r.id)
        if (!project || project.status !== 'pending') continue

        const { plans, insight } = await reconcileOneProjectTonight(
          project,
          fifoFree,
          permitted,
          nightKey,
          now
        )
        nextById.set(r.id, insight)

        fifoFree = subtractProjectTonightPlansFromFree(fifoFree, plans)
        projectSubSessions = [
          ...collectTonightProjectSubSessionOccupancy(
            await listProjects(),
            nightKey,
            windowStartMs,
            deadlineMs
          ),
          ...forceRunSubOccupancy,
        ]
        continue
      }

      if (
        isAdminForceRunActive(r, nowMs) &&
        r.status === 'scheduled' &&
        r.plannedStartIso != null &&
        Number.isFinite(Date.parse(r.plannedStartIso))
      ) {
        nextById.set(r.id, {
          status: 'scheduled',
          plannedStartIso: r.plannedStartIso,
          reasons: ['Admin force-run in progress.'],
        })
        continue
      }

      const slice = working.map((p) => ({ ...p }))
      const publishedStartMs =
        r.status === 'scheduled' &&
        r.plannedStartIso != null &&
        Number.isFinite(Date.parse(r.plannedStartIso))
          ? Date.parse(r.plannedStartIso)
          : undefined
      const insight = computeScheduleInsight(slice, r.id, permitted, {
        schedulingEndMs: deadlineMs,
        reservedIntervals: [...reservedIntervals, ...inProgressBoardOccupancy, ...adminClosedOccupancy],
        reservedStartMarginMs: PROJECT_HOLD_START_MARGIN_MS,
        projectSubSessions,
        preferredStartMsForTarget: publishedStartMs,
      })
      nextById.set(r.id, insight)

      const idx = working.findIndex((w) => w.id === r.id)
      if (idx < 0) continue
      if (insight.status === 'scheduled' && insight.plannedStartIso) {
        working[idx] = {
          ...working[idx]!,
          status: 'scheduled',
          plannedStartIso: insight.plannedStartIso,
        }
        const startMs = Date.parse(insight.plannedStartIso)
        if (Number.isFinite(startMs)) {
          const durationSeconds = estimateDurationSeconds(working[idx]!)
          fifoFree = subtractOccupiedFromFree(fifoFree, {
            startMs,
            endMs: startMs + durationSeconds * 1000,
          })
        }
      } else {
        working[idx] = {
          ...working[idx]!,
          status: 'pending',
          plannedStartIso: null,
        }
      }
    }
  }

  for (const r of pending) {
    const next = nextById.get(r.id)
    if (!next) continue
    const prevQueueStatus = r.status
    const prevPlanned = r.plannedStartIso ?? null
    const nextQueueStatus = next.status === 'scheduled' ? 'scheduled' : 'pending'
    const prevReasons = r.scheduleReasons ?? []
    const reasonsUnchanged =
      prevReasons.length === next.reasons.length &&
      prevReasons.every((line, i) => line === next.reasons[i])
    if (
      prevQueueStatus === nextQueueStatus &&
      plannedStartsEquivalent(prevPlanned, next.plannedStartIso) &&
      reasonsUnchanged
    ) {
      continue
    }
    await patchRequestScheduleInsight(r.id, next)
    /*
     * A row that was already due and is still due has the same plan: its start only tracks the
     * clock while it waits for the next agent poll. The stored value stays accurate (the schedule
     * strip draws from it), but the tick is not a plan change worth auditing.
     */
    if (
      prevQueueStatus === nextQueueStatus &&
      plannedStartsBothDue(prevPlanned, next.plannedStartIso, nowMs)
    ) {
      continue
    }
    await logQueueScheduleInsightChange({
      row: r,
      previousQueueStatus: prevQueueStatus,
      next,
      previousPlannedStartIso: prevPlanned,
    })
  }
  await markReconcileRan()
  })
}
