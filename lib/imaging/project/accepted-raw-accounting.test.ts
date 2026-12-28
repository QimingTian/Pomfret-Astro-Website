import assert from 'node:assert/strict'
import test from 'node:test'

import {
  prepareAcceptedShotsForProjectNight,
  projectHasUnaccountedAcceptedRawSubSession,
  type ImagingProject,
  type ProjectNight,
} from '@/lib/imaging/project/store'

test('prepareAcceptedShots maps filename filter token to project filter name', () => {
  const night: ProjectNight = {
    id: 'p::night-1',
    nightKey: 'k',
    nightIndex: 1,
    status: 'completed',
    filterPlansTonight: [{ filterName: 'H', exposureSeconds: 300, count: 8 }],
  }
  const project: ImagingProject = {
    id: 'p',
    projectMode: true,
    createdAt: '',
    updatedAt: '',
    status: 'in_progress',
    target: 'T',
    raHours: 0,
    decDeg: 0,
    outputMode: 'accepted_raw',
    filterPlansTotal: [{ filterName: 'H', exposureSeconds: 300, count: 20 }],
    remainingByFilter: [{ filterName: 'H', exposureSeconds: 300, countRemaining: 20 }],
    nights: [night],
  }
  const credited = prepareAcceptedShotsForProjectNight(project, night, [{ filterName: 'Ha', count: 6 }])
  assert.deepEqual(credited, [{ filterName: 'H', count: 6 }])
})

test('prepareAcceptedShots caps by tonight plan and remaining', () => {
  const night: ProjectNight = {
    id: 'p::night-1',
    nightKey: 'k',
    nightIndex: 1,
    status: 'completed',
    filterPlansTonight: [{ filterName: 'H', exposureSeconds: 300, count: 8 }],
  }
  const project: ImagingProject = {
    id: 'p',
    projectMode: true,
    createdAt: '',
    updatedAt: '',
    status: 'in_progress',
    target: 'T',
    raHours: 0,
    decDeg: 0,
    outputMode: 'accepted_raw',
    filterPlansTotal: [{ filterName: 'H', exposureSeconds: 300, count: 20 }],
    remainingByFilter: [{ filterName: 'H', exposureSeconds: 300, countRemaining: 5 }],
    nights: [night],
  }
  const credited = prepareAcceptedShotsForProjectNight(project, night, [{ filterName: 'H', count: 99 }])
  assert.deepEqual(credited, [{ filterName: 'H', count: 5 }])
})

test('projectHasUnaccountedAcceptedRawSubSession detects deferred accounting', () => {
  const project: ImagingProject = {
    id: 'p',
    projectMode: true,
    createdAt: '',
    updatedAt: '',
    status: 'in_progress',
    target: 'T',
    raHours: 0,
    decDeg: 0,
    outputMode: 'accepted_raw',
    filterPlansTotal: [],
    remainingByFilter: [],
    nights: [
      {
        id: 'p::night-1',
        nightKey: 'strip-1',
        nightIndex: 1,
        status: 'completed',
        filterPlansTonight: [],
      },
    ],
  }
  assert.equal(projectHasUnaccountedAcceptedRawSubSession(project, 'strip-1'), true)
  assert.equal(projectHasUnaccountedAcceptedRawSubSession(project, 'other'), false)
})