import assert from 'node:assert/strict'
import test from 'node:test'
import { plainScheduleReason, presentAuditLog } from './audit-log-language'

test('old schedule reasons become plain sentences', () => {
  assert.equal(
    plainScheduleReason(
      'Coverage checks: weather-permitted 100% (≥90% required), target ≥30° 100% (100% required).'
    ),
    'Clear weather covers 100% of the run. The requirement is 90%. The target stays above 30° for 100% of the run. The requirement is 100%.'
  )
  assert.match(
    plainScheduleReason('Start at Dec 29, 2:43 AM ET: target at 47.9° (≥30° required).'),
    /Starts at Dec 29, 2:43 AM/
  )
  assert.doesNotMatch(
    plainScheduleReason('Start at Dec 29, 2:43 AM ET: target at 47.9° (≥30° required).'),
    /\bET\b/
  )
})

test('schedule status and plan lines name the session and the change', () => {
  const scheduled = presentAuditLog({
    id: '1',
    at: '2026-12-29T01:43:25.218Z',
    kind: 'session.status_changed',
    message: 'Session status: NGC 2175 Session 1 (abc::night-1) pending → scheduled.',
    detail: {
      target: 'NGC 2175',
      nightIndex: 1,
      nightSubId: 'abc::night-1',
      previousStatus: 'pending',
      nextStatus: 'scheduled',
      plannedStartIso: '2026-12-29T01:43:24.964Z',
      reasons: ['Frames in this session: S 19×180s (19 exposure(s) total).'],
    },
  })
  assert.equal(scheduled.headline, 'NGC 2175 Session 1: waiting → scheduled')
  assert.match(scheduled.summary, /placed on tonight’s schedule/)
  assert.equal(scheduled.reasons[0], 'Frames in this session: S 19×180s (19 exposure(s) total).')

  const plan = presentAuditLog(
    {
      id: '2',
      at: '2026-12-29T01:46:00.000Z',
      kind: 'session.imaging_plan_changed',
      message: 'Session imaging plan changed: NGC 2175 Session 2 (abc::night-2).',
      detail: {
        target: 'NGC 2175',
        nightIndex: 2,
        previousPlannedStartIso: '2026-12-29T01:45:28.765Z',
        plannedStartIso: '2026-12-29T01:46:30.760Z',
        filterPlansTonight: [
          { filterName: 'S', exposureSeconds: 180, count: 1 },
          { filterName: 'H', exposureSeconds: 180, count: 18 },
        ],
      },
    },
    'Europe/Amsterdam'
  )
  assert.equal(plan.headline, 'NGC 2175 Session 2: start time changed')
  assert.match(plan.summary, /start moved/)
  assert.ok(plan.facts.some((fact) => fact.label === 'Frames' && fact.value.includes('H 18')))
})

test('reorder detail shows order before and after', () => {
  const view = presentAuditLog({
    id: '3',
    at: '2026-12-29T02:00:00.000Z',
    kind: 'queue.reorder',
    message: 'Jua Op ‘t Einde changed the session order.',
    detail: {
      previousOrder: [
        { id: 'a', name: 'NGC 2175' },
        { id: 'b', name: 'M1' },
      ],
      nextOrder: [
        { id: 'b', name: 'M1' },
        { id: 'a', name: 'NGC 2175' },
      ],
    },
  })
  assert.equal(view.headline, 'Jua Op ‘t Einde changed the session order')
  assert.deepEqual(
    view.previousOrder.map((line) => line.name),
    ['NGC 2175', 'M1']
  )
  assert.deepEqual(
    view.nextOrder.map((line) => line.name),
    ['M1', 'NGC 2175']
  )
  assert.equal(view.orderNote, null)
})

test('a catch-all removal note says the specific cause was not recorded', () => {
  assert.equal(
    plainScheduleReason(
      'Taken off tonight’s schedule because the weather, a closed window, the target altitude, or the free time no longer supports a run.'
    ),
    'This entry was saved without the specific cause. The session was taken off tonight’s schedule, and the cause was not written down.'
  )
  assert.equal(
    plainScheduleReason('Open time 1:10 AM–3:00 AM: clear weather covers at most 62% of a run in this window. The requirement is 90%.'),
    'Open time 1:10 AM–3:00 AM: clear weather covers at most 62% of a run in this window. The requirement is 90%.'
  )
  const view = presentAuditLog({
    id: '5',
    at: '2026-12-29T03:00:00.000Z',
    kind: 'session.status_changed',
    message: 'NGC 2175 Session 2 was taken off tonight’s schedule.',
    detail: {
      target: 'NGC 2175',
      nightIndex: 2,
      previousStatus: 'scheduled',
      nextStatus: 'pending',
      reasons: [
        'Free time remains tonight, but clear weather does not cover 0.4 hours inside that free time. One exposure and the session setup need that much clear time.',
      ],
    },
  })
  assert.match(view.reasons[0] ?? '', /clear weather does not cover/)
  assert.doesNotMatch(view.reasons.join(' '), /closed window, the target altitude, or the free time/)
})

test('an observatory lock after a failure is not shown as a session failure', () => {
  const lock = presentAuditLog({
    id: 'lock',
    at: '2026-12-29T02:06:43.000Z',
    kind: 'queue.status',
    message: 'Session failure (admin_mark_failed): observatory locked to manual Closed — Maintenance.',
    detail: { reason: 'admin_mark_failed' },
  })
  assert.equal(lock.eventName, 'Observatory status')
  assert.equal(lock.headline, 'The observatory was closed after a session failure')
  assert.match(lock.summary, /An administrator marked the session failed/)
  assert.doesNotMatch(lock.headline, /This session/)
  assert.doesNotMatch(lock.summary, /This session/)
  assert.deepEqual(lock.reasons, ['An administrator marked the session failed.'])

  const failed = presentAuditLog({
    id: 'fail',
    at: '2026-12-29T02:06:43.000Z',
    kind: 'queue.status',
    message: 'Admin marked project sub-session abc::night-1 failed.',
    detail: {
      sessionId: 'abc::night-1',
      projectId: 'abc',
      nightIndex: 1,
      target: 'NGC 2175',
      sessionLabel: 'Session 1-1',
      displayName: 'NGC 2175 Session 1-1',
      reason: 'admin_mark_failed',
    },
  })
  assert.equal(failed.headline, 'NGC 2175 Session 1-1 was marked failed')
  assert.match(failed.summary, /An administrator marked the session failed/)
  assert.deepEqual(failed.reasons, ['An administrator marked the session failed.'])
  assert.doesNotMatch(failed.reasons.join(' '), /admin_mark_failed/)
})

test('older reorder entries say the previous order was not stored', () => {
  const view = presentAuditLog({
    id: '4',
    at: '2026-12-29T02:00:00.000Z',
    kind: 'queue.reorder',
    message: 'James Tian reordered 2 session(s) on pomfret.',
    detail: { orderedIds: ['a', 'b'] },
  })
  assert.match(view.orderNote ?? '', /previous order was not stored|order before the change was not stored/)
  assert.equal(view.nextOrder.length, 2)
})
