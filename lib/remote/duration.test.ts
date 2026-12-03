import assert from 'node:assert/strict'
import test from 'node:test'
import {
  DSO_DITHER_OVERHEAD_SEC,
  DSO_SHORT_SESSION_OVERHEAD_SEC,
  DSO_COOLING_OVERHEAD_SEC,
} from '@/lib/imaging-session-overhead'
import { estimateDurationSecondsFromPlans } from './duration'

test('estimateDurationSecondsFromPlans returns short + cooling when plans missing', () => {
  const expected = DSO_SHORT_SESSION_OVERHEAD_SEC + DSO_COOLING_OVERHEAD_SEC
  assert.equal(estimateDurationSecondsFromPlans(undefined), expected)
  assert.equal(estimateDurationSecondsFromPlans([]), expected)
})

test('estimateDurationSecondsFromPlans is at least short+cooling for short imaging', () => {
  const sec = estimateDurationSecondsFromPlans([
    { filterName: 'L', exposureSeconds: 300, count: 10 },
  ])
  assert.ok(sec >= DSO_SHORT_SESSION_OVERHEAD_SEC + DSO_COOLING_OVERHEAD_SEC)
})

test('Remote duration preview includes the DSO dither allowance', () => {
  const plans = [{ filterName: 'Ha', exposureSeconds: 300, count: 4 }]
  assert.equal(
    estimateDurationSecondsFromPlans(plans, { ditherEnabled: true }) - estimateDurationSecondsFromPlans(plans),
    DSO_DITHER_OVERHEAD_SEC
  )
})
