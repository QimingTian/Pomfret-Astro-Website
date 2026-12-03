import { parseProjectNightSubId } from '@/lib/imaging-project-ids'
import {
  getProjectById,
  getProjectByNightSubId,
  listProjects,
} from '@/lib/imaging-project-store'
import { reconcilePendingScheduleStatus } from '@/lib/imaging-queue-reconcile'
import {
  getRequestById,
  listAll,
  patchRequestScheduleInsight,
  type ImagingRequest,
} from '@/lib/imaging-queue-store'
import { getTonightScheduleStrip } from '@/lib/schedule-strip'
import {
  appendEmergencyStopHeldSessionIds,
  isEmergencyStopBlocking,
} from '@/lib/imaging/session/emergency-stop'
import {
  acknowledgeFailedSubTonightAutoHold,
  ensureFailedSubTonightAutoHoldAckLoaded,
} from '@/lib/imaging/session/failed-sub-auto-hold-ack'
import {
  releaseProjectNightHold,
  releaseQueueSessionHold,
  setProjectNightOnHold,
  setQueueSessionOnHold,
} from '@/lib/imaging/session-hold'

const QUEUE_HOLDABLE = new Set(['pending', 'scheduled'])
const NIGHT_HOLDABLE = new Set(['planned', 'scheduled'])

export const EMERGENCY_STOP_SUBMIT_HOLD_REASON =
  'On hold while observatory emergency stop is active.'

/**
 * Hold waiting work for ESTOP. Does not reconcile — callers must arm ESTOP first so
 * blocking prevents reconcile from minting new scheduled work into freed slots.
 */
export async function applyEmergencyStopHolds(): Promise<string[]> {
  const heldSessionIds: string[] = []
  const skip = { skipReconcile: true as const }

  for (const row of await listAll()) {
    if (row.projectMode) continue
    if (!QUEUE_HOLDABLE.has(row.status)) continue
    const result = await setQueueSessionOnHold(row.id, skip)
    if ('ok' in result) heldSessionIds.push(row.id)
  }

  for (const project of await listProjects()) {
    for (const night of project.nights) {
      if (!NIGHT_HOLDABLE.has(night.status)) continue
      const result = await setProjectNightOnHold(project.id, night.id, night, skip)
      if ('ok' in result) heldSessionIds.push(night.id)
    }
  }

  return heldSessionIds
}

/**
 * Queue POST while ESTOP is armed/stopped: hold the new single-night session (and any
 * already-minted project nights) and track ids so clear resumes them. Returns whether
 * the submit was diverted onto hold (caller should skip normal scheduling).
 */
export async function holdSubmittedSessionIfEmergencyStopBlocking(
  sessionId: string
): Promise<{ held: boolean; row: ImagingRequest | undefined }> {
  if (!(await isEmergencyStopBlocking())) {
    return { held: false, row: await getRequestById(sessionId) }
  }

  const row = await getRequestById(sessionId)
  if (!row) return { held: false, row: undefined }

  const skip = { skipReconcile: true as const, reason: EMERGENCY_STOP_SUBMIT_HOLD_REASON }
  const trackedIds: string[] = []

  if (row.projectMode) {
    const project = await getProjectById(sessionId)
    if (project) {
      for (const night of project.nights) {
        if (!NIGHT_HOLDABLE.has(night.status)) continue
        const result = await setProjectNightOnHold(project.id, night.id, night, skip)
        if ('ok' in result) trackedIds.push(night.id)
      }
    }
    await patchRequestScheduleInsight(sessionId, {
      status: 'unscheduled',
      plannedStartIso: null,
      reasons: [EMERGENCY_STOP_SUBMIT_HOLD_REASON],
    })
    if (trackedIds.length > 0) {
      await appendEmergencyStopHeldSessionIds(trackedIds)
    }
    return { held: true, row: await getRequestById(sessionId) }
  }

  if (!QUEUE_HOLDABLE.has(row.status)) {
    return { held: row.status === 'on_hold', row }
  }

  const result = await setQueueSessionOnHold(sessionId, skip)
  if (!('ok' in result)) {
    return { held: false, row: await getRequestById(sessionId) }
  }
  await appendEmergencyStopHeldSessionIds([sessionId])
  return { held: true, row: await getRequestById(sessionId) }
}

/** Release ESTOP-tracked holds. Does not reconcile — caller owns a single replan. */
export async function releaseEmergencyStopHolds(heldSessionIds: string[]): Promise<void> {
  const skip = { skipReconcile: true as const }
  for (const sessionId of heldSessionIds) {
    const nightSub = parseProjectNightSubId(sessionId)
    if (nightSub) {
      const match = await getProjectByNightSubId(sessionId)
      if (!match) continue
      if (match.night.status !== 'on_hold') continue
      await releaseProjectNightHold(match.project.id, sessionId, match.night, skip)
      continue
    }
    const row = await getRequestById(sessionId)
    if (!row || row.status !== 'on_hold') continue
    await releaseQueueSessionHold(sessionId, skip)
  }
}

function projectHasFailedSubTonight(
  project: Awaited<ReturnType<typeof listProjects>>[number],
  nightKey: string
): boolean {
  return project.nights.some((n) => n.nightKey === nightKey && n.status === 'failed')
}

/** Release auto-holds from failed_sub_tonight (not tracked in ESTOP heldSessionIds). */
export async function releaseFailedSubTonightAutoHolds(): Promise<string[]> {
  const releasedSessionIds: string[] = []
  const skip = { skipReconcile: true as const }
  const nightKey = getTonightScheduleStrip().nightKey

  for (const project of await listProjects()) {
    if (!projectHasFailedSubTonight(project, nightKey)) continue
    for (const night of project.nights) {
      if (night.nightKey !== nightKey || night.status !== 'on_hold') continue
      const match = await getProjectByNightSubId(night.id)
      if (!match || match.night.status !== 'on_hold') continue
      const result = await releaseProjectNightHold(match.project.id, night.id, match.night, skip)
      if ('ok' in result) releasedSessionIds.push(night.id)
    }
  }

  return releasedSessionIds
}

/**
 * After ESTOP is cleared: ack tonight first (so replan won't remint failed_sub holds),
 * release ESTOP + failed_sub holds, then a single force reconcile.
 */
export async function resumeTonightAfterEmergencyStopClear(
  heldSessionIds: string[] = []
): Promise<{
  releasedFailedSubHolds: string[]
  releasedEstopHolds: string[]
  ackNightKey: string
}> {
  await ensureFailedSubTonightAutoHoldAckLoaded()
  const ackNightKey = await acknowledgeFailedSubTonightAutoHold()
  const estopIds = heldSessionIds.filter((id) => typeof id === 'string' && id.trim())
  if (estopIds.length) {
    await releaseEmergencyStopHolds(estopIds)
  }
  const releasedFailedSubHolds = await releaseFailedSubTonightAutoHolds()
  await reconcilePendingScheduleStatus({ force: true })
  return {
    releasedFailedSubHolds,
    releasedEstopHolds: estopIds,
    ackNightKey,
  }
}
