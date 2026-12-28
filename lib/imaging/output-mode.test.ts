import assert from 'node:assert/strict'
import test from 'node:test'
import { normalizeQueueOutputMode } from './output-mode'

test('normalizeQueueOutputMode coerces DSO none to raw_zip', () => {
  assert.equal(normalizeQueueOutputMode('none', 'dso'), 'raw_zip')
  assert.equal(normalizeQueueOutputMode('accepted_raw', 'dso'), 'accepted_raw')
})

test('normalizeQueueOutputMode keeps none for non-DSO templates', () => {
  assert.equal(normalizeQueueOutputMode('none', 'variable_star'), 'none')
  assert.equal(normalizeQueueOutputMode('accepted_raw', 'exoplanet'), 'raw_zip')
})