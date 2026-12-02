import assert from 'node:assert/strict'
import test from 'node:test'
import {
  EXOPLANET_POST_PAD_SEC,
  EXOPLANET_PRE_PAD_SEC,
  exoplanetEstimatedDurationSeconds,
  exoplanetTransitWindow,
  nextTransitMidMs,
  julianDateToUtcMs,
  utcMsToJulianDate,
} from '@/lib/exoplanet/timing'

test('JD round-trip stays within a millisecond', () => {
  const now = Date.UTC(2026, 5, 15, 3, 0, 0)
  const jd = utcMsToJulianDate(now)
  assert.ok(Math.abs(julianDateToUtcMs(jd) - now) < 1)
})

test('nextTransitMidMs advances by whole periods', () => {
  const t0 = 2459000.0
  const period = 2.5
  const afterFirst = julianDateToUtcMs(t0 + 0.1)
  const mid = nextTransitMidMs({ transitMidJd: t0, periodDays: period, nowMs: afterFirst })
  assert.ok(mid != null)
  const midJd = utcMsToJulianDate(mid!)
  assert.ok(Math.abs(midJd - (t0 + period)) < 1e-6)
})

test('exoplanetTransitWindow pads ingress−30m and egress+10m', () => {
  const midMs = Date.UTC(2026, 5, 15, 4, 0, 0)
  const w = exoplanetTransitWindow({ midMs, transitDurationHours: 2 })
  assert.ok(w)
  assert.equal(w!.transitDurationSeconds, 7200)
  assert.equal(w!.plannedStartMs, midMs - 3600_000 - EXOPLANET_PRE_PAD_SEC * 1000)
  assert.equal(w!.sessionEndMs, midMs + 3600_000 + EXOPLANET_POST_PAD_SEC * 1000)
  assert.equal(w!.estimatedDurationSeconds, 7200 + EXOPLANET_PRE_PAD_SEC + EXOPLANET_POST_PAD_SEC)
  assert.equal(exoplanetEstimatedDurationSeconds(2), w!.estimatedDurationSeconds)
})
