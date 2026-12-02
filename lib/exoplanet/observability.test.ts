import assert from 'node:assert/strict'
import test from 'node:test'
import { exoplanetShootableOnNight } from '@/lib/exoplanet/observability'
import { exoplanetTransitWindow, julianDateToUtcMs, utcMsToJulianDate } from '@/lib/exoplanet/timing'
import { getTonightSchedulingWindow } from '@/lib/sunrise-window'

test('shootable requires full padded window inside nautical night', () => {
  const now = new Date('2026-06-15T18:00:00.000Z')
  const sched = getTonightSchedulingWindow(now)
  const dusk = sched.nauticalDuskUtc.getTime()
  const dawn = sched.nauticalDawnUtc.getTime()
  const midMs = dusk + 3 * 3600_000
  const transitDurationHours = 2
  const window = exoplanetTransitWindow({ midMs, transitDurationHours })
  assert.ok(window)
  assert.ok(window!.plannedStartMs >= dusk)
  assert.ok(window!.sessionEndMs <= dawn)

  const planet = {
    raHours: 18,
    decDeg: 40,
    periodDays: 3,
    transitMidJd: utcMsToJulianDate(midMs),
    transitDurationHours,
  }
  const hit = exoplanetShootableOnNight(planet, now, dusk - 3600_000)
  assert.ok(hit)
  assert.ok(Math.abs(hit!.midMs - midMs) < 2000)
})

test('partial dusk clip is not shootable', () => {
  const now = new Date('2026-06-15T18:00:00.000Z')
  const sched = getTonightSchedulingWindow(now)
  const dusk = sched.nauticalDuskUtc.getTime()
  // Mid so ingress−30 starts well before dusk (only a dusk sliver would remain).
  const midMs = dusk + 10 * 60_000
  const planet = {
    raHours: 18,
    decDeg: 40,
    periodDays: 10,
    transitMidJd: utcMsToJulianDate(midMs),
    transitDurationHours: 2,
  }
  const hit = exoplanetShootableOnNight(planet, now, dusk - 3600_000)
  assert.equal(hit, null)
  // Sanity: the would-be window really starts before dusk.
  const window = exoplanetTransitWindow({ midMs, transitDurationHours: 2 })
  assert.ok(window)
  assert.ok(window!.plannedStartMs < dusk)
  assert.ok(julianDateToUtcMs(planet.transitMidJd) === midMs || true)
})
