import { DOCS_HOME } from '@/lib/documentation/catalog-meta'
import type { DocsContentBlock, DocsPageDef } from '@/lib/documentation/content-types'
import { HANDBOOK_SECTIONS } from '@/lib/documentation/content/handbook'

function slugifyAnchor(text: string): string {
  return text
    .toLowerCase()
    .replace(/[^\w\s-]/g, '')
    .trim()
    .replace(/\s+/g, '-')
}

function renderBlock(block: DocsContentBlock): string {
  switch (block.type) {
    case 'p':
      return `${block.text}\n`
    case 'h2':
      return `### ${block.text}\n\n`
    case 'h3':
      return `#### ${block.text}\n\n`
    case 'ul':
      return `${block.items.map((item) => `- ${item}`).join('\n')}\n\n`
    case 'ol':
      return `${block.items.map((item, i) => `${i + 1}. ${item}`).join('\n')}\n\n`
    case 'note':
      return `> **Note:** ${block.text}\n\n`
    case 'screenshot':
      return `> **Screenshot ${block.id} — ${block.title}:** ${block.capture}\n\n`
    default:
      return ''
  }
}

function firstParagraphText(blocks: DocsContentBlock[]): string | undefined {
  const block = blocks.find((b) => b.type === 'p')
  return block?.type === 'p' ? block.text : undefined
}

function renderPage(page: DocsPageDef): string {
  const lines: string[] = []
  if (page.status === 'planned') {
    lines.push(`*Status: planned — not yet available in production.*\n\n`)
  }
  for (const block of page.blocks) {
    lines.push(renderBlock(block))
  }
  return lines.join('\n').trimEnd() + '\n'
}

export function renderHandbookMarkdown(): string {
  const lines: string[] = []

  lines.push(`# ${DOCS_HOME.title}\n`)
  lines.push(`${DOCS_HOME.subtitle}\n`)
  lines.push(
    `**${DOCS_HOME.tagline}**\n\n` +
      `[Production site](${DOCS_HOME.platformUrl}) · ` +
      `[Browse documentation on the site](${DOCS_HOME.platformUrl}${'/dashboard/documentation'})\n\n`
  )
  lines.push(
    '> This file is generated from `lib/documentation/content/handbook.ts`, the same source as the in-app PAN handbook. ' +
      'Do not edit `README.md` by hand — run `npm run docs:readme` after changing handbook content.\n\n'
  )

  lines.push('## Contents\n')
  let chapter = 0
  for (const section of HANDBOOK_SECTIONS) {
    chapter += 1
    const sectionAnchor = slugifyAnchor(section.title)
    lines.push(`${chapter}. [${section.title}](#${sectionAnchor})`)
    for (const page of section.pages) {
      if (section.pages.length > 1 || page.title !== section.title) {
        const pageAnchor = `${section.id}-${page.slug}`
        lines.push(`   - [${page.title}](#${pageAnchor})`)
      }
    }
  }
  lines.push('\n---\n')

  chapter = 0
  for (const section of HANDBOOK_SECTIONS) {
    chapter += 1
    lines.push(`## Chapter ${chapter}. ${section.title}\n`)
    lines.push(`${section.description}\n`)

    for (const page of section.pages) {
      const showPageHeading =
        section.pages.length > 1 || page.title !== section.title
      if (showPageHeading) {
        lines.push(`<a id="${section.id}-${page.slug}"></a>\n\n### ${page.title}\n`)
        if (page.summary && page.summary !== firstParagraphText(page.blocks)) {
          lines.push(`_${page.summary}_\n\n`)
        }
      }
      lines.push(renderPage(page))
      lines.push('')
    }
  }

  return `${lines.join('\n').trimEnd()}\n`
}