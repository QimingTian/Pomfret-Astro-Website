import type { ExoplanetRow } from '@/lib/exoplanet/types'

export function pickExoplanetRow(
  catalog: ExoplanetRow[],
  query: string
): { ok: true; row: ExoplanetRow } | { ok: false; error: string } {
  const q = query.trim().toLowerCase()
  if (!q) return { ok: false, error: 'Enter an exoplanet name.' }
  const exact = catalog.find((r) => r.name.toLowerCase() === q)
  if (exact) return { ok: true, row: exact }
  const partial = catalog.filter((r) => r.name.toLowerCase().includes(q))
  if (partial.length === 1) return { ok: true, row: partial[0]! }
  if (partial.length === 0) {
    return { ok: false, error: `No exoplanet in the catalog matches "${query}".` }
  }
  return {
    ok: false,
    error: `Multiple matches for "${query}". Pick one from the list.`,
  }
}
