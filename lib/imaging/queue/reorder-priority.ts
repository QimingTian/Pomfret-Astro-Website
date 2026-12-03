import { applyQueueCreatedAtOrder, listAll } from '@/lib/imaging-queue-store'
import {
  effectiveProjectStatus,
  getProjectById,
  listProjects,
  patchProject,
} from '@/lib/imaging-project-store'
import { boardApplyCreatedAtOrder, listBoardEntries } from '@/lib/imaging-session-board'
import { emitSiteSessionsChanged } from '@/lib/imaging/site-events'
import { reconcilePendingScheduleStatus } from '@/lib/imaging-queue-reconcile'

function normalizeReorderStatus(status: string): string {
  return status === 'claimed' ? 'in_progress' : status
}

function isFrozenReorderStatus(status: string): boolean {
  const s = normalizeReorderStatus(status)
  return s === 'completed' || s === 'failed'
}

function blocksDropBeforeStatus(anchorStatus: string, dragStatus: string): boolean {
  const anchor = normalizeReorderStatus(anchorStatus)
  const drag = normalizeReorderStatus(dragStatus)
  if (anchor === 'completed' || anchor === 'failed') return true
  if (anchor === 'in_progress' && drag !== 'in_progress') return true
  return false
}

function insertIdAtOrder(idsWithoutDrag: string[], dragId: string, dropIndex: number): string[] {
  const next = [...idsWithoutDrag]
  const clamped = Math.max(0, Math.min(dropIndex, next.length))
  next.splice(clamped, 0, dragId)
  return next
}

function sameIdOrder(a: string[], b: string[]): boolean {
  return a.length === b.length && a.every((id, i) => id === b[i])
}

/**
 * Reject Move Session orders that jump a waiting session ahead of completed /
 * failed / in-progress rows, or that rearrange frozen completed/failed rows.
 * UI only performs a single-item drag; validate against that model.
 */
export function validateReorderAgainstStatuses(
  previousOrder: string[],
  nextOrder: string[],
  statusById: Map<string, string>
): { ok: true } | { error: string } {
  if (previousOrder.length !== nextOrder.length) {
    return { error: 'Session list changed; refresh and try again.' }
  }
  const prevSet = new Set(previousOrder)
  if (prevSet.size !== previousOrder.length) return { error: 'Duplicate session ids' }
  for (const id of nextOrder) {
    if (!prevSet.has(id)) return { error: `Unknown session id: ${id}` }
  }
  if (new Set(nextOrder).size !== nextOrder.length) return { error: 'Duplicate session ids' }
  if (sameIdOrder(previousOrder, nextOrder)) return { ok: true }

  let dragId: string | null = null
  for (const id of previousOrder) {
    const without = previousOrder.filter((rowId) => rowId !== id)
    const dropIndex = nextOrder.indexOf(id)
    if (dropIndex < 0) continue
    if (sameIdOrder(insertIdAtOrder(without, id, dropIndex), nextOrder)) {
      dragId = id
      break
    }
  }
  if (!dragId) return { error: 'Invalid session reorder.' }

  const dragStatus = statusById.get(dragId) ?? 'pending'
  if (isFrozenReorderStatus(dragStatus)) {
    return { error: 'Completed and failed sessions cannot be moved.' }
  }

  const without = previousOrder.filter((rowId) => rowId !== dragId)
  const dropIndex = nextOrder.indexOf(dragId)
  let minDrop = 0
  for (let j = 0; j < without.length; j += 1) {
    const anchorStatus = statusById.get(without[j]!) ?? 'pending'
    if (blocksDropBeforeStatus(anchorStatus, dragStatus)) minDrop = j + 1
  }
  if (dropIndex < minDrop) {
    return {
      error: 'Cannot move a session ahead of completed, failed, or in-progress sessions.',
    }
  }

  return { ok: true }
}

/**
 * Reassign strictly ascending `createdAt` values so `orderedIds` (top → bottom)
 * match FIFO priority. Existing timestamps are reused (sorted ascending).
 */
export function reassignedCreatedAts(
  orderedIds: string[],
  currentById: Map<string, string>
): Array<{ id: string; createdAt: string }> | { error: string } {
  if (orderedIds.length === 0) return { error: 'orderedIds is required' }
  const unique = new Set(orderedIds)
  if (unique.size !== orderedIds.length) return { error: 'Duplicate session ids' }

  const stamps: string[] = []
  for (const id of orderedIds) {
    const createdAt = currentById.get(id)
    if (!createdAt) return { error: `Unknown session id: ${id}` }
    stamps.push(createdAt)
  }
  stamps.sort((a, b) => a.localeCompare(b))

  // Ensure strict ascending order even if originals collided.
  const assigned: string[] = []
  let prevMs = Number.NEGATIVE_INFINITY
  for (let i = 0; i < stamps.length; i += 1) {
    let ms = Date.parse(stamps[i]!)
    if (!Number.isFinite(ms)) ms = Date.now() + i
    if (ms <= prevMs) ms = prevMs + 1
    prevMs = ms
    assigned.push(new Date(ms).toISOString())
  }

  return orderedIds.map((id, i) => ({ id, createdAt: assigned[i]! }))
}

/**
 * Persist a new Current Sessions order for this site. Updates queue, project, and
 * board `createdAt` so display + FIFO scheduling stay aligned, then reconciles.
 */
export async function reorderSessionPriority(orderedIds: string[]): Promise<{ ok: true } | { error: string }> {
  const [queue, projects, board] = await Promise.all([listAll(), listProjects(), listBoardEntries()])
  const currentById = new Map<string, string>()
  const statusById = new Map<string, string>()
  for (const row of queue) {
    currentById.set(row.id, row.createdAt)
    statusById.set(row.id, row.status)
  }
  for (const project of projects) {
    if (!currentById.has(project.id)) currentById.set(project.id, project.createdAt)
    statusById.set(project.id, effectiveProjectStatus(project))
  }
  for (const entry of board) {
    if (!currentById.has(entry.id)) currentById.set(entry.id, entry.createdAt)
    if (!statusById.has(entry.id)) statusById.set(entry.id, entry.status)
  }

  const previousOrder = Array.from(currentById.entries())
    .sort((a, b) => a[1].localeCompare(b[1]))
    .map(([id]) => id)
  const previousVisible = previousOrder.filter((id) => orderedIds.includes(id))
  const statusCheck = validateReorderAgainstStatuses(previousVisible, orderedIds, statusById)
  if ('error' in statusCheck) return statusCheck

  const assigned = reassignedCreatedAts(orderedIds, currentById)
  if ('error' in assigned) return assigned

  // Same order as current FIFO → do not rewrite, emit, or reconcile.
  const unchanged = assigned.every((row) => currentById.get(row.id) === row.createdAt)
  if (unchanged) return { ok: true }

  const queueIds = new Set(queue.map((r) => r.id))
  const projectIds = new Set(projects.map((p) => p.id))
  const boardIds = new Set(board.map((e) => e.id))

  const queueOrder = assigned.filter((row) => queueIds.has(row.id))
  const boardOrder = assigned.filter((row) => boardIds.has(row.id))
  const projectOrder = assigned.filter((row) => projectIds.has(row.id))

  if (queueOrder.length > 0) await applyQueueCreatedAtOrder(queueOrder)
  if (boardOrder.length > 0) await boardApplyCreatedAtOrder(boardOrder)
  for (const row of projectOrder) {
    const project = await getProjectById(row.id)
    if (!project || project.createdAt === row.createdAt) continue
    await patchProject(row.id, { createdAt: row.createdAt, updatedAt: project.updatedAt })
  }

  emitSiteSessionsChanged('queue-reorder')
  await reconcilePendingScheduleStatus({ force: true })
  return { ok: true }
}
