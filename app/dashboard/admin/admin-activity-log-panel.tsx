'use client'

import { useCallback, useEffect, useState } from 'react'
import { presentAuditLog } from '@/lib/audit-log-language'
import {
  auditLogHeadline,
  auditLogLineFailed,
  auditLogListTimeLabel,
  auditLogRowVisible,
} from '@/lib/admin-audit-log-display'
import type { AuditLogRow } from '@/app/dashboard/admin/use-admin-tools'

type Props = {
  entries: AuditLogRow[]
  loading: boolean
  error: string | null
  /** Observatory IANA timezone for list/detail clocks. */
  timeZone: string
}

export function AdminActivityLogPanel({ entries, loading, error, timeZone }: Props) {
  const [selected, setSelected] = useState<AuditLogRow | null>(null)

  const closeDetail = useCallback(() => setSelected(null), [])

  useEffect(() => {
    if (!selected) return
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') closeDetail()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [selected, closeDetail])

  const selectedView = selected ? presentAuditLog(selected, timeZone) : null
  const selectedFailed = selected ? auditLogLineFailed(selected) : false

  return (
    <>
      {error ? <p className="mb-2 text-sm text-red-400">{error}</p> : null}
      <div className="admin-activity-log-scroll max-h-[28rem] min-h-[12rem] overflow-y-auto">
        {entries.length === 0 && !loading ? (
          <p className="text-sm text-gray-300">No log entries yet.</p>
        ) : (
          <ul className="space-y-1">
            {entries.filter(auditLogRowVisible).map((row) => {
              const failed = auditLogLineFailed(row)
              const headline = auditLogHeadline(row)
              const timeLabel = auditLogListTimeLabel(row.at, timeZone)
              return (
                <li key={row.id}>
                  <button
                    type="button"
                    onClick={() => setSelected(row)}
                    className={`flex w-full items-baseline gap-3 rounded-md px-2 py-1.5 text-left hover:bg-white/5 focus:outline-none focus-visible:ring-1 focus-visible:ring-white/40 ${
                      failed ? 'border-l-2 border-red-500' : 'border-l-2 border-transparent'
                    }`}
                  >
                    <span className="w-[4.75rem] shrink-0 text-xs tabular-nums text-gray-300">
                      {timeLabel}
                    </span>
                    <span
                      className={`text-sm leading-snug ${
                        failed ? 'font-semibold text-red-300' : 'font-medium text-white'
                      }`}
                    >
                      {headline}
                    </span>
                  </button>
                </li>
              )
            })}
          </ul>
        )}
      </div>

      {selected && selectedView ? (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4"
          role="presentation"
          onClick={closeDetail}
        >
          <div
            role="dialog"
            aria-labelledby="audit-log-detail-title"
            className="flex max-h-[85vh] w-full max-w-2xl flex-col rounded-xl border border-gray-600 bg-[#0c0c0e] shadow-xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-3 border-b border-gray-700 px-5 py-4">
              <div className="min-w-0">
                <p className="text-sm font-medium text-gray-200">{selectedView.eventName}</p>
                <h2
                  id="audit-log-detail-title"
                  className={`mt-1 text-lg font-semibold leading-snug ${
                    selectedFailed ? 'text-red-300' : 'text-white'
                  }`}
                >
                  {selectedView.headline}
                </h2>
                <p className="mt-2 text-sm text-white">
                  {new Date(selected.at).toLocaleString(undefined, {
                    timeZone,
                    weekday: 'short',
                    month: 'short',
                    day: 'numeric',
                    hour: 'numeric',
                    minute: '2-digit',
                    timeZoneName: 'short',
                  })}
                </p>
              </div>
              <button
                type="button"
                onClick={closeDetail}
                className="shrink-0 rounded-lg border border-gray-500 px-3 py-1.5 text-sm text-white hover:bg-gray-800"
              >
                Close
              </button>
            </div>
            <div className="space-y-5 overflow-y-auto px-5 py-4">
              <p className="text-base leading-relaxed text-white">{selectedView.summary}</p>

              {selectedView.facts.length > 0 ? (
                <dl className="grid gap-3 sm:grid-cols-2">
                  {selectedView.facts.map((fact) => (
                    <div key={`${fact.label}-${fact.value}`}>
                      <dt className="text-sm text-gray-200">{fact.label}</dt>
                      <dd
                        className={`mt-0.5 text-base text-white ${
                          fact.emphasis ? 'font-semibold' : 'font-medium'
                        }`}
                      >
                        {fact.value}
                      </dd>
                    </div>
                  ))}
                </dl>
              ) : null}

              {selectedView.previousOrder.length > 0 || selectedView.nextOrder.length > 0 ? (
                <div className="grid gap-4 sm:grid-cols-2">
                  {selectedView.previousOrder.length > 0 ? (
                    <OrderList title="Order before" lines={selectedView.previousOrder} />
                  ) : null}
                  {selectedView.nextOrder.length > 0 ? (
                    <OrderList title="Order after" lines={selectedView.nextOrder} />
                  ) : null}
                </div>
              ) : null}
              {selectedView.orderNote ? (
                <p className="text-sm leading-relaxed text-white">{selectedView.orderNote}</p>
              ) : null}

              {selectedView.reasons.length > 0 ? (
                <section>
                  <h3 className="text-sm font-semibold text-white">Why</h3>
                  <ol className="mt-2 space-y-2">
                    {selectedView.reasons.map((reason, index) => (
                      <li
                        key={`${index}-${reason}`}
                        className="border-l-2 border-white/70 pl-3 text-sm leading-relaxed text-white"
                      >
                        {reason}
                      </li>
                    ))}
                  </ol>
                </section>
              ) : null}
            </div>
          </div>
        </div>
      ) : null}
    </>
  )
}

function OrderList({
  title,
  lines,
}: {
  title: string
  lines: Array<{ position: number; name: string }>
}) {
  return (
    <section>
      <h3 className="text-sm font-semibold text-white">{title}</h3>
      <ol className="mt-2 space-y-1">
        {lines.map((line) => (
          <li key={`${title}-${line.position}-${line.name}`} className="text-sm text-white">
            <span className="mr-2 font-semibold tabular-nums">{line.position}.</span>
            <span className="font-medium">{line.name}</span>
          </li>
        ))}
      </ol>
    </section>
  )
}
