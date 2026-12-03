import assert from 'node:assert/strict'
import test from 'node:test'
import {
  reassignedCreatedAts,
  validateReorderAgainstStatuses,
} from '@/lib/imaging/queue/reorder-priority'

test('reassignedCreatedAts maps new order onto sorted original timestamps', () => {
  const current = new Map([
    ['a', '2026-01-01T00:00:03.000Z'],
    ['b', '2026-01-01T00:00:01.000Z'],
    ['c', '2026-01-01T00:00:02.000Z'],
  ])
  // New visual order top→bottom: c, a, b → createdAts must ascend in that order
  const next = reassignedCreatedAts(['c', 'a', 'b'], current)
  assert.ok(!('error' in next))
  assert.deepEqual(next, [
    { id: 'c', createdAt: '2026-01-01T00:00:01.000Z' },
    { id: 'a', createdAt: '2026-01-01T00:00:02.000Z' },
    { id: 'b', createdAt: '2026-01-01T00:00:03.000Z' },
  ])
})

test('reassignedCreatedAts rejects unknown ids', () => {
  const next = reassignedCreatedAts(['missing'], new Map())
  assert.deepEqual(next, { error: 'Unknown session id: missing' })
})

test('same FIFO order keeps identical createdAt mapping (no-op candidate)', () => {
  const current = new Map([
    ['b', '2026-01-01T00:00:01.000Z'],
    ['c', '2026-01-01T00:00:02.000Z'],
    ['a', '2026-01-01T00:00:03.000Z'],
  ])
  const next = reassignedCreatedAts(['b', 'c', 'a'], current)
  assert.ok(!('error' in next))
  assert.ok(next.every((row) => current.get(row.id) === row.createdAt))
})

test('validateReorder allows swapping waiting rows after completed prefix', () => {
  const status = new Map([
    ['c1', 'completed'],
    ['c2', 'completed'],
    ['ip', 'in_progress'],
    ['p4', 'pending'],
    ['p5', 'pending'],
  ])
  const prev = ['c1', 'c2', 'ip', 'p4', 'p5']
  assert.equal(
    validateReorderAgainstStatuses(prev, ['c1', 'c2', 'ip', 'p5', 'p4'], status).ok,
    true
  )
})

test('validateReorder allows moving pending ahead of in-progress but not completed', () => {
  const status = new Map([
    ['c1', 'completed'],
    ['ip', 'in_progress'],
    ['p4', 'pending'],
    ['p5', 'pending'],
  ])
  const prev = ['c1', 'ip', 'p4', 'p5']
  assert.equal(
    validateReorderAgainstStatuses(prev, ['c1', 'p5', 'ip', 'p4'], status).ok,
    true
  )
  const aheadOfCompleted = validateReorderAgainstStatuses(prev, ['p5', 'c1', 'ip', 'p4'], status)
  assert.ok('error' in aheadOfCompleted)
})

test('validateReorder allows moving in-progress project behind waiting rows', () => {
  const status = new Map([
    ['c1', 'completed'],
    ['ip', 'in_progress'],
    ['p4', 'pending'],
    ['p5', 'pending'],
  ])
  const prev = ['c1', 'ip', 'p4', 'p5']
  assert.equal(
    validateReorderAgainstStatuses(prev, ['c1', 'p4', 'p5', 'ip'], status).ok,
    true
  )
})

test('validateReorder rejects moving completed rows', () => {
  const status = new Map([
    ['c1', 'completed'],
    ['p2', 'pending'],
  ])
  const next = validateReorderAgainstStatuses(['c1', 'p2'], ['p2', 'c1'], status)
  assert.ok('error' in next)
})
