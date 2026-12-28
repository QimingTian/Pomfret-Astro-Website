import assert from 'node:assert/strict'
import test from 'node:test'
import {
  DSO_SESSION_OVERHEAD_SEC,
  DSO_SHORT_SESSION_OVERHEAD_SEC,
  DSO_COOLING_OVERHEAD_SEC,
  DSO_MERIDIAN_FLIP_OVERHEAD_SEC,
  DSO_EXTRA_FILTER_OVERHEAD_SEC,
  DSO_DITHER_OVERHEAD_SEC,
  VARIABLE_STAR_SESSION_OVERHEAD_SEC,
  VARIABLE_STAR_MERIDIAN_FLIP_OVERHEAD_SEC,
  distinctFiltersWithFrames,
  dsoSessionBaseOverheadSeconds,
  dsoCoolingOverheadSeconds,
  dsoSessionOverheadSeconds,
  dsoSessionDurationSeconds,
  sessionCrossesMeridian,
  variableStarSessionOverheadSeconds,
  variableStarSessionDurationSeconds,
  variableStarBlockHoursFromTotalSeconds,
} from './overhead'
import { hourAngleDeg, localSiderealTimeHours } from '@/lib/mount-gem-angles'

test('distinctFiltersWithFrames ignores zero-count rows', () => {
  assert.equal(
    distinctFiltersWithFrames([
      { filterName: 'O', exposureSeconds: 300, count: 10 },
      { filterName: 'S', exposureSeconds: 300, count: 0 },
      { filterName: 'H', exposureSeconds: 300, count: 5 },
    ]),
    2
  )
})

test('dsoSessionBaseOverheadSeconds: imaging < 1 h → 15 min; else 50 min', () => {
  assert.equal(dsoSessionBaseOverheadSeconds(0), DSO_SHORT_SESSION_OVERHEAD_SEC)
  assert.equal(dsoSessionBaseOverheadSeconds(3599), DSO_SHORT_SESSION_OVERHEAD_SEC)
  assert.equal(dsoSessionBaseOverheadSeconds(3600), DSO_SESSION_OVERHEAD_SEC)
  assert.equal(dsoSessionBaseOverheadSeconds(7200), DSO_SESSION_OVERHEAD_SEC)
})

test('dsoCoolingOverheadSeconds: null skips; number/undefined add 10 min', () => {
  assert.equal(dsoCoolingOverheadSeconds(null), 0)
  assert.equal(dsoCoolingOverheadSeconds(-10), DSO_COOLING_OVERHEAD_SEC)
  assert.equal(dsoCoolingOverheadSeconds(undefined), DSO_COOLING_OVERHEAD_SEC)
})

test('dsoSessionOverheadSeconds: short + No Cooling → 15 min base only', () => {
  assert.equal(
    dsoSessionOverheadSeconds({
      filterPlans: [{ filterName: 'O', exposureSeconds: 300, count: 10 }],
      cameraCoolingTempC: null,
    }),
    DSO_SHORT_SESSION_OVERHEAD_SEC
  )
})

test('dsoSessionOverheadSeconds: short + cooling → 15 + 10 min', () => {
  assert.equal(
    dsoSessionOverheadSeconds({
      filterPlans: [{ filterName: 'O', exposureSeconds: 300, count: 10 }],
      cameraCoolingTempC: -10,
    }),
    DSO_SHORT_SESSION_OVERHEAD_SEC + DSO_COOLING_OVERHEAD_SEC
  )
})

test('dsoSessionOverheadSeconds: long + cooling (default) → 50 + 10 min', () => {
  assert.equal(
    dsoSessionOverheadSeconds({
      filterPlans: [{ filterName: 'O', exposureSeconds: 300, count: 12 }],
    }),
    DSO_SESSION_OVERHEAD_SEC + DSO_COOLING_OVERHEAD_SEC
  )
})

test('dsoSessionOverheadSeconds: three filters (≥ 1 h) + cooling → 50 + 10 + 2×5', () => {
  assert.equal(
    dsoSessionOverheadSeconds({
      filterPlans: [
        { filterName: 'O', exposureSeconds: 300, count: 10 },
        { filterName: 'S', exposureSeconds: 300, count: 10 },
        { filterName: 'H', exposureSeconds: 300, count: 10 },
      ],
    }),
    DSO_SESSION_OVERHEAD_SEC + DSO_COOLING_OVERHEAD_SEC + 2 * DSO_EXTRA_FILTER_OVERHEAD_SEC
  )
})

test('dsoSessionDurationSeconds adds imaging to short No Cooling overhead', () => {
  const plans = [{ filterName: 'O', exposureSeconds: 300, count: 2 }]
  assert.equal(
    dsoSessionDurationSeconds({ filterPlans: plans, cameraCoolingTempC: null }),
    600 + DSO_SHORT_SESSION_OVERHEAD_SEC
  )
})

test('DSO dithering adds exactly five minutes to a scheduled session', () => {
  const plans = [{ filterName: 'Ha', exposureSeconds: 300, count: 10 }]
  const withoutDither = dsoSessionDurationSeconds({ filterPlans: plans, cameraCoolingTempC: null })
  const withDither = dsoSessionDurationSeconds({
    filterPlans: plans,
    ditherEnabled: true,
    cameraCoolingTempC: null,
  })
  assert.equal(withDither - withoutDither, DSO_DITHER_OVERHEAD_SEC)
  assert.equal(
    dsoSessionOverheadSeconds({ filterPlans: plans, ditherEnabled: false, cameraCoolingTempC: null }),
    DSO_SHORT_SESSION_OVERHEAD_SEC
  )
})

test('Cooling adds exactly ten minutes on top of base overhead', () => {
  const plans = [{ filterName: 'G', exposureSeconds: 30, count: 10 }]
  const cooled = dsoSessionDurationSeconds({ filterPlans: plans, cameraCoolingTempC: -10 })
  const noCooling = dsoSessionDurationSeconds({ filterPlans: plans, cameraCoolingTempC: null })
  assert.equal(cooled - noCooling, DSO_COOLING_OVERHEAD_SEC)
  assert.equal(
    dsoSessionOverheadSeconds({ filterPlans: plans, cameraCoolingTempC: null }),
    DSO_SHORT_SESSION_OVERHEAD_SEC
  )
  // undefined keeps cooled overhead (legacy default)
  assert.equal(
    dsoSessionOverheadSeconds({ filterPlans: plans }),
    DSO_SHORT_SESSION_OVERHEAD_SEC + DSO_COOLING_OVERHEAD_SEC
  )
})

test('sessionCrossesMeridian detects HA sign change across meridian', () => {
  const raHours = 20.5
  let transitMs: number | null = null
  const t0 = Date.parse('2026-07-14T00:00:00.000Z')
  for (let t = t0; t < t0 + 24 * 3600_000; t += 10 * 60_000) {
    const ha = hourAngleDeg(raHours, localSiderealTimeHours(new Date(t)))
    if (Math.abs(ha) < 2) {
      transitMs = t
      break
    }
  }
  assert.ok(transitMs != null, 'expected to find a near-meridian sample')
  const startMs = transitMs! - 30 * 60_000
  const endMs = transitMs! + 30 * 60_000
  assert.equal(sessionCrossesMeridian(raHours, startMs, endMs), true)
  assert.equal(sessionCrossesMeridian(raHours, startMs, startMs + 5 * 60_000), false)
})

test('dsoSessionOverheadSeconds adds flip when provisional block crosses meridian', () => {
  const raHours = 20.5
  const t0 = Date.parse('2026-07-14T00:00:00.000Z')
  let transitMs: number | null = null
  for (let t = t0; t < t0 + 24 * 3600_000; t += 10 * 60_000) {
    const ha = hourAngleDeg(raHours, localSiderealTimeHours(new Date(t)))
    if (Math.abs(ha) < 2) {
      transitMs = t
      break
    }
  }
  assert.ok(transitMs != null)
  const startMs = transitMs! - 20 * 60_000
  const plans = [{ filterName: 'O', exposureSeconds: 300, count: 40 }] // 200 min imaging
  const overhead = dsoSessionOverheadSeconds({
    filterPlans: plans,
    raHours,
    startMs,
    cameraCoolingTempC: null,
  })
  assert.equal(overhead, DSO_SESSION_OVERHEAD_SEC + DSO_MERIDIAN_FLIP_OVERHEAD_SEC)
})

test('variableStarSessionOverheadSeconds: no start → 30 min base only', () => {
  assert.equal(
    variableStarSessionOverheadSeconds({ cameraCoolingTempC: null }),
    VARIABLE_STAR_SESSION_OVERHEAD_SEC
  )
})

test('variableStarSessionDurationSeconds: 1 h block + base overhead', () => {
  assert.equal(
    variableStarSessionDurationSeconds({ blockHours: 1, cameraCoolingTempC: null }),
    3600 + VARIABLE_STAR_SESSION_OVERHEAD_SEC
  )
})

test('variableStarSessionDurationSeconds adds cooling unless No Cooling', () => {
  const cooled = variableStarSessionDurationSeconds({ blockHours: 1, cameraCoolingTempC: -10 })
  const zero = variableStarSessionDurationSeconds({ blockHours: 1, cameraCoolingTempC: 0 })
  const none = variableStarSessionDurationSeconds({ blockHours: 1, cameraCoolingTempC: null })
  assert.equal(cooled - none, DSO_COOLING_OVERHEAD_SEC)
  assert.equal(zero, cooled)
  assert.equal(
    variableStarSessionDurationSeconds({ blockHours: 1 }),
    cooled
  )
})

test('variableStarSessionOverheadSeconds adds flip when block crosses meridian', () => {
  const raHours = 20.5
  const t0 = Date.parse('2026-07-14T00:00:00.000Z')
  let transitMs: number | null = null
  for (let t = t0; t < t0 + 24 * 3600_000; t += 10 * 60_000) {
    const ha = hourAngleDeg(raHours, localSiderealTimeHours(new Date(t)))
    if (Math.abs(ha) < 2) {
      transitMs = t
      break
    }
  }
  assert.ok(transitMs != null)
  const startMs = transitMs! - 20 * 60_000
  const blockSec = 2 * 3600
  const overhead = variableStarSessionOverheadSeconds({
    raHours,
    startMs,
    blockSeconds: blockSec,
    cameraCoolingTempC: null,
  })
  assert.equal(overhead, VARIABLE_STAR_SESSION_OVERHEAD_SEC + VARIABLE_STAR_MERIDIAN_FLIP_OVERHEAD_SEC)
})

test('variableStarBlockHoursFromTotalSeconds reverses client total with meridian flip', () => {
  const raHours = 20.5
  const t0 = Date.parse('2026-07-14T00:00:00.000Z')
  let transitMs: number | null = null
  for (let t = t0; t < t0 + 24 * 3600_000; t += 10 * 60_000) {
    const ha = hourAngleDeg(raHours, localSiderealTimeHours(new Date(t)))
    if (Math.abs(ha) < 2) {
      transitMs = t
      break
    }
  }
  assert.ok(transitMs != null)
  const startMs = transitMs! - 20 * 60_000
  const total = variableStarSessionDurationSeconds({
    blockHours: 2,
    raHours,
    startMs,
    cameraCoolingTempC: null,
  })
  assert.equal(
    variableStarBlockHoursFromTotalSeconds(total, { raHours, startMs, cameraCoolingTempC: null }),
    2
  )
})

test('variableStarBlockHoursFromTotalSeconds still reads a pre-cooling total', () => {
  const legacy = variableStarSessionDurationSeconds({ blockHours: 1.5, cameraCoolingTempC: null })
  assert.equal(
    variableStarBlockHoursFromTotalSeconds(legacy, { cameraCoolingTempC: -10 }),
    1.5
  )
})
