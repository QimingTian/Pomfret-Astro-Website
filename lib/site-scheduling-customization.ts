/**
 * Browser-safe scheduling customization settings.
 * Server ALS is registered from `lib/site-scheduling-customization-als.ts`.
 */

/** Keep literals here to avoid import cycles with target-altitude / weather-gate. */
const DEFAULT_MIN_ALTITUDE_DEG = 30
const DEFAULT_WEATHER_COVERAGE_FRACTION = 0.9

export type SiteSchedulingCustomizationSettings = {
  /** When false, planner / queue insight ignore moon avoidance. */
  moonAvoidanceEnabled: boolean
  /** Minimum target altitude (degrees) for scheduling and delivery gates. */
  minAltitudeDeg: number
  /** Required weather-permitted coverage of a session window (0–1). */
  weatherCoverageFraction: number
}

export function defaultSiteSchedulingCustomizationSettings(): SiteSchedulingCustomizationSettings {
  return {
    moonAvoidanceEnabled: true,
    minAltitudeDeg: DEFAULT_MIN_ALTITUDE_DEG,
    weatherCoverageFraction: DEFAULT_WEATHER_COVERAGE_FRACTION,
  }
}

const MIN_ALT_INPUT = 0
const MAX_ALT_INPUT = 90
const MIN_WEATHER_FRAC = 0.1
const MAX_WEATHER_FRAC = 1

function clampNumber(value: unknown, fallback: number, min: number, max: number): number {
  const n = typeof value === 'number' ? value : typeof value === 'string' ? Number(value) : NaN
  if (!Number.isFinite(n)) return fallback
  return Math.min(max, Math.max(min, n))
}

export function normalizeSiteSchedulingCustomizationSettings(
  raw: unknown
): SiteSchedulingCustomizationSettings {
  const base = defaultSiteSchedulingCustomizationSettings()
  if (!raw || typeof raw !== 'object') return base
  const o = raw as Record<string, unknown>
  return {
    moonAvoidanceEnabled:
      typeof o.moonAvoidanceEnabled === 'boolean' ? o.moonAvoidanceEnabled : base.moonAvoidanceEnabled,
    minAltitudeDeg: clampNumber(o.minAltitudeDeg, base.minAltitudeDeg, MIN_ALT_INPUT, MAX_ALT_INPUT),
    weatherCoverageFraction: clampNumber(
      o.weatherCoverageFraction,
      base.weatherCoverageFraction,
      MIN_WEATHER_FRAC,
      MAX_WEATHER_FRAC
    ),
  }
}

type AlsBridge = {
  getStore: () => SiteSchedulingCustomizationSettings | undefined
  run: <T>(settings: SiteSchedulingCustomizationSettings, fn: () => T) => T
}

let alsBridge: AlsBridge | null = null
let fallbackStack: SiteSchedulingCustomizationSettings[] = []

/** Called once from server-only `site-scheduling-customization-als.ts`. */
export function registerSchedulingCustomizationAls(bridge: AlsBridge): void {
  alsBridge = bridge
}

/** Run scheduling / reconcile work under a site’s customization settings. */
export function runWithSchedulingCustomization<T>(
  settings: SiteSchedulingCustomizationSettings,
  fn: () => T
): T {
  const normalized = normalizeSiteSchedulingCustomizationSettings(settings)
  if (alsBridge) return alsBridge.run(normalized, fn)
  fallbackStack.push(normalized)
  try {
    return fn()
  } finally {
    fallbackStack.pop()
  }
}

export async function runWithSchedulingCustomizationAsync<T>(
  settings: SiteSchedulingCustomizationSettings,
  fn: () => Promise<T>
): Promise<T> {
  const normalized = normalizeSiteSchedulingCustomizationSettings(settings)
  if (alsBridge) return alsBridge.run(normalized, fn)
  fallbackStack.push(normalized)
  try {
    return await fn()
  } finally {
    fallbackStack.pop()
  }
}

/** Active site settings for this async context, else hardcoded defaults. */
export function currentSchedulingCustomization(): SiteSchedulingCustomizationSettings {
  const fromAls = alsBridge?.getStore()
  if (fromAls) return fromAls
  return fallbackStack[fallbackStack.length - 1] ?? defaultSiteSchedulingCustomizationSettings()
}
