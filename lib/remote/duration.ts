import { dsoSessionDurationSeconds, dsoSessionOverheadSeconds } from '@/lib/imaging-session-overhead'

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
  return dsoSessionDurationSeconds({
    filterPlans: plans,
    raHours: opts?.raHours,
    startMs: opts?.startMs,
    ditherEnabled: opts?.ditherEnabled,
    cameraCoolingTempC: opts?.cameraCoolingTempC,
  })
}
