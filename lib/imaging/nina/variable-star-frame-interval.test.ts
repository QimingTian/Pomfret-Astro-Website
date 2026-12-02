import assert from 'node:assert/strict'
import test from 'node:test'
import {
  VARIABLE_STAR_FRAME_INTERVAL_MINUTES_DEFAULT,
  normalizeVariableStarFrameIntervalMinutes,
  resolveVariableStarFrameIntervalMinutes,
  variableStarFrameIntervalSeconds,
} from '@/lib/imaging/nina/variable-star-frame-interval'

test('normalizeVariableStarFrameIntervalMinutes accepts 2–10', () => {
  assert.equal(normalizeVariableStarFrameIntervalMinutes(2), 2)
  assert.equal(normalizeVariableStarFrameIntervalMinutes(10), 10)
  assert.equal(normalizeVariableStarFrameIntervalMinutes('7'), 7)
  assert.equal(normalizeVariableStarFrameIntervalMinutes(1), null)
  assert.equal(normalizeVariableStarFrameIntervalMinutes(11), null)
  assert.equal(normalizeVariableStarFrameIntervalMinutes(undefined), undefined)
  assert.equal(normalizeVariableStarFrameIntervalMinutes(null), null)
})

test('resolveVariableStarFrameIntervalMinutes falls back to default', () => {
  assert.equal(resolveVariableStarFrameIntervalMinutes(4), 4)
  assert.equal(resolveVariableStarFrameIntervalMinutes(undefined), VARIABLE_STAR_FRAME_INTERVAL_MINUTES_DEFAULT)
  assert.equal(resolveVariableStarFrameIntervalMinutes(1), VARIABLE_STAR_FRAME_INTERVAL_MINUTES_DEFAULT)
})

test('variableStarFrameIntervalSeconds is minutes × 60', () => {
  assert.equal(variableStarFrameIntervalSeconds(2), 120)
  assert.equal(variableStarFrameIntervalSeconds(5), 300)
})
