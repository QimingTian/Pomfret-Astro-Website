import assert from 'node:assert/strict'
import test from 'node:test'
import {
  depthBucket,
  durationBucket,
  filterExoplanetCatalog,
} from '@/lib/exoplanet/filters'
import type { ExoplanetRow } from '@/lib/exoplanet/types'

const base: ExoplanetRow = {
  name: 'Test b',
  raHours: 12,
  decDeg: 40,
  vMag: 10,
  depthPct: 1.2,
  periodDays: 3,
  transitMidJd: 2459000,
  transitDurationHours: 2,
}

test('depth and duration buckets', () => {
  assert.equal(depthBucket(0.2), 'depth_shallow')
  assert.equal(depthBucket(1), 'depth_medium')
  assert.equal(depthBucket(2), 'depth_deep')
  assert.equal(durationBucket(1), 'dur_short')
  assert.equal(durationBucket(2), 'dur_mid')
  assert.equal(durationBucket(3), 'dur_long')
})

test('filterExoplanetCatalog AND across groups', () => {
  const rows: ExoplanetRow[] = [
    { ...base, name: 'A', depthPct: 0.2, transitDurationHours: 1 },
    { ...base, name: 'B', depthPct: 1.5, transitDurationHours: 2 },
    { ...base, name: 'C', depthPct: 3, transitDurationHours: 4 },
  ]
  const filtered = filterExoplanetCatalog(rows, ['depth_deep', 'dur_long'])
  assert.deepEqual(
    filtered.map((r) => r.name),
    ['C']
  )
})
