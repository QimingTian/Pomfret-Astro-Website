import assert from 'node:assert/strict'
import test from 'node:test'
import { withObservatorySiteAsync } from '@/lib/observatory-site-scope'
import {
  createRequest,
  deleteRequestById,
  getRequestById,
  patchRequestScheduleInsight,
} from '@/lib/imaging-queue-store'
import {
  armEmergencyStop,
  getEmergencyStopState,
  resetEmergencyStopForTests,
} from '@/lib/imaging/session/emergency-stop'
import {
  EMERGENCY_STOP_SUBMIT_HOLD_REASON,
  holdSubmittedSessionIfEmergencyStopBlocking,
} from '@/lib/imaging/session/emergency-stop-holds'

async function seedPendingSession() {
  const created = await createRequest({
    target: 'Post-ESTOP Target',
    raHours: 5,
    decDeg: 20,
    filter: 'G',
    exposureSeconds: 30,
    count: 10,
    userId: 'test-estop-hold-submit',
    email: 'estop-hold@example.com',
    sessionPassword: 'test-pass',
    firstName: 'Estop',
    lastName: 'Hold',
  })
  assert.ok(!('error' in created), JSON.stringify(created))
  return created
}

async function cleanupSession(id: string | undefined): Promise<void> {
  if (!id) return
  try {
    await deleteRequestById(id)
  } catch {
    // best-effort — do not leave fixture rows in live KV
  }
}

test('holdSubmittedSessionIfEmergencyStopBlocking is a no-op when ESTOP is idle', async () => {
  await withObservatorySiteAsync('pomfret', async () => {
    let id: string | undefined
    try {
      await resetEmergencyStopForTests()
      const created = await seedPendingSession()
      id = created.id
      const result = await holdSubmittedSessionIfEmergencyStopBlocking(created.id)
      assert.equal(result.held, false)
      const row = await getRequestById(created.id)
      assert.equal(row?.status, 'pending')
    } finally {
      await cleanupSession(id)
      await resetEmergencyStopForTests()
    }
  })
})

test('holdSubmittedSessionIfEmergencyStopBlocking holds new scheduled submits and tracks ids', async () => {
  await withObservatorySiteAsync('pomfret', async () => {
    let id: string | undefined
    try {
      await resetEmergencyStopForTests()
      await armEmergencyStop('James Tian', ['already-held'])
      const created = await seedPendingSession()
      id = created.id
      await patchRequestScheduleInsight(created.id, {
        status: 'scheduled',
        plannedStartIso: new Date().toISOString(),
        reasons: ['Would have run tonight.'],
      })

      const result = await holdSubmittedSessionIfEmergencyStopBlocking(created.id)
      assert.equal(result.held, true)
      assert.equal(result.row?.status, 'on_hold')
      assert.equal(result.row?.onHoldFromStatus, 'scheduled')
      assert.deepEqual(result.row?.scheduleReasons, [EMERGENCY_STOP_SUBMIT_HOLD_REASON])

      const state = await getEmergencyStopState()
      assert.ok(state?.heldSessionIds.includes('already-held'))
      assert.ok(state?.heldSessionIds.includes(created.id))
    } finally {
      await cleanupSession(id)
      await resetEmergencyStopForTests()
    }
  })
})

test('holdSubmittedSessionIfEmergencyStopBlocking holds pending submits during stopped ESTOP', async () => {
  await withObservatorySiteAsync('pomfret', async () => {
    let id: string | undefined
    try {
      await resetEmergencyStopForTests()
      const { state: armed } = await armEmergencyStop('admin', [])
      const { markEmergencyStopCompleted } = await import('@/lib/imaging/session/emergency-stop')
      await markEmergencyStopCompleted(armed.queueId)

      const created = await seedPendingSession()
      id = created.id
      const result = await holdSubmittedSessionIfEmergencyStopBlocking(created.id)
      assert.equal(result.held, true)
      assert.equal(result.row?.status, 'on_hold')
      assert.equal(result.row?.onHoldFromStatus, 'pending')

      const state = await getEmergencyStopState()
      assert.ok(state?.heldSessionIds.includes(created.id))
    } finally {
      await cleanupSession(id)
      await resetEmergencyStopForTests()
    }
  })
})
