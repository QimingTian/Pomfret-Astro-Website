import { readFile } from 'fs/promises'
import path from 'path'

import {
  DEFAULT_OBSERVATORY_SITE_ID,
  isObservatorySiteId,
  type ObservatorySiteId,
} from '@/lib/observatory-sites'
import { currentObservatorySiteId } from '@/lib/observatory-site-scope'
import { exoplanetCatalogRelativePath } from '@/lib/exoplanet/archive'
import {
  parseDecDegSexagesimal,
  parseRaHoursSexagesimal,
} from '@/lib/variable-star-catalog'
import type { ExoplanetRow } from '@/lib/exoplanet/types'

export type { ExoplanetRow } from '@/lib/exoplanet/types'

const cacheBySite = new Map<string, ExoplanetRow[]>()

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
    if (t.startsWith('"') && t.endsWith('"')) {
      return t.slice(1, -1).replace(/""/g, '"')
    }
    return t
  })
}

function parseNum(raw: string | undefined): number | null {
  if (raw == null) return null
  const s = String(raw).trim()
  if (!s) return null
  const v = Number(s)
  return Number.isFinite(v) ? v : null
}

function parseIndexCsv(text: string): ExoplanetRow[] {
  const lines = text.split(/\r?\n/).filter((l) => {
    const t = l.trim()
    return t.length > 0 && !t.startsWith('#')
  })
  if (lines.length < 2) return []
  const header = parseCsvLine(lines[0])
  const idxName = header.findIndex((h) => h === 'Planet Name')
  const idxRa = header.findIndex((h) => h === 'RA (J2000.0)')
  const idxDec = header.findIndex((h) => h === 'Dec (J2000.0)')
  const idxV = header.findIndex((h) => h === 'V Mag')
  const idxDepth = header.findIndex((h) => h === 'Depth (%)')
  const idxPeriod = header.findIndex((h) => h === 'Period (d)')
  const idxMid = header.findIndex((h) => h === 'Transit Mid JD')
  const idxDur = header.findIndex((h) => h === 'Transit Duration (h)')
  const idxCategories = header.findIndex((h) => h === 'Categories')
  if (idxName === -1 || idxRa === -1 || idxDec === -1) return []

  const out: ExoplanetRow[] = []
  const seen = new Set<string>()
  for (let i = 1; i < lines.length; i++) {
    const cols = parseCsvLine(lines[i])
    const name = cols[idxName]?.trim()
    const raStr = cols[idxRa]?.trim()
    const decStr = cols[idxDec]?.trim()
    if (!name || !raStr || !decStr) continue
    const raHours = parseRaHoursSexagesimal(raStr)
    const decDeg = parseDecDegSexagesimal(decStr)
    if (raHours == null || decDeg == null) continue
    if (seen.has(name)) continue
    seen.add(name)
    const categoriesRaw = idxCategories >= 0 ? String(cols[idxCategories] ?? '').trim() : ''
    const categories =
      categoriesRaw.length > 0
        ? categoriesRaw.split('|').map((c) => c.trim()).filter(Boolean)
        : undefined
    out.push({
      name,
      raHours,
      decDeg,
      vMag: parseNum(idxV >= 0 ? cols[idxV] : undefined),
      depthPct: parseNum(idxDepth >= 0 ? cols[idxDepth] : undefined),
      periodDays: parseNum(idxPeriod >= 0 ? cols[idxPeriod] : undefined),
      transitMidJd: parseNum(idxMid >= 0 ? cols[idxMid] : undefined),
      transitDurationHours: parseNum(idxDur >= 0 ? cols[idxDur] : undefined),
      categories,
    })
  }
  return out
}

function resolveSiteId(siteId?: ObservatorySiteId | string | null): ObservatorySiteId {
  if (siteId && isObservatorySiteId(siteId)) return siteId
  const current = currentObservatorySiteId()
  return isObservatorySiteId(current) ? current : DEFAULT_OBSERVATORY_SITE_ID
}

async function readCatalogCsv(siteId: ObservatorySiteId): Promise<string> {
  const rel = exoplanetCatalogRelativePath(siteId)
  const candidates =
    siteId === 'cygnus'
      ? [
          path.join(process.cwd(), 'Exoplanets', 'index.cygnus.csv'),
          path.join(process.cwd(), '..', 'Exoplanets', 'index.cygnus.csv'),
          path.join(process.cwd(), rel),
        ]
      : [
          path.join(process.cwd(), 'Exoplanets', 'index.csv'),
          path.join(process.cwd(), '..', 'Exoplanets', 'index.csv'),
          path.join(process.cwd(), rel),
        ]
  for (const csvPath of candidates) {
    try {
      return await readFile(csvPath, 'utf-8')
    } catch (e) {
      if ((e as NodeJS.ErrnoException).code !== 'ENOENT') throw e
    }
  }
  throw new Error(
    `Exoplanet catalog missing (${rel}). Run npm run build:exoplanet-shortlist or deploy Exoplanets/index*.csv.`
  )
}

export async function loadExoplanetCatalog(
  siteId?: ObservatorySiteId | string | null
): Promise<ExoplanetRow[]> {
  const id = resolveSiteId(siteId)
  const cached = cacheBySite.get(id)
  if (cached) return cached
  const raw = await readCatalogCsv(id)
  const rows = parseIndexCsv(raw)
  cacheBySite.set(id, rows)
  return rows
}

export function clearExoplanetCatalogCache(siteId?: ObservatorySiteId | string | null): void {
  if (siteId == null) {
    cacheBySite.clear()
    return
  }
  cacheBySite.delete(resolveSiteId(siteId))
}
