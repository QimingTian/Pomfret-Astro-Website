import { NextRequest } from 'next/server'
import { requireImagingAdmin } from '@/lib/imaging-admin-auth'
import { imagingCorsOptions, withImagingCors } from '@/lib/imaging-queue-auth'
import { listAuditLog } from '@/lib/imaging-audit-log'
import { runWithRequestSite } from '@/lib/imaging/run-with-request-site'

export const runtime = 'nodejs'

export function OPTIONS() {
  return imagingCorsOptions()
}

export async function GET(request: NextRequest) {
  return runWithRequestSite(request, async () => {
  const admin = await requireImagingAdmin(request)
  if (!admin.ok) {
    return withImagingCors({ ok: false as const, error: admin.error }, admin.status)
  }

  const raw = request.nextUrl.searchParams.get('limit')
  const limit = raw != null ? Number(raw) : 250
  const safe = Number.isFinite(limit) ? Math.min(400, Math.max(1, Math.floor(limit))) : 250

  const entries = await listAuditLog(safe)
  const { auditRowNeedsSessionName, applyAuditSessionNames } = await import('@/lib/audit-log-names')
  const needsReorderNames = entries.some(
    (entry) =>
      entry.kind === 'queue.reorder' &&
      Array.isArray(entry.detail?.orderedIds) &&
      !Array.isArray(entry.detail?.nextOrder)
  )
  const needsSessionNames = entries.some((entry) => auditRowNeedsSessionName(entry))
  if (!needsReorderNames && !needsSessionNames) return withImagingCors({ ok: true as const, entries })

  const { listAll } = await import('@/lib/imaging-queue-store')
  const { listProjects, projectSessionDisplayLabel } = await import('@/lib/imaging-project-store')
  const { listBoardEntries } = await import('@/lib/imaging-session-board')
  const [queue, projects, board] = await Promise.all([listAll(), listProjects(), listBoardEntries()])
  const names = new Map<string, string>()
  for (const row of queue) names.set(row.id, row.target)
  for (const project of projects) {
    names.set(project.id, project.target)
    for (const night of project.nights) {
      names.set(night.id, `${project.target} ${projectSessionDisplayLabel(night)}`)
    }
  }
  for (const entry of board) {
    if (!names.has(entry.id)) names.set(entry.id, entry.target)
  }
  const withSessionNames = applyAuditSessionNames(entries, names)
  const labeled = withSessionNames.map((entry) => {
    if (entry.kind !== 'queue.reorder' || !entry.detail || Array.isArray(entry.detail.nextOrder)) return entry
    const ids = Array.isArray(entry.detail.orderedIds)
      ? entry.detail.orderedIds.filter((id): id is string => typeof id === 'string')
      : []
    if (ids.length === 0) return entry
    return {
      ...entry,
      detail: {
        ...entry.detail,
        nextOrder: ids.map((id) => ({ id, name: names.get(id) ?? id })),
      },
    }
  })
  return withImagingCors({ ok: true as const, entries: labeled })
  })
}
