import assert from 'node:assert/strict'
import test from 'node:test'
import {
  earlierScheduledQueueBlocksDelivery,
  projectEligibleForDirectSubSessionDelivery,
  type ImagingProject,
} from './store'

const nightKey = '2026-12-07'

function project(
  partial: Partial<ImagingProject> & Pick<ImagingProject, 'status' | 'createdAt' | 'nights'>
): ImagingProject {
  return {
    id: 'proj-1',
    projectMode: true,
    updatedAt: partial.createdAt,
    target: 'Sh2-224 Project',
    raHours: 5.4,
    decDeg: 42.9,
    outputMode: 'raw_zip',
    filterPlansTotal: [{ filterName: 'O', exposureSeconds: 300, count: 100 }],
    remainingByFilter: [{ filterName: 'O', exposureSeconds: 300, countRemaining: 100 }],
    onBoard: false,
    ...partial,
  }
}

function scheduledNight(id = 'proj-1::night-13') {
  return {
    id,
    nightKey,
    nightIndex: 13,
    status: 'scheduled' as const,
    plannedStartIso: '2026-12-08T00:20:00.000Z',
    filterPlansTonight: [{ filterName: 'O', exposureSeconds: 300, count: 10 }],
    ninaSequenceJson: '{}',
  }
}

test('pending project with tonight scheduled sub is eligible without queue row', () => {
  const p = project({
    status: 'pending',
    createdAt: '2026-12-06T03:57:20.763Z',
    nights: [scheduledNight()],
  })
  assert.equal(projectEligibleForDirectSubSessionDelivery(p, nightKey, []), true)
})

test('in_progress project with tonight scheduled sub stays eligible', () => {
  const p = project({
    status: 'in_progress',
    createdAt: '2026-12-06T03:57:20.763Z',
    onBoard: true,
    nights: [scheduledNight()],
  })
  assert.equal(projectEligibleForDirectSubSessionDelivery(p, nightKey, []), true)
})

test('pending project without deliverable tonight sub is not eligible', () => {
  const p = project({
    status: 'pending',
    createdAt: '2026-12-06T03:57:20.763Z',
    nights: [
      {
        id: 'proj-1::night-12',
        nightKey: '2026-12-02',
        nightIndex: 12,
        status: 'failed',
        filterPlansTonight: [{ filterName: 'O', exposureSeconds: 300, count: 10 }],
      },
    ],
  })
  assert.equal(projectEligibleForDirectSubSessionDelivery(p, nightKey, []), false)
})

test('earlier pending queue row does not block a due project sub', () => {
  const p = project({
    status: 'in_progress',
    createdAt: '2026-12-11T17:43:32.244Z',
    nights: [scheduledNight()],
  })
  const earlierPending = [
    { id: 'm1', createdAt: '2026-12-06T03:57:20.763Z', status: 'pending' },
  ]
  assert.equal(earlierScheduledQueueBlocksDelivery(p, earlierPending, nightKey), false)
  assert.equal(projectEligibleForDirectSubSessionDelivery(p, nightKey, [], earlierPending), true)
})

test('earlier scheduled queue row that is due still blocks project delivery', () => {
  const p = project({
    status: 'in_progress',
    createdAt: '2026-12-11T17:43:32.244Z',
    nights: [scheduledNight()],
  })
  const nowMs = Date.parse('2026-12-08T01:00:00.000Z')
  const earlierDue = [
    {
      id: 'm1',
      createdAt: '2026-12-06T03:57:20.763Z',
      status: 'scheduled',
      plannedStartIso: '2026-12-08T00:30:00.000Z',
    },
  ]
  assert.equal(earlierScheduledQueueBlocksDelivery(p, earlierDue, nightKey, nowMs), true)
})

test('earlier scheduled row planned for later does not block the gap sub before it', () => {
  const p = project({
    status: 'in_progress',
    createdAt: '2026-12-11T17:43:32.244Z',
    nights: [scheduledNight()],
  })
  const nowMs = Date.parse('2026-12-08T01:00:00.000Z')
  const earlierLater = [
    {
      id: 'm1',
      createdAt: '2026-12-06T03:57:20.763Z',
      status: 'scheduled',
      plannedStartIso: '2026-12-08T04:00:00.000Z',
    },
  ]
  assert.equal(earlierScheduledQueueBlocksDelivery(p, earlierLater, nightKey, nowMs), false)
})

test('completed project is never eligible for direct sub delivery', () => {
  const p = project({
    status: 'completed',
    createdAt: '2026-12-06T03:57:20.763Z',
    remainingByFilter: [{ filterName: 'O', exposureSeconds: 300, countRemaining: 0 }],
    nights: [scheduledNight()],
  })
  assert.equal(projectEligibleForDirectSubSessionDelivery(p, nightKey, []), false)
})
