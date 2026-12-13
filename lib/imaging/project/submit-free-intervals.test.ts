import assert from 'node:assert/strict'
import test from 'node:test'
import { readFileSync } from 'node:fs'
import path from 'node:path'

test('queue submit/edit plan projects with leftover free time, not the full night', () => {
  const root = path.join(__dirname, '../../..')
  const submit = readFileSync(path.join(root, 'app/api/imaging/queue/route.ts'), 'utf8')
  const edit = readFileSync(path.join(root, 'app/api/imaging/queue/[id]/route.ts'), 'utf8')
  const planner = readFileSync(path.join(root, 'lib/imaging/project/planner.ts'), 'utf8')

  assert.match(submit, /buildFreeIntervalsForProjectPlacement/)
  assert.match(edit, /buildFreeIntervalsForProjectPlacement/)
  assert.match(planner, /export async function buildFreeIntervalsForProjectPlacement/)
  assert.match(
    planner,
    /plannerFreeIntervalsBehindInProgressProject\(active, free, nightKey, now\)/
  )

  const marker = 'never plan a last-FIFO project against the full night'
  assert.match(submit, new RegExp(marker.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')))
  const start = submit.indexOf(marker)
  assert.ok(start >= 0)
  const projectSubmitBlock = submit.slice(start, start + 500)
  assert.match(projectSubmitBlock, /buildFreeIntervalsForProjectPlacement/)
  assert.doesNotMatch(
    projectSubmitBlock,
    /let freeIntervals = \[\s*\{\s*startMs: Math\.max/
  )
})
