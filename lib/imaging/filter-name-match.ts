/** Match NINA filename filter tokens to queue/project filter names (H vs Ha, etc.). */

export function normalizeImagingFilterKey(name: string): string {
  return name.trim().toUpperCase().replace(/[^A-Z0-9]/g, '')
}

/** Collapse common Ha / OIII / SII filename tokens onto short queue filter ids. */
export function canonicalImagingFilterKey(name: string): string {
  const k = normalizeImagingFilterKey(name)
  if (!k) return k
  if (k === 'H' || k === 'HA' || k === 'HALPHA' || (k.startsWith('HA') && k.length <= 4)) return 'H'
  if (k === 'O' || k === 'OIII' || k === 'O3') return 'O'
  if (k === 'S' || k === 'SII' || k === 'S2') return 'S'
  if (k.length === 1) return k
  return k
}

export function imagingFilterKeysEqual(a: string, b: string): boolean {
  const da = normalizeImagingFilterKey(a)
  const db = normalizeImagingFilterKey(b)
  if (da === db) return true
  return canonicalImagingFilterKey(a) === canonicalImagingFilterKey(b)
}

export function resolveProjectFilterName(
  projectFilterNames: readonly string[],
  parsedName: string
): string | null {
  const direct = projectFilterNames.find((f) => imagingFilterKeysEqual(f, parsedName))
  return direct ?? null
}