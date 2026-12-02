/** Default TargetADU when depth is unknown. */
export const EXOPLANET_TARGET_ADU_DEFAULT = 0.5

/**
 * Map transit depth (%) to ExoPlanets CalculateExposureTime TargetADU.
 * Deeper dips can use a slightly lower ADU target; shallow dips keep the star brighter.
 */
export function exoplanetTargetAduFromDepthPct(depthPct: number | null | undefined): number {
  if (depthPct == null || !Number.isFinite(depthPct) || depthPct <= 0) {
    return EXOPLANET_TARGET_ADU_DEFAULT
  }
  if (depthPct < 0.5) return 0.55
  if (depthPct < 2) return 0.5
  return 0.4
}
