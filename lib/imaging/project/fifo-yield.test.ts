import assert from 'node:assert/strict'
import test from 'node:test'
import {
  collectFifoPeersForYield,
  projectMustYieldToEarlierFifo,
  type ImagingProject,
} from './store'

const nightKey = '2026-12-02'

function project(partial: Partial<ImagingProject> & Pick<ImagingProject, 'createdAt' | 'nights'>): ImagingProject {
  return {
    id: 'proj-1',
    projectMode: true,
    updatedAt: partial.createdAt,
    status: 'in_progress',
    target: 'Sh2-224 Project',
    raHours: 5.4,
    decDeg: 42.9,
    outputMode: 'raw_zip',
    filterPlansTotal: [{ filterName: 'H', exposureSeconds: 300, count: 10 }],
    remainingByFilter: [{ filterName: 'H', exposureSeconds: 300, countRemaining: 10 }],
    onBoard: true,
    ...partial,
  }
}

test('FIFO top project does not yield', () => {
  const p = project({
    createdAt: '2026-12-03T01:00:00.000Z',
    nights: [
      {
        id: 'proj-1::night-1',
        nightKey,
        nightIndex: 1,
        status: 'failed',
        filterPlansTonight: [{ filterName: 'H', exposureSeconds: 300, count: 1 }],
      },
    ],
  })
  assert.equal(
    projectMustYieldToEarlierFifo(
      p,
      [{ id: 'later', createdAt: '2026-12-03T02:00:00.000Z' }],
      nightKey
    ),
    false
  )
})

test('Move Session to bottom pauses project behind earlier FIFO peers', () => {
  const p = project({
    createdAt: '2026-12-03T03:00:00.000Z',
    nights: [
      {
        id: 'proj-1::night-1',
        nightKey,
        nightIndex: 1,
        status: 'failed',
        filterPlansTonight: [{ filterName: 'H', exposureSeconds: 300, count: 1 }],
      },
    ],
  })
  assert.equal(
    projectMustYieldToEarlierFifo(
      p,
      [
        { id: 'capella', createdAt: '2026-12-03T01:00:00.000Z' },
        { id: 'aldebaran', createdAt: '2026-12-03T02:00:00.000Z' },
      ],
      nightKey
    ),
    true
  )
})

test('already-imaging tonight sub is not paused mid-run', () => {
  const p = project({
    createdAt: '2026-12-03T03:00:00.000Z',
    nights: [
      {
        id: 'proj-1::night-2',
        nightKey,
        nightIndex: 2,
        status: 'in_progress',
        filterPlansTonight: [{ filterName: 'H', exposureSeconds: 300, count: 1 }],
        ninaSequenceJson: '{}',
      },
    ],
  })
  assert.equal(
    projectMustYieldToEarlierFifo(
      p,
      [{ id: 'capella', createdAt: '2026-12-03T01:00:00.000Z' }],
      nightKey
    ),
    false
  )
})

test('scheduled tonight sub still yields so Move Session can reclaim the slot', () => {
  const p = project({
    createdAt: '2026-12-03T03:00:00.000Z',
    nights: [
      {
        id: 'proj-1::night-2',
        nightKey,
        nightIndex: 2,
        status: 'scheduled',
        filterPlansTonight: [{ filterName: 'H', exposureSeconds: 300, count: 1 }],
        plannedStartIso: '2026-12-03T04:00:00.000Z',
        ninaSequenceJson: '{}',
      },
    ],
  })
  assert.equal(
    projectMustYieldToEarlierFifo(
      p,
      [
        { id: 'aldebaran', createdAt: '2026-12-03T01:00:00.000Z' },
        { id: 'ngc', createdAt: '2026-12-03T04:00:00.000Z' },
      ],
      nightKey
    ),
    true
  )
})

test('collectFifoPeersForYield includes pending projects when queue is empty', () => {
  const peers = collectFifoPeersForYield(
    [],
    [
      project({
        id: 'sh2-224',
        status: 'pending',
        onBoard: false,
        createdAt: '2026-12-03T02:35:47.111Z',
        nights: [],
      }),
      project({
        id: 'taurus',
        status: 'in_progress',
        onBoard: true,
        createdAt: '2026-12-03T03:45:04.795Z',
        nights: [],
      }),
    ]
  )
  assert.deepEqual(
    peers.map((p) => p.id).sort(),
    ['sh2-224', 'taurus']
  )
  assert.equal(
    projectMustYieldToEarlierFifo(
      project({
        id: 'taurus',
        createdAt: '2026-12-03T03:45:04.795Z',
        nights: [],
      }),
      peers,
      nightKey
    ),
    true
  )
})

test('collectFifoPeersForYield keeps queue createdAt while the queue row still exists', () => {
  const peers = collectFifoPeersForYield(
    [{ id: 'sh2-224', createdAt: '2026-12-03T09:00:00.000Z' }],
    [
      project({
        id: 'sh2-224',
        status: 'pending',
        onBoard: false,
        createdAt: '2026-12-03T01:00:00.000Z',
        nights: [],
      }),
    ]
  )
  assert.equal(peers.find((p) => p.id === 'sh2-224')?.createdAt, '2026-12-03T09:00:00.000Z')
})

test('collectFifoPeersForYield uses project createdAt after the queue row is consumed', () => {
  const peers = collectFifoPeersForYield(
    [],
    [
      project({
        id: 'sh2-224',
        status: 'in_progress',
        onBoard: true,
        createdAt: '2026-12-03T01:00:00.000Z',
        nights: [{ id: 'sh2-224::n1', nightKey: 'x', nightIndex: 1, status: 'scheduled', filterPlansTonight: [{ filterName: 'L', exposureSeconds: 300, count: 1 }] }],
      }),
    ]
  )
  assert.equal(peers.find((p) => p.id === 'sh2-224')?.createdAt, '2026-12-03T01:00:00.000Z')
})
