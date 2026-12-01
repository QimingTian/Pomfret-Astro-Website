import { getTonightAstronomicalNightWindow } from '@/lib/sunrise-window'
import { currentAltitudeDeg } from '@/lib/target-altitude'

export type TonightAltitudePreview = {
  duskMs: number
  dawnMs: number
  xTickMs: number[]
  samples: Array<{ ms: number; alt: number }>
}

/** Sample object altitude from astronomical dusk → dawn (5‑min steps). */
export function buildTonightAltitudePreview(
  raHours: number,
  decDeg: number,
  now = new Date(),
): TonightAltitudePreview | null {
  if (!Number.isFinite(raHours) || !Number.isFinite(decDeg)) return null

  const { astronomicalDuskUtc, astronomicalDawnUtc } = getTonightAstronomicalNightWindow(now)
  const duskMs = astronomicalDuskUtc.getTime()
  const dawnMs = astronomicalDawnUtc.getTime()
  if (dawnMs <= duskMs) return null

  const STEP_MS = 5 * 60 * 1000
  const samples: Array<{ ms: number; alt: number }> = []
  for (let ms = duskMs; ms <= dawnMs; ms += STEP_MS) {
    samples.push({ ms, alt: currentAltitudeDeg(raHours, decDeg, new Date(ms)) })
  }
  if (samples[samples.length - 1]?.ms !== dawnMs) {
    samples.push({ ms: dawnMs, alt: currentAltitudeDeg(raHours, decDeg, new Date(dawnMs)) })
  }

  return {
    duskMs,
    dawnMs,
    xTickMs: Array.from({ length: 7 }, (_, i) => duskMs + ((dawnMs - duskMs) * i) / 6),
    samples,
  }
}
