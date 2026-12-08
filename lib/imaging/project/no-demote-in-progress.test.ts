import assert from 'node:assert/strict'
import test from 'node:test'
import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

test('reconcileActiveInProgressProjectTonight must not demote in_progress peers to pending', () => {
  const src = readFileSync(
    join(dirname(fileURLToPath(import.meta.url)), 'planner.ts'),
    'utf8'
  )
  const fnStart = src.indexOf('export async function reconcileActiveInProgressProjectTonight')
  assert.ok(fnStart >= 0)
  const fnBody = src.slice(fnStart, fnStart + 1800)
  assert.equal(
    /status:\s*['"]pending['"]/.test(fnBody),
    false,
    'Move Session can leave multiple in_progress projects; demoting extras to pending starves delivery'
  )
})
