import {
  DEFAULT_OBSERVATORY_SITE_ID,
  type ObservatorySite,
  type ObservatorySiteId,
} from '@/lib/observatory-sites'
import { currentObservatorySite } from '@/lib/observatory-site-scope'
import { decPassesMeridianAlt, passesFaintestMagGate } from '@/lib/variable-star/vsx'

export type ExoplanetCandidate = {
  name: string
  raDeg: number
  decDeg: number
  vMag: number | null
  depthPct: number | null
  periodDays: number | null
  transitMidJd: number | null
  transitDurationHours: number | null
}

const ARCHIVE_COLUMNS = [
  'pl_name',
  'ra',
  'dec',
  'sy_vmag',
  'pl_trandep',
  'pl_orbper',
  'pl_tranmid',
  'pl_trandur',
  'pl_rade',
  'st_rad',
].join(',')

/** NASA Exoplanet Archive TAP: confirmed default solutions that transit. */
export function nasaExoplanetArchiveTapUrl(): string {
  const query =
    `select+${ARCHIVE_COLUMNS}+from+ps+where+tran_flag=1+and+default_flag=1` +
    `+and+pl_orbper+is+not+null+and+pl_tranmid+is+not+null+and+pl_trandur+is+not+null`
  return `https://exoplanetarchive.ipac.caltech.edu/TAP/sync?query=${query}&format=csv`
}

export function exoplanetCatalogRelativePath(siteId: ObservatorySiteId | string): string {
  if (siteId === DEFAULT_OBSERVATORY_SITE_ID || siteId === 'pomfret') {
    return 'Exoplanets/index.csv'
  }
  return `Exoplanets/index.${siteId}.csv`
}

function parseCsvLine(line: string): string[] {
  const out: string[] = []
  let cur = ''
  let inQuotes = false
  for (let i = 0; i < line.length; i++) {
    const c = line[i]
    if (c === '"') {
      inQuotes = !inQuotes
    } else if (c === ',' && !inQuotes) {
      out.push(cur)
      cur = ''
    } else {
      cur += c
    }
  }
  out.push(cur)
  return out.map((s) => {
    const t = s.trim()
    if (t.startsWith('"') && t.endsWith('"')) return t.slice(1, -1).replace(/""/g, '"')
    return t
  })
}

function num(raw: string | undefined): number | null {
  if (raw == null) return null
  const s = String(raw).trim()
  if (!s) return null
  const v = Number(s)
  return Number.isFinite(v) ? v : null
}

/**
 * Transit depth percent. Prefer `pl_trandep` (already %). Else (Rp/R*)^2 * 100 from radii.
 */
export function estimateDepthPct(opts: {
  trandep: number | null
  plRade: number | null
  stRad: number | null
}): number | null {
  if (opts.trandep != null && opts.trandep > 0) return opts.trandep
  if (opts.plRade != null && opts.stRad != null && opts.stRad > 0) {
    const rpRs = (opts.plRade / 109.2) / opts.stRad
    if (rpRs > 0) return rpRs * rpRs * 100
  }
  return null
}

/** `pl_trandur` from Archive is hours. */
export function archiveRowToCandidate(
  row: Record<string, string>,
  site: ObservatorySite = currentObservatorySite()
): ExoplanetCandidate | null {
  const name = (row.pl_name ?? '').trim()
  if (!name) return null
  const raDeg = num(row.ra)
  const decDeg = num(row.dec)
  if (raDeg == null || decDeg == null) return null
  if (!decPassesMeridianAlt(decDeg, site)) return null

  const vMag = num(row.sy_vmag)
  if (vMag == null || !passesFaintestMagGate(vMag)) return null

  const periodDays = num(row.pl_orbper)
  const transitMidJd = num(row.pl_tranmid)
  const transitDurationHours = num(row.pl_trandur)
  if (!(periodDays != null && periodDays > 0)) return null
  if (!(transitMidJd != null && Number.isFinite(transitMidJd))) return null
  if (!(transitDurationHours != null && transitDurationHours > 0)) return null

  const depthPct = estimateDepthPct({
    trandep: num(row.pl_trandep),
    plRade: num(row.pl_rade),
    stRad: num(row.st_rad),
  })

  return {
    name,
    raDeg,
    decDeg,
    vMag,
    depthPct,
    periodDays,
    transitMidJd,
    transitDurationHours,
  }
}

export async function fetchNasaExoplanetArchiveCsv(): Promise<string> {
  const url = nasaExoplanetArchiveTapUrl()
  const res = await fetch(url, { cache: 'no-store' })
  if (!res.ok) throw new Error(`NASA Exoplanet Archive HTTP ${res.status}`)
  return await res.text()
}

export function parseNasaExoplanetArchiveCsv(
  text: string,
  site: ObservatorySite = currentObservatorySite()
): { parsed: number; candidates: ExoplanetCandidate[] } {
  const lines = text.split(/\r?\n/).filter((l) => {
    const t = l.trim()
    return t.length > 0 && !t.startsWith('#')
  })
  if (lines.length < 2) return { parsed: 0, candidates: [] }
  const header = parseCsvLine(lines[0]).map((h) => h.toLowerCase())
  const col = (name: string) => header.indexOf(name)
  const idx = {
    pl_name: col('pl_name'),
    ra: col('ra'),
    dec: col('dec'),
    sy_vmag: col('sy_vmag'),
    pl_trandep: col('pl_trandep'),
    pl_orbper: col('pl_orbper'),
    pl_tranmid: col('pl_tranmid'),
    pl_trandur: col('pl_trandur'),
    pl_rade: col('pl_rade'),
    st_rad: col('st_rad'),
  }
  if (idx.pl_name < 0 || idx.ra < 0 || idx.dec < 0) {
    throw new Error('NASA Exoplanet Archive CSV missing required columns')
  }
  const candidates: ExoplanetCandidate[] = []
  let parsed = 0
  for (let i = 1; i < lines.length; i++) {
    const cols = parseCsvLine(lines[i])
    const get = (j: number) => (j >= 0 ? cols[j] ?? '' : '')
    parsed += 1
    const row: Record<string, string> = {
      pl_name: get(idx.pl_name),
      ra: get(idx.ra),
      dec: get(idx.dec),
      sy_vmag: get(idx.sy_vmag),
      pl_trandep: get(idx.pl_trandep),
      pl_orbper: get(idx.pl_orbper),
      pl_tranmid: get(idx.pl_tranmid),
      pl_trandur: get(idx.pl_trandur),
      pl_rade: get(idx.pl_rade),
      st_rad: get(idx.st_rad),
    }
    const c = archiveRowToCandidate(row, site)
    if (c) candidates.push(c)
  }
  return { parsed, candidates }
}
