import { NextRequest } from 'next/server'
import { runWithRequestSite } from '@/lib/imaging/run-with-request-site'

import { imagingCorsOptions, imagingQueueAuthorized, withImagingCors } from '@/lib/imaging-queue-auth'
import {
  FRAME_EVALUATION_FAILED_FILE_NAME,
  ZERO_VALID_FRAMES_FILE_NAME,
} from '@/lib/imaging/output-mode'
import { runProjectSubSessionCompletionSideEffects } from '@/lib/imaging/project/complete-sub-session-side-effects'
import {
  getProjectByNightSubId,
  markNightCompleted,
  type ProjectNightFrameShot,
} from '@/lib/imaging/project/store'
import { upsertR2ObjectKey, upsertR2PreviewObjectKey } from '@/lib/r2-session-download'

export const runtime = 'nodejs'

export function OPTIONS() {
  return imagingCorsOptions()
}

type UploadedFileRow = {
  fileName?: unknown
  objectKey?: unknown
  sizeBytes?: unknown
}

function pickBestObjectKey(queueId: string, files: UploadedFileRow[]): string | null {
  const normalized = files
    .map((f) => {
      const fileName = typeof f.fileName === 'string' ? f.fileName : ''
      const objectKey = typeof f.objectKey === 'string' ? f.objectKey : ''
      const sizeBytes =
        typeof f.sizeBytes === 'number'
          ? f.sizeBytes
          : typeof f.sizeBytes === 'string'
            ? Number(f.sizeBytes)
            : 0
      return { fileName, objectKey, sizeBytes: Number.isFinite(sizeBytes) ? sizeBytes : 0 }
    })
    .filter((f) => f.objectKey)

  if (normalized.length === 0) return null

  for (const name of [ZERO_VALID_FRAMES_FILE_NAME, FRAME_EVALUATION_FAILED_FILE_NAME]) {
    const signal = normalized.find(
      (f) => f.fileName === name || f.objectKey.endsWith(`/${name}`)
    )
    if (signal) return signal.objectKey
  }

  const queueLower = queueId.toLowerCase()
  const exactName = normalized.find((f) => f.fileName.toLowerCase() === queueLower)
  if (exactName) return exactName.objectKey

  const stemMatch = normalized.find((f) => {
    const n = f.fileName.toLowerCase()
    const dot = n.lastIndexOf('.')
    const stem = dot === -1 ? n : n.slice(0, dot)
    return stem === queueLower
  })
  if (stemMatch) return stemMatch.objectKey

  const zip = normalized
    .filter((f) => f.fileName.toLowerCase().endsWith('.zip'))
    .sort((a, b) => b.sizeBytes - a.sizeBytes)[0]
  if (zip) return zip.objectKey

  return normalized.sort((a, b) => b.sizeBytes - a.sizeBytes)[0].objectKey
}

function parseAcceptedFramesByFilter(value: unknown): ProjectNightFrameShot[] | null {
  if (!Array.isArray(value)) return null
  const rows: ProjectNightFrameShot[] = []
  for (const item of value) {
    if (!item || typeof item !== 'object') continue
    const rec = item as Record<string, unknown>
    const filterName = typeof rec.filterName === 'string' ? rec.filterName.trim() : ''
    if (!filterName) continue
    const countRaw = rec.count
    const count =
      typeof countRaw === 'number' && Number.isFinite(countRaw)
        ? Math.max(0, Math.round(countRaw))
        : typeof countRaw === 'string'
          ? Math.max(0, Math.round(Number(countRaw)) || 0)
          : 0
    rows.push({ filterName, count })
  }
  return rows
}

async function accountAcceptedRawProjectSubSession(
  queueId: string,
  acceptedFramesByFilter: ProjectNightFrameShot[]
): Promise<void> {
  const match = await getProjectByNightSubId(queueId)
  if (!match || match.project.outputMode !== 'accepted_raw') return
  if (match.night.framesAccountedAt) return
  const result = await markNightCompleted(match.project.id, queueId, {
    framesShotByFilter: acceptedFramesByFilter,
  })
  if (!result || result.frameAccountingDeferred) return
  const night = result.project.nights.find((n) => n.id === queueId) ?? match.night
  await runProjectSubSessionCompletionSideEffects(result.project, night, result.projectCompleted, {
    auditMessage: `Project sub-session ${queueId} frames accounted (Accepted Raw grading).`,
  })
}

export async function POST(request: NextRequest) {
  return runWithRequestSite(request, async () => {
  // Reuse existing bearer auth policy.
  if (!imagingQueueAuthorized(request)) {
    return withImagingCors({ ok: false as const, error: 'Unauthorized' }, 401)
  }

  let body: unknown
  try {
    body = await request.json()
  } catch {
    return withImagingCors({ ok: false as const, error: 'Invalid JSON body' }, 400)
  }

  const queueId =
    typeof (body as Record<string, unknown>).queueId === 'string'
      ? ((body as Record<string, unknown>).queueId as string).trim()
      : ''
  const files = Array.isArray((body as Record<string, unknown>).files)
    ? ((body as Record<string, unknown>).files as UploadedFileRow[])
    : []
  const previewObjectKey =
    typeof (body as Record<string, unknown>).previewObjectKey === 'string'
      ? ((body as Record<string, unknown>).previewObjectKey as string).trim()
      : ''

  if (!queueId) {
    return withImagingCors({ ok: false as const, error: 'queueId is required' }, 400)
  }
  if (files.length === 0) {
    return withImagingCors({ ok: false as const, error: 'files is required' }, 400)
  }

  const chosen = pickBestObjectKey(queueId, files)
  if (!chosen) {
    return withImagingCors({ ok: false as const, error: 'No valid objectKey found in files' }, 400)
  }

  const acceptedFramesByFilter = parseAcceptedFramesByFilter(
    (body as Record<string, unknown>).acceptedFramesByFilter
  )

  try {
    await upsertR2ObjectKey(queueId, chosen)
    if (previewObjectKey) {
      await upsertR2PreviewObjectKey(queueId, previewObjectKey)
    }
  } catch {
    return withImagingCors({ ok: false as const, error: 'Invalid object key for session' }, 400)
  }

  if (acceptedFramesByFilter != null) {
    await accountAcceptedRawProjectSubSession(queueId, acceptedFramesByFilter)
  }

  return withImagingCors({
    ok: true as const,
    queueId,
    objectKey: chosen,
    ...(previewObjectKey ? { previewObjectKey } : {}),
  })
  })
}

export const dynamic = 'force-dynamic'
