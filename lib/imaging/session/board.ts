import {
  estimateSessionDurationMs,
  fallbackScheduleBarPlacement,
  hasAnyFrozenScheduleBar,
  snapScheduleBarEndMs,
  type ScheduleBarPlacement,
} from '@/lib/imaging-schedule-bar'
import { getTonightScheduleStrip } from '@/lib/schedule-strip'
import { postgresReadsEnabled } from '@/lib/db'
import { REDIS_LIVE_KEYS } from '@/lib/db/data-plane'
import { kvEnabled, kvGetDocumentStrict, kvSetJson } from '@/lib/kv-rest'
import { emitSiteSessionsChanged } from '@/lib/imaging/site-events'
import { currentObservatorySiteId, scopedKvKey } from '@/lib/observatory-site-scope'
import type { ObservatorySiteId } from '@/lib/observatory-sites'

/** Sessions removed from the API queue after NINA download, still shown on Remote. */
export type SessionBoardStatus = 'in_progress' | 'completed' | 'failed'

export type SessionBoardEntry = {
  id: string
  siteId?: ObservatorySiteId
  target: string
  createdAt: string
  updatedAt: string
  status: SessionBoardStatus
  firstName?: string | null
  lastName?: string | null
  email?: string | null
  raHours?: number | null
  decDeg?: number | null
  filter?: string | null
  exposureSeconds?: number
  count?: number
  outputMode?: 'raw_zip' | 'stacked_master' | 'none'
  filterPlans?: Array<{ filterName: string; exposureSeconds: number; count: number }>
  estimatedDurationSeconds?: number
  /** Carried from the queue so Check progress still shows On/Off after consume. */
  ditherEnabled?: boolean
  /** Carried from the queue (°C); Check progress shows this after consume. */
  /** Target °C, or `null` for No Cooling. */
  cameraCoolingTempC?: number | null
  /** Planned strip start carried from the queue so Remote does not fall back to createdAt. */
  plannedStartIso?: string | null
  completedAt?: string
  failedAt?: string
  downloadedAt?: string
  sessionPasswordHash?: string
  userId?: string
  /** Frozen Tonight's Schedule bar for this strip night (survives refresh / other devices). */
  scheduleStripNightKey?: string | null
  scheduleBarStartMs?: number | null
  scheduleBarEndMs?: number | null
  /** Multi-night DSO project (board id = project id). */
  projectMode?: boolean
  sequenceTemplate?: 'dso' | 'variable_star' | 'exoplanet' | 'asteroid_occultation'
  variableStarAmplitudeMag?: number | null
  variableStarFrameIntervalMinutes?: number | null
  exoplanetPeriodDays?: number | null
  exoplanetTransitMidJd?: number | null
  exoplanetTransitDurationHours?: number | null
  exoplanetDepthPct?: number | null
  frameIntervalSeconds?: number | null
}

function boardKvKey(): string {
  return scopedKvKey(REDIS_LIVE_KEYS.board)
}
const MAX_ENTRIES = 50

type Payload = { entries: SessionBoardEntry[] }

type GlobalWithBoard = typeof globalThis & {
  __pomfret_imaging_session_board_by_site__?: Record<string, SessionBoardEntry[]>
}

function memoryEntries(): SessionBoardEntry[] {
  const g = globalThis as GlobalWithBoard
  if (!g.__pomfret_imaging_session_board_by_site__) g.__pomfret_imaging_session_board_by_site__ = {}
  const sid = currentObservatorySiteId()
  if (!g.__pomfret_imaging_session_board_by_site__[sid]) g.__pomfret_imaging_session_board_by_site__[sid] = []
  return g.__pomfret_imaging_session_board_by_site__[sid]!
}

function normalizeEntries(raw: unknown): SessionBoardEntry[] {
  if (!raw || typeof raw !== 'object') return []
  const entries = (raw as Payload).entries
  if (!Array.isArray(entries)) return []
  return entries.filter(
    (e): e is SessionBoardEntry =>
      e != null &&
      typeof e === 'object' &&
      typeof (e as SessionBoardEntry).id === 'string' &&
      typeof (e as SessionBoardEntry).target === 'string' &&
      typeof (e as SessionBoardEntry).createdAt === 'string' &&
      typeof (e as SessionBoardEntry).updatedAt === 'string' &&
      ((e as SessionBoardEntry).status === 'in_progress' ||
        (e as SessionBoardEntry).status === 'completed' ||
        (e as SessionBoardEntry).status === 'failed') &&
      ((e as SessionBoardEntry).firstName == null || typeof (e as SessionBoardEntry).firstName === 'string') &&
      ((e as SessionBoardEntry).lastName == null || typeof (e as SessionBoardEntry).lastName === 'string') &&
      ((e as SessionBoardEntry).email == null || typeof (e as SessionBoardEntry).email === 'string') &&
      ((e as SessionBoardEntry).raHours == null || typeof (e as SessionBoardEntry).raHours === 'number') &&
      ((e as SessionBoardEntry).decDeg == null || typeof (e as SessionBoardEntry).decDeg === 'number') &&
      ((e as SessionBoardEntry).filter == null || typeof (e as SessionBoardEntry).filter === 'string') &&
      ((e as SessionBoardEntry).exposureSeconds == null || typeof (e as SessionBoardEntry).exposureSeconds === 'number') &&
      ((e as SessionBoardEntry).count == null || typeof (e as SessionBoardEntry).count === 'number') &&
      ((e as SessionBoardEntry).outputMode == null ||
        (e as SessionBoardEntry).outputMode === 'raw_zip' ||
        (e as SessionBoardEntry).outputMode === 'stacked_master' ||
        (e as SessionBoardEntry).outputMode === 'none') &&
      ((e as SessionBoardEntry).filterPlans == null || Array.isArray((e as SessionBoardEntry).filterPlans)) &&
      ((e as SessionBoardEntry).estimatedDurationSeconds == null ||
        typeof (e as SessionBoardEntry).estimatedDurationSeconds === 'number') &&
      ((e as SessionBoardEntry).ditherEnabled == null ||
        typeof (e as SessionBoardEntry).ditherEnabled === 'boolean') &&
      ((e as SessionBoardEntry).cameraCoolingTempC == null ||
        typeof (e as SessionBoardEntry).cameraCoolingTempC === 'number') &&
      ((e as SessionBoardEntry).plannedStartIso == null ||
        typeof (e as SessionBoardEntry).plannedStartIso === 'string') &&
      ((e as SessionBoardEntry).completedAt == null || typeof (e as SessionBoardEntry).completedAt === 'string') &&
      ((e as SessionBoardEntry).failedAt == null || typeof (e as SessionBoardEntry).failedAt === 'string') &&
      ((e as SessionBoardEntry).downloadedAt == null || typeof (e as SessionBoardEntry).downloadedAt === 'string') &&
      ((e as SessionBoardEntry).sessionPasswordHash == null ||
        typeof (e as SessionBoardEntry).sessionPasswordHash === 'string') &&
      ((e as SessionBoardEntry).scheduleStripNightKey == null ||
        typeof (e as SessionBoardEntry).scheduleStripNightKey === 'string') &&
      ((e as SessionBoardEntry).scheduleBarStartMs == null ||
        typeof (e as SessionBoardEntry).scheduleBarStartMs === 'number') &&
      ((e as SessionBoardEntry).scheduleBarEndMs == null ||
        typeof (e as SessionBoardEntry).scheduleBarEndMs === 'number') &&
      ((e as SessionBoardEntry).sequenceTemplate == null ||
        (e as SessionBoardEntry).sequenceTemplate === 'dso' ||
        (e as SessionBoardEntry).sequenceTemplate === 'variable_star' ||
        (e as SessionBoardEntry).sequenceTemplate === 'exoplanet' ||
        (e as SessionBoardEntry).sequenceTemplate === 'asteroid_occultation') &&
      ((e as SessionBoardEntry).variableStarAmplitudeMag == null ||
        typeof (e as SessionBoardEntry).variableStarAmplitudeMag === 'number') &&
      ((e as SessionBoardEntry).variableStarFrameIntervalMinutes == null ||
        typeof (e as SessionBoardEntry).variableStarFrameIntervalMinutes === 'number') &&
      ((e as SessionBoardEntry).exoplanetPeriodDays == null ||
        typeof (e as SessionBoardEntry).exoplanetPeriodDays === 'number') &&
      ((e as SessionBoardEntry).exoplanetTransitMidJd == null ||
        typeof (e as SessionBoardEntry).exoplanetTransitMidJd === 'number') &&
      ((e as SessionBoardEntry).exoplanetTransitDurationHours == null ||
        typeof (e as SessionBoardEntry).exoplanetTransitDurationHours === 'number') &&
      ((e as SessionBoardEntry).exoplanetDepthPct == null ||
        typeof (e as SessionBoardEntry).exoplanetDepthPct === 'number') &&
      ((e as SessionBoardEntry).frameIntervalSeconds == null ||
        typeof (e as SessionBoardEntry).frameIntervalSeconds === 'number')
  )
}

function applyScheduleBar(entry: SessionBoardEntry, bar: ScheduleBarPlacement): SessionBoardEntry {
  return {
    ...entry,
    scheduleStripNightKey: bar.nightKey,
    scheduleBarStartMs: bar.startMs,
    scheduleBarEndMs: bar.endMs,
  }
}

/**
 * Save schedule bar placement. Terminal sessions (completed/failed) are immutable
 * once any night's bar is frozen — never move them onto a later strip night.
 */
export async function boardSetScheduleBar(
  id: string,
  bar: ScheduleBarPlacement
): Promise<{ ok: boolean; error?: string }> {
  const prev = await readEntries()
  const idx = prev.findIndex((e) => e.id === id)
  if (idx === -1) return { ok: false, error: 'Not found' }
  const current = prev[idx]!
  if (current.status !== 'in_progress' && current.status !== 'completed' && current.status !== 'failed') {
    return { ok: false, error: 'Session is not on the board' }
  }
  if (current.status === 'completed' || current.status === 'failed') {
    if (hasAnyFrozenScheduleBar(current)) return { ok: true }
  }
  if (bar.endMs <= bar.startMs) return { ok: false, error: 'Invalid bar interval' }
  const next = [...prev]
  next[idx] = applyScheduleBar({ ...current, updatedAt: new Date().toISOString() }, bar)
  await writeEntries(next)
  return { ok: true }
}

/** Backfill frozen bar for legacy completed/failed rows missing schedule fields. */
export async function boardEnsureScheduleBarForTerminal(id: string): Promise<void> {
  const entry = await getBoardEntry(id)
  if (!entry) return
  if (hasAnyFrozenScheduleBar(entry)) return
  if (entry.status === 'completed' && entry.completedAt) {
    const endMs = Date.parse(entry.completedAt)
    if (Number.isFinite(endMs)) await freezeScheduleBarOnTerminal(id, endMs, new Date(endMs))
    return
  }
  if (entry.status === 'failed' && entry.failedAt) {
    const endMs = Date.parse(entry.failedAt)
    if (Number.isFinite(endMs)) await freezeScheduleBarOnTerminal(id, endMs, new Date(endMs))
  }
}

async function freezeScheduleBarOnTerminal(
  id: string,
  terminalEndMs: number,
  now = new Date(terminalEndMs)
): Promise<void> {
  const prev = await readEntries()
  const idx = prev.findIndex((e) => e.id === id)
  if (idx === -1) return
  const entry = prev[idx]!
  const strip = getTonightScheduleStrip(now)
  // Frozen on a prior strip night — never rewrite onto "tonight" after the calendar flips.
  if (hasAnyFrozenScheduleBar(entry) && entry.scheduleStripNightKey !== strip.nightKey) return

  let bar: ScheduleBarPlacement
  if (
    typeof entry.scheduleBarStartMs === 'number' &&
    Number.isFinite(entry.scheduleBarStartMs) &&
    (entry.scheduleStripNightKey == null ||
      entry.scheduleStripNightKey === '' ||
      entry.scheduleStripNightKey === strip.nightKey)
  ) {
    // Snap predicted in-progress end to the actual complete/fail signal (early or late).
    bar = {
      nightKey: strip.nightKey,
      startMs: entry.scheduleBarStartMs,
      endMs: snapScheduleBarEndMs(entry.scheduleBarStartMs, terminalEndMs, strip.schedulingDeadlineMs),
    }
  } else {
    bar = fallbackScheduleBarPlacement(entry, terminalEndMs, now)
  }

  if (
    entry.scheduleStripNightKey === bar.nightKey &&
    entry.scheduleBarStartMs === bar.startMs &&
    entry.scheduleBarEndMs === bar.endMs
  ) {
    return
  }

  const next = [...prev]
  next[idx] = applyScheduleBar(entry, bar)
  await writeEntries(next)
}

async function readEntries(): Promise<SessionBoardEntry[]> {
  if (kvEnabled()) {
    const raw = await kvGetDocumentStrict(boardKvKey())
    if (raw !== undefined) {
      try {
        return normalizeEntries(JSON.parse(raw) as Payload)
      } catch {
        return []
      }
    }
  }
  if (postgresReadsEnabled()) {
    try {
      const { loadJsonDocumentsFromPostgres } = await import('@/lib/db/read')
      const pg = await loadJsonDocumentsFromPostgres<SessionBoardEntry>('board')
      if (pg) {
        if (kvEnabled() && pg.length > 0) await kvSetJson(boardKvKey(), { entries: pg })
        return pg
      }
    } catch (error) {
      console.error('[pg-read] board failed; using memory', error)
    }
  }
  return [...memoryEntries()]
}

async function writeEntries(entries: SessionBoardEntry[]): Promise<void> {
  const trimmed = entries.length > MAX_ENTRIES ? entries.slice(-MAX_ENTRIES) : entries
  if (kvEnabled()) {
    const ok = await kvSetJson(boardKvKey(), { entries: trimmed })
    if (ok) {
      // Redis is live; Postgres backup is refreshed by the daily cron (no per-write mirror).
      emitSiteSessionsChanged('board')
      return
    }
  }
  if (postgresReadsEnabled()) {
    const { mirrorSessionBoard } = await import('@/lib/db/mirror')
    await mirrorSessionBoard(trimmed)
    emitSiteSessionsChanged('board')
    return
  }
  const mem = memoryEntries()
  mem.splice(0, mem.length, ...trimmed)
  emitSiteSessionsChanged('board')
}

export async function listBoardEntries(): Promise<SessionBoardEntry[]> {
  const all = await readEntries()
  return [...all].sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))
}

export async function getBoardEntry(id: string): Promise<SessionBoardEntry | undefined> {
  const all = await readEntries()
  return all.find((e) => e.id === id)
}

/** When NINA omits `queueId` but only one session is in progress, attribute POSTs to it. */
export async function getSoleInProgressBoardId(): Promise<string | null> {
  const all = await readEntries()
  const active = all.filter((e) => e.status === 'in_progress')
  if (active.length !== 1) return null
  return active[0].id
}

/** Called when NINA consumes the latest queue row (download-and-delete). */
export async function boardUpsertInProgress(input: {
  id: string
  target: string
  createdAt: string
  firstName?: string | null
  lastName?: string | null
  email?: string | null
  raHours?: number | null
  decDeg?: number | null
  filter?: string | null
  exposureSeconds?: number
  count?: number
  outputMode?: 'raw_zip' | 'stacked_master' | 'none'
  filterPlans?: Array<{ filterName: string; exposureSeconds: number; count: number }>
  estimatedDurationSeconds?: number
  ditherEnabled?: boolean
  /** Target °C, or `null` for No Cooling. */
  cameraCoolingTempC?: number | null
  plannedStartIso?: string | null
  sessionPasswordHash?: string
  userId?: string
  projectMode?: boolean
  sequenceTemplate?: 'dso' | 'variable_star' | 'exoplanet' | 'asteroid_occultation'
  variableStarAmplitudeMag?: number | null
  variableStarFrameIntervalMinutes?: number | null
  exoplanetPeriodDays?: number | null
  exoplanetTransitMidJd?: number | null
  exoplanetTransitDurationHours?: number | null
  exoplanetDepthPct?: number | null
  frameIntervalSeconds?: number | null
}): Promise<void> {
  const ts = new Date().toISOString()
  const prev = await readEntries()
  const without = prev.filter((e) => e.id !== input.id)
  const plannedStartIso =
    typeof input.plannedStartIso === 'string' && input.plannedStartIso.trim()
      ? input.plannedStartIso
      : null
  let entry: SessionBoardEntry = {
    id: input.id,
    siteId: currentObservatorySiteId(),
    target: input.target,
    createdAt: input.createdAt,
    updatedAt: ts,
    status: 'in_progress',
    firstName: input.firstName ?? null,
    lastName: input.lastName ?? null,
    email: input.email ?? null,
    raHours: input.raHours ?? null,
    decDeg: input.decDeg ?? null,
    filter: input.filter ?? null,
    exposureSeconds: input.exposureSeconds,
    count: input.count,
    outputMode: input.outputMode,
    filterPlans: input.filterPlans,
    estimatedDurationSeconds: input.estimatedDurationSeconds,
    ...(typeof input.ditherEnabled === 'boolean' ? { ditherEnabled: input.ditherEnabled } : {}),
    ...(input.cameraCoolingTempC === null ||
    (typeof input.cameraCoolingTempC === 'number' && Number.isFinite(input.cameraCoolingTempC))
      ? { cameraCoolingTempC: input.cameraCoolingTempC }
      : {}),
    plannedStartIso,
    completedAt: undefined,
    downloadedAt: undefined,
    sessionPasswordHash: input.sessionPasswordHash,
    ...(input.userId ? { userId: input.userId } : {}),
    ...(input.projectMode ? { projectMode: true as const } : {}),
    ...(input.sequenceTemplate === 'variable_star' ||
    input.sequenceTemplate === 'dso' ||
    input.sequenceTemplate === 'exoplanet' ||
    input.sequenceTemplate === 'asteroid_occultation'
      ? { sequenceTemplate: input.sequenceTemplate }
      : {}),
    ...(input.sequenceTemplate === 'variable_star' &&
    typeof input.variableStarAmplitudeMag === 'number' &&
    Number.isFinite(input.variableStarAmplitudeMag)
      ? { variableStarAmplitudeMag: input.variableStarAmplitudeMag }
      : {}),
    ...(input.sequenceTemplate === 'variable_star' &&
    typeof input.variableStarFrameIntervalMinutes === 'number' &&
    Number.isFinite(input.variableStarFrameIntervalMinutes)
      ? { variableStarFrameIntervalMinutes: input.variableStarFrameIntervalMinutes }
      : {}),
    ...(input.sequenceTemplate === 'exoplanet' &&
    typeof input.exoplanetPeriodDays === 'number' &&
    Number.isFinite(input.exoplanetPeriodDays)
      ? { exoplanetPeriodDays: input.exoplanetPeriodDays }
      : {}),
    ...(input.sequenceTemplate === 'exoplanet' &&
    typeof input.exoplanetTransitMidJd === 'number' &&
    Number.isFinite(input.exoplanetTransitMidJd)
      ? { exoplanetTransitMidJd: input.exoplanetTransitMidJd }
      : {}),
    ...(input.sequenceTemplate === 'exoplanet' &&
    typeof input.exoplanetTransitDurationHours === 'number' &&
    Number.isFinite(input.exoplanetTransitDurationHours)
      ? { exoplanetTransitDurationHours: input.exoplanetTransitDurationHours }
      : {}),
    ...(input.sequenceTemplate === 'exoplanet' &&
    (input.exoplanetDepthPct === null ||
      (typeof input.exoplanetDepthPct === 'number' && Number.isFinite(input.exoplanetDepthPct)))
      ? { exoplanetDepthPct: input.exoplanetDepthPct }
      : {}),
    ...(input.sequenceTemplate === 'exoplanet' &&
    typeof input.frameIntervalSeconds === 'number' &&
    Number.isFinite(input.frameIntervalSeconds)
      ? { frameIntervalSeconds: input.frameIntervalSeconds }
      : {}),
  }

  // Freeze the strip bar at delivery from planned start. Without this, Remote falls back to
  // createdAt (often near nautical dusk) once the queue row is gone and plannedStartIso is lost.
  const plannedMs = plannedStartIso ? Date.parse(plannedStartIso) : Number.NaN
  if (Number.isFinite(plannedMs)) {
    const strip = getTonightScheduleStrip(new Date())
    const durationMs = estimateSessionDurationMs({
      estimatedDurationSeconds: input.estimatedDurationSeconds,
      exposureSeconds: input.exposureSeconds,
      count: input.count,
      filterPlans: input.filterPlans,
      raHours: input.raHours ?? undefined,
      plannedStartIso,
    })
    const startMs = Math.max(plannedMs, strip.windowStartMs, strip.nauticalDuskMs)
    const endMs = Math.min(startMs + durationMs, strip.schedulingDeadlineMs)
    if (endMs > startMs) {
      entry = applyScheduleBar(entry, { nightKey: strip.nightKey, startMs, endMs })
    }
  }

  await writeEntries([...without, entry])
}

export async function boardMarkCompleted(id: string): Promise<boolean> {
  const prev = await readEntries()
  // Admin Complete also allows failed → completed (Session Control).
  const idx = prev.findIndex(
    (e) => e.id === id && (e.status === 'in_progress' || e.status === 'failed')
  )
  if (idx === -1) return false
  const ts = new Date().toISOString()
  const next = [...prev]
  next[idx] = { ...next[idx], status: 'completed', completedAt: ts, updatedAt: ts, failedAt: undefined }
  await writeEntries(next)
  await freezeScheduleBarOnTerminal(id, Date.parse(ts))
  return true
}

export async function boardMarkFailed(id: string, failedAtIso?: string): Promise<boolean> {
  const prev = await readEntries()
  const idx = prev.findIndex((e) => e.id === id && e.status === 'in_progress')
  if (idx === -1) return false
  const ts = failedAtIso ?? new Date().toISOString()
  const next = [...prev]
  next[idx] = { ...next[idx], status: 'failed', failedAt: ts, updatedAt: ts }
  await writeEntries(next)
  await freezeScheduleBarOnTerminal(id, Date.parse(ts))
  return true
}

/** NINA kept imaging after a false failure — restore board row to in_progress. */
export async function boardReviveInProgress(id: string): Promise<boolean> {
  const prev = await readEntries()
  const idx = prev.findIndex((e) => e.id === id && e.status === 'failed')
  if (idx === -1) return false
  const ts = new Date().toISOString()
  const next = [...prev]
  next[idx] = { ...next[idx], status: 'in_progress', failedAt: undefined, updatedAt: ts }
  await writeEntries(next)
  return true
}

export type FailedBoardSnapshot = {
  id: string
  target: string
  email?: string | null
  firstName?: string | null
  failedAt: string
}

/** Fail every `in_progress` board row (optional except id, optional skip set). Returns snapshots for notifications. */
export async function boardFailAllInProgress(
  exceptId?: string,
  skipIds?: ReadonlySet<string>
): Promise<FailedBoardSnapshot[]> {
  const prev = await readEntries()
  const ts = new Date().toISOString()
  const failed: FailedBoardSnapshot[] = []
  let changed = false
  const next = prev.map((e) => {
    if (e.status !== 'in_progress') return e
    if (exceptId && e.id === exceptId) return e
    if (skipIds?.has(e.id)) return e
    failed.push({
      id: e.id,
      target: e.target,
      email: e.email ?? null,
      firstName: e.firstName ?? null,
      failedAt: ts,
    })
    changed = true
    return { ...e, status: 'failed' as const, failedAt: ts, updatedAt: ts }
  })
  if (changed) {
    await writeEntries(next)
    for (const snap of failed) {
      await freezeScheduleBarOnTerminal(snap.id, Date.parse(snap.failedAt))
    }
  }
  return failed
}

export async function boardMarkDownloaded(id: string): Promise<boolean> {
  const prev = await readEntries()
  const idx = prev.findIndex((e) => e.id === id)
  if (idx === -1) return false
  const ts = new Date().toISOString()
  const next = [...prev]
  next[idx] = { ...next[idx], downloadedAt: ts, updatedAt: ts }
  await writeEntries(next)
  return true
}

/** Removes board rows downloaded longer than `maxAgeMs` ago. Returns purged queue ids (for R2 cleanup). */
export async function boardPurgeDownloadedOlderThan(maxAgeMs: number): Promise<string[]> {
  const prev = await readEntries()
  const now = Date.now()
  const removedIds: string[] = []
  const filtered = prev.filter((e) => {
    if (!e.downloadedAt) return true
    const at = Date.parse(e.downloadedAt)
    if (!Number.isFinite(at)) return true
    if (now - at >= maxAgeMs) {
      removedIds.push(e.id)
      return false
    }
    return true
  })
  if (filtered.length === prev.length) return []
  await writeEntries(filtered)
  return removedIds
}

/** Removes board rows completed longer than `maxAgeMs` ago. Returns purged queue ids. */
export async function boardPurgeCompletedOlderThan(maxAgeMs: number): Promise<string[]> {
  const prev = await readEntries()
  const now = Date.now()
  const removedIds: string[] = []
  const filtered = prev.filter((e) => {
    if (e.projectMode === true) return true
    if (e.status !== 'completed' && e.status !== 'failed') return true
    const basis = e.status === 'failed' ? (e.failedAt ?? e.updatedAt) : (e.completedAt ?? e.updatedAt)
    const at = Date.parse(basis)
    if (!Number.isFinite(at)) return true
    if (now - at >= maxAgeMs) {
      removedIds.push(e.id)
      return false
    }
    return true
  })
  if (filtered.length === prev.length) return []
  await writeEntries(filtered)
  return removedIds
}

/** Rewrite `createdAt` for FIFO priority edits. Does not bump `updatedAt`. */
export async function boardApplyCreatedAtOrder(
  order: Array<{ id: string; createdAt: string }>
): Promise<number> {
  const prev = await readEntries()
  const byId = new Map(order.map((row) => [row.id, row.createdAt]))
  let changed = 0
  const next = prev.map((entry) => {
    const nextCreatedAt = byId.get(entry.id)
    if (!nextCreatedAt || entry.createdAt === nextCreatedAt) return entry
    changed += 1
    return { ...entry, createdAt: nextCreatedAt }
  })
  if (changed > 0) await writeEntries(next)
  return changed
}

export async function boardRemove(id: string): Promise<void> {
  const prev = await readEntries()
  await writeEntries(prev.filter((e) => e.id !== id))
}
