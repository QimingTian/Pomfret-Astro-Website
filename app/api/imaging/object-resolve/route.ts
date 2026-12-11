import { NextRequest } from 'next/server'
import { imagingCorsOptions, withImagingCors } from '@/lib/imaging-queue-auth'
import { runWithRequestSite } from '@/lib/imaging/run-with-request-site'
import { resolveSharplessTarget } from '@/lib/sharpless-catalog'

export const runtime = 'nodejs'

type ParsedResolvedObject = {
  canonicalName: string
  aliases: string[]
  raHours: number
  decDeg: number
}

function degreesToRaParts(raDeg: number) {
  const totalSeconds = (raDeg / 15) * 3600
  let hour = Math.floor(totalSeconds / 3600)
  let minute = Math.floor((totalSeconds - hour * 3600) / 60)
  let second = Number((totalSeconds - hour * 3600 - minute * 60).toFixed(2))
  if (second >= 60) { second -= 60; minute += 1 }
  if (minute >= 60) { minute -= 60; hour += 1 }
  if (hour >= 24) hour -= 24
  return { hour, minute, second }
}

function degreesToDecParts(decDeg: number) {
  const sign: '+' | '-' = decDeg >= 0 ? '+' : '-'
  const abs = Math.abs(decDeg)
  const totalSeconds = abs * 3600
  let degree = Math.floor(totalSeconds / 3600)
  let minute = Math.floor((totalSeconds - degree * 3600) / 60)
  let second = Number((totalSeconds - degree * 3600 - minute * 60).toFixed(2))
  if (second >= 60) { second -= 60; minute += 1 }
  if (minute >= 60) { minute -= 60; degree += 1 }
  return { sign, degree, minute, second }
}

function parseSesameXml(xml: string): ParsedResolvedObject | null {
  const raMatch = xml.match(/<jradeg>([^<]+)<\/jradeg>/i)
  const decMatch = xml.match(/<jdedeg>([^<]+)<\/jdedeg>/i)
  if (!raMatch || !decMatch) return null

  const raDeg = Number(raMatch[1])
  const decDeg = Number(decMatch[1])
  if (!Number.isFinite(raDeg) || !Number.isFinite(decDeg)) return null

  const canonicalName =
    xml.match(/<oname>([^<]+)<\/oname>/i)?.[1]?.trim() ??
    xml.match(/<name>([^<]+)<\/name>/i)?.[1]?.trim() ??
    'Unknown target'

  const aliases = Array.from(xml.matchAll(/<alias>([^<]+)<\/alias>/gi))
    .map((m) => m[1]?.trim())
    .filter((v): v is string => Boolean(v))
    .slice(0, 12)

  return {
    canonicalName,
    aliases,
    raHours: Number((raDeg / 15).toFixed(8)),
    decDeg: Number(decDeg.toFixed(8)),
  }
}

export function OPTIONS() {
  return imagingCorsOptions()
}

const RESOLVER_TIMEOUT_MS = 4_000

async function fetchWithTimeout(url: string, accept: string): Promise<Response> {
  return fetch(url, {
    method: 'GET',
    headers: { Accept: accept },
    cache: 'no-store',
    signal: AbortSignal.timeout(RESOLVER_TIMEOUT_MS),
  })
}

async function resolveViaSesame(url: string): Promise<{ parsed: ParsedResolvedObject | null; httpOk: boolean }> {
  const res = await fetchWithTimeout(url, 'application/xml,text/xml;q=0.9,*/*;q=0.8')
  if (!res.ok) return { parsed: null, httpOk: false }
  const xml = await res.text()
  return { parsed: parseSesameXml(xml), httpOk: true }
}

/** STScI MAST Name Lookup — caches SIMBAD/NED results and stays fast when CDS is degraded. */
async function resolveViaMast(query: string): Promise<{ parsed: ParsedResolvedObject | null; httpOk: boolean }> {
  const payload = JSON.stringify({
    service: 'Mast.Name.Lookup',
    params: { input: query, format: 'json' },
  })
  const url = `https://mast.stsci.edu/api/v0/invoke?request=${encodeURIComponent(payload)}`
  const res = await fetchWithTimeout(url, 'application/json')
  if (!res.ok) return { parsed: null, httpOk: false }
  const data = (await res.json().catch(() => null)) as {
    resolvedCoordinate?: Array<{ canonicalName?: string; ra?: number; decl?: number }>
  } | null
  const first = data?.resolvedCoordinate?.[0]
  const raDeg = Number(first?.ra)
  const decDeg = Number(first?.decl)
  if (!first || !Number.isFinite(raDeg) || !Number.isFinite(decDeg)) {
    return { parsed: null, httpOk: true }
  }
  return {
    httpOk: true,
    parsed: {
      canonicalName: first.canonicalName?.trim() || query,
      aliases: [],
      raHours: Number((raDeg / 15).toFixed(8)),
      decDeg: Number(decDeg.toFixed(8)),
    },
  }
}

/** Caltech NED ObjectLookup — extra backup for galaxies and extragalactic catalogs. */
async function resolveViaNed(query: string): Promise<{ parsed: ParsedResolvedObject | null; httpOk: boolean }> {
  const url = `https://ned.ipac.caltech.edu/srs/ObjectLookup?name=${encodeURIComponent(query)}`
  const res = await fetchWithTimeout(url, 'application/json')
  if (!res.ok) return { parsed: null, httpOk: false }
  const data = (await res.json().catch(() => null)) as {
    Preferred?: { Name?: string; Position?: { RA?: number; Dec?: number } }
  } | null
  const pos = data?.Preferred?.Position
  const raDeg = Number(pos?.RA)
  const decDeg = Number(pos?.Dec)
  if (!pos || !Number.isFinite(raDeg) || !Number.isFinite(decDeg)) {
    return { parsed: null, httpOk: true }
  }
  return {
    httpOk: true,
    parsed: {
      canonicalName: data?.Preferred?.Name?.trim() || query,
      aliases: [],
      raHours: Number((raDeg / 15).toFixed(8)),
      decDeg: Number(decDeg.toFixed(8)),
    },
  }
}

/**
 * Race a batch of resolvers and return the first one that yields coordinates.
 * Unlike `Promise.any` on raw promises, a resolver returning `null` (not found) does not
 * block or win over a sibling that finds coordinates.
 */
async function raceResolvers(
  tasks: Array<() => Promise<{ parsed: ParsedResolvedObject | null; httpOk: boolean }>>
): Promise<{ parsed: ParsedResolvedObject | null; sawHttpOk: boolean }> {
  let sawHttpOk = false
  return new Promise((resolve) => {
    let pending = tasks.length
    if (pending === 0) {
      resolve({ parsed: null, sawHttpOk: false })
      return
    }
    let settled = false
    for (const task of tasks) {
      task()
        .then((res) => {
          if (res.httpOk) sawHttpOk = true
          if (!settled && res.parsed) {
            settled = true
            resolve({ parsed: res.parsed, sawHttpOk })
            return
          }
        })
        .catch(() => {
          /* ignore individual mirror error */
        })
        .finally(() => {
          pending -= 1
          if (!settled && pending === 0) {
            settled = true
            resolve({ parsed: null, sawHttpOk })
          }
        })
    }
  })
}

export async function GET(request: NextRequest) {
  return runWithRequestSite(request, async () => {
    const query = request.nextUrl.searchParams.get('query')?.trim() ?? ''
    if (!query) {
      return withImagingCors({ ok: false as const, error: 'query is required' }, 400)
    }
    if (query.length > 120) {
      return withImagingCors({ ok: false as const, error: 'query is too long' }, 400)
    }

    const localSharpless = resolveSharplessTarget(query)
    if (localSharpless) {
      return withImagingCors({
        ok: true as const,
        object: {
          query,
          ...localSharpless,
          ra: degreesToRaParts(localSharpless.raHours * 15),
          dec: degreesToDecParts(localSharpless.decDeg),
        },
      })
    }

    const strasbourgUrl = `https://cdsweb.u-strasbg.fr/cgi-bin/nph-sesame/-oxp/~SNV?${encodeURIComponent(query)}`
    const harvardUrl = `https://vizier.cfa.harvard.edu/viz-bin/nph-sesame/-oxp/~SNV?${encodeURIComponent(query)}`

    // Primary race: CDS Strasbourg Sesame + STScI MAST (fast even when CDS is down/degraded).
    const primary = await raceResolvers([
      () => resolveViaSesame(strasbourgUrl),
      () => resolveViaMast(query),
    ])
    let parsed = primary.parsed
    let sawHttpOk = primary.sawHttpOk

    // Secondary backup race if primary did not resolve: Harvard CfA Sesame + Caltech NED.
    if (!parsed) {
      const backup = await raceResolvers([
        () => resolveViaSesame(harvardUrl),
        () => resolveViaNed(query),
      ])
      parsed = backup.parsed
      sawHttpOk = sawHttpOk || backup.sawHttpOk
    }

    if (parsed) {
      return withImagingCors({
        ok: true as const,
        object: {
          query,
          canonicalName: parsed.canonicalName,
          aliases: parsed.aliases,
          raHours: parsed.raHours,
          decDeg: parsed.decDeg,
          ra: degreesToRaParts(parsed.raHours * 15),
          dec: degreesToDecParts(parsed.decDeg),
        },
      })
    }

    const status = sawHttpOk ? 404 : 502
    const error = sawHttpOk
      ? 'Target not found. Try a name like M31, NGC 7000, or IC 434.'
      : 'Catalog lookup unavailable right now.'
    return withImagingCors({ ok: false as const, error }, status)
  })
}
