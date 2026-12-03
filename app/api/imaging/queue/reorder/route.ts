import type { NextRequest } from 'next/server'
import { imagingCorsOptions, withImagingCors } from '@/lib/imaging-queue-auth'
import { formatImagingAdminActor, requireImagingAdmin } from '@/lib/imaging-admin-auth'
import { runWithRequestSite } from '@/lib/imaging/run-with-request-site'
import { reorderSessionPriority } from '@/lib/imaging/queue/reorder-priority'
import { appendAuditLog } from '@/lib/imaging-audit-log'
import { currentObservatorySiteId } from '@/lib/observatory-site-scope'

export const runtime = 'nodejs'

export function OPTIONS() {
  return imagingCorsOptions()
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

    void appendAuditLog({
      kind: 'queue.reorder',
      message: `${formatImagingAdminActor(admin.user)} reordered ${orderedIds.length} session(s) on ${currentObservatorySiteId()}.`,
      detail: { orderedIds, siteId: currentObservatorySiteId(), actorUserId: admin.user.id },
    })

    return withImagingCors({ ok: true as const, orderedIds })
  })
}
