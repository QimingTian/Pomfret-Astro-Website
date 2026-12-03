import { applyQueueCreatedAtOrder, listAll } from '@/lib/imaging-queue-store'
import { getProjectById, listProjects, patchProject } from '@/lib/imaging-project-store'
import { boardApplyCreatedAtOrder, listBoardEntries } from '@/lib/imaging-session-board'
import { emitSiteSessionsChanged } from '@/lib/imaging/site-events'
import { reconcilePendingScheduleStatus } from '@/lib/imaging-queue-reconcile'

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
  for (const row of queue) currentById.set(row.id, row.createdAt)
  for (const project of projects) {
    if (!currentById.has(project.id)) currentById.set(project.id, project.createdAt)
  }
  for (const entry of board) {
    if (!currentById.has(entry.id)) currentById.set(entry.id, entry.createdAt)
  }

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
