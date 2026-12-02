/** Allowed WaitForTimeSpan gaps between variable-star frames (Remote UI). */
export const VARIABLE_STAR_FRAME_INTERVAL_MINUTES = [2, 3, 4, 5, 6, 7, 8, 9, 10] as const

export type VariableStarFrameIntervalMinutes = (typeof VARIABLE_STAR_FRAME_INTERVAL_MINUTES)[number]

/** Default when the member has not picked an interval yet / legacy queue rows. */
export const VARIABLE_STAR_FRAME_INTERVAL_MINUTES_DEFAULT: VariableStarFrameIntervalMinutes = 5

export function isVariableStarFrameIntervalMinutes(
  value: unknown
): value is VariableStarFrameIntervalMinutes {
  return (
    typeof value === 'number' &&
    Number.isInteger(value) &&
    (VARIABLE_STAR_FRAME_INTERVAL_MINUTES as readonly number[]).includes(value)
  )
}

/** Parse Remote/API input; returns null when present but invalid. */
export function normalizeVariableStarFrameIntervalMinutes(
  input: unknown
): VariableStarFrameIntervalMinutes | null | undefined {
  if (input === undefined) return undefined
  if (input === null) return null
  const n = typeof input === 'number' ? input : Number(input)
  if (!Number.isFinite(n)) return null
  const rounded = Math.round(n)
  return isVariableStarFrameIntervalMinutes(rounded) ? rounded : null
}

export function variableStarFrameIntervalSeconds(minutes: number): number {
  return minutes * 60
}

/** Resolve minutes for sequence fill: valid pick, else default. */
export function resolveVariableStarFrameIntervalMinutes(
  input: unknown
): VariableStarFrameIntervalMinutes {
  const normalized = normalizeVariableStarFrameIntervalMinutes(input)
  if (isVariableStarFrameIntervalMinutes(normalized)) return normalized
  return VARIABLE_STAR_FRAME_INTERVAL_MINUTES_DEFAULT
}
