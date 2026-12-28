import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

import { renderHandbookMarkdown } from '../lib/documentation/render-markdown.ts'

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const readmePath = path.join(root, 'README.md')

const markdown = renderHandbookMarkdown()
fs.writeFileSync(readmePath, markdown, 'utf8')
console.log(`Wrote ${readmePath} (${markdown.length} bytes)`)