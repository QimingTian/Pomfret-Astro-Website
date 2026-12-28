import Link from 'next/link'
import { DocsBlocks } from '@/components/documentation/docs-blocks'
import {
  DOCS_BASE_PATH,
  getAdjacentDocsPages,
  type DocsPageRef,
} from '@/lib/documentation/catalog'

export function DocsArticle({ pageRef }: { pageRef: DocsPageRef }) {
  const { section, page } = pageRef
  const { prev, next } = getAdjacentDocsPages(section.id, page.slug)

  return (
    <article>
      <Link
        href={DOCS_BASE_PATH}
        className="inline-flex items-center gap-1.5 text-base font-medium text-black/55 hover:text-black dark:text-white/55 dark:hover:text-white"
      >
        <span aria-hidden>←</span>
        Home
      </Link>

      <h1 className="mt-3 text-2xl font-semibold text-black dark:text-white">
        {section.title === page.title ? (
          page.title
        ) : (
          <>
            {section.title}
            <span className="mx-2 font-normal text-black/35 dark:text-white/35" aria-hidden>
              |
            </span>
            {page.title}
          </>
        )}
      </h1>

      {page.blocks.length > 0 ? <DocsBlocks blocks={page.blocks} /> : null}

      <nav
        aria-label="Page"
        className="mt-14 grid gap-4 border-t border-black/10 pt-6 sm:grid-cols-2 dark:border-white/10"
      >
        {prev ? (
          <Link href={prev.href} className="group px-1 py-2">
            <span className="block text-[11px] tracking-wide text-black/40 dark:text-white/40">Previous</span>
            <span className="mt-1 block text-sm font-medium text-black group-hover:underline dark:text-white">
              {prev.page.title}
            </span>
          </Link>
        ) : (
          <span />
        )}
        {next ? (
          <Link href={next.href} className="group px-1 py-2 text-right sm:justify-self-end">
            <span className="block text-[11px] tracking-wide text-black/40 dark:text-white/40">Next</span>
            <span className="mt-1 block text-sm font-medium text-black group-hover:underline dark:text-white">
              {next.page.title}
            </span>
          </Link>
        ) : null}
      </nav>
    </article>
  )
}
