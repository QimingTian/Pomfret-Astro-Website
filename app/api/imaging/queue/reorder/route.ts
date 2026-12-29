import type { NextRequest } from 'next/server'
import { imagingCorsOptions, withImagingCors } from '@/lib/imaging-queue-auth'
import { formatImagingAdminActor, requireImagingAdmin } from '@/lib/imaging-admin-auth'
import { runWithRequestSite } from '@/lib/imaging/run-with-request-site'
import { reorderSessionPriority } from '@/lib/imaging/queue/reorder-priority'
import { appendAuditLog } from '@/lib/imaging-audit-log'
import { currentObservatorySiteId } from '@/lib/observatory-site-scope'
import { listAll } from '@/lib/imaging-queue-store'
import { listProjects } from '@/lib/imaging-project-store'
import { listBoardEntries } from '@/lib/imaging-session-board'

export const runtime = 'nodejs'

export function OPTIONS() {
  return imagingCorsOptions()
}

async function sessionOrderLabels(ids: string[]): Promise<Array<{ id: string; name: string }>> {
  const [queue, projects, board] = await Promise.all([listAll(), listProjects(), listBoardEntries()])
  const names = new Map<string, string>()
  for (const row of queue) names.set(row.id, row.target)
  for (const project of projects) names.set(project.id, project.target)
  for (const entry of board) {
    if (!names.has(entry.id)) names.set(entry.id, entry.target)
  }
  return ids.map((id) => ({ id, name: names.get(id) ?? id }))
}

/**
 * Admin-only: rewrite Current Sessions FIFO order (createdAt) for this site.
 * Body: { orderedIds: string[] } top → bottom = highest → lowest priority.
 */
export async function POST(request: NextRequest) {
  return runWithRequestSite(request, async () => {
    const admin = await requireImagingAdmin(request)
    if (!admin.ok) {
      return withImagingCors({ ok: false as const, error: admin.error }, admin.status)
    }

    let body: unknown
    try {
      body = await request.json()
    } catch {
      return withImagingCors({ ok: false as const, error: 'Invalid JSON' }, 400)
    }
    const orderedIdsRaw = (body as { orderedIds?: unknown } | null)?.orderedIds
    if (!Array.isArray(orderedIdsRaw) || orderedIdsRaw.length === 0) {
      return withImagingCors({ ok: false as const, error: 'orderedIds must be a non-empty array' }, 400)
    }
    const orderedIds = orderedIdsRaw.map((id) => (typeof id === 'string' ? id.trim() : '')).filter(Boolean)
    if (orderedIds.length !== orderedIdsRaw.length) {
      return withImagingCors({ ok: false as const, error: 'orderedIds must be strings' }, 400)
    }

    const result = await reorderSessionPriority(orderedIds)
    if ('error' in result) {
      return withImagingCors({ ok: false as const, error: result.error }, 400)
    }

    if (result.changed) {
      const [previousOrder, nextOrder] = await Promise.all([
        sessionOrderLabels(result.previousOrder),
        sessionOrderLabels(orderedIds),
      ])
      const actor = formatImagingAdminActor(admin.user)
      void appendAuditLog({
        kind: 'queue.reorder',
        message: `${actor} changed the session order.`,
        detail: {
          previousOrder,
          nextOrder,
          orderedIds,
          siteId: currentObservatorySiteId(),
          actor,
          actorUserId: admin.user.id,
        },
      })
    }

    return withImagingCors({ ok: true as const, orderedIds })
  })
}
