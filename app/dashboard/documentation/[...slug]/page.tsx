import { notFound, redirect } from 'next/navigation'
import { JsonLd } from '@/components/seo/json-ld'
import { DocsArticle } from '@/components/documentation/docs-article'
import {
  DOCS_BASE_PATH,
  DOCS_SECTIONS,
  getDocsPage,
  getDocsSection,
} from '@/lib/documentation/catalog'
import { docsArticleJsonLd, docsArticleMetadata } from '@/lib/documentation/seo'

type Props = {
  params: { slug: string[] }
}

export function generateStaticParams() {
  const params: { slug: string[] }[] = []
  for (const section of DOCS_SECTIONS) {
    params.push({ slug: [section.id] })
    for (const page of section.pages) {
      params.push({ slug: [section.id, page.slug] })
    }
  }
  return params
}

export function generateMetadata({ params }: Props) {
  const parts = params.slug.filter(Boolean)
  const [sectionId, pageSlug, ...rest] = parts
  if (!sectionId || rest.length > 0) return {}

  if (!pageSlug) {
    const section = getDocsSection(sectionId)
    const first = section?.pages[0]
    if (!first) return {}
    const pageRef = getDocsPage(sectionId, first.slug)
    return pageRef ? docsArticleMetadata(pageRef) : {}
  }

  if (sectionId === 'overview' && pageSlug === 'what-is-pomfret-astro-network') {
    const pageRef = getDocsPage('overview', 'overview')
    return pageRef ? docsArticleMetadata(pageRef) : {}
  }

  if (sectionId === 'releases' && pageSlug === 'version-releases') {
    const pageRef = getDocsPage('releases', 'pan-12')
    return pageRef ? docsArticleMetadata(pageRef) : {}
  }

  const pageRef = getDocsPage(sectionId, pageSlug)
  return pageRef ? docsArticleMetadata(pageRef) : {}
}

export default function DocumentationSlugPage({ params }: Props) {
  const parts = params.slug.filter(Boolean)
  if (parts.length === 0) {
    redirect(DOCS_BASE_PATH)
  }

  const [sectionId, pageSlug, ...rest] = parts
  if (!sectionId || rest.length > 0) notFound()

  if (sectionId === 'overview' && pageSlug === 'what-is-pomfret-astro-network') {
    redirect(`${DOCS_BASE_PATH}/overview/overview`)
  }

  if (sectionId === 'releases' && pageSlug === 'version-releases') {
    redirect(`${DOCS_BASE_PATH}/releases/pan-12`)
  }

  if (!pageSlug) {
    const section = getDocsSection(sectionId)
    const first = section?.pages[0]
    if (!first) notFound()
    redirect(`${DOCS_BASE_PATH}/${sectionId}/${first.slug}`)
  }

  const pageRef = getDocsPage(sectionId, pageSlug)
  if (!pageRef) notFound()

  return (
    <>
      <JsonLd data={docsArticleJsonLd(pageRef)} />
      <DocsArticle pageRef={pageRef} />
    </>
  )
}
