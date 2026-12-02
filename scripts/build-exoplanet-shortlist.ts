#!/usr/bin/env tsx
import { mkdir, writeFile } from 'node:fs/promises'
import path from 'node:path'

import { OBSERVATORY_SITES, isObservatorySiteId, type ObservatorySiteId } from '@/lib/observatory-sites'
import {
  buildExoplanetShortlist,
  exoplanetShortlistToCsv,
  exoplanetCatalogRelativePath,
} from '@/lib/exoplanet/shortlist'

function parseSiteArg(argv: string[]): ObservatorySiteId[] {
  const siteFlag = argv.find((a) => a.startsWith('--site='))
  if (siteFlag) {
    const id = siteFlag.slice('--site='.length).trim()
    if (!isObservatorySiteId(id)) {
      throw new Error(`Unknown site "${id}". Use: ${OBSERVATORY_SITES.map((s) => s.id).join(', ')}`)
    }
    return [id]
  }
  return OBSERVATORY_SITES.map((s) => s.id)
}

async function main() {
  const sites = parseSiteArg(process.argv.slice(2))
  for (const siteId of sites) {
    const outPath = path.join(process.cwd(), exoplanetCatalogRelativePath(siteId))
    await mkdir(path.dirname(outPath), { recursive: true })
    console.log(`Building exoplanet shortlist for ${siteId}…`)
    const result = await buildExoplanetShortlist(new Date(), siteId)
    const csv = exoplanetShortlistToCsv(result)
    await writeFile(outPath, csv, 'utf-8')
    console.log(`Wrote ${result.stats.selected} planets → ${outPath}`)
    console.log(JSON.stringify({ siteId, ...result.stats }, null, 2))
  }
}

main().catch((err) => {
  console.error(err)
  process.exit(1)
})
