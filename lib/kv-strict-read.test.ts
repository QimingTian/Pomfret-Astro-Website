import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import path from 'node:path'
import test from 'node:test'

const root = path.join(__dirname, '..')

const HOT_DOC_READERS = [
  'lib/imaging/project/store.ts',
  'lib/imaging/queue/store.ts',
  'lib/imaging/session/board.ts',
  'lib/admin-closed-window-store.ts',
  'lib/imaging/core/audit-log.ts',
]

// A transient Redis error must never look like a missing key: the missing-key path seeds Redis
// from the (up to a day stale) Postgres backup and would overwrite live sessions.
test('hot document readers use the strict Redis read', () => {
  for (const rel of HOT_DOC_READERS) {
    const src = readFileSync(path.join(root, rel), 'utf8')
    assert.match(src, /kvGetDocumentStrict\(/, `${rel} must use kvGetDocumentStrict`)
    assert.doesNotMatch(src, /kvGetString\(/, `${rel} must not use the lossy kvGetString`)
  }
})

test('strict read throws when Redis cannot be read instead of returning undefined', () => {
  const src = readFileSync(path.join(root, 'lib/kv-rest.ts'), 'utf8')
  const body = src.slice(src.indexOf('export async function kvGetDocumentStrict'))
  assert.match(body, /throw new KvReadError\(key\)/)
  assert.match(body, /body\.result === null\) return undefined/)
})
