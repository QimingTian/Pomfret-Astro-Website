import assert from 'node:assert/strict'
import test from 'node:test'
import { withObservatorySiteAsync } from '@/lib/observatory-site-scope'
import { createRequest } from '@/lib/imaging-queue-store'
import {
  collectFifoPeersForYield,
  createImagingProject,
  deleteProjectById,
  fifoCreatedAtForQueuedProject,
} from '@/lib/imaging-project-store'

test('fifoCreatedAtForQueuedProject prefers queue submission time', () => {
  assert.equal(
    fifoCreatedAtForQueuedProject('2026-01-01T00:00:00.000Z', '2026-02-01T00:00:00.000Z'),
    '2026-01-01T00:00:00.000Z'
  )
  assert.equal(fifoCreatedAtForQueuedProject(undefined, '2026-02-01T00:00:00.000Z'), '2026-02-01T00:00:00.000Z')
})

test('createImagingProject inherits queue createdAt when converting a pending row', async () => {
  await withObservatorySiteAsync('pomfret', async () => {
    const req = await createRequest({
      target: 'FIFO inherit test',
      raHours: 5,
      decDeg: 20,
      filter: 'H',
      exposureSeconds: 300,
      count: 10,
      filterPlans: [{ filterName: 'H', exposureSeconds: 300, count: 10 }],
      outputMode: 'raw_zip',
      email: 'fifo-test@pomfret.org',
      userId: 'fifo-test-user',
      projectMode: true,
      sequenceTemplate: 'dso',
    })
    if ('error' in req) throw new Error(req.error)
    const project = await createImagingProject({
      id: req.id,
      target: req.target,
      raHours: req.raHours!,
      decDeg: req.decDeg!,
      outputMode: 'raw_zip',
      filterPlans: req.filterPlans ?? [],
      estimatedDurationSeconds: req.estimatedDurationSeconds ?? 0,
      firstName: null,
      lastName: null,
      email: req.email ?? null,
    })
  try {
      assert.equal(project.createdAt, req.createdAt)
      const peers = collectFifoPeersForYield([{ id: req.id, createdAt: req.createdAt }], [project])
      assert.equal(peers.find((p) => p.id === req.id)?.createdAt, req.createdAt)
    } finally {
      await deleteProjectById(project.id)
    }
  })
})