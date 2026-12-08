import assert from 'node:assert/strict'
import test from 'node:test'
import { projectIdsReplannedTonight } from './reconcile'
import type { ImagingProject } from '@/lib/imaging-project-store'

function project(
  partial: Partial<ImagingProject> & Pick<ImagingProject, 'id' | 'status'>
): ImagingProject {
  return {
    projectMode: true,
    createdAt: '2026-12-05T20:00:00.000Z',
    updatedAt: '2026-12-05T20:00:00.000Z',
    target: 'Sh2-224 Project',
    raHours: 5.4,
    decDeg: 43,
    outputMode: 'raw_zip',
    filterPlansTotal: [{ filterName: 'O', exposureSeconds: 300, count: 100 }],
    remainingByFilter: [{ filterName: 'O', exposureSeconds: 300, countRemaining: 100 }],
    onBoard: false,
    nights: [],
    ...partial,
  }
}

test('queue projectMode rows are excluded from fifo self-occupancy', () => {
  const ids = projectIdsReplannedTonight(
    [{ id: 'proj-queue', projectMode: true }, { id: 'single', projectMode: false }],
    [project({ id: 'proj-queue', status: 'pending' })],
    null
  )
  assert.equal(ids.has('proj-queue'), true)
  assert.equal(ids.has('single'), false)
})

test('pending project with no queue row is also replanned (self-hole fix)', () => {
  const orphan = project({ id: 'proj-orphan', status: 'pending' })
  const ids = projectIdsReplannedTonight([], [orphan], null)
  assert.equal(ids.has('proj-orphan'), true)
})

test('active in-progress project keeps occupying fifo free for later peers', () => {
  const active = project({ id: 'proj-active', status: 'in_progress', onBoard: true })
  const ids = projectIdsReplannedTonight([], [active], 'proj-active')
  assert.equal(ids.has('proj-active'), false)
})

test('yielding in-progress project without queue row is replanned (Move Session)', () => {
  const yielding = project({ id: 'proj-yield', status: 'in_progress', onBoard: true })
  const ids = projectIdsReplannedTonight([], [yielding], null)
  assert.equal(ids.has('proj-yield'), true)
})

test('exhausted or approval-pending projects are not treated as replanned', () => {
  const done = project({
    id: 'proj-done',
    status: 'pending',
    remainingByFilter: [{ filterName: 'O', exposureSeconds: 300, countRemaining: 0 }],
  })
  const waiting = project({
    id: 'proj-wait',
    status: 'pending',
    adminApprovalPending: true,
  })
  const ids = projectIdsReplannedTonight([], [done, waiting], null)
  assert.equal(ids.has('proj-done'), false)
  assert.equal(ids.has('proj-wait'), false)
})
