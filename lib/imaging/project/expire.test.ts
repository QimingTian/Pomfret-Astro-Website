import assert from 'node:assert/strict'
import test from 'node:test'
import { projectSubSessionWindowEndMs } from './store'
import type { ProjectNight } from './store'

test('projectSubSessionWindowEndMs uses planned start plus dynamic overhead', () => {
  const night: ProjectNight = {
    id: 'p::night-1',
    nightKey: '2026-05-19',
    nightIndex: 1,
    status: 'in_progress',
    filterPlansTonight: [{ filterName: 'L', exposureSeconds: 60, count: 10 }],
    plannedStartIso: '2026-05-20T05:00:00.000Z',
  }
  const start = Date.parse(night.plannedStartIso!)
  // 10 min imaging (< 1 h) → 15 min base + 10 min default cooling (no meridian without raHours).
  const end = projectSubSessionWindowEndMs(night)
  assert.equal(end, start + (10 * 60 + 15 * 60 + 10 * 60) * 1000)
})
