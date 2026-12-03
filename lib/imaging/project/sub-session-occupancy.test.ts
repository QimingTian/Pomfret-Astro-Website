import assert from 'node:assert/strict'
import test from 'node:test'
import {
  collectTonightProjectSubSessionOccupancy,
  type ImagingProject,
} from './store'

const nightKey = '2026-12-02'
const windowStartMs = Date.parse('2026-12-03T00:00:00.000Z')
const deadlineMs = Date.parse('2026-12-03T10:00:00.000Z')

function project(
  partial: Partial<ImagingProject> & Pick<ImagingProject, 'id' | 'status' | 'nights'>
): ImagingProject {
  return {
    projectMode: true,
    createdAt: '2026-12-02T20:00:00.000Z',
    updatedAt: '2026-12-02T20:00:00.000Z',
    target: 'Taurus Face Mosaic',
    raHours: 5.5,
    decDeg: 25,
    outputMode: 'raw_zip',
    filterPlansTotal: [{ filterName: 'L', exposureSeconds: 120, count: 10 }],
    remainingByFilter: [{ filterName: 'L', exposureSeconds: 120, countRemaining: 10 }],
    onBoard: false,
    ...partial,
  }
}

test('pending mosaic with scheduled tonight panels occupies free time', () => {
  const mosaic = project({
    id: 'mosaic-1',
    status: 'pending',
    mosaicMode: true,
    nights: [
      {
        id: 'mosaic-1::night-1',
        nightKey,
        nightIndex: 1,
        status: 'scheduled',
        plannedStartIso: '2026-12-03T01:00:00.000Z',
        filterPlansTonight: [{ filterName: 'L', exposureSeconds: 120, count: 5 }],
        mosaicPanelIndex: 1,
      },
      {
        id: 'mosaic-1::night-2',
        nightKey,
        nightIndex: 2,
        status: 'scheduled',
        plannedStartIso: '2026-12-03T02:00:00.000Z',
        filterPlansTonight: [{ filterName: 'L', exposureSeconds: 120, count: 5 }],
        mosaicPanelIndex: 2,
      },
    ],
  })

  const occ = collectTonightProjectSubSessionOccupancy(
    [mosaic],
    nightKey,
    windowStartMs,
    deadlineMs
  )
  assert.equal(occ.length, 2)
  assert.equal(occ[0]!.projectId, 'mosaic-1')
  assert.equal(occ[0]!.nightIndex, 1)
  assert.equal(occ[1]!.nightIndex, 2)
  assert.ok(occ[0]!.endMs > occ[0]!.startMs)
  assert.ok(occ[1]!.startMs >= Date.parse('2026-12-03T02:00:00.000Z'))
})

test('completed nights and other nightKeys are ignored', () => {
  const mosaic = project({
    id: 'mosaic-2',
    status: 'pending',
    nights: [
      {
        id: 'mosaic-2::night-1',
        nightKey,
        nightIndex: 1,
        status: 'completed',
        plannedStartIso: '2026-12-03T01:00:00.000Z',
        filterPlansTonight: [{ filterName: 'L', exposureSeconds: 120, count: 5 }],
      },
      {
        id: 'mosaic-2::night-2',
        nightKey: '2026-12-01',
        nightIndex: 2,
        status: 'scheduled',
        plannedStartIso: '2026-12-02T01:00:00.000Z',
        filterPlansTonight: [{ filterName: 'L', exposureSeconds: 120, count: 5 }],
      },
    ],
  })

  const occ = collectTonightProjectSubSessionOccupancy(
    [mosaic],
    nightKey,
    windowStartMs,
    deadlineMs
  )
  assert.equal(occ.length, 0)
})
