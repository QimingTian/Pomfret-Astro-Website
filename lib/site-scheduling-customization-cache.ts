/**
 * Tiny Redis + in-process cache for scheduling customization.
 *
 * Cost rules (from v4.2 Upstash incident):
 * - Payload stays ~100B JSON (never blobs / lists)
 * - Hot path: memory first, then one Redis GET; Postgres only on miss
 * - Writes only on admin save (not on every agent poll)
 * - Not a REDIS_LIVE durable doc — Postgres remains source of truth
 */

import { observatoryKvKey } from '@/lib/observatory-sites'
import { kvEnabled, kvGetJson, kvSetJson } from '@/lib/kv-rest'
import {
  defaultSiteSchedulingCustomizationSettings,
  normalizeSiteSchedulingCustomizationSettings,
  type SiteSchedulingCustomizationSettings,
} from '@/lib/site-scheduling-customization'

const KEY_BASE = 'imaging-scheduling-customization'
/** Same-isolate polls should not hit Redis every 45s. */
const MEMORY_FRESH_MS = 60_000

type CacheEntry = {
  settings: SiteSchedulingCustomizationSettings
  updatedAtMs: number
}

type GlobalWithCache = typeof globalThis & {
  __pomfret_scheduling_customization__?: Record<string, CacheEntry>
  __pomfret_scheduling_customization_loading__?: Record<
    string,
    Promise<SiteSchedulingCustomizationSettings>
  >
}

function cacheKey(siteId: string): string {
  return observatoryKvKey(siteId, KEY_BASE)
}

function memoryMap(): Record<string, CacheEntry> {
  const g = globalThis as GlobalWithCache
  if (!g.__pomfret_scheduling_customization__) g.__pomfret_scheduling_customization__ = {}
  return g.__pomfret_scheduling_customization__
}

function loadingMap(): Record<string, Promise<SiteSchedulingCustomizationSettings>> {
  const g = globalThis as GlobalWithCache
  if (!g.__pomfret_scheduling_customization_loading__) {
    g.__pomfret_scheduling_customization_loading__ = {}
  }
  return g.__pomfret_scheduling_customization_loading__
}

function remember(siteId: string, settings: SiteSchedulingCustomizationSettings): void {
  memoryMap()[siteId] = { settings, updatedAtMs: Date.now() }
}

export function peekSchedulingCustomizationMemory(
  siteId: string,
  nowMs = Date.now()
): SiteSchedulingCustomizationSettings | null {
  const hit = memoryMap()[siteId]
  if (!hit) return null
  if (nowMs - hit.updatedAtMs > MEMORY_FRESH_MS) return null
  return hit.settings
}

export async function writeSchedulingCustomizationCache(
  siteId: string,
  settings: SiteSchedulingCustomizationSettings
): Promise<void> {
  const normalized = normalizeSiteSchedulingCustomizationSettings(settings)
  remember(siteId, normalized)
  if (kvEnabled()) {
    await kvSetJson(cacheKey(siteId), { v: 1, ...normalized })
  }
}

type PgLoader = (siteId: string) => Promise<SiteSchedulingCustomizationSettings>

/**
 * memory (fresh) → Redis GET → Postgres loader (fill Redis).
 * Single-flight per site so concurrent polls share one miss fill.
 */
export async function readSchedulingCustomizationCached(
  siteId: string,
  loadFromPostgres: PgLoader
): Promise<SiteSchedulingCustomizationSettings> {
  const mem = peekSchedulingCustomizationMemory(siteId)
  if (mem) return mem

  const loading = loadingMap()
  const inFlight = loading[siteId]
  if (inFlight) return inFlight

  loading[siteId] = (async () => {
    if (kvEnabled()) {
      const cached = await kvGetJson<Record<string, unknown>>(cacheKey(siteId))
      if (cached && typeof cached === 'object') {
        const settings = normalizeSiteSchedulingCustomizationSettings(cached)
        remember(siteId, settings)
        return settings
      }
    }

    let settings: SiteSchedulingCustomizationSettings
    try {
      settings = await loadFromPostgres(siteId)
    } catch (error) {
      console.error('[scheduling-customization-cache] postgres read failed', error)
      settings = defaultSiteSchedulingCustomizationSettings()
    }
    const normalized = normalizeSiteSchedulingCustomizationSettings(settings)
    remember(siteId, normalized)
    if (kvEnabled()) {
      await kvSetJson(cacheKey(siteId), { v: 1, ...normalized })
    }
    return normalized
  })().finally(() => {
    delete loadingMap()[siteId]
  })

  return loading[siteId]!
}
