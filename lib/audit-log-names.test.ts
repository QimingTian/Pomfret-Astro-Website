import assert from 'node:assert/strict'
import test from 'node:test'
import { applyAuditSessionNames, auditSessionId } from './audit-log-names'
import { presentAuditLog } from './audit-log-language'

test('older failure rows pick up the session name from the stored id', () => {
  const row = {
    id: 'log-1',
    at: '2026-12-29T02:06:43.873Z',
    kind: 'queue.status',
    message: 'Admin marked project sub-session 6c123386-21cc-4dc8-80fb-5373a44ff5d0::night-1 failed.',
    detail: {
      sessionId: '6c123386-21cc-4dc8-80fb-5373a44ff5d0::night-1',
      projectId: '6c123386-21cc-4dc8-80fb-5373a44ff5d0',
      nightIndex: 1,
    },
  }
  assert.equal(auditSessionId(row), '6c123386-21cc-4dc8-80fb-5373a44ff5d0::night-1')
  const [named] = applyAuditSessionNames(
    [row],
    new Map([['6c123386-21cc-4dc8-80fb-5373a44ff5d0::night-1', 'NGC 2175 Session 1-1']])
  )
  const view = presentAuditLog(named!)
  assert.equal(view.headline, 'NGC 2175 Session 1-1 was marked failed')
  assert.doesNotMatch(view.headline, /This session/)
})
