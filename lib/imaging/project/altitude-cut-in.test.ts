import assert from 'node:assert/strict'
import test from 'node:test'
import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

test('nina-sequence cut-in runs when FIFO head is not due or below altitude', () => {
  const src = readFileSync(
    join(
      dirname(fileURLToPath(import.meta.url)),
      '../../../app/api/imaging/nina-sequence/route.ts'
    ),
    'utf8'
  )
  const tryDeliver = src.slice(
    src.indexOf('async function tryDeliverProjectSubSessionTonight'),
    src.indexOf('async function deliverNextEligibleInProgressProjectSubSession')
  )
  assert.match(
    tryDeliver,
    /plannedStartIsDue[\s\S]*deliverNextEligibleInProgressProjectSubSession/,
    'waiting on planned start must try a later project cut-in'
  )
  assert.match(
    tryDeliver,
    /isAltitudeAllowed[\s\S]*deliverNextEligibleInProgressProjectSubSession/,
    'below 30° must try a later project cut-in'
  )
  assert.equal(
    /if \(activeOnBoard\?\.id === project\.id\) \{\s*const successor = await deliverNextEligible/.test(
      tryDeliver
    ),
    false,
    'cut-in must not require the FIFO head to already be onBoard'
  )
})
