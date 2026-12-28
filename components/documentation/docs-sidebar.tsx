'use client'

import Link from 'next/link'
import { usePathname } from 'next/navigation'
import { useState } from 'react'
import {
  DOCS_BASE_PATH,
  DOCS_SECTIONS,
  docsPageHref,
  type DocsSection,
} from '@/lib/documentation/catalog'
import { glassTextField } from '@/lib/glass-ui'

export function DocsSidebar() {
  const pathname = usePathname()
  const [mobileOpen, setMobileOpen] = useState(false)

  return (
    <>
      <div className="mb-4 lg:hidden">
        <button
          type="button"
          onClick={() => setMobileOpen((v) => !v)}
          className={`${glassTextField} inline-flex w-auto items-center justify-center px-4 text-apple-dark dark:text-white`}
          aria-expanded={mobileOpen}
        >
          <span>{mobileOpen ? 'Hide' : 'Contents'}</span>
        </button>
      </div>
      <nav
        aria-label="Documentation"
        className={`${mobileOpen ? 'block' : 'hidden'} lg:block`}
      >
        <div className="sticky top-0 z-10 bg-white/95 pb-3 backdrop-blur-md dark:bg-[#09090a]/95">
          <Link
            href={DOCS_BASE_PATH}
            className={`block text-sm font-medium tracking-wide ${
              pathname === DOCS_BASE_PATH
                ? 'text-apple-dark dark:text-[#eee9dc]'
                : 'text-apple-dark/55 hover:text-apple-dark dark:text-[#eee9dc]/55 dark:hover:text-[#eee9dc]'
            }`}
            onClick={() => setMobileOpen(false)}
          >
            Home
          </Link>
        </div>
        <div className="space-y-5">
          {DOCS_SECTIONS.map((section) => (
            <SidebarSection
              key={section.id}
              section={section}
              pathname={pathname}
              onNavigate={() => setMobileOpen(false)}
            />
          ))}
        </div>
      </nav>
    </>
  )
}

function SidebarSection({
  section,
  pathname,
  onNavigate,
}: {
  section: DocsSection
  pathname: string | null
  onNavigate: () => void
}) {
  const sectionActive = pathname?.startsWith(`${DOCS_BASE_PATH}/${section.id}`)
  const [open, setOpen] = useState(true)

  return (
    <div>
      <button
        type="button"
        className="flex w-full items-baseline justify-between gap-2 text-left"
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
      >
        <span
          className={`text-[11px] font-semibold uppercase tracking-[0.14em] ${
            sectionActive
              ? 'text-apple-dark dark:text-[#eee9dc]'
              : 'text-apple-dark/45 dark:text-[#eee9dc]/45'
          }`}
        >
          {String(section.order).padStart(2, '0')} · {section.title}
        </span>
        <span className="text-[10px] text-apple-dark/35 dark:text-[#eee9dc]/35">{open ? '−' : '+'}</span>
      </button>
      {open ? (
        <ul className="mt-2 space-y-0.5 border-l border-black/10 pl-3 dark:border-white/10">
          {section.pages.map((page) => {
            const href = docsPageHref(section.id, page.slug)
            const selected = pathname === href
            return (
              <li key={page.slug}>
                <Link
                  href={href}
                  onClick={onNavigate}
                  className={`block py-1 text-[13px] leading-snug transition-colors ${
                    selected
                      ? 'font-medium text-apple-dark dark:text-[#eee9dc]'
                      : 'text-apple-dark/60 hover:text-apple-dark dark:text-[#eee9dc]/60 dark:hover:text-[#eee9dc]'
                  }`}
                >
                  {page.title}
                </Link>
              </li>
            )
          })}
        </ul>
      ) : null}
    </div>
  )
}
