'use client'

import Link from 'next/link'
import { useEffect, useId, useMemo, useRef, useState, type KeyboardEvent } from 'react'
import { searchDocsCatalog } from '@/lib/documentation/catalog'
import { glassSurface, glassTextField } from '@/lib/glass-ui'

type Props = {
  className?: string
  inputClassName?: string
}

export function DocsSearch({ className = '', inputClassName = '' }: Props) {
  const listId = useId()
  const inputRef = useRef<HTMLInputElement>(null)
  const rootRef = useRef<HTMLDivElement>(null)
  const [query, setQuery] = useState('')
  const [open, setOpen] = useState(false)
  const [activeIndex, setActiveIndex] = useState(0)

  const hits = useMemo(() => searchDocsCatalog(query), [query])

  useEffect(() => {
    setActiveIndex(0)
  }, [query])

  useEffect(() => {
    function onPointerDown(e: MouseEvent) {
      if (!rootRef.current?.contains(e.target as Node)) setOpen(false)
    }
    document.addEventListener('mousedown', onPointerDown)
    return () => document.removeEventListener('mousedown', onPointerDown)
  }, [])

  const showPanel = open && query.trim().length > 0

  function onKeyDown(e: KeyboardEvent<HTMLInputElement>) {
    if (!showPanel) return
    if (e.key === 'ArrowDown') {
      e.preventDefault()
      setActiveIndex((i) => Math.min(i + 1, Math.max(hits.length - 1, 0)))
    } else if (e.key === 'ArrowUp') {
      e.preventDefault()
      setActiveIndex((i) => Math.max(i - 1, 0))
    } else if (e.key === 'Enter') {
      const hit = hits[activeIndex]
      if (hit) {
        e.preventDefault()
        window.location.assign(hit.href)
      }
    } else if (e.key === 'Escape') {
      setOpen(false)
    }
  }

  return (
    <div ref={rootRef} className={`relative ${className}`}>
      <label className="sr-only" htmlFor={listId + '-input'}>
        Search documentation
      </label>
      <input
        ref={inputRef}
        id={listId + '-input'}
        type="search"
        enterKeyHint="search"
        role="combobox"
        aria-expanded={showPanel}
        aria-controls={listId}
        aria-autocomplete="list"
        aria-activedescendant={showPanel && hits[activeIndex] ? `${listId}-opt-${activeIndex}` : undefined}
        placeholder="Search"
        value={query}
        onChange={(e) => {
          setQuery(e.target.value)
          setOpen(true)
        }}
        onFocus={() => setOpen(true)}
        onKeyDown={onKeyDown}
        className={`plan-glass-field glass-pill ${glassTextField} block text-left font-normal text-apple-dark placeholder:text-apple-dark/45 focus:outline-none dark:text-white dark:placeholder:text-white/50 ${inputClassName}`}
      />

      {showPanel ? (
        <div
          id={listId}
          role="listbox"
          className={`${glassSurface} absolute left-0 right-0 z-40 mt-1 max-h-[min(32rem,70vh)] w-full overflow-auto border border-white/15 bg-[#151616]/95 p-2 text-sm shadow-[var(--lg-bezel)] backdrop-blur-[40px] backdrop-saturate-150`}
          style={{ WebkitBackdropFilter: 'blur(40px) saturate(150%)' }}
        >
          {hits.length === 0 ? (
            <p className="px-2 py-2 text-white/60">No matches.</p>
          ) : (
            <ul>
              {hits.map((hit, i) => (
                <li key={hit.href} role="option" id={`${listId}-opt-${i}`} aria-selected={i === activeIndex}>
                  <Link
                    href={hit.href}
                    onClick={() => setOpen(false)}
                    onMouseEnter={() => setActiveIndex(i)}
                    className={`flex cursor-pointer items-start justify-between gap-4 rounded-md px-2 py-2 text-white ${
                      i === activeIndex ? 'bg-white/10' : 'hover:bg-white/10'
                    }`}
                  >
                    <span className="min-w-0 flex-1 text-left leading-5">
                      <HighlightedSnippet text={hit.snippet} query={query} />
                    </span>
                    <span className="shrink-0 pt-0.5 text-right text-xs leading-5 text-white/50">
                      {hit.location}
                    </span>
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </div>
      ) : null}
    </div>
  )
}

function HighlightedSnippet({ text, query }: { text: string; query: string }) {
  const terms = query.trim().split(/\s+/).filter(Boolean)
  if (terms.length === 0) return <>{text}</>
  const escaped = terms.map((term) => term.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'))
  const pattern = new RegExp(`(${escaped.join('|')})`, 'ig')
  const parts = text.split(pattern)
  return (
    <>
      {parts.map((part, index) =>
        terms.some((term) => part.toLowerCase() === term.toLowerCase()) ? (
          <mark key={index} className="rounded-sm bg-amber-300 px-0.5 font-semibold text-neutral-950">
            {part}
          </mark>
        ) : (
          <span key={index}>{part}</span>
        )
      )}
    </>
  )
}
