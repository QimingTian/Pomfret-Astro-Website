import type { DocsDiataxisKind, DocsPageStatus, DocsSectionId } from '@/lib/documentation/catalog-meta'

export type DocsScreenshotBlock = {
  type: 'screenshot'
  /** Zero-padded id, e.g. "001" — user captures to public/documentation/screenshots/001.png */
  id: string
  /** Short label shown on the placeholder and under the image when present. */
  title: string
  /** Exact capture instructions for the screenshot operator. */
  capture: string
}

export type DocsContentBlock =
  | { type: 'p'; text: string }
  | { type: 'h2'; text: string }
  | { type: 'h3'; text: string }
  | { type: 'ul'; items: string[] }
  | { type: 'ol'; items: string[] }
  | { type: 'note'; text: string }
  | DocsScreenshotBlock

export type DocsPageDef = {
  slug: string
  title: string
  summary: string
  kind: DocsDiataxisKind
  status: DocsPageStatus
  keywords: string[]
  blocks: DocsContentBlock[]
}

export type DocsSectionDef = {
  id: DocsSectionId
  order: number
  title: string
  description: string
  pages: DocsPageDef[]
}

export function p(text: string): DocsContentBlock {
  return { type: 'p', text }
}

export function h2(text: string): DocsContentBlock {
  return { type: 'h2', text }
}

export function h3(text: string): DocsContentBlock {
  return { type: 'h3', text }
}

export function ul(items: string[]): DocsContentBlock {
  return { type: 'ul', items }
}

export function ol(items: string[]): DocsContentBlock {
  return { type: 'ol', items }
}

export function note(text: string): DocsContentBlock {
  return { type: 'note', text }
}

export function shot(id: string, title: string, capture: string): DocsScreenshotBlock {
  return { type: 'screenshot', id, title, capture }
}
