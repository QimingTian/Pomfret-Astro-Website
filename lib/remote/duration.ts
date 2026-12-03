import {
  DSO_SESSION_OVERHEAD_SEC,
  DSO_DITHER_OVERHEAD_SEC,
  DSO_NO_COOLING_OVERHEAD_CREDIT_SEC,
  dsoSessionDurationSeconds,
  dsoSessionOverheadSeconds,
} from '@/lib/imaging-session-overhead'

export function estimateDurationSecondsFromPlans(
  plans: Array<{ filterName: string; exposureSeconds: number; count: number }> | undefined,
  opts?: {
    raHours?: number
    startMs?: number
    ditherEnabled?: boolean
    cameraCoolingTempC?: number | null
  }
): number {
  if (!Array.isArray(plans) || plans.length === 0) {
    return dsoSessionOverheadSeconds({
      filterPlans: [],
      ditherEnabled: opts?.ditherEnabled,
      cameraCoolingTempC: opts?.cameraCoolingTempC,
    })
  }
  const minOverhead =
    opts?.cameraCoolingTempC === null
      ? DSO_SESSION_OVERHEAD_SEC - DSO_NO_COOLING_OVERHEAD_CREDIT_SEC
      : DSO_SESSION_OVERHEAD_SEC
  return Math.max(
    dsoSessionDurationSeconds({
      filterPlans: plans,
      raHours: opts?.raHours,
      startMs: opts?.startMs,
      ditherEnabled: opts?.ditherEnabled,
      cameraCoolingTempC: opts?.cameraCoolingTempC,
    }),
    Math.max(0, minOverhead) + (opts?.ditherEnabled === true ? DSO_DITHER_OVERHEAD_SEC : 0)
  )
}
