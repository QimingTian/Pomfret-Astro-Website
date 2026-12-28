import type { NextRequest } from 'next/server'
import { getCurrentUser } from '@/lib/member-auth'
import { canAdministerImagingSite } from '@/lib/imaging/core/admin-auth'
import { normalizeMemberEmail } from '@/lib/member-store'
import { getProjectById, getProjectByNightSubId } from '@/lib/imaging-project-store'
import { getBoardEntry } from '@/lib/imaging-session-board'
import { getRequestById, type ImagingRequest } from '@/lib/imaging-queue-store'
import { DEFAULT_OBSERVATORY_SITE_ID } from '@/lib/observatory-sites'

export type ImagingSessionRefs = {
  req: ImagingRequest | null
  board: Awaited<ReturnType<typeof getBoardEntry>>
  project: Awaited<ReturnType<typeof getProjectById>>
  nightMatch: Awaited<ReturnType<typeof getProjectByNightSubId>>
  userId: string | null | undefined
}

export async function resolveImagingSessionRefs(sessionId: string): Promise<ImagingSessionRefs | null> {
  const req = await getRequestById(sessionId)
  const board = await getBoardEntry(sessionId)
  const project = await getProjectById(sessionId)
  const nightMatch = await getProjectByNightSubId(sessionId)
  if (!req && !board && !project && !nightMatch) return null

  const userId =
    req?.userId ??
    board?.userId ??
    project?.userId ??
    nightMatch?.project.userId ??
    undefined

  return { req: req ?? null, board, project, nightMatch, userId }
}

/** Queue row, board row, project root, or project sub-session night id. */
export async function resolveImagingSessionContext(sessionId: string): Promise<{
  queueStatus: string
  req: ImagingRequest | null
} | null> {
  const refs = await resolveImagingSessionRefs(sessionId)
  if (!refs) return null
  return {
    req: refs.req,
    queueStatus:
      refs.req?.status ??
      refs.board?.status ??
      refs.nightMatch?.night.status ??
      refs.nightMatch?.project.status ??
      refs.project?.status ??
      'pending',
  }
}

export async function authorizeImagingSession(
  request: NextRequest,
  sessionId: string
): Promise<{ ok: true } | { ok: false; status: number; error: string }> {
  const refs = await resolveImagingSessionRefs(sessionId)
  if (!refs) {
    return { ok: false, status: 404, error: 'Session not found' }
  }

  const user = await getCurrentUser(request)
  const sessionSiteId =
    refs.req?.siteId ??
    (refs.board as { siteId?: string } | null)?.siteId ??
    (refs.project as { siteId?: string } | null)?.siteId ??
    DEFAULT_OBSERVATORY_SITE_ID
  if (user && canAdministerImagingSite(user, sessionSiteId)) {
    return { ok: true }
  }
  if (user && refs.userId && refs.userId === user.id) {
    return { ok: true }
  }
  if (user && !refs.userId) {
    const sessionEmail =
      refs.req?.email ??
      refs.board?.email ??
      refs.project?.email ??
      refs.nightMatch?.project.email ??
      null
    if (sessionEmail && normalizeMemberEmail(sessionEmail) === user.email) {
      return { ok: true }
    }
  }

  return { ok: false, status: 401, error: 'Authentication required.' }
}
