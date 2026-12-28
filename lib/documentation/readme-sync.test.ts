import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, it } from 'node:test'

import { renderHandbookMarkdown } from '@/lib/documentation/render-markdown'

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..')
const readmePath = path.join(root, 'README.md')

describe('README sync', () => {
  it('matches handbook-generated markdown', () => {
    const onDisk = fs.readFileSync(readmePath, 'utf8')
    const expected = renderHandbookMarkdown()
    assert.equal(
      onDisk,
      expected,
      'README.md is out of date — run npm run docs:readme'
    )
  })
})