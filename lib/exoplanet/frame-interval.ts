/** Allowed WaitForTimeSpan gaps for exoplanet frames (seconds). */
export const EXOPLANET_FRAME_INTERVAL_SECONDS = [10, 30, 60, 120, 180] as const

export type ExoplanetFrameIntervalSeconds = (typeof EXOPLANET_FRAME_INTERVAL_SECONDS)[number]

export const EXOPLANET_FRAME_INTERVAL_SECONDS_DEFAULT: ExoplanetFrameIntervalSeconds = 30

export function isExoplanetFrameIntervalSeconds(
  value: unknown
): value is ExoplanetFrameIntervalSeconds {
  return (
    typeof value === 'number' &&
    Number.isInteger(value) &&
    (EXOPLANET_FRAME_INTERVAL_SECONDS as readonly number[]).includes(value)
  )
}

export function normalizeExoplanetFrameIntervalSeconds(
  input: unknown
): ExoplanetFrameIntervalSeconds | null | undefined {
  if (input === undefined) return undefined
  if (input === null) return null
  const n = typeof input === 'number' ? input : Number(input)
  if (!Number.isFinite(n)) return null
  const rounded = Math.round(n)
  return isExoplanetFrameIntervalSeconds(rounded) ? rounded : null
}

export function resolveExoplanetFrameIntervalSeconds(input: unknown): ExoplanetFrameIntervalSeconds {
  const normalized = normalizeExoplanetFrameIntervalSeconds(input)
  if (isExoplanetFrameIntervalSeconds(normalized)) return normalized
  return EXOPLANET_FRAME_INTERVAL_SECONDS_DEFAULT
}

export function exoplanetFrameIntervalLabel(seconds: number): string {
  if (seconds < 60) return `${seconds} s`
  const m = seconds / 60
  return Number.isInteger(m) ? `${m} min` : `${m.toFixed(1)} min`
}
