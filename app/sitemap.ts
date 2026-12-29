import type { MetadataRoute } from 'next'
import { DOCS_BASE_PATH, flattenDocsPages } from '@/lib/documentation/catalog'
import { ABOUT_PATH, siteOrigin } from '@/lib/seo'

export default function sitemap(): MetadataRoute.Sitemap {
  const origin = siteOrigin()
  const docsUpdated = new Date('2026-12-29')
  return [
    {
      url: `${origin}${ABOUT_PATH}`,
      lastModified: new Date('2026-09-01'),
      changeFrequency: 'weekly',
      priority: 1,
    },
    {
      url: `${origin}${DOCS_BASE_PATH}`,
      lastModified: docsUpdated,
      changeFrequency: 'weekly',
      priority: 0.8,
    },
    ...flattenDocsPages().map((page) => ({
      url: `${origin}${page.href}`,
      lastModified: docsUpdated,
      changeFrequency: 'weekly' as const,
      priority: 0.7,
    })),
  ]
}
