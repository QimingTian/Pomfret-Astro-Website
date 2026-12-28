/**
 * PAN documentation catalog — IA + search index over authored section content.
 */

import {
  DOCS_BASE_PATH,
  DOCS_HOME,
  type DocsDiataxisKind,
  type DocsPageStatus,
  type DocsSectionId,
} from '@/lib/documentation/catalog-meta'
import type { DocsContentBlock, DocsPageDef, DocsSectionDef } from '@/lib/documentation/content-types'
import { HANDBOOK_SECTIONS } from '@/lib/documentation/content/handbook'

export type { DocsDiataxisKind, DocsPageStatus, DocsSectionId }
export { DOCS_BASE_PATH, DOCS_HOME }

export type DocsPage = DocsPageDef

export type DocsSection = DocsSectionDef

export type DocsAudienceEntry = {
  id: string
  label: string
  description: string
  href: string
}

export const DOCS_SECTIONS: DocsSection[] = HANDBOOK_SECTIONS.map((section, index) => ({
  ...section,
  order: index + 1,
}))

export const DOCS_AUDIENCE_ENTRIES: DocsAudienceEntry[] = [
  {
    id: 'learn',
    label: 'I want to learn about PAN',
    description: '',
    href: `${DOCS_BASE_PATH}/overview/what-is-pomfret-astro-network`,
  },
  {
    id: 'use',
    label: 'I use PAN',
    description: '',
    href: `${DOCS_BASE_PATH}/how-to-use/sign-up`,
  },
  {
    id: 'join',
    label: 'I want to join PAN',
    description: '',
    href: `${DOCS_BASE_PATH}/integration/integration`,
  },
  {
    id: 'manage',
    label: 'I manage an observatory',
    description: '',
    href: `${DOCS_BASE_PATH}/administration/account-page`,
  },
  {
    id: 'develop',
    label: 'I develop PAN',
    description: '',
    href: `${DOCS_BASE_PATH}/developer/developer`,
  },
]

export type DocsPageRef = {
  section: DocsSection
  page: DocsPage
  href: string
  pathSegments: [DocsSectionId, string]
}

export function docsPageHref(sectionId: DocsSectionId, pageSlug: string): string {
  return `${DOCS_BASE_PATH}/${sectionId}/${pageSlug}`
}

/** Chapters whose pages are subsections, including Overview's single section 1a. */
export function docsSectionHasSubsections(section: DocsSection): boolean {
  return section.pages.length > 1 || section.pages[0]?.title !== section.title
}

export function docsPageCode(section: DocsSection, page: DocsPage): string {
  if (!docsSectionHasSubsections(section)) return String(section.order)
  const index = section.pages.findIndex((item) => item.slug === page.slug)
  const letter = String.fromCharCode(97 + Math.max(index, 0))
  return `${section.order}${letter}`
}

export function docsHitLocation(section: DocsSection, page: DocsPage): string {
  const code = docsPageCode(section, page)
  if (page.title === section.title) return `${code}  ${section.title}`
  return `${code}  ${page.title}`
}

export function flattenDocsPages(): DocsPageRef[] {
  const out: DocsPageRef[] = []
  for (const section of DOCS_SECTIONS) {
    for (const page of section.pages) {
      out.push({
        section,
        page,
        href: docsPageHref(section.id, page.slug),
        pathSegments: [section.id, page.slug],
      })
    }
  }
  return out
}

export function getDocsSection(sectionId: string): DocsSection | undefined {
  return DOCS_SECTIONS.find((s) => s.id === sectionId)
}

export function getDocsPage(sectionId: string, pageSlug: string): DocsPageRef | undefined {
  const section = getDocsSection(sectionId)
  if (!section) return undefined
  const page = section.pages.find((p) => p.slug === pageSlug)
  if (!page) return undefined
  return {
    section,
    page,
    href: docsPageHref(section.id, page.slug),
    pathSegments: [section.id, page.slug],
  }
}

export function getAdjacentDocsPages(sectionId: string, pageSlug: string): {
  prev: DocsPageRef | null
  next: DocsPageRef | null
} {
  const all = flattenDocsPages()
  const idx = all.findIndex((p) => p.section.id === sectionId && p.page.slug === pageSlug)
  if (idx < 0) return { prev: null, next: null }
  return {
    prev: idx > 0 ? all[idx - 1]! : null,
    next: idx < all.length - 1 ? all[idx + 1]! : null,
  }
}

function blockSearchText(block: DocsContentBlock): string {
  switch (block.type) {
    case 'p':
    case 'h2':
    case 'h3':
    case 'note':
      return block.text
    case 'ul':
    case 'ol':
      return block.items.join(' ')
    case 'screenshot':
      return `${block.id} ${block.title} ${block.capture}`
    default:
      return ''
  }
}

export type DocsSearchHit = DocsPageRef & {
  score: number
  snippet: string
  location: string
}

function pageSearchTexts(ref: DocsPageRef): string[] {
  return [ref.page.title, ref.section.title, ...ref.page.blocks.map(blockSearchText)].filter(Boolean)
}

function splitSentences(text: string): string[] {
  return text
    .split(/(?<=[.!?])\s+/)
    .map((sentence) => sentence.trim())
    .filter(Boolean)
}

function clipAroundMatch(sentence: string, index: number, matchLength: number, max = 168): string {
  if (sentence.length <= max) return sentence
  let start = Math.max(0, index - 42)
  let end = Math.min(sentence.length, start + max)
  start = Math.max(0, end - max)
  if (start > 0) {
    const space = sentence.indexOf(' ', start)
    if (space >= 0 && space < index) start = space + 1
  }
  if (end < sentence.length) {
    const space = sentence.lastIndexOf(' ', end)
    if (space > index + matchLength) end = space
  }
  const prefix = start > 0 ? '…' : ''
  const suffix = end < sentence.length ? '…' : ''
  return `${prefix}${sentence.slice(start, end).trim()}${suffix}`
}

function snippetForQuery(texts: string[], phrase: string, terms: string[]): string {
  const sentences = texts.flatMap(splitSentences)
  const lowerPhrase = phrase.toLowerCase()
  const phraseSentence = sentences.find((sentence) => sentence.toLowerCase().includes(lowerPhrase))
  if (phraseSentence) {
    const index = phraseSentence.toLowerCase().indexOf(lowerPhrase)
    return clipAroundMatch(phraseSentence, index, phrase.length)
  }
  for (const term of terms) {
    const sentence = sentences.find((item) => item.toLowerCase().includes(term))
    if (!sentence) continue
    const index = sentence.toLowerCase().indexOf(term)
    return clipAroundMatch(sentence, index, term.length)
  }
  return sentences[0] ?? texts[0] ?? ''
}

export function searchDocsCatalog(query: string, limit = 12): DocsSearchHit[] {
  const phrase = query.trim()
  const q = phrase.toLowerCase()
  if (!q) return []
  const terms = q.split(/\s+/).filter(Boolean)
  const hits: DocsSearchHit[] = []
  for (const ref of flattenDocsPages()) {
    const texts = pageSearchTexts(ref)
    const hay = texts.join(' ').toLowerCase()
    let score = 0
    for (const term of terms) {
      if (ref.page.title.toLowerCase().includes(term)) score += 8
      if (ref.section.title.toLowerCase().includes(term)) score += 4
      if (ref.page.keywords.some((k) => k.toLowerCase().includes(term))) score += 3
      if (hay.includes(term)) score += 1
    }
    if (hay.includes(q)) score += 6
    if (score > 0) {
      hits.push({
        ...ref,
        score,
        snippet: snippetForQuery(texts, phrase, terms),
        location: docsHitLocation(ref.section, ref.page),
      })
    }
  }
  hits.sort((a, b) => b.score - a.score || a.page.title.localeCompare(b.page.title))
  return hits.slice(0, limit)
}

/** All screenshot placeholders in reading order — use when capturing. */
export function listDocsScreenshotPlaceholders(): Array<{
  id: string
  title: string
  capture: string
  pageHref: string
}> {
  const out: Array<{ id: string; title: string; capture: string; pageHref: string }> = []
  for (const ref of flattenDocsPages()) {
    for (const block of ref.page.blocks) {
      if (block.type === 'screenshot') {
        out.push({
          id: block.id,
          title: block.title,
          capture: block.capture,
          pageHref: ref.href,
        })
      }
    }
  }
  out.sort((a, b) => a.id.localeCompare(b.id))
  return out
}
