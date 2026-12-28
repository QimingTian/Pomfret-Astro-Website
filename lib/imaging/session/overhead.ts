import { hourAngleDeg, localSiderealTimeHours } from '@/lib/mount-gem-angles'

/** DSO / project base overhead when imaging is ≥ 1 hour (no cooling). */
export const DSO_SESSION_OVERHEAD_SEC = 50 * 60

/**
 * Imaging below this threshold uses {@link DSO_SHORT_SESSION_OVERHEAD_SEC} as the base
 * instead of {@link DSO_SESSION_OVERHEAD_SEC}. Strictly less than one hour.
 */
export const DSO_SHORT_SESSION_IMAGING_THRESHOLD_SEC = 60 * 60

/** DSO / project base overhead when imaging is under one hour (no cooling). */
export const DSO_SHORT_SESSION_OVERHEAD_SEC = 15 * 60

/** Extra when the planned session block crosses the local meridian. */
export const DSO_MERIDIAN_FLIP_OVERHEAD_SEC = 15 * 60

/** Extra per filter beyond the first (filter change + refocus). */
export const DSO_EXTRA_FILTER_OVERHEAD_SEC = 5 * 60

/** Extra scheduling allowance for a DSO sub-session with dithering enabled. */
export const DSO_DITHER_OVERHEAD_SEC = 5 * 60

/** Added when CoolCamera runs (target °C set). No Cooling omits this. */
export const DSO_COOLING_OVERHEAD_SEC = 10 * 60

/** @deprecated Use {@link DSO_COOLING_OVERHEAD_SEC}; kept for older imports. */
export const DSO_NO_COOLING_OVERHEAD_CREDIT_SEC = DSO_COOLING_OVERHEAD_SEC

/** Base overhead only — short sessions (< 1 h imaging) get 15 min; otherwise 50 min. */
export function dsoSessionBaseOverheadSeconds(imagingSeconds: number): number {
  const imaging = Number.isFinite(imagingSeconds) ? Math.max(0, imagingSeconds) : 0
  return imaging < DSO_SHORT_SESSION_IMAGING_THRESHOLD_SEC
    ? DSO_SHORT_SESSION_OVERHEAD_SEC
    : DSO_SESSION_OVERHEAD_SEC
}

/**
 * Cooler settle allowance. `null` = No Cooling (0).
 * Number or `undefined` (legacy default) = cooled (+10 min).
 */
export function dsoCoolingOverheadSeconds(cameraCoolingTempC?: number | null): number {
  return cameraCoolingTempC === null ? 0 : DSO_COOLING_OVERHEAD_SEC
}

/** Variable star: total = (N × 0.5 h block) + overhead; stripped when building NINA JSON. */
export const VARIABLE_STAR_SESSION_OVERHEAD_SEC = 30 * 60

/** Extra when the planned variable-star block crosses the local meridian. */
export const VARIABLE_STAR_MERIDIAN_FLIP_OVERHEAD_SEC = DSO_MERIDIAN_FLIP_OVERHEAD_SEC

export type VariableStarOverheadInput = {
  /** Target RA (hours). With startMs, enables meridian-flip overhead. */
  raHours?: number
  /** Planned session start (ms). Without this, meridian flip is not added. */
  startMs?: number
  /** Imaging block seconds (N × 0.5 h). Used with startMs for meridian detection. */
  blockSeconds?: number
  /**
   * Target °C (+{@link DSO_COOLING_OVERHEAD_SEC}), or `null` for No Cooling (no add-on).
   * `undefined` keeps the cooled-session overhead, matching DSO.
   */
  cameraCoolingTempC?: number | null
}

export function variableStarSessionOverheadSeconds(input: VariableStarOverheadInput = {}): number {
  const base = VARIABLE_STAR_SESSION_OVERHEAD_SEC + dsoCoolingOverheadSeconds(input.cameraCoolingTempC)
  const blockSec =
    input.blockSeconds != null && Number.isFinite(input.blockSeconds)
      ? Math.max(0, input.blockSeconds)
      : 0
  const startMs = input.startMs
  const raHours = input.raHours
  if (
    startMs == null ||
    !Number.isFinite(startMs) ||
    raHours == null ||
    !Number.isFinite(raHours)
  ) {
    return base
  }
  const provisionalEndMs = startMs + (blockSec + base) * 1000
  const flip = sessionCrossesMeridian(raHours, startMs, provisionalEndMs)
    ? VARIABLE_STAR_MERIDIAN_FLIP_OVERHEAD_SEC
    : 0
  return base + flip
}

export function variableStarSessionDurationSeconds(input: {
  blockHours: number
  raHours?: number
  startMs?: number
  cameraCoolingTempC?: number | null
}): number {
  const blockSec = Math.max(0, input.blockHours) * 3600
  return (
    blockSec +
    variableStarSessionOverheadSeconds({
      raHours: input.raHours,
      startMs: input.startMs,
      blockSeconds: blockSec,
      cameraCoolingTempC: input.cameraCoolingTempC,
    })
  )
}

function variableStarBlockHoursMatchingTotal(
  totalSec: number,
  opts: { raHours?: number; startMs?: number; cameraCoolingTempC?: number | null }
): number | null {
  for (let halves = 1; halves <= 48; halves += 1) {
    const blockHours = halves * 0.5
    const expected = variableStarSessionDurationSeconds({
      blockHours,
      raHours: opts.raHours,
      startMs: opts.startMs,
      cameraCoolingTempC: opts.cameraCoolingTempC,
    })
    if (Math.abs(totalSec - expected) <= 1) return blockHours
  }
  return null
}

/** Reverse client total duration → block hours when it matches a valid ladder step. */
export function variableStarBlockHoursFromTotalSeconds(
  totalSec: number,
  opts?: { raHours?: number; startMs?: number; cameraCoolingTempC?: number | null }
): number | null {
  if (!Number.isFinite(totalSec) || totalSec <= 0) return null
  const matched = variableStarBlockHoursMatchingTotal(totalSec, {
    raHours: opts?.raHours,
    startMs: opts?.startMs,
    cameraCoolingTempC: opts?.cameraCoolingTempC,
  })
  if (matched != null) return matched
  // Sessions stored before variable-star estimates included the cooling allowance.
  if (opts?.cameraCoolingTempC !== null) {
    return variableStarBlockHoursMatchingTotal(totalSec, {
      raHours: opts?.raHours,
      startMs: opts?.startMs,
      cameraCoolingTempC: null,
    })
  }
  return null
}

export type DsoOverheadFilterPlan = {
  filterName: string
  exposureSeconds: number
  count: number
}

export type DsoSessionOverheadInput = {
  filterPlans: DsoOverheadFilterPlan[]
  ditherEnabled?: boolean
  /**
   * Target °C (+{@link DSO_COOLING_OVERHEAD_SEC}), or `null` for No Cooling (no add-on).
   * `undefined` keeps the cooled-session overhead (legacy / default).
   */
  cameraCoolingTempC?: number | null
  /** Target RA (hours). With startMs, enables meridian-flip overhead. */
  raHours?: number
  /** Planned session start (ms). Without this, meridian flip is not added. */
  startMs?: number
  /**
   * Pure imaging seconds. Defaults to Σ(count × exposure).
   * Used with startMs to build the provisional end for meridian detection.
   */
  imagingSeconds?: number
}

/** Distinct filters that still have at least one frame in this session. */
export function distinctFiltersWithFrames(filterPlans: DsoOverheadFilterPlan[]): number {
  const names = new Set<string>()
  for (const p of filterPlans) {
    if (p.count > 0 && p.filterName) names.add(p.filterName)
  }
  return names.size
}

/**
 * True when local hour angle crosses the meridian (HA sign change / through 0°)
 * during [startMs, endMs]. Samples the window (HA moves ~15°/h).
 */
export function sessionCrossesMeridian(raHours: number, startMs: number, endMs: number): boolean {
  if (!Number.isFinite(raHours) || !Number.isFinite(startMs) || !Number.isFinite(endMs)) return false
  if (endMs <= startMs) return false

  const sampleStepMs = 5 * 60 * 1000
  const times: number[] = []
  for (let t = startMs; t < endMs; t += sampleStepMs) times.push(t)
  times.push(endMs)

  let prevHa: number | null = null
  for (const t of times) {
    const ha = hourAngleDeg(raHours, localSiderealTimeHours(new Date(t)))
    if (prevHa != null) {
      // Meridian transit: HA goes east→west through 0° (or west→east).
      if ((prevHa < 0 && ha >= 0) || (prevHa > 0 && ha <= 0)) return true
    }
    prevHa = ha
  }
  return false
}

export function imagingSecondsFromFilterPlans(filterPlans: DsoOverheadFilterPlan[]): number {
  return filterPlans.reduce((sum, p) => sum + Math.max(0, p.count) * Math.max(0, p.exposureSeconds), 0)
}

/**
 * DSO / project session overhead:
 *   50 min base when imaging ≥ 1 h; 15 min base when imaging < 1 h
 * + 10 min when cooling is enabled (`cameraCoolingTempC !== null`)
 * + 5 min × (distinctFilters − 1) when more than one filter
 * + 5 min when dithering is enabled
 * + 15 min if the provisional session crosses the meridian
 *
 * Without startMs or raHours, meridian flip is omitted (form / queue submit estimates).
 */
export function dsoSessionOverheadSeconds(input: DsoSessionOverheadInput): number {
  const imaging =
    input.imagingSeconds != null && Number.isFinite(input.imagingSeconds)
      ? Math.max(0, input.imagingSeconds)
      : imagingSecondsFromFilterPlans(input.filterPlans)
  const filterCount = distinctFiltersWithFrames(input.filterPlans)
  const filterExtra =
    filterCount > 1 ? (filterCount - 1) * DSO_EXTRA_FILTER_OVERHEAD_SEC : 0
  const baseAndFilters = Math.max(
    0,
    dsoSessionBaseOverheadSeconds(imaging) +
      dsoCoolingOverheadSeconds(input.cameraCoolingTempC) +
      filterExtra +
      (input.ditherEnabled === true ? DSO_DITHER_OVERHEAD_SEC : 0)
  )

  const startMs = input.startMs
  const raHours = input.raHours
  if (
    startMs == null ||
    !Number.isFinite(startMs) ||
    raHours == null ||
    !Number.isFinite(raHours)
  ) {
    return baseAndFilters
  }

  const provisionalEndMs = startMs + (imaging + baseAndFilters) * 1000
  const flip = sessionCrossesMeridian(raHours, startMs, provisionalEndMs)
    ? DSO_MERIDIAN_FLIP_OVERHEAD_SEC
    : 0
  return baseAndFilters + flip
}

export function dsoSessionDurationSeconds(input: DsoSessionOverheadInput): number {
  const imaging =
    input.imagingSeconds != null && Number.isFinite(input.imagingSeconds)
      ? Math.max(0, input.imagingSeconds)
      : imagingSecondsFromFilterPlans(input.filterPlans)
  if (imaging <= 0 && distinctFiltersWithFrames(input.filterPlans) === 0) {
    return dsoSessionOverheadSeconds({ ...input, imagingSeconds: 0, filterPlans: input.filterPlans })
  }
  return imaging + dsoSessionOverheadSeconds({ ...input, imagingSeconds: imaging })
}
