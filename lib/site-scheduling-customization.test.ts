import assert from 'node:assert/strict'
import test from 'node:test'

import '@/lib/site-scheduling-customization-als'
import {
  currentSchedulingCustomization,
  defaultSiteSchedulingCustomizationSettings,
  normalizeSiteSchedulingCustomizationSettings,
  runWithSchedulingCustomization,
} from '@/lib/site-scheduling-customization'
import { firstAltitudeAllowedTimeMs } from '@/lib/target-altitude'
import { moonFilterOkAt } from '@/lib/moon-avoidance'

test('normalize clamps altitude and weather fraction', () => {
  const s = normalizeSiteSchedulingCustomizationSettings({
    moonAvoidanceEnabled: false,
    minAltitudeDeg: 120,
    weatherCoverageFraction: 0.01,
  })
  assert.equal(s.moonAvoidanceEnabled, false)
  assert.equal(s.minAltitudeDeg, 90)
  assert.equal(s.weatherCoverageFraction, 0.1)
})

test('ALS moon avoidance off skips separation check', () => {
  const ok = runWithSchedulingCustomization(
    { ...defaultSiteSchedulingCustomizationSettings(), moonAvoidanceEnabled: false },
    () => moonFilterOkAt('L', 12, 45, new Date('2026-06-15T03:00:00Z'))
  )
  assert.equal(ok, true)
})

test('ALS min altitude is visible to firstAltitudeAllowedTimeMs default', () => {
  const settings = currentSchedulingCustomization()
  assert.equal(settings.minAltitudeDeg, 30)
  // Smoke: function accepts the ALS default without throwing.
  const t = firstAltitudeAllowedTimeMs(12, 80, Date.parse('2026-06-15T00:00:00Z'), Date.parse('2026-06-15T12:00:00Z'))
  assert.ok(t == null || Number.isFinite(t))
})
