import assert from 'node:assert/strict'
import test from 'node:test'
import { getDocsPage } from './catalog'
import { docsArticleJsonLd, docsArticleMetadata, docsHomeMetadata, docsMetaDescription } from './seo'

test('documentation pages are indexable and name their own canonical URL', () => {
  const home = docsHomeMetadata()
  assert.equal(home.robots && typeof home.robots === 'object' ? home.robots.index : null, true)
  assert.equal(home.alternates?.canonical, '/dashboard/documentation')
  assert.match(String(home.description), /documentation/i)

  const page = getDocsPage('releases', 'pan-12')
  assert.ok(page)
  const meta = docsArticleMetadata(page)
  assert.equal(meta.alternates?.canonical, '/dashboard/documentation/releases/pan-12')
  assert.equal(meta.title, 'PAN 12 · Version Releases')
  assert.match(String(meta.description), /PAN 12/)
  assert.ok(String(meta.description).length <= 160)
  assert.doesNotMatch(String(meta.description), /…/)
  assert.equal(meta.robots && typeof meta.robots === 'object' ? meta.robots.index : null, true)

  const json = docsArticleJsonLd(page)
  assert.equal(json['@context'], 'https://schema.org')
})

test('documentation descriptions stay within a search snippet', () => {
  const description = docsMetaDescription(
    'PAN 12 was released on December 28, 2026. Deep-sky sessions now return Raw or Accepted Raw, the handbook is the documentation for the platform, and the administrator Log is written in ordinary language.'
  )
  assert.ok(description.length <= 160)
  assert.match(description, /PAN 12/)
})
