import Link from 'next/link'
import { DocsSearch } from '@/components/documentation/docs-search'
import {
  DOCS_HOME,
  DOCS_SECTIONS,
  docsPageCode,
  docsPageHref,
  docsSectionHasSubsections,
} from '@/lib/documentation/catalog'

export function DocsHome() {
  return (
    <div>
      <div className="sticky top-[calc(5rem+1px)] z-20 -mx-4 bg-white/95 px-4 pb-6 pt-8 backdrop-blur-md sm:-mx-6 sm:px-6 lg:-mx-10 lg:px-10 dark:bg-[#09090a]/95">
        <div className="flex w-full flex-col items-stretch">
          <h1 className="text-center text-2xl font-semibold text-black dark:text-white">{DOCS_HOME.title}</h1>
          <div className="mt-5 w-full">
            <DocsSearch className="w-full" inputClassName="mx-auto w-full max-w-2xl" />
          </div>
        </div>
      </div>

      <nav className="mt-10 w-full" aria-label="Contents">
        <ol>
          {DOCS_SECTIONS.map((section) => {
            const subsections = docsSectionHasSubsections(section)
            const first = section.pages[0]
            return (
              <li key={section.id} className="border-t border-black/10 py-5 dark:border-white/10">
                <div className="flex gap-4">
                  <span className="w-6 shrink-0 pt-1 text-sm tabular-nums text-black/40 dark:text-white/40">
                    {section.order}
                  </span>
                  <div className="min-w-0 flex-1">
                    {subsections || !first ? (
                      <h2 className="text-lg font-semibold text-black dark:text-white">{section.title}</h2>
                    ) : (
                      <h2 className="text-lg font-semibold text-black dark:text-white">
                        <Link href={docsPageHref(section.id, first.slug)} className="hover:underline">
                          {section.title}
                        </Link>
                      </h2>
                    )}
                    {subsections ? (
                      <ul className="mt-3 grid gap-x-8 gap-y-1.5 sm:grid-cols-2 xl:grid-cols-3">
                        {section.pages.map((page) => (
                          <li key={page.slug}>
                            <Link
                              href={docsPageHref(section.id, page.slug)}
                              className="flex gap-3 text-sm leading-6 text-black/60 hover:text-black dark:text-white/60 dark:hover:text-white"
                            >
                              <span className="w-7 shrink-0 tabular-nums text-black/35 dark:text-white/35">
                                {docsPageCode(section, page)}
                              </span>
                              <span>{page.title}</span>
                            </Link>
                          </li>
                        ))}
                      </ul>
                    ) : null}
                  </div>
                </div>
              </li>
            )
          })}
        </ol>
      </nav>
    </div>
  )
}
