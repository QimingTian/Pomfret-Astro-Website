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

test('rejected Ha stub does not consume the clear window where O can join it', () => {
  // 2026-12-18: evening is clear but O is moon-blocked, then 2–4 AM ET is clear again and O is up.
  // After the Ha evening run, only 5 Ha frames remain. That stub does not earn its overhead, but
  // discarding it must not push the next session to 2:50 and leave 2:00–2:50 unused.
  const now = new Date('2026-12-18T21:50:00.000Z')
  const { nauticalDuskUtc } = getTonightSchedulingWindow(now)
  const windowStart = nauticalDuskUtc.getTime()
  const midnightEt = Date.parse('2026-12-19T05:00:00.000Z')
  const twoAmEt = Date.parse('2026-12-19T07:00:00.000Z')
  const fourAmEt = Date.parse('2026-12-19T09:00:00.000Z')
  const weather = [
    { startMs: windowStart, endMs: midnightEt },
    { startMs: twoAmEt, endMs: fourAmEt },
  ]
  const free = [{ startMs: windowStart, endMs: fourAmEt }]
  const project = sh2224OOnlyProject()
  project.createdAt = '2026-12-11T17:43:32.244Z'
  project.cameraCoolingTempC = -10
  project.remainingByFilter = [
    { filterName: 'H', exposureSeconds: 300, countRemaining: 72 },
    { filterName: 'O', exposureSeconds: 300, countRemaining: 162 },
  ]

  const plans = planTonightSubSessions(project, free, weather, now)
  const late = plans.filter((plan) => Date.parse(plan.plannedStartIso) >= twoAmEt - 15 * 60_000)
  assert.ok(late.length >= 1, `expected a session in the 2 AM clear window, got ${JSON.stringify(plans.map((p) => p.plannedStartIso))}`)
  const startMs = Date.parse(late[0]!.plannedStartIso)
  assert.ok(
    startMs <= twoAmEt + 5 * 60_000,
    `late session should start at the open of the clear window, got ${late[0]!.plannedStartIso}`
  )
  const frames = late.reduce((sum, plan) => sum + plan.filterPlansTonight.reduce((s, f) => s + f.count, 0), 0)
  assert.ok(frames >= 11, `expected the 2 AM window to hold Ha plus O, got ${frames} frame(s)`)
})
