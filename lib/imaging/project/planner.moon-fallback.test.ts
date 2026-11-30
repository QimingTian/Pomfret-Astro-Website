import assert from 'node:assert/strict'
import test from 'node:test'
import { planTonightSubSessions } from './planner'
import type { ImagingProject } from './store'
import { getTonightSchedulingWindow } from '@/lib/sunrise-window'

/**
 * Sh2-224 on 2026-11-30 at Pomfret: O clears moon early evening and again after ~2:35 AM ET,
 * but fails for a night-long sizing window that includes the mid-night moon gap. With only O
 * remaining, full free-interval placement used to schedule nothing.
 */
function sh2224OOnlyProject(): ImagingProject {
  return {
    id: 'proj-sh2-224-o-only',
    projectMode: true,
    createdAt: '2026-11-30T14:00:00.000Z',
    updatedAt: '2026-11-30T14:00:00.000Z',
    status: 'pending',
    target: 'Sh2-224 Project',
    raHours: 5.43555556,
    decDeg: 42.95388889,
    outputMode: 'raw_zip',
    ditherEnabled: true,
    filterPlansTotal: [
      { filterName: 'H', exposureSeconds: 300, count: 552 },
      { filterName: 'O', exposureSeconds: 300, count: 648 },
    ],
    remainingByFilter: [
      { filterName: 'H', exposureSeconds: 300, countRemaining: 0 },
      { filterName: 'O', exposureSeconds: 300, countRemaining: 648 },
    ],
    nights: [],
    onBoard: false,
  }
}

const AFTERNOON_ET = new Date('2026-11-30T17:00:00-05:00')

test('planTonightSubSessions schedules O-only when the full night moon-vetoes O', () => {
  const { nauticalDuskUtc, nauticalDawnUtc } = getTonightSchedulingWindow(AFTERNOON_ET)
  const windowStart = nauticalDuskUtc.getTime()
  const windowEnd = nauticalDawnUtc.getTime()
  const weather = [{ startMs: windowStart, endMs: windowEnd }]
  const free = [{ startMs: windowStart, endMs: windowEnd }]

  const plans = planTonightSubSessions(sh2224OOnlyProject(), free, weather, AFTERNOON_ET)

  assert.ok(plans.length >= 1, `expected at least one O session, got ${plans.length}`)
  for (const plan of plans) {
    assert.ok(
      plan.filterPlansTonight.every((f) => f.filterName === 'O'),
      `expected O-only frames, got ${JSON.stringify(plan.filterPlansTonight)}`
    )
    assert.ok(plan.filterPlansTonight.some((f) => f.count > 0))
  }
})

test('planTonightSubSessions still packs Ha first when both H and O remain', () => {
  const { nauticalDuskUtc, nauticalDawnUtc } = getTonightSchedulingWindow(AFTERNOON_ET)
  const windowStart = nauticalDuskUtc.getTime()
  const windowEnd = nauticalDawnUtc.getTime()
  const weather = [{ startMs: windowStart, endMs: windowEnd }]
  const free = [{ startMs: windowStart, endMs: windowEnd }]

  const project = sh2224OOnlyProject()
  project.remainingByFilter = [
    { filterName: 'H', exposureSeconds: 300, countRemaining: 77 },
    { filterName: 'O', exposureSeconds: 300, countRemaining: 648 },
  ]

  const plans = planTonightSubSessions(project, free, weather, AFTERNOON_ET)
  assert.ok(plans.length >= 1)
  assert.equal(plans[0]!.filterPlansTonight[0]?.filterName, 'H')
  assert.ok(
    plans.some((p) => p.filterPlansTonight.some((f) => f.filterName === 'O')),
    'expected a later O sub after Ha leaves room'
  )
})
