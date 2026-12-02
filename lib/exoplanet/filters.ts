import type { ExoplanetRow } from '@/lib/exoplanet/types'
import { isFamousExoplanet } from '@/lib/exoplanet/famous'
import {
  exoplanetHasShootableTransitThisWeek,
  exoplanetHasShootableTransitTonight,
  exoplanetShootableOnNight,
} from '@/lib/exoplanet/observability'

const DAY_MS = 86_400_000

export type ExoplanetFilterId =
  | 'famous'
  | 'transit_tonight'
  | 'transit_this_week'
  | 'depth_shallow'
  | 'depth_medium'
  | 'depth_deep'
  | 'dur_short'
  | 'dur_mid'
  | 'dur_long'

export const EXOPLANET_FILTER_OPTIONS: ReadonlyArray<{
  value: ExoplanetFilterId
  label: string
}> = [
  { value: 'famous', label: 'Famous' },
  { value: 'transit_tonight', label: 'Transit Tonight' },
  { value: 'transit_this_week', label: 'Transit This Week' },
  { value: 'depth_shallow', label: 'Depth: Shallow (<0.5%)' },
  { value: 'depth_medium', label: 'Depth: Medium (0.5–2%)' },
  { value: 'depth_deep', label: 'Depth: Deep (≥2%)' },
  { value: 'dur_short', label: 'Duration: Short (<1.5 h)' },
  { value: 'dur_mid', label: 'Duration: Mid (1.5–3 h)' },
  { value: 'dur_long', label: 'Duration: Long (≥3 h)' },
]

export const DEPTH_FILTER_IDS: ExoplanetFilterId[] = [
  'depth_shallow',
  'depth_medium',
  'depth_deep',
]

export const DURATION_FILTER_IDS: ExoplanetFilterId[] = ['dur_short', 'dur_mid', 'dur_long']

export const TIMING_FILTER_IDS: ExoplanetFilterId[] = ['transit_tonight', 'transit_this_week']

function hasCategory(row: ExoplanetRow, id: ExoplanetFilterId): boolean {
  return (row.categories ?? []).includes(id)
}

/** Depth as percent (e.g. 1.2 = 1.2%). */
export function depthBucket(depthPct: number | null | undefined): ExoplanetFilterId | null {
  if (depthPct == null || !Number.isFinite(depthPct) || depthPct < 0) return null
  if (depthPct < 0.5) return 'depth_shallow'
  if (depthPct < 2) return 'depth_medium'
  return 'depth_deep'
}

export function durationBucket(hours: number | null | undefined): ExoplanetFilterId | null {
  if (hours == null || !Number.isFinite(hours) || hours <= 0) return null
  if (hours < 1.5) return 'dur_short'
  if (hours < 3) return 'dur_mid'
  return 'dur_long'
}

export function rowMatchesDepthFilter(row: ExoplanetRow, filter: ExoplanetFilterId): boolean {
  if (hasCategory(row, filter)) return true
  return depthBucket(row.depthPct) === filter
}

export function rowMatchesDurationFilter(row: ExoplanetRow, filter: ExoplanetFilterId): boolean {
  if (hasCategory(row, filter)) return true
  return durationBucket(row.transitDurationHours) === filter
}

export function rowMatchesTimingFilter(
  row: ExoplanetRow,
  filter: ExoplanetFilterId,
  now = new Date()
): boolean {
  if (filter === 'transit_tonight') return exoplanetHasShootableTransitTonight(row, now)
  if (filter === 'transit_this_week') return exoplanetHasShootableTransitThisWeek(row, now)
  return false
}

export function rowMatchesFilter(
  row: ExoplanetRow,
  filter: ExoplanetFilterId,
  now = new Date()
): boolean {
  if (filter === 'famous') return hasCategory(row, 'famous') || isFamousExoplanet(row.name)
  if (TIMING_FILTER_IDS.includes(filter)) return rowMatchesTimingFilter(row, filter, now)
  if (DEPTH_FILTER_IDS.includes(filter)) return rowMatchesDepthFilter(row, filter)
  if (DURATION_FILTER_IDS.includes(filter)) return rowMatchesDurationFilter(row, filter)
  return false
}

export type ExoplanetTimingMatch = {
  tonight: boolean
  thisWeek: boolean
}

/** Precompute timing filters once per catalog refresh (avoid N×altitude scans per keystroke). */
export function buildExoplanetTimingMatchMap(
  rows: ExoplanetRow[],
  now = new Date()
): Map<string, ExoplanetTimingMatch> {
  const out = new Map<string, ExoplanetTimingMatch>()
  const nowMs = now.getTime()
  for (const row of rows) {
    const tonight = exoplanetShootableOnNight(row, now, nowMs) != null
    let thisWeek = tonight
    if (!thisWeek) {
      for (let d = 1; d < 7; d++) {
        if (exoplanetShootableOnNight(row, new Date(nowMs + d * DAY_MS), nowMs)) {
          thisWeek = true
          break
        }
      }
    }
    out.set(row.name, { tonight, thisWeek })
  }
  return out
}

export function filterExoplanetCatalog(
  rows: ExoplanetRow[],
  selected: ExoplanetFilterId[],
  now = new Date(),
  timingMatchByName?: Map<string, ExoplanetTimingMatch>
): ExoplanetRow[] {
  if (selected.length === 0) return rows
  const selectedSet = new Set(selected)
  const depthSelected = DEPTH_FILTER_IDS.filter((id) => selectedSet.has(id))
  const durSelected = DURATION_FILTER_IDS.filter((id) => selectedSet.has(id))
  const timingSelected = TIMING_FILTER_IDS.filter((id) => selectedSet.has(id))

  let filtered = rows
  if (selectedSet.has('famous')) {
    filtered = filtered.filter((s) => rowMatchesFilter(s, 'famous', now))
  }
  if (timingSelected.length > 0) {
    filtered = filtered.filter((s) =>
      timingSelected.some((f) => {
        const cached = timingMatchByName?.get(s.name)
        if (cached) {
          if (f === 'transit_tonight') return cached.tonight
          if (f === 'transit_this_week') return cached.thisWeek
        }
        return rowMatchesTimingFilter(s, f, now)
      })
    )
  }
  if (depthSelected.length > 0) {
    filtered = filtered.filter((s) => depthSelected.some((f) => rowMatchesDepthFilter(s, f)))
  }
  if (durSelected.length > 0) {
    filtered = filtered.filter((s) => durSelected.some((f) => rowMatchesDurationFilter(s, f)))
  }
  return filtered
}

export function inferExoplanetBuckets(row: Pick<ExoplanetRow, 'depthPct' | 'transitDurationHours'>): ExoplanetFilterId[] {
  const out: ExoplanetFilterId[] = []
  const d = depthBucket(row.depthPct)
  if (d) out.push(d)
  const dur = durationBucket(row.transitDurationHours)
  if (dur) out.push(dur)
  return out
}
