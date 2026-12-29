import assert from 'node:assert/strict'
import test from 'node:test'
import {
  buildTonightWeatherWindows,
  explainWhyNoPlansTonight,
  mergeAdjacentIntervals,
  planTonightFilterFrames,
  planTonightSubSessions,
  projectTonightScheduleInsight,
  shouldKeepExistingDeliverableTonight,
} from './planner'
import type { ImagingProject, ProjectNight } from './store'
import { getTonightScheduleStrip } from '@/lib/schedule-strip'
import { getTonightSchedulingWindow } from '@/lib/sunrise-window'
import { collectInProgressBoardOccupancy } from '@/lib/imaging/queue/in-progress-board-occupancy'
import { subtractOccupiedFromFree } from '@/lib/imaging-queue-free-intervals'
import { weatherCoverageOk } from '@/lib/tonight-weather-gate'
import type { SessionBoardEntry } from '@/lib/imaging-session-board'

function mockProject(): ImagingProject {
  return {
    id: 'proj-1',
    projectMode: true,
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-01T00:00:00.000Z',
    status: 'pending',
    target: 'Test Target',
    raHours: 12,
    decDeg: 45,
    outputMode: 'raw_zip',
    filterPlansTotal: [{ filterName: 'Red', exposureSeconds: 300, count: 100 }],
    remainingByFilter: [{ filterName: 'Red', exposureSeconds: 300, countRemaining: 100 }],
    nights: [],
    onBoard: false,
  }
}

test('mergeAdjacentIntervals joins back-to-back hourly clear hours', () => {
  const t0 = Date.parse('2026-05-18T01:00:00.000Z')
  const merged = mergeAdjacentIntervals([
    { startMs: t0, endMs: t0 + 3600_000 },
    { startMs: t0 + 3600_000, endMs: t0 + 2 * 3600_000 },
    { startMs: t0 + 2 * 3600_000, endMs: t0 + 3 * 3600_000 },
  ])
  assert.equal(merged.length, 1)
  assert.equal(merged[0]!.endMs - merged[0]!.startMs, 3 * 3600_000)
})

test('buildTonightWeatherWindows merges gaps separated by cloud', () => {
  const windowStart = Date.parse('2026-05-17T02:00:00.000Z')
  const windowEnd = Date.parse('2026-05-17T10:00:00.000Z')
  const weather = [
    { startMs: windowStart, endMs: windowStart + 2 * 3600_000 },
    { startMs: windowStart + 4 * 3600_000, endMs: windowEnd },
  ]
  const free = [{ startMs: windowStart, endMs: windowEnd }]
  const windows = buildTonightWeatherWindows(
    free,
    weather,
    windowStart,
    windowEnd,
    20 * 60_000
  )
  assert.equal(windows.length, 2)
})

function tonightSchedulingSpan(now: Date) {
  const { nauticalDuskUtc, nauticalDawnUtc } = getTonightSchedulingWindow(now)
  return { windowStart: nauticalDuskUtc.getTime(), windowEnd: nauticalDawnUtc.getTime() }
}

test('planTonightSubSessions assigns increasing session indices', () => {
  const project = mockProject()
  const now = new Date('2026-05-17T20:00:00.000Z')
  const { windowStart, windowEnd } = tonightSchedulingSpan(now)
  const weather = [{ startMs: windowStart, endMs: windowEnd }]
  const free = [{ startMs: windowStart, endMs: windowEnd }]
  const plans = planTonightSubSessions(project, free, weather, now)
  for (let i = 1; i < plans.length; i++) {
    assert.ok(plans[i]!.nightIndex > plans[i - 1]!.nightIndex)
  }
})

test('project frame fitting reserves five minutes for dithering', () => {
  const project = mockProject()
  const startMs = Date.parse('2026-05-17T20:00:00.000Z')
  const endMs = startMs + 2 * 3600_000
  const withoutDither = planTonightFilterFrames(project, startMs, endMs)
  const withDither = planTonightFilterFrames({ ...project, ditherEnabled: true }, startMs, endMs)
  assert.ok(withoutDither.filterPlansTonight.length > 0)
  assert.ok(withDither.filterPlansTonight.length > 0)
  assert.ok(withDither.filterPlansTonight[0]!.count < withoutDither.filterPlansTonight[0]!.count)
})

test('project frame fitting does not reserve a flip for unscheduled remaining Ha frames', () => {
  const project = mockProject()
  project.raHours = 5.43549722
  project.decDeg = 42.95401389
  project.ditherEnabled = true
  project.filterPlansTotal = [
    { filterName: 'H', exposureSeconds: 300, count: 552 },
    { filterName: 'R', exposureSeconds: 300, count: 36 },
  ]
  project.remainingByFilter = [
    { filterName: 'H', exposureSeconds: 300, countRemaining: 465 },
    { filterName: 'R', exposureSeconds: 300, countRemaining: 36 },
  ]
  const startMs = Date.parse('2026-11-04T01:42:40.594Z')
  const windowMs = 150 * 60_000
  const plan = planTonightFilterFrames(project, startMs, startMs + windowMs)
  assert.deepEqual(plan.filterPlansTonight, [{ filterName: 'H', exposureSeconds: 300, count: 17 }])
  assert.equal(plan.durationMs, windowMs)
})

test('project subs schedule after an in-progress single-night session', () => {
  const project = mockProject()
  const now = new Date('2026-05-19T01:30:00.000Z')
  const { windowStart, windowEnd } = tonightSchedulingSpan(now)
  const singleStartMs = now.getTime() - 30 * 60_000
  const board = [{
    id: 'single', target: 'Other target', status: 'in_progress',
    createdAt: new Date(singleStartMs).toISOString(),
    updatedAt: now.toISOString(),
    plannedStartIso: new Date(singleStartMs).toISOString(),
    estimatedDurationSeconds: 4 * 3600,
  }] as SessionBoardEntry[]
  const occupancy = collectInProgressBoardOccupancy(
    board, getTonightScheduleStrip(now).nightKey, windowStart, windowEnd, now.getTime()
  )
  assert.equal(occupancy.length, 1)
  const free = occupancy.reduce(
    (intervals, occupied) => subtractOccupiedFromFree(intervals, occupied),
    [{ startMs: now.getTime(), endMs: windowEnd }]
  )
  const plans = planTonightSubSessions(
    project, free, [{ startMs: windowStart, endMs: windowEnd }], now
  )
  assert.ok(plans.length > 0)
  assert.ok(plans.every((plan) => Date.parse(plan.plannedStartIso) >= occupancy[0]!.endMs))
})

test('planTonightSubSessions can start after predecessor when weather spans a short gap', () => {
  const project = mockProject()
  project.target = 'M101 Project'
  project.raHours = 12.7
  project.decDeg = 45
  project.filterPlansTotal = [{ filterName: 'L', exposureSeconds: 600, count: 10 }]
  project.remainingByFilter = [{ filterName: 'L', exposureSeconds: 600, countRemaining: 10 }]

  const markarianEnd = Date.parse('2026-05-19T05:36:45.946Z')
  const now = new Date('2026-05-19T01:52:43.000Z')
  const { windowStart, windowEnd } = tonightSchedulingSpan(now)
  // Clear weather continues through 1:36 AM; old spell splitting used a too-short 1:36–2:00 slice.
  const weather = [{ startMs: windowStart, endMs: Date.parse('2026-05-19T08:00:00.000Z') }]
  const free = [{ startMs: markarianEnd, endMs: windowEnd }]
  const plans = planTonightSubSessions(project, free, weather, now)
  assert.equal(plans.length, 1)
  const startMs = Date.parse(plans[0]!.plannedStartIso)
  assert.ok(
    startMs <= markarianEnd + 60_000,
    `expected start right after Markarian ends, got ${plans[0]!.plannedStartIso}`
  )
})

function moonBlockedRgbHaProject(): ImagingProject {
  // Target ~78° from a near-full moon that is up on the night of 2026-05-31/06-01:
  // broadband (R/G/B) fails moon avoidance, Ha passes.
  const p = mockProject()
  p.raHours = 17.23
  p.decDeg = 50
  p.filterPlansTotal = [
    { filterName: 'R', exposureSeconds: 120, count: 10 },
    { filterName: 'G', exposureSeconds: 120, count: 10 },
    { filterName: 'B', exposureSeconds: 120, count: 10 },
    { filterName: 'H', exposureSeconds: 120, count: 10 },
  ]
  p.remainingByFilter = p.filterPlansTotal.map((f) => ({
    filterName: f.filterName,
    exposureSeconds: f.exposureSeconds,
    countRemaining: f.count,
  }))
  return p
}

test('planTonightFilterFrames skips moon-blocked broadband and packs only Ha', () => {
  const project = moonBlockedRgbHaProject()
  const startMs = Date.parse('2026-06-01T02:15:00.000Z')
  const endMs = startMs + 3 * 3600_000
  const { filterPlansTonight } = planTonightFilterFrames(
    project,
    startMs,
    endMs,
    project.remainingByFilter
  )
  assert.deepEqual(
    filterPlansTonight.map((p) => p.filterName),
    ['H'],
    'only Ha should survive moon avoidance for this window'
  )
})

test('planTonightFilterFrames does not backfill leftover window with moon-blocked filters', () => {
  const project = moonBlockedRgbHaProject()
  const startMs = Date.parse('2026-06-01T02:15:00.000Z')
  // Window far longer than the Ha frames need; broadband must NOT fill the leftover time.
  const endMs = startMs + 8 * 3600_000
  const { filterPlansTonight } = planTonightFilterFrames(
    project,
    startMs,
    endMs,
    project.remainingByFilter
  )
  assert.deepEqual(filterPlansTonight.map((p) => p.filterName), ['H'])
  const haRow = filterPlansTonight.find((p) => p.filterName === 'H')!
  assert.equal(haRow.count, 10, 'all remaining Ha frames packed; RGB frames carry over')
})

test('planTonightSubSessions keeps each planned run above 90% weather coverage across clear spells', () => {
  const project = mockProject()
  project.filterPlansTotal = [
    { filterName: 'L', exposureSeconds: 300, count: 80 },
    { filterName: 'R', exposureSeconds: 300, count: 80 },
  ]
  project.remainingByFilter = [
    { filterName: 'L', exposureSeconds: 300, countRemaining: 80 },
    { filterName: 'R', exposureSeconds: 300, countRemaining: 80 },
  ]
  const now = new Date('2026-05-17T22:30:00.000Z')
  const { windowStart, windowEnd } = tonightSchedulingSpan(now)
  const weather = [
    { startMs: Date.parse('2026-05-18T01:15:00.000Z'), endMs: Date.parse('2026-05-18T04:00:00.000Z') },
    { startMs: Date.parse('2026-05-18T06:00:00.000Z'), endMs: Date.parse('2026-05-18T08:10:00.000Z') },
  ]
  const free = [{ startMs: windowStart, endMs: windowEnd }]
  const plans = planTonightSubSessions(project, free, weather, now)
  assert.ok(plans.length >= 1, 'expected at least one weather-permitted session')
  for (const plan of plans) {
    const startMs = Date.parse(plan.plannedStartIso)
    assert.equal(weatherCoverageOk(weather, startMs, startMs + plan.durationSeconds * 1000), true)
  }
  for (let i = 1; i < plans.length; i++) {
    const prevEnd =
      Date.parse(plans[i - 1]!.plannedStartIso) + plans[i - 1]!.durationSeconds * 1000
    const nextStart = Date.parse(plans[i]!.plannedStartIso)
    assert.ok(nextStart >= prevEnd - 1000)
  }
})

test('shouldKeepExistingDeliverableTonight drops scheduled sub when admin closed removes all weather windows', () => {
  const now = new Date('2026-05-30T22:00:00.000Z')
  const nightKey = getTonightScheduleStrip(now).nightKey
  const plannedStartIso = '2026-05-31T01:00:00.000Z'
  const scheduledNight: ProjectNight = {
    id: 'sub-3',
    nightIndex: 3,
    nightKey,
    status: 'scheduled',
    plannedStartIso,
    filterPlansTonight: [{ filterName: 'Red', exposureSeconds: 300, count: 4 }],
    ninaSequenceJson: '{"mock":true}',
  }
  const project: ImagingProject = {
    ...mockProject(),
    status: 'in_progress',
    nights: [scheduledNight],
    remainingByFilter: [{ filterName: 'Red', exposureSeconds: 300, countRemaining: 40 }],
  }
  const { windowStart, windowEnd } = tonightSchedulingSpan(now)
  const free = [{ startMs: windowStart, endMs: windowEnd }]
  const weatherBlocked: Array<{ startMs: number; endMs: number }> = []

  assert.equal(
    shouldKeepExistingDeliverableTonight(project, free, weatherBlocked, nightKey, now),
    false
  )
  const insight = projectTonightScheduleInsight(project, [], free, weatherBlocked, nightKey, now)
  assert.equal(insight.status, 'unscheduled')
  assert.equal(insight.plannedStartIso, null)
  const why = explainWhyNoPlansTonight(project, free, weatherBlocked, now).join(' ')
  assert.match(why, /clear weather/)
  assert.doesNotMatch(why, /closed window, the target altitude, or the free time/)
  assert.doesNotMatch(why, /weather, altitude, and free-time rules/)
})

test('shouldKeepExistingDeliverableTonight drops overlap when FIFO free no longer covers the slot', () => {
  const now = new Date('2026-05-30T22:00:00.000Z')
  const nightKey = getTonightScheduleStrip(now).nightKey
  const plannedStartIso = '2026-05-31T01:00:00.000Z'
  const startMs = Date.parse(plannedStartIso)
  const scheduledNight: ProjectNight = {
    id: 'sub-1',
    nightIndex: 1,
    nightKey,
    status: 'scheduled',
    plannedStartIso,
    filterPlansTonight: [{ filterName: 'OIII', exposureSeconds: 300, count: 13 }],
    ninaSequenceJson: '{"mock":true}',
  }
  const project: ImagingProject = {
    ...mockProject(),
    id: 'proj-fix',
    target: 'Epic Mosaic Part III Fix',
    status: 'pending',
    nights: [scheduledNight],
    remainingByFilter: [{ filterName: 'OIII', exposureSeconds: 300, countRemaining: 40 }],
  }
  const { windowStart, windowEnd } = tonightSchedulingSpan(now)
  // Earlier in-progress project already claimed dusk→01:30; only late free remains.
  const fifoFree = [{ startMs: startMs + 2 * 3600_000, endMs: windowEnd }]
  const weatherOpen = [{ startMs: windowStart, endMs: windowEnd }]

  assert.equal(
    shouldKeepExistingDeliverableTonight(project, fifoFree, weatherOpen, nightKey, now),
    false
  )
  const insight = projectTonightScheduleInsight(project, [], fifoFree, weatherOpen, nightKey, now)
  assert.equal(insight.status, 'unscheduled')
  assert.equal(insight.plannedStartIso, null)
})

test('shouldKeepExistingDeliverableTonight drops when subs sit in cloudy hours but dawn still has clear weather', () => {
  const now = new Date('2026-12-28T18:30:00.000Z')
  const nightKey = getTonightScheduleStrip(now).nightKey
  const { windowStart, windowEnd } = tonightSchedulingSpan(now)
  const plannedStartIso = '2026-12-28T23:42:00.000Z'
  const startMs = Date.parse(plannedStartIso)
  const scheduledNight: ProjectNight = {
    id: 'sub-cloudy',
    nightIndex: 1,
    nightKey,
    status: 'scheduled',
    plannedStartIso,
    filterPlansTonight: [{ filterName: 'S', exposureSeconds: 180, count: 20 }],
    ninaSequenceJson: '{"mock":true}',
  }
  const project: ImagingProject = {
    ...mockProject(),
    status: 'pending',
    nights: [scheduledNight],
    remainingByFilter: [{ filterName: 'S', exposureSeconds: 180, countRemaining: 40 }],
  }
  const free = [{ startMs: windowStart, endMs: windowEnd }]
  const dawnClearMs = Date.parse('2026-12-29T06:00:00.000Z')
  const weather = [{ startMs: dawnClearMs, endMs: dawnClearMs + 30 * 60_000 }]

  assert.equal(
    shouldKeepExistingDeliverableTonight(project, free, weather, nightKey, now),
    false
  )
  assert.equal(weatherCoverageOk(weather, startMs, startMs + 3 * 3600_000), false)
})

test('shouldKeepExistingDeliverableTonight drops a scheduled sub whose window already ended', () => {
  const now = new Date('2026-05-31T04:00:00.000Z')
  const nightKey = getTonightScheduleStrip(now).nightKey
  const plannedStartIso = '2026-05-31T01:00:00.000Z'
  const scheduledNight: ProjectNight = {
    id: 'sub-past',
    nightIndex: 1,
    nightKey,
    status: 'scheduled',
    plannedStartIso,
    // 4 × 300s + overhead ends well before now
    filterPlansTonight: [{ filterName: 'Red', exposureSeconds: 300, count: 4 }],
    ninaSequenceJson: '{"mock":true}',
  }
  const project: ImagingProject = {
    ...mockProject(),
    status: 'in_progress',
    nights: [scheduledNight],
    remainingByFilter: [{ filterName: 'Red', exposureSeconds: 300, countRemaining: 40 }],
  }
  const { windowStart, windowEnd } = tonightSchedulingSpan(now)
  const free = [{ startMs: windowStart, endMs: windowEnd }]
  const weatherOpen = [{ startMs: windowStart, endMs: windowEnd }]

  assert.equal(
    shouldKeepExistingDeliverableTonight(project, free, weatherOpen, nightKey, now),
    false
  )
})

test('planTonightSubSessions places future subs after in_progress into later clear weather', () => {
  const now = new Date('2026-05-17T22:30:00.000Z')
  const nightKey = getTonightScheduleStrip(now).nightKey
  const { windowStart, windowEnd } = tonightSchedulingSpan(now)
  const session1Start = Date.parse('2026-05-17T23:00:00.000Z')
  const inProgressNight: ProjectNight = {
    id: 'sub-1',
    nightIndex: 1,
    nightKey,
    status: 'in_progress',
    plannedStartIso: new Date(session1Start).toISOString(),
    filterPlansTonight: [{ filterName: 'Red', exposureSeconds: 300, count: 5 }],
    ninaSequenceJson: '{"mock":true}',
  }
  const project: ImagingProject = {
    ...mockProject(),
    status: 'in_progress',
    remainingByFilter: [{ filterName: 'Red', exposureSeconds: 300, countRemaining: 15 }],
    nights: [inProgressNight],
  }
  const clearStart = Date.parse('2026-05-18T03:00:00.000Z')
  const weather = [{ startMs: clearStart, endMs: windowEnd }]
  const free = [{ startMs: session1Start + 4 * 3600_000, endMs: windowEnd }]
  const plans = planTonightSubSessions(project, free, weather, now)
  assert.ok(plans.length >= 1, 'expected at least one future sub-session')
  const startMs = Date.parse(plans[0]!.plannedStartIso)
  assert.ok(startMs >= clearStart, `expected start in clear weather, got ${plans[0]!.plannedStartIso}`)
  assert.equal(plans[0]!.nightIndex, 2)
  assert.ok(startMs >= windowStart)
})

test('planTonightSubSessions reuses a published start instead of drifting with the grid', () => {
  const now = new Date('2026-05-17T22:30:00.000Z')
  const nightKey = getTonightScheduleStrip(now).nightKey
  const { windowStart, windowEnd } = tonightSchedulingSpan(now)
  const weather = [{ startMs: windowStart, endMs: windowEnd }]
  const free = [{ startMs: windowStart, endMs: windowEnd }]

  const project = mockProject()
  project.raHours = 12.7
  project.decDeg = 12
  project.status = 'in_progress'
  project.filterPlansTotal = [{ filterName: 'L', exposureSeconds: 300, count: 10 }]
  project.remainingByFilter = [{ filterName: 'L', exposureSeconds: 300, countRemaining: 10 }]

  const fresh = planTonightSubSessions(project, free, weather, now)
  assert.equal(fresh.length, 1)
  const freshStartMs = Date.parse(fresh[0]!.plannedStartIso)

  // Same frame plan already published two minutes earlier: reconcile must not rewrite it.
  const publishedStartIso = new Date(freshStartMs - 2 * 60_000).toISOString()
  const withPublished: ImagingProject = {
    ...project,
    nights: [
      {
        id: 'sub-1',
        nightIndex: 1,
        nightKey,
        status: 'scheduled',
        plannedStartIso: publishedStartIso,
        filterPlansTonight: fresh[0]!.filterPlansTonight,
        ninaSequenceJson: '{"mock":true}',
      },
    ],
  }
  const reused = planTonightSubSessions(withPublished, free, weather, now)
  assert.equal(reused.length, 1)
  assert.equal(reused[0]!.plannedStartIso, publishedStartIso)
  assert.equal(
    Date.parse(reused[0]!.plannedEndIso) - Date.parse(reused[0]!.plannedStartIso),
    reused[0]!.durationSeconds * 1000,
    'planned end must follow the reused start'
  )

  // A start that drifted far beyond one search step is stale and gets re-placed.
  const staleStartIso = new Date(freshStartMs - 90 * 60_000).toISOString()
  const restaged = planTonightSubSessions(
    {
      ...withPublished,
      nights: [{ ...withPublished.nights[0]!, plannedStartIso: staleStartIso }],
    },
    free,
    weather,
    now
  )
  assert.notEqual(restaged[0]!.plannedStartIso, staleStartIso)
})

test('planTonightSubSessions keeps published start when frame count jitters one step on the grid', () => {
  const now = new Date('2026-05-17T22:30:00.000Z')
  const nightKey = getTonightScheduleStrip(now).nightKey
  const { windowStart, windowEnd } = tonightSchedulingSpan(now)
  const weather = [{ startMs: windowStart, endMs: windowEnd }]
  const free = [{ startMs: windowStart, endMs: windowEnd }]

  const project = mockProject()
  project.raHours = 12.7
  project.decDeg = 12
  project.status = 'in_progress'
  project.filterPlansTotal = [{ filterName: 'L', exposureSeconds: 300, count: 10 }]
  project.remainingByFilter = [{ filterName: 'L', exposureSeconds: 300, countRemaining: 10 }]

  const fresh = planTonightSubSessions(project, free, weather, now)
  assert.equal(fresh.length, 1)
  const freshStartMs = Date.parse(fresh[0]!.plannedStartIso)
  const publishedStartIso = new Date(freshStartMs + 4 * 60_000).toISOString()
  const jitteredFrames = [
    {
      filterName: 'L',
      exposureSeconds: 300,
      count: Math.max(1, fresh[0]!.filterPlansTonight[0]!.count - 1),
    },
  ]
  const withPublished: ImagingProject = {
    ...project,
    nights: [
      {
        id: 'sub-1',
        nightIndex: fresh[0]!.nightIndex,
        nightKey,
        status: 'scheduled',
        plannedStartIso: publishedStartIso,
        filterPlansTonight: jitteredFrames,
        ninaSequenceJson: '{"mock":true}',
      },
    ],
  }
  const stabilized = planTonightSubSessions(withPublished, free, weather, now)
  assert.equal(stabilized.length, 1)
  assert.equal(stabilized[0]!.plannedStartIso, publishedStartIso)
})

function mosaicShoInterleaveProject(): ImagingProject {
  // Panel 1: only OIII left; moon blocks O at this field on 2026-06-01 night.
  // Panel 2: S still to shoot; field is moon-friendlier for narrowband tonight.
  const p = mockProject()
  p.mosaicMode = true
  p.mosaicPanels = [
    { id: 1, raHours: 17.23, decDeg: 50, positionAngleDeg: 0, name: 'Panel 1' },
    { id: 2, raHours: 12.7, decDeg: 12, positionAngleDeg: 0, name: 'Panel 2' },
  ]
  p.filterPlansTotal = [
    { filterName: 'S', exposureSeconds: 300, count: 5 },
    { filterName: 'H', exposureSeconds: 300, count: 5 },
    { filterName: 'O', exposureSeconds: 300, count: 5 },
  ]
  p.mosaicRemainingByPanel = [
    [
      { filterName: 'S', exposureSeconds: 300, countRemaining: 0 },
      { filterName: 'H', exposureSeconds: 300, countRemaining: 0 },
      { filterName: 'O', exposureSeconds: 300, countRemaining: 5 },
    ],
    [
      { filterName: 'S', exposureSeconds: 300, countRemaining: 5 },
      { filterName: 'H', exposureSeconds: 300, countRemaining: 5 },
      { filterName: 'O', exposureSeconds: 300, countRemaining: 5 },
    ],
  ]
  p.remainingByFilter = [
    { filterName: 'S', exposureSeconds: 300, countRemaining: 5 },
    { filterName: 'H', exposureSeconds: 300, countRemaining: 5 },
    { filterName: 'O', exposureSeconds: 300, countRemaining: 10 },
  ]
  return p
}

test('planTonightSubSessions interleaves mosaic panels when moon blocks active panel filter', () => {
  const project = mosaicShoInterleaveProject()
  const now = new Date('2026-06-01T01:00:00.000Z')
  const { windowStart, windowEnd } = tonightSchedulingSpan(now)
  const weather = [{ startMs: windowStart, endMs: windowEnd }]
  const free = [{ startMs: windowStart, endMs: windowEnd }]
  const plans = planTonightSubSessions(project, free, weather, now)
  assert.ok(plans.length >= 1, 'expected at least one schedulable mosaic sub-session')
  const first = plans[0]!
  assert.equal(first.mosaicPanelIndex, 2, 'Panel 1 O is moon-blocked; scheduler should start Panel 2')
  assert.ok(
    first.filterPlansTonight.some((f) => f.filterName === 'S' || f.filterName === 'H'),
    'Panel 2 session should shoot moon-OK SHO filters',
  )
})
