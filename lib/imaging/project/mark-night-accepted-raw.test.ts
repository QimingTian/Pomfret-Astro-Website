import assert from 'node:assert/strict'
import test from 'node:test'

import {
  applyShotCountsToProjectRemaining,
  type ImagingProject,
  type ProjectNight,
} from '@/lib/imaging/project/store'

function baseProject(overrides: Partial<ImagingProject> = {}): ImagingProject {
  return {
    id: 'proj-1',
    projectMode: true,
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-01T00:00:00.000Z',
    status: 'in_progress',
    target: 'M42',
    raHours: 5,
    decDeg: -5,
    outputMode: 'accepted_raw',
    filterPlansTotal: [
      { filterName: 'H', exposureSeconds: 300, count: 20 },
      { filterName: 'O', exposureSeconds: 300, count: 10 },
    ],
    remainingByFilter: [
      { filterName: 'H', countRemaining: 20 },
      { filterName: 'O', countRemaining: 10 },
    ],
    nights: [],
    ...overrides,
  }
}

const night: ProjectNight = {
  id: 'proj-1::night-1',
  nightKey: '2026-01-01',
  nightIndex: 1,
  status: 'in_progress',
  filterPlansTonight: [
    { filterName: 'H', exposureSeconds: 300, count: 8 },
    { filterName: 'O', exposureSeconds: 300, count: 4 },
  ],
}

test('applyShotCountsToProjectRemaining uses accepted counts not planned sub-session totals', () => {
  // raw_zip / planned path
  const project = baseProject()
  const applied = applyShotCountsToProjectRemaining(project, night, [
    { filterName: 'H', count: 6 },
    { filterName: 'O', count: 3 },
  ])
  assert.deepEqual(applied.remainingByFilter, [
    { filterName: 'H', countRemaining: 14 },
    { filterName: 'O', countRemaining: 7 },
  ])
})