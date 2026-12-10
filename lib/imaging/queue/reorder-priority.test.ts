import assert from 'node:assert/strict'
import test from 'node:test'
import {
  reassignedCreatedAts,
  validateReorderAgainstStatuses,
} from '@/lib/imaging/queue/reorder-priority'

/** `validateReorderAgainstStatuses` returns `{ ok: true }` or `{ error }`; narrow before reading `ok`. */
function isReorderOk(result: ReturnType<typeof validateReorderAgainstStatuses>): boolean {
  return 'ok' in result && result.ok === true
}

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
    isReorderOk(validateReorderAgainstStatuses(prev, ['c1', 'c2', 'ip', 'p5', 'p4'], status)),
    true
  )
})

test('validateReorder blocks moving ahead of plain in-progress, allows ahead of project', () => {
  const status = new Map([
    ['c1', 'completed'],
    ['m33', 'in_progress'],
    ['sh2', 'pending'],
    ['p5', 'pending'],
  ])
  const plain = new Map([['m33', false], ['sh2', true]])
  const prev = ['c1', 'm33', 'sh2', 'p5']
  const aheadOfPlain = validateReorderAgainstStatuses(
    prev,
    ['c1', 'sh2', 'm33', 'p5'],
    status,
    plain
  )
  assert.ok('error' in aheadOfPlain)

  const projectIp = new Map([
    ['c1', 'completed'],
    ['sh2', 'in_progress'],
    ['p4', 'pending'],
    ['p5', 'pending'],
  ])
  const projects = new Map([['sh2', true]])
  assert.equal(
    isReorderOk(
      validateReorderAgainstStatuses(
        ['c1', 'sh2', 'p4', 'p5'],
        ['c1', 'p5', 'sh2', 'p4'],
        projectIp,
        projects
      )
    ),
    true
  )

  const aheadOfCompleted = validateReorderAgainstStatuses(
    prev,
    ['p5', 'c1', 'm33', 'sh2'],
    status,
    plain
  )
  assert.ok('error' in aheadOfCompleted)
})

test('validateReorder allows moving in-progress project behind waiting rows', () => {
  const status = new Map([
    ['c1', 'completed'],
    ['ip', 'in_progress'],
    ['p4', 'pending'],
    ['p5', 'pending'],
  ])
  const projects = new Map([['ip', true]])
  const prev = ['c1', 'ip', 'p4', 'p5']
  assert.equal(
    isReorderOk(validateReorderAgainstStatuses(prev, ['c1', 'p4', 'p5', 'ip'], status, projects)),
    true
  )
})

test('validateReorder ignores completed rows below the waiting block', () => {
  const status = new Map([
    ['a', 'pending'],
    ['b', 'pending'],
    ['done', 'completed'],
  ])
  // Completed sits at the bottom (late submit, early finish). Waiting rows above stay movable.
  assert.deepEqual(
    validateReorderAgainstStatuses(['a', 'b', 'done'], ['b', 'a', 'done'], status),
    { ok: true }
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
