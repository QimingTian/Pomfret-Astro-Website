/**
 * Curated famous transit hosts / planets for Remote filters.
 * Names match NASA Exoplanet Archive `pl_name` when possible.
 */

const FAMOUS_EXOPLANET_NAMES: readonly string[] = [
  'HD 189733 b',
  'HD 209458 b',
  'WASP-12 b',
  'WASP-43 b',
  'WASP-33 b',
  'WASP-18 b',
  'WASP-76 b',
  'WASP-121 b',
  'TrES-2 b',
  'TrES-3 b',
  'TrES-4 b',
  'HAT-P-1 b',
  'HAT-P-7 b',
  'HAT-P-11 b',
  'HAT-P-32 b',
  'KELT-9 b',
  'KELT-16 b',
  'Kepler-1 b',
  'Kepler-2 b',
  'TOI-2109 b',
  'GJ 436 b',
  'GJ 1214 b',
  '55 Cnc e',
]

const FAMOUS_SET = new Set(FAMOUS_EXOPLANET_NAMES.map((n) => normalizeExoplanetName(n)))

export function normalizeExoplanetName(name: string): string {
  return name.trim().toUpperCase().replace(/\s+/g, ' ')
}

export function isFamousExoplanet(name: string): boolean {
  return FAMOUS_SET.has(normalizeExoplanetName(name))
}

export function famousExoplanetSeedNames(): readonly string[] {
  return FAMOUS_EXOPLANET_NAMES
}

export function famousExoplanetScoreBonus(name: string): number {
  return isFamousExoplanet(name) ? 10 : 0
}
