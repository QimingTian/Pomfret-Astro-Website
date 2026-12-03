'use client'

import { useEffect, useRef, useState, type PointerEvent as ReactPointerEvent } from 'react'
import { queueStatusBadgeClass } from '@/lib/remote/ui-status'
import { queueStatusLabel } from '@/lib/remote/queue-status'

// Hidden with the Current Sessions note below. Restore both together.
// const POMFRET_CALIBRATION_LIBRARY_DRIVE_URL =
//   'https://drive.google.com/drive/folders/1nWZly4-op0yazXUoyr8sAAB9Rm8Jl2D4'

export type RemoteQueuePanelItem = {
  id: string
  target: string
  status: string
  createdAt: string
  userId?: string | null
  email?: string | null
  sessionType?: 'dso' | 'variable_star' | 'exoplanet' | 'asteroid_occultation' /* legacy */
  projectMode?: boolean
  mosaicMode?: boolean
  adminApprovalPending?: boolean
  outputMode?: 'raw_zip' | 'stacked_master' | 'none'
  hasDownload?: boolean
  nights?: Array<{ hasDownload?: boolean }>
}

type Props<T extends RemoteQueuePanelItem = RemoteQueuePanelItem> = {
  queueItems: T[]
  deleteError: string | null
  canInteractWithSession: (item: T) => boolean
  canReorderSessions: boolean
  reorderBusy?: boolean
  sessionActionButtonClass: (enabled: boolean, variant?: 'default' | 'danger') => string
  onDownloadClick: (item: T) => void
  onCheckProgressClick: (item: T) => void
  onEditSessionClick: (item: T) => void
  onDeleteSessionClick: (item: T) => void
  onReorderSessions: (orderedIds: string[]) => void | Promise<void>
}

function reorderIds(ids: string[], fromId: string, toId: string): string[] {
  if (fromId === toId) return ids
  const from = ids.indexOf(fromId)
  const to = ids.indexOf(toId)
  if (from < 0 || to < 0) return ids
  const next = [...ids]
  const [moved] = next.splice(from, 1)
  next.splice(to, 0, moved!)
  return next
}

export function RemoteQueuePanel<T extends RemoteQueuePanelItem>({
  queueItems,
  deleteError,
  canInteractWithSession,
  canReorderSessions,
  reorderBusy = false,
  sessionActionButtonClass,
  onDownloadClick,
  onCheckProgressClick,
  onEditSessionClick,
  onDeleteSessionClick,
  onReorderSessions,
}: Props<T>) {
  const [draftIds, setDraftIds] = useState<string[] | null>(null)
  const [draggingId, setDraggingId] = useState<string | null>(null)
  const dragOriginIdsRef = useRef<string[] | null>(null)
  const latestIdsRef = useRef<string[]>([])
  const itemRefs = useRef(new Map<string, HTMLLIElement>())

  const displayIds = draftIds ?? queueItems.map((item) => item.id)
  latestIdsRef.current = displayIds
  const byId = new Map(queueItems.map((item) => [item.id, item]))

  useEffect(() => {
    if (draggingId) return
    setDraftIds(null)
  }, [queueItems, draggingId])

  function pickTargetId(clientY: number): string | null {
    let bestId: string | null = null
    let bestDist = Number.POSITIVE_INFINITY
    for (const id of latestIdsRef.current) {
      const el = itemRefs.current.get(id)
      if (!el) continue
      const rect = el.getBoundingClientRect()
      const mid = rect.top + rect.height / 2
      const dist = Math.abs(clientY - mid)
      if (dist < bestDist) {
        bestDist = dist
        bestId = id
      }
    }
    return bestId
  }

  function onMovePointerDown(itemId: string, event: ReactPointerEvent<HTMLButtonElement>) {
    if (!canReorderSessions || reorderBusy) return
    if (event.button !== 0) return
    event.preventDefault()
    event.currentTarget.setPointerCapture(event.pointerId)
    const origin = queueItems.map((item) => item.id)
    dragOriginIdsRef.current = origin
    latestIdsRef.current = origin
    setDraftIds(origin)
    setDraggingId(itemId)
  }

  function onMovePointerMove(event: ReactPointerEvent<HTMLButtonElement>) {
    if (!draggingId) return
    const overId = pickTargetId(event.clientY)
    if (!overId) return
    setDraftIds((prev) => {
      const base = prev ?? queueItems.map((item) => item.id)
      const next = reorderIds(base, draggingId, overId)
      latestIdsRef.current = next
      return next
    })
  }

  async function finishDrag(event: ReactPointerEvent<HTMLButtonElement>) {
    if (!draggingId) return
    try {
      event.currentTarget.releasePointerCapture(event.pointerId)
    } catch {
      /* already released */
    }
    const nextIds = latestIdsRef.current
    const origin = dragOriginIdsRef.current
    setDraggingId(null)
    dragOriginIdsRef.current = null
    const unchanged =
      origin != null &&
      origin.length === nextIds.length &&
      origin.every((id, i) => id === nextIds[i])
    if (unchanged) {
      setDraftIds(null)
      return
    }
    setDraftIds(nextIds)
    try {
      await onReorderSessions(nextIds)
    } catch {
      setDraftIds(origin)
    }
  }

  return (
    <section className="max-w-3xl min-w-0">
      <h1 className="text-2xl font-semibold text-apple-dark dark:text-white mb-4">Current Sessions</h1>
      <div className="flex flex-col gap-4">
        {queueItems.length === 0 ? (
          <p className="text-sm text-gray-500 dark:text-gray-500">No sessions.</p>
        ) : (
          <ul className="space-y-2">
            {displayIds.map((id) => {
              const item = byId.get(id)
              if (!item) return null
              const displayStatus = item.status === 'claimed' ? 'in_progress' : item.status
              const statusLabel =
                item.adminApprovalPending === true && displayStatus === 'pending'
                  ? 'Awaiting admin approval'
                  : queueStatusLabel(displayStatus)
              const sessionTypeLabel =
                item.sessionType === 'variable_star'
                  ? 'Variable Star'
                  : item.sessionType === 'exoplanet'
                    ? 'Exoplanet'
                    : item.sessionType === 'asteroid_occultation'
                      ? 'Asteroid Occultation'
                      : 'Deep Sky Object'
              const projectLabel = item.mosaicMode
                ? ' · Mosaic Project Mode'
                : item.projectMode
                  ? ' · Project Mode'
                  : ''
              const projectHasDownloads =
                item.projectMode === true &&
                item.outputMode !== 'none' &&
                (item.nights?.some((n) => n.hasDownload === true) ?? false)
              const showDownloadButton = item.projectMode ? projectHasDownloads : item.hasDownload === true
              const actionsEnabled = canInteractWithSession(item)
              const isDragging = draggingId === item.id
              return (
                <li
                  key={item.id}
                  ref={(el) => {
                    if (el) itemRefs.current.set(item.id, el)
                    else itemRefs.current.delete(item.id)
                  }}
                  className={`rounded-lg border border-gray-200 dark:border-gray-700 px-3 py-2 text-sm transition-opacity ${
                    isDragging ? 'opacity-70 ring-1 ring-white/30' : ''
                  }`}
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="font-medium text-white">{`${item.target} | ${sessionTypeLabel}${projectLabel}`}</span>
                    <span className={`text-xs font-semibold uppercase ${queueStatusBadgeClass(displayStatus)}`}>
                      {statusLabel}
                    </span>
                  </div>
                  <div className="mt-2 flex flex-wrap items-center gap-3">
                    {showDownloadButton && (
                      <button
                        type="button"
                        disabled={!actionsEnabled}
                        onClick={() => void onDownloadClick(item)}
                        className={sessionActionButtonClass(actionsEnabled)}
                      >
                        Download file
                      </button>
                    )}
                    <button
                      type="button"
                      disabled={!actionsEnabled}
                      onClick={() => void onCheckProgressClick(item)}
                      className={sessionActionButtonClass(actionsEnabled)}
                    >
                      Check progress
                    </button>
                    {canReorderSessions && (
                      <button
                        type="button"
                        disabled={reorderBusy}
                        onPointerDown={(e) => onMovePointerDown(item.id, e)}
                        onPointerMove={onMovePointerMove}
                        onPointerUp={(e) => void finishDrag(e)}
                        onPointerCancel={(e) => void finishDrag(e)}
                        className={`${sessionActionButtonClass(!reorderBusy)} touch-none select-none ${
                          isDragging ? 'cursor-grabbing' : 'cursor-grab'
                        }`}
                        aria-label="Move session to change priority"
                        title="Hold and drag to change priority"
                      >
                        Move Session
                      </button>
                    )}
                    {(item.status === 'pending' || item.status === 'scheduled') && (
                      <button
                        type="button"
                        disabled={!actionsEnabled}
                        onClick={() => onEditSessionClick(item)}
                        className={sessionActionButtonClass(actionsEnabled)}
                      >
                        Edit session
                      </button>
                    )}
                    <button
                      type="button"
                      disabled={!actionsEnabled}
                      onClick={() => onDeleteSessionClick(item)}
                      className={sessionActionButtonClass(actionsEnabled, 'danger')}
                    >
                      Delete session
                    </button>
                  </div>
                </li>
              )
            })}
          </ul>
        )}
      </div>
      {deleteError && <p className="mt-3 text-sm text-red-600 dark:text-red-400">{deleteError}</p>}
    </section>
  )
}
