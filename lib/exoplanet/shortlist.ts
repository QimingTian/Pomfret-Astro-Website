import type { ExoplanetRow } from '@/lib/exoplanet/types'
import {
  fetchNasaExoplanetArchiveCsv,
  parseNasaExoplanetArchiveCsv,
  type ExoplanetCandidate,
  exoplanetCatalogRelativePath,
} from '@/lib/exoplanet/archive'
import {
  durationBucket,
  depthBucket,
  inferExoplanetBuckets,
  type ExoplanetFilterId,
} from '@/lib/exoplanet/filters'
import { famousExoplanetScoreBonus, isFamousExoplanet } from '@/lib/exoplanet/famous'
import {
  formatDecSexagesimal,
  formatRaSexagesimal,
} from '@/lib/variable-star/format'
import {
  observabilityMetricsForWindow,
  observabilityScore,
  passesObservabilityGate,
} from '@/lib/variable-star/observability'
import { NETWORK_FAINTEST_MAG_LIMIT } from '@/lib/variable-star/vsx'
import { resolveObservatorySite, type ObservatorySiteId } from '@/lib/observatory-sites'
import { withObservatorySiteAsync } from '@/lib/observatory-site-scope'

export { exoplanetCatalogRelativePath }

export type ExoplanetShortlistBuildResult = {
  asOf: string
  rows: ExoplanetRow[]
  stats: {
    archiveRowsParsed: number
    candidates: number
    observable: number
    selected: number
  }
}

type Scored = {
  candidate: ExoplanetCandidate
  raHours: number
  score: number
  buckets: ExoplanetFilterId[]
}

const SHORTLIST_PER_BUCKET = 40
const SHORTLIST_MAX_PER_RA_HOUR = 12
const SHORTLIST_GLOBAL_CAP = 250

function raHourBin(raHours: number): number {
  return Math.floor(((raHours % 24) + 24) % 24)
}

function scoreCandidate(c: ExoplanetCandidate, obsScore: number): number {
  const mag = c.vMag ?? NETWORK_FAINTEST_MAG_LIMIT
  const detectability = Math.max(0, (NETWORK_FAINTEST_MAG_LIMIT - mag) / 4)
  const depth = c.depthPct ?? 0.5
  const depthScore = Math.min(1, depth / 2)
  const dur = c.transitDurationHours ?? 2
  const durScore = dur >= 1 && dur <= 4 ? 1 : 0.6
  return (
    obsScore * 0.35 +
    detectability * 4 * 0.3 +
    depthScore * 3 * 0.25 +
    durScore * 0.1 +
    famousExoplanetScoreBonus(c.name)
  )
}

function pickTopForBucket(
  pool: Scored[],
  bucket: ExoplanetFilterId,
  limit: number,
  already: Set<string>,
  raBinCounts: Map<number, number>
): Scored[] {
  const sorted = [...pool]
    .filter((s) => s.buckets.includes(bucket))
    .sort((a, b) => b.score - a.score || a.candidate.name.localeCompare(b.candidate.name))
  const picked: Scored[] = []
  for (const s of sorted) {
    if (picked.length >= limit) break
    if (already.has(s.candidate.name)) continue
    const bin = raHourBin(s.raHours)
    const count = raBinCounts.get(bin) ?? 0
    if (count >= SHORTLIST_MAX_PER_RA_HOUR) continue
    picked.push(s)
    already.add(s.candidate.name)
    raBinCounts.set(bin, count + 1)
  }
  return picked
}

function toRow(scored: Scored, categories: ExoplanetFilterId[]): ExoplanetRow {
  const c = scored.candidate
  return {
    name: c.name,
    raHours: scored.raHours,
    decDeg: c.decDeg,
    vMag: c.vMag,
    depthPct: c.depthPct,
    periodDays: c.periodDays,
    transitMidJd: c.transitMidJd,
    transitDurationHours: c.transitDurationHours,
    categories: [...categories],
  }
}

const BUCKETS: ExoplanetFilterId[] = [
  'depth_shallow',
  'depth_medium',
  'depth_deep',
  'dur_short',
  'dur_mid',
  'dur_long',
]

export async function buildExoplanetShortlist(
  now = new Date(),
  siteId?: ObservatorySiteId | string
): Promise<ExoplanetShortlistBuildResult> {
  const site = resolveObservatorySite(siteId)
  return withObservatorySiteAsync(site.id, async () => {
    const asOf = now.toISOString()
    const csv = await fetchNasaExoplanetArchiveCsv()
    const { parsed, candidates } = parseNasaExoplanetArchiveCsv(csv, site)

    const scoredPool: Scored[] = []
    for (const candidate of candidates) {
      const raHours = candidate.raDeg / 15
      const metrics = observabilityMetricsForWindow(raHours, candidate.decDeg, now)
      if (!passesObservabilityGate(metrics)) continue
      const obsScore = observabilityScore(metrics)
      const buckets = inferExoplanetBuckets({
        depthPct: candidate.depthPct,
        transitDurationHours: candidate.transitDurationHours,
      })
      // Ensure duration/depth buckets always present when values exist
      const d = depthBucket(candidate.depthPct)
      const dur = durationBucket(candidate.transitDurationHours)
      const bucketSet = new Set(buckets)
      if (d) bucketSet.add(d)
      if (dur) bucketSet.add(dur)
      scoredPool.push({
        candidate,
        raHours,
        score: scoreCandidate(candidate, obsScore),
        buckets: Array.from(bucketSet),
      })
    }

    const already = new Set<string>()
    const categoryByName = new Map<string, Set<ExoplanetFilterId>>()
    const scoredByName = new Map<string, Scored>()
    for (const s of scoredPool) scoredByName.set(s.candidate.name, s)

    for (const bucket of BUCKETS) {
      const raBinCounts = new Map<number, number>()
      const picked = pickTopForBucket(scoredPool, bucket, SHORTLIST_PER_BUCKET, already, raBinCounts)
      for (const s of picked) {
        const set = categoryByName.get(s.candidate.name) ?? new Set<ExoplanetFilterId>()
        set.add(bucket)
        for (const b of s.buckets) set.add(b)
        categoryByName.set(s.candidate.name, set)
      }
    }

    // Always include famous stars that passed gates
    for (const s of scoredPool) {
      if (!isFamousExoplanet(s.candidate.name)) continue
      already.add(s.candidate.name)
      const set = categoryByName.get(s.candidate.name) ?? new Set<ExoplanetFilterId>()
      set.add('famous')
      for (const b of s.buckets) set.add(b)
      categoryByName.set(s.candidate.name, set)
    }

    // Cap overall list with remaining top scores
    if (already.size < SHORTLIST_GLOBAL_CAP) {
      const remaining = scoredPool
        .slice()
        .filter((s) => !already.has(s.candidate.name))
        .sort((a, b) => b.score - a.score || a.candidate.name.localeCompare(b.candidate.name))
      for (const s of remaining) {
        if (already.size >= SHORTLIST_GLOBAL_CAP) break
        already.add(s.candidate.name)
        const set = categoryByName.get(s.candidate.name) ?? new Set<ExoplanetFilterId>()
        for (const b of s.buckets) set.add(b)
        categoryByName.set(s.candidate.name, set)
      }
    }

    const rows: ExoplanetRow[] = []
    const names = Array.from(already).sort((a, b) => a.localeCompare(b))
    for (const name of names) {
      const scored = scoredByName.get(name)
      if (!scored) continue
      const catSet = categoryByName.get(name) ?? new Set<ExoplanetFilterId>()
      if (isFamousExoplanet(name)) catSet.add('famous')
      const categories = Array.from(catSet).sort()
      rows.push(toRow(scored, categories))
    }

    return {
      asOf,
      rows,
      stats: {
        archiveRowsParsed: parsed,
        candidates: candidates.length,
        observable: scoredPool.length,
        selected: rows.length,
      },
    }
  })
}

export function exoplanetShortlistToCsv(result: ExoplanetShortlistBuildResult): string {
  const header =
    '"Planet Name","RA (J2000.0)","Dec (J2000.0)","V Mag","Depth (%)","Period (d)","Transit Mid JD","Transit Duration (h)","Categories"'
  const lines = [header]
  for (const row of result.rows) {
    lines.push(
      [
        csvCell(row.name),
        csvCell(formatRaSexagesimal(row.raHours)),
        csvCell(formatDecSexagesimal(row.decDeg)),
        csvCell(row.vMag == null ? '' : row.vMag.toFixed(2)),
        csvCell(row.depthPct == null ? '' : row.depthPct.toFixed(3)),
        csvCell(row.periodDays == null ? '' : String(row.periodDays)),
        csvCell(row.transitMidJd == null ? '' : String(row.transitMidJd)),
        csvCell(row.transitDurationHours == null ? '' : row.transitDurationHours.toFixed(3)),
        csvCell((row.categories ?? []).join('|')),
      ].join(',')
    )
  }
  lines.push(`# as_of=${result.asOf}`)
  lines.push(
    `# stats=archive:${result.stats.archiveRowsParsed} candidates:${result.stats.candidates} observable:${result.stats.observable} selected:${result.stats.selected}`
  )
  return lines.join('\n') + '\n'
}

function csvCell(value: string): string {
  if (/[",\n]/.test(value)) return `"${value.replace(/"/g, '""')}"`
  return `"${value}"`
}
