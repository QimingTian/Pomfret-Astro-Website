import assert from 'node:assert/strict'
import test from 'node:test'

import {
  peekSchedulingCustomizationMemory,
  readSchedulingCustomizationCached,
  writeSchedulingCustomizationCache,
} from '@/lib/site-scheduling-customization-cache'
import { defaultSiteSchedulingCustomizationSettings } from '@/lib/site-scheduling-customization'

test('memory hit avoids loader after write', async () => {
  const siteId = `test-sched-cache-${Date.now()}`
  const settings = {
    ...defaultSiteSchedulingCustomizationSettings(),
    moonAvoidanceEnabled: false,
    minAltitudeDeg: 25,
  }
  await writeSchedulingCustomizationCache(siteId, settings)

  let loads = 0
  const loaded = await readSchedulingCustomizationCached(siteId, async () => {
    loads += 1
    return defaultSiteSchedulingCustomizationSettings()
  })
  assert.equal(loaded.moonAvoidanceEnabled, false)
  assert.equal(loaded.minAltitudeDeg, 25)
  assert.equal(loads, 0)
  assert.ok(peekSchedulingCustomizationMemory(siteId))
})

test('concurrent misses single-flight the loader', async () => {
  const siteId = `test-sched-cache-flight-${Date.now()}`
  let loads = 0
  const loader = async () => {
    loads += 1
    await new Promise((r) => setTimeout(r, 20))
    return {
      ...defaultSiteSchedulingCustomizationSettings(),
      weatherCoverageFraction: 0.8,
    }
  }
  const [a, b] = await Promise.all([
    readSchedulingCustomizationCached(siteId, loader),
    readSchedulingCustomizationCached(siteId, loader),
  ])
  assert.equal(a.weatherCoverageFraction, 0.8)
  assert.equal(b.weatherCoverageFraction, 0.8)
  assert.equal(loads, 1)
})
