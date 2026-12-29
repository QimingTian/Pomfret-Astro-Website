import type { Metadata } from 'next'
import { DOCS_BASE_PATH, DOCS_HOME } from '@/lib/documentation/catalog-meta'
import type { DocsPageRef } from '@/lib/documentation/catalog'
import {
  SEO_KEYWORDS,
  SITE_NAME,
  absoluteUrl,
  openGraphImages,
  siteOrigin,
} from '@/lib/seo'

const DOCS_KEYWORDS = [
  ...SEO_KEYWORDS,
  'observatory documentation',
  'PAN documentation',
  'remote observatory guide',
  'NINA observatory automation',
]

export function docsMetaDescription(text: string, max = 160): string {
  const clean = text.replace(/\s+/g, ' ').trim()
  if (clean.length <= max) return clean
  const clipped = clean.slice(0, max - 1)
  const space = clipped.lastIndexOf(' ')
  return `${(space > 80 ? clipped.slice(0, space) : clipped).trim()}…`
}

function docsMetadata(input: {
  title: string
  description: string
  path: string
  type: 'website' | 'article'
}): Metadata {
  const description = docsMetaDescription(input.description)
  const url = absoluteUrl(input.path)
  const socialTitle = `${input.title} | ${SITE_NAME}`
  return {
    title: input.title,
    description,
    keywords: DOCS_KEYWORDS,
    alternates: { canonical: input.path },
    robots: { index: true, follow: true },
    openGraph: {
      title: socialTitle,
      description,
      url,
      siteName: SITE_NAME,
      locale: 'en_US',
      type: input.type,
      images: openGraphImages(),
    },
    twitter: {
      card: 'summary_large_image',
      title: socialTitle,
      description,
      images: openGraphImages().map((image) => image.url),
    },
  }
}

export function docsHomeMetadata(): Metadata {
  return docsMetadata({
    title: 'Documentation',
    description: DOCS_HOME.subtitle,
    path: DOCS_BASE_PATH,
    type: 'website',
  })
}

export function docsArticleMetadata(pageRef: DocsPageRef): Metadata {
  const title =
    pageRef.section.title === pageRef.page.title
      ? pageRef.page.title
      : `${pageRef.page.title} · ${pageRef.section.title}`
  return docsMetadata({
    title,
    description: pageRef.page.summary,
    path: pageRef.href,
    type: 'article',
  })
}

export function docsHomeJsonLd(): Record<string, unknown> {
  const url = absoluteUrl(DOCS_BASE_PATH)
  return {
    '@context': 'https://schema.org',
    '@type': 'CollectionPage',
    name: DOCS_HOME.title,
    description: DOCS_HOME.subtitle,
    url,
    isPartOf: {
      '@type': 'WebSite',
      name: SITE_NAME,
      url: siteOrigin(),
    },
    publisher: {
      '@type': 'Organization',
      name: SITE_NAME,
      url: siteOrigin(),
    },
  }
}

export function docsArticleJsonLd(pageRef: DocsPageRef): Record<string, unknown> {
  const url = absoluteUrl(pageRef.href)
  return {
    '@context': 'https://schema.org',
    '@graph': [
      {
        '@type': 'TechArticle',
        headline: pageRef.page.title,
        description: pageRef.page.summary,
        url,
        inLanguage: 'en',
        isPartOf: {
          '@type': 'CollectionPage',
          name: DOCS_HOME.title,
          url: absoluteUrl(DOCS_BASE_PATH),
        },
        publisher: {
          '@type': 'Organization',
          name: SITE_NAME,
          url: siteOrigin(),
        },
      },
      {
        '@type': 'BreadcrumbList',
        itemListElement: [
          {
            '@type': 'ListItem',
            position: 1,
            name: 'Documentation',
            item: absoluteUrl(DOCS_BASE_PATH),
          },
          {
            '@type': 'ListItem',
            position: 2,
            name: pageRef.section.title,
            item: absoluteUrl(`${DOCS_BASE_PATH}/${pageRef.section.id}`),
          },
          {
            '@type': 'ListItem',
            position: 3,
            name: pageRef.page.title,
            item: url,
          },
        ],
      },
    ],
  }
}
