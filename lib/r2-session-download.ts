import { DeleteObjectCommand, GetObjectCommand, HeadObjectCommand, PutObjectCommand, S3Client } from '@aws-sdk/client-s3'
import { getSignedUrl } from '@aws-sdk/s3-request-presigner'

import { postgresReadsEnabled } from '@/lib/db'
import { kvGetJson, kvSetJson } from '@/lib/kv-rest'
import { OBSERVATORY_SITES } from '@/lib/observatory-sites'
import { scopedKvKey } from '@/lib/observatory-site-scope'

const KEY_BASE = 'imaging-r2-object-map'
const PREVIEW_KEY_BASE = 'imaging-r2-preview-map'

/** One shared map per observatory: both sites read-modify-write the same blob otherwise. */
function objectMapKey(): string {
  return scopedKvKey(KEY_BASE)
}

function previewMapKey(): string {
  return scopedKvKey(PREVIEW_KEY_BASE)
}
const DEFAULT_CACHE_MS = 30_000
const DEFAULT_SIGN_TTL_SEC = 300

type MappingPayload = { byQueueId: Record<string, string> }
type CacheEntry = { expiresAt: number; exists: boolean; objectKey: string | null }
type GlobalWithR2Cache = typeof globalThis & { __pomfret_r2_exists_cache__?: Map<string, CacheEntry> }

function cacheMap(): Map<string, CacheEntry> {
  const g = globalThis as GlobalWithR2Cache
  if (!g.__pomfret_r2_exists_cache__) g.__pomfret_r2_exists_cache__ = new Map()
  return g.__pomfret_r2_exists_cache__
}

function r2Enabled(): boolean {
  return Boolean(
    process.env.R2_ENDPOINT &&
      process.env.R2_BUCKET &&
      process.env.R2_ACCESS_KEY_ID &&
      process.env.R2_SECRET_ACCESS_KEY
  )
}

function r2Bucket(): string {
  return (process.env.R2_BUCKET ?? '').trim()
}

function signTtlSec(): number {
  const n = Number(process.env.R2_PRESIGN_TTL_SEC ?? DEFAULT_SIGN_TTL_SEC)
  if (!Number.isFinite(n) || n < 30) return DEFAULT_SIGN_TTL_SEC
  return Math.min(Math.floor(n), 3600)
}

function createR2Client(): S3Client {
  return new S3Client({
    region: process.env.R2_REGION ?? 'auto',
    endpoint: process.env.R2_ENDPOINT,
    forcePathStyle: true,
    credentials: {
      accessKeyId: process.env.R2_ACCESS_KEY_ID ?? '',
      secretAccessKey: process.env.R2_SECRET_ACCESS_KEY ?? '',
    },
  })
}

function fallbackObjectKeyForQueueId(queueId: string): string {
  const suffix = (process.env.R2_SESSION_OBJECT_SUFFIX ?? '').trim()
  return suffix ? `${queueId}${suffix}` : queueId
}

function fileNameFromObjectKey(objectKey: string): string {
  const cleaned = objectKey.trim().replace(/\/+$/, '')
  const slash = cleaned.lastIndexOf('/')
  return slash === -1 ? cleaned : cleaned.slice(slash + 1)
}

const GALLERY_PREFIX = 'gallery-submissions/'

function sessionKeyPrefix(queueId: string): string {
  return `sessions/${queueId}/`
}

/** Matches observatory/nina_agent.py `sanitize_for_key` (R2 run folder name). */
export function sanitizeForR2RunId(queueId: string): string {
  return queueId.replace(/[^a-zA-Z0-9._-]/g, '_')
}

/** Prefix used by nina_agent uploads (`R2_PREFIX`, default `imaging`). */
export function imagingAgentObjectPrefix(): string {
  const raw = (process.env.R2_PREFIX ?? 'imaging').trim().replace(/\/+$/, '')
  return raw || 'imaging'
}

/**
 * Folders an agent may upload into. Each site sets `R2_PREFIX` to its
 * `r2UploadPrefix` (Pomfret `imaging`, Cygnus `imaging_cygnus`). The website
 * env is a single value, so the allowlist is the union of site prefixes.
 */
export function sessionUploadPrefixes(): string[] {
  const prefixes = new Set<string>()
  for (const site of OBSERVATORY_SITES) {
    const prefix = site.r2UploadPrefix.trim().replace(/\/+$/, '')
    if (prefix && !prefix.includes('..') && !prefix.includes('/')) prefixes.add(prefix)
  }
  const fromEnv = imagingAgentObjectPrefix()
  if (fromEnv && !fromEnv.includes('..') && !fromEnv.includes('/')) prefixes.add(fromEnv)
  if (prefixes.size === 0) prefixes.add('imaging')
  return Array.from(prefixes)
}

/** Reject path traversal and keys outside the session namespace. */
export function isAllowedSessionObjectKey(queueId: string, objectKey: string): boolean {
  const key = objectKey.trim()
  if (!key || key.includes('..')) return false
  if (key.startsWith(GALLERY_PREFIX)) return false
  const prefix = sessionKeyPrefix(queueId)
  if (key.startsWith(prefix)) return true
  const runFolder = sanitizeForR2RunId(queueId)
  for (const uploadPrefix of sessionUploadPrefixes()) {
    if (key.startsWith(`${uploadPrefix}/${runFolder}/`)) return true
  }
  // Legacy flat keys: queueId or queueId + suffix only.
  const suffix = (process.env.R2_SESSION_OBJECT_SUFFIX ?? '').trim()
  const legacy = suffix ? `${queueId}${suffix}` : queueId
  return key === legacy || key === queueId
}

export async function upsertR2ObjectKey(queueId: string, objectKey: string): Promise<void> {
  if (!isAllowedSessionObjectKey(queueId, objectKey)) {
    throw new Error('Invalid R2 object key for session')
  }
  invalidateR2MapCache(objectMapKey())
  if (postgresReadsEnabled()) {
    const { mirrorR2ObjectKey } = await import('@/lib/db/mirror')
    await mirrorR2ObjectKey('object', queueId, objectKey)
    return
  }
  const current = ((await kvGetJson<MappingPayload>(objectMapKey())) ?? { byQueueId: {} }) as MappingPayload
  current.byQueueId[queueId] = objectKey
  await kvSetJson(objectMapKey(), current)
  const { mirrorR2ObjectKey } = await import('@/lib/db/mirror')
  await mirrorR2ObjectKey('object', queueId, objectKey)
}

export async function upsertR2PreviewObjectKey(queueId: string, objectKey: string): Promise<void> {
  if (!isAllowedSessionObjectKey(queueId, objectKey)) {
    throw new Error('Invalid R2 preview object key for session')
  }
  invalidateR2MapCache(previewMapKey())
  if (postgresReadsEnabled()) {
    const { mirrorR2ObjectKey } = await import('@/lib/db/mirror')
    await mirrorR2ObjectKey('preview', queueId, objectKey)
    return
  }
  const current = ((await kvGetJson<MappingPayload>(previewMapKey())) ?? { byQueueId: {} }) as MappingPayload
  current.byQueueId[queueId] = objectKey
  await kvSetJson(previewMapKey(), current)
  const { mirrorR2ObjectKey } = await import('@/lib/db/mirror')
  await mirrorR2ObjectKey('preview', queueId, objectKey)
}

async function removeR2ObjectKeyMapping(queueId: string): Promise<void> {
  invalidateR2MapCache(objectMapKey())
  if (postgresReadsEnabled()) {
    const { mirrorR2ObjectKey } = await import('@/lib/db/mirror')
    await mirrorR2ObjectKey('object', queueId, null)
    return
  }
  const current = ((await kvGetJson<MappingPayload>(objectMapKey())) ?? { byQueueId: {} }) as MappingPayload
  delete current.byQueueId[queueId]
  await kvSetJson(objectMapKey(), current)
  const { mirrorR2ObjectKey } = await import('@/lib/db/mirror')
  await mirrorR2ObjectKey('object', queueId, null)
}

async function removeR2PreviewObjectKeyMapping(queueId: string): Promise<void> {
  invalidateR2MapCache(previewMapKey())
  if (postgresReadsEnabled()) {
    const { mirrorR2ObjectKey } = await import('@/lib/db/mirror')
    await mirrorR2ObjectKey('preview', queueId, null)
    return
  }
  const current = ((await kvGetJson<MappingPayload>(previewMapKey())) ?? { byQueueId: {} }) as MappingPayload
  delete current.byQueueId[queueId]
  await kvSetJson(previewMapKey(), current)
  const { mirrorR2ObjectKey } = await import('@/lib/db/mirror')
  await mirrorR2ObjectKey('preview', queueId, null)
}

/**
 * Per-isolate memo of the R2 queue→object maps. Without it every
 * `hasR2ObjectForQueueId` call re-read the whole `r2_object_map` table from Postgres.
 * Entries are dropped on every upsert/remove for that map.
 */
const R2_MAP_READ_CACHE_MS = 30_000
const r2MapReadCache = new Map<string, { at: number; map: Record<string, string> }>()

function invalidateR2MapCache(kvKey: string): void {
  r2MapReadCache.delete(kvKey)
}

async function r2MapMerged(kind: 'object' | 'preview', kvKey: string): Promise<Record<string, string>> {
  const now = Date.now()
  const cached = r2MapReadCache.get(kvKey)
  if (cached && now - cached.at < R2_MAP_READ_CACHE_MS) return { ...cached.map }

  let map: Record<string, string> | null = null
  if (postgresReadsEnabled()) {
    try {
      const { loadR2MapFromPostgres } = await import('@/lib/db/read')
      map = await loadR2MapFromPostgres(kind)
    } catch (error) {
      console.error('[pg-read] r2 map failed; using KV', error)
    }
  }
  if (!map) {
    const current = await kvGetJson<MappingPayload>(kvKey)
    map = current?.byQueueId && typeof current.byQueueId === 'object' ? { ...current.byQueueId } : {}
  }
  r2MapReadCache.set(kvKey, { at: now, map })
  return { ...map }
}

export async function getR2ObjectKey(queueId: string): Promise<string> {
  const map = await r2MapMerged('object', objectMapKey())
  const saved = map[queueId]
  if (typeof saved === 'string' && saved.trim()) return saved.trim()
  return fallbackObjectKeyForQueueId(queueId)
}

export async function getR2PreviewObjectKey(queueId: string): Promise<string | null> {
  const map = await r2MapMerged('preview', previewMapKey())
  const saved = map[queueId]
  if (typeof saved === 'string' && saved.trim()) return saved.trim()
  return null
}

async function objectExists(objectKey: string): Promise<boolean> {
  if (!r2Enabled()) return false
  const cache = cacheMap()
  const now = Date.now()
  const cached = cache.get(objectKey)
  if (cached && cached.expiresAt > now) return cached.exists

  try {
    const client = createR2Client()
    await client.send(new HeadObjectCommand({ Bucket: r2Bucket(), Key: objectKey }))
    cache.set(objectKey, { exists: true, objectKey, expiresAt: now + DEFAULT_CACHE_MS })
    return true
  } catch {
    cache.set(objectKey, { exists: false, objectKey: null, expiresAt: now + DEFAULT_CACHE_MS })
    return false
  }
}

export async function hasR2ObjectForQueueId(queueId: string): Promise<boolean> {
  const objectKey = await getR2ObjectKey(queueId)
  return objectExists(objectKey)
}

export async function hasR2PreviewObjectForQueueId(queueId: string): Promise<boolean> {
  const objectKey = await getR2PreviewObjectKey(queueId)
  if (!objectKey) return false
  return objectExists(objectKey)
}

export async function buildSignedDownloadUrl(queueId: string, overrideObjectKey?: string): Promise<string | null> {
  if (!r2Enabled()) return null

  const mapped = (await getR2ObjectKey(queueId)).trim()
  let objectKey = mapped
  if (overrideObjectKey?.trim()) {
    const candidate = overrideObjectKey.trim()
    if (!isAllowedSessionObjectKey(queueId, candidate)) return null
    if (candidate !== mapped && !candidate.startsWith(sessionKeyPrefix(queueId))) {
      return null
    }
    objectKey = candidate
  }
  if (!objectKey) return null
  if (!(await objectExists(objectKey))) return null

  const client = createR2Client()
  const filename = fileNameFromObjectKey(objectKey) || `${queueId}.bin`
  const command = new GetObjectCommand({
    Bucket: r2Bucket(),
    Key: objectKey,
    ResponseContentDisposition: `attachment; filename="${filename}"`,
    ResponseContentType: 'application/octet-stream',
  })
  return getSignedUrl(client, command, { expiresIn: signTtlSec() })
}

export async function buildSignedPreviewUrl(queueId: string): Promise<string | null> {
  if (!r2Enabled()) return null
  const objectKey = (await getR2PreviewObjectKey(queueId))?.trim()
  if (!objectKey) return null
  if (!(await objectExists(objectKey))) return null

  const client = createR2Client()
  const command = new GetObjectCommand({
    Bucket: r2Bucket(),
    Key: objectKey,
    ResponseContentDisposition: 'inline',
    ResponseContentType: 'image/jpeg',
  })
  return getSignedUrl(client, command, { expiresIn: signTtlSec() })
}

/** One overwrite slot per session — live NINA preview (not final session zip preview). */
export function livePreviewObjectKey(queueId: string): string {
  return `${sessionKeyPrefix(queueId)}live-preview.jpg`
}

async function readObjectBody(
  command: GetObjectCommand
): Promise<{ body: Buffer; contentType: string } | null> {
  if (!r2Enabled()) return null
  try {
    const client = createR2Client()
    const res = await client.send(command)
    const chunks: Buffer[] = []
    if (res.Body && typeof (res.Body as AsyncIterable<Uint8Array>)[Symbol.asyncIterator] === 'function') {
      for await (const chunk of res.Body as AsyncIterable<Uint8Array>) {
        chunks.push(Buffer.from(chunk))
      }
    }
    const body = Buffer.concat(chunks)
    if (body.length === 0) return null
    const contentType = typeof res.ContentType === 'string' && res.ContentType.trim() ? res.ContentType : 'image/jpeg'
    return { body, contentType }
  } catch {
    return null
  }
}

export async function putLivePreviewObject(queueId: string, body: Buffer, contentType: string): Promise<boolean> {
  if (!r2Enabled()) return false
  const key = livePreviewObjectKey(queueId)
  if (!isAllowedSessionObjectKey(queueId, key)) return false
  try {
    const client = createR2Client()
    await client.send(
      new PutObjectCommand({
        Bucket: r2Bucket(),
        Key: key,
        Body: body,
        ContentType: contentType || 'image/jpeg',
        CacheControl: 'no-store',
      })
    )
    cacheMap().delete(key)
    return true
  } catch {
    return false
  }
}

export async function readLivePreviewObject(
  queueId: string
): Promise<{ body: Buffer; contentType: string } | null> {
  if (!r2Enabled()) return null
  const key = livePreviewObjectKey(queueId)
  if (!isAllowedSessionObjectKey(queueId, key)) return null
  return readObjectBody(
    new GetObjectCommand({
      Bucket: r2Bucket(),
      Key: key,
    })
  )
}

export async function deleteLivePreviewObject(queueId: string): Promise<void> {
  if (!r2Enabled()) return
  const key = livePreviewObjectKey(queueId)
  if (!isAllowedSessionObjectKey(queueId, key)) return
  try {
    const client = createR2Client()
    await client.send(new DeleteObjectCommand({ Bucket: r2Bucket(), Key: key }))
  } catch {
    // ignore cleanup failures
  }
  cacheMap().delete(key)
}

/** Delete the session object from R2 and drop queueId → objectKey mapping (e.g. 48h after user download). */
export async function deleteR2ObjectForQueueId(queueId: string): Promise<void> {
  if (!r2Enabled()) return

  const objectKey = (await getR2ObjectKey(queueId)).trim()
  if (!objectKey) {
    await removeR2ObjectKeyMapping(queueId)
    return
  }

  const client = createR2Client()
  try {
    await client.send(new DeleteObjectCommand({ Bucket: r2Bucket(), Key: objectKey }))
  } catch {
    // Object may already be gone; still clear mapping.
  }

  const cache = cacheMap()
  cache.delete(objectKey)

  await removeR2ObjectKeyMapping(queueId)

  const previewObjectKey = (await getR2PreviewObjectKey(queueId))?.trim()
  if (previewObjectKey) {
    try {
      await client.send(new DeleteObjectCommand({ Bucket: r2Bucket(), Key: previewObjectKey }))
    } catch {
      // ignore cleanup failures
    }
    cache.delete(previewObjectKey)
  }
  await removeR2PreviewObjectKeyMapping(queueId)
  await deleteLivePreviewObject(queueId)
}
