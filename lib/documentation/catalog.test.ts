import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import {
  DOCS_SECTIONS,
  docsSectionHasSubsections,
  flattenDocsPages,
  getAdjacentDocsPages,
  getDocsPage,
  searchDocsCatalog,
} from '@/lib/documentation/catalog'

describe('documentation catalog', () => {
  it('has eight handbook chapters with content on every page', () => {
    assert.equal(DOCS_SECTIONS.length, 8)
    assert.deepEqual(
      DOCS_SECTIONS.map((section) => section.id),
      [
        'overview',
        'network',
        'scheduling',
        'how-to-use',
        'all-sky-camera',
        'administration',
        'integration',
        'developer',
      ]
    )
    for (const section of DOCS_SECTIONS) {
      const slugs = section.pages.map((p) => p.slug)
      assert.equal(new Set(slugs).size, slugs.length)
      assert.ok(section.pages.length > 0)
      for (const page of section.pages) {
        assert.ok(page.blocks.length > 0, `${section.id}/${page.slug} needs content blocks`)
      }
    }
  })

  it('developer chapter has technical subpages including frame evaluation', () => {
    const dev = DOCS_SECTIONS.find((s) => s.id === 'developer')
    assert.ok(dev)
    assert.ok(dev.pages.length >= 5)
    assert.ok(dev.pages.some((p) => p.slug === 'nina-agent'))
    assert.ok(dev.pages.some((p) => p.slug === 'frame-evaluation'))
  })

  it('shows overview as a single chapter link like network and scheduling', () => {
    const overview = DOCS_SECTIONS.find((s) => s.id === 'overview')
    assert.ok(overview)
    assert.equal(overview.pages.length, 1)
    assert.equal(overview.pages[0]?.title, overview.title)
    assert.equal(docsSectionHasSubsections(overview), false)
  })

  it('resolves pages and adjacent navigation', () => {
    const page = getDocsPage('overview', 'overview')
    assert.ok(page)
    assert.equal(page.href, '/dashboard/documentation/overview/overview')
    const { next } = getAdjacentDocsPages('overview', 'overview')
    assert.ok(next)
    assert.equal(next.page.slug, 'member-system')
  })

  it('searches the handbook, including scheduling text', () => {
    const hits = searchDocsCatalog('moon avoidance')
    assert.ok(hits.length > 0)
    assert.ok(hits.some((h) => h.section.id === 'scheduling' || h.section.id === 'administration'))
    assert.ok(hits.every((hit) => hit.snippet.toLowerCase().includes('moon')))
    assert.ok(hits.some((hit) => hit.location.includes('Automatic Scheduling')))
    assert.equal(searchDocsCatalog('').length, 0)
    assert.equal(flattenDocsPages().length, 31)
  })

  it('returns the matching sentence and the handbook location', () => {
    const hits = searchDocsCatalog('4:00 PM')
    const schedule = hits.find((hit) => hit.page.slug === 'schedule-control')
    assert.ok(schedule)
    assert.match(schedule.snippet, /4:00 PM/)
    assert.equal(schedule.location, '6c  Schedule Control')
  })
})
