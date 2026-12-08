'use client'

import { useEffect, useRef, useState, type PointerEvent as ReactPointerEvent, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { queueStatusBadgeClass } from '@/lib/remote/ui-status'
import { queueStatusLabel } from '@/lib/remote/queue-status'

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

type DragState = {
  id: string
  pointerId: number
  offsetX: number
  offsetY: number
  width: number
  height: number
  originIds: string[]
  dropIndex: number
  x: number
  y: number
}

function sessionTypeLabel(item: RemoteQueuePanelItem): string {
  if (item.sessionType === 'variable_star') return 'Variable Star'
  if (item.sessionType === 'exoplanet') return 'Exoplanet'
  if (item.sessionType === 'asteroid_occultation') return 'Asteroid Occultation'
  return 'Deep Sky Object'
}

function projectLabel(item: RemoteQueuePanelItem): string {
  if (item.mosaicMode) return ' · Mosaic Project Mode'
  if (item.projectMode) return ' · Project Mode'
  return ''
}

function insertIdAt(idsWithoutDrag: string[], dragId: string, dropIndex: number): string[] {
  const next = [...idsWithoutDrag]
  const clamped = Math.max(0, Math.min(dropIndex, next.length))
  next.splice(clamped, 0, dragId)
  return next
}

function normalizeQueueStatus(status: string): string {
  return status === 'claimed' ? 'in_progress' : status
}

/** Completed/failed never move. */
function isFrozenQueueStatus(status: string): boolean {
  const s = normalizeQueueStatus(status)
  return s === 'completed' || s === 'failed'
}

/**
 * Drop target cannot sit above completed/failed, or above a plain in-progress
 * session (already imaging and immovable). Waiting rows may still move ahead of
 * in-progress projects/mosaics for FIFO yield.
 */
function blocksDropBefore(
  anchorStatus: string,
  anchorIsProject: boolean
): boolean {
  const anchor = normalizeQueueStatus(anchorStatus)
  if (anchor === 'completed' || anchor === 'failed') return true
  if (anchor === 'in_progress' && !anchorIsProject) return true
  return false
}

function minReorderDropIndex(
  idsWithoutDrag: string[],
  statusById: Map<string, string>,
  projectModeById: Map<string, boolean>
): number {
  let minDrop = 0
  for (let i = 0; i < idsWithoutDrag.length; i += 1) {
    const id = idsWithoutDrag[i]!
    const status = statusById.get(id)
    if (status && blocksDropBefore(status, projectModeById.get(id) === true)) {
      minDrop = i + 1
    }
  }
  return minDrop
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
  const [drag, setDrag] = useState<DragState | null>(null)
  const [portalReady, setPortalReady] = useState(false)
  const dragRef = useRef<DragState | null>(null)
  const itemRefs = useRef(new Map<string, HTMLLIElement>())

  const displayIds = draftIds ?? queueItems.map((item) => item.id)
  const byId = new Map(queueItems.map((item) => [item.id, item]))

  useEffect(() => {
    setPortalReady(true)
    return () => {
      document.body.classList.remove('select-none')
    }
  }, [])

  useEffect(() => {
    if (drag) return
    setDraftIds(null)
  }, [queueItems, drag])

  useEffect(() => {
    dragRef.current = drag
  }, [drag])

  function statusByIdMap(): Map<string, string> {
    return new Map(queueItems.map((item) => [item.id, item.status]))
  }

  function projectModeByIdMap(): Map<string, boolean> {
    return new Map(
      queueItems.map((item) => [
        item.id,
        item.projectMode === true || item.mosaicMode === true,
      ])
    )
  }

  function measureDropIndex(clientY: number, dragId: string, orderedIds: string[]): number {
    const without = orderedIds.filter((id) => id !== dragId)
    if (without.length === 0) return 0
    let raw = without.length
    for (let i = 0; i < without.length; i += 1) {
      const el = itemRefs.current.get(without[i]!)
      if (!el) continue
      const rect = el.getBoundingClientRect()
      if (clientY < rect.top + rect.height / 2) {
        raw = i
        break
      }
    }
    return Math.max(raw, minReorderDropIndex(without, statusByIdMap(), projectModeByIdMap()))
  }

  function clearDragVisual() {
    dragRef.current = null
    setDrag(null)
    document.body.classList.remove('select-none')
    const active = document.activeElement
    if (active instanceof HTMLElement) active.blur()
  }

  async function commitDrag(nextIds: string[], originIds: string[]) {
    const unchanged =
      originIds.length === nextIds.length && originIds.every((id, i) => id === nextIds[i])
    if (unchanged) {
      setDraftIds(null)
      return
    }
    setDraftIds(nextIds)
    try {
      await onReorderSessions(nextIds)
    } catch {
      setDraftIds(originIds)
    }
  }

  function canMoveSession(item: RemoteQueuePanelItem): boolean {
    const status = normalizeQueueStatus(item.status)
    if (isFrozenQueueStatus(status)) return false
    // Projects may still be reordered while imaging (FIFO yield); plain sessions may not.
    if (item.projectMode === true || item.mosaicMode === true) return true
    return status !== 'in_progress'
  }

  function onMovePointerDown(itemId: string, event: ReactPointerEvent<HTMLButtonElement>) {
    if (!canReorderSessions || reorderBusy || dragRef.current) return
    if (event.button !== 0) return
    const item = byId.get(itemId)
    if (!item || !canMoveSession(item)) return
    event.preventDefault()
    event.stopPropagation()

    const card = itemRefs.current.get(itemId)
    if (!card) return
    const rect = card.getBoundingClientRect()
    const originIds = queueItems.map((row) => row.id)
    const startIndex = originIds.indexOf(itemId)
    const next: DragState = {
      id: itemId,
      pointerId: event.pointerId,
      offsetX: event.clientX - rect.left,
      offsetY: event.clientY - rect.top,
      width: rect.width,
      height: rect.height,
      originIds,
      dropIndex: Math.max(0, startIndex),
      x: rect.left,
      y: rect.top,
    }
    dragRef.current = next
    setDraftIds(originIds)
    setDrag(next)
    document.body.classList.add('select-none')

    const onMove = (ev: PointerEvent) => {
      const current = dragRef.current
      if (!current || ev.pointerId !== current.pointerId) return
      const dropIndex = measureDropIndex(ev.clientY, current.id, current.originIds)
      const patched: DragState = {
        ...current,
        dropIndex,
        x: ev.clientX - current.offsetX,
        y: ev.clientY - current.offsetY,
      }
      dragRef.current = patched
      setDrag(patched)
    }

    const onUp = (ev: PointerEvent) => {
      if (ev.pointerId !== next.pointerId) return
      window.removeEventListener('pointermove', onMove)
      window.removeEventListener('pointerup', onUp)
      window.removeEventListener('pointercancel', onUp)
      const current = dragRef.current
      clearDragVisual()
      if (!current) return
      const without = current.originIds.filter((id) => id !== current.id)
      const nextIds = insertIdAt(without, current.id, current.dropIndex)
      void commitDrag(nextIds, current.originIds)
    }

    window.addEventListener('pointermove', onMove)
    window.addEventListener('pointerup', onUp)
    window.addEventListener('pointercancel', onUp)
  }

  function renderSessionCard(item: T, opts?: { floating?: boolean }): ReactNode {
    const displayStatus = item.status === 'claimed' ? 'in_progress' : item.status
    const statusLabel =
      item.adminApprovalPending === true && displayStatus === 'pending'
        ? 'Awaiting admin approval'
        : queueStatusLabel(displayStatus)
    const projectHasDownloads =
      item.projectMode === true &&
      item.outputMode !== 'none' &&
      (item.nights?.some((n) => n.hasDownload === true) ?? false)
    const showDownloadButton = item.projectMode ? projectHasDownloads : item.hasDownload === true
    const actionsEnabled = canInteractWithSession(item)
    const floating = opts?.floating === true

    return (
      <div
        className={`rounded-lg border border-gray-200 dark:border-gray-700 px-3 py-2 text-sm ${
          floating ? 'bg-[#151616] shadow-xl shadow-black/50 ring-1 ring-amber-300/40' : ''
        }`}
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="font-medium text-white">{`${item.target} | ${sessionTypeLabel(item)}${projectLabel(item)}`}</span>
          <span className={`text-xs font-semibold uppercase ${queueStatusBadgeClass(displayStatus)}`}>
            {statusLabel}
          </span>
        </div>
        <div className="mt-2 flex flex-wrap items-center gap-3">
          {showDownloadButton && (
            <button
              type="button"
              disabled={!actionsEnabled || floating}
              onClick={() => void onDownloadClick(item)}
              className={sessionActionButtonClass(actionsEnabled && !floating)}
            >
              Download file
            </button>
          )}
          <button
            type="button"
            disabled={!actionsEnabled || floating}
            onClick={() => void onCheckProgressClick(item)}
            className={sessionActionButtonClass(actionsEnabled && !floating)}
          >
            Check progress
          </button>
          {canReorderSessions && (
            <button
              type="button"
              disabled={reorderBusy || floating || !canMoveSession(item)}
              onPointerDown={(e) => onMovePointerDown(item.id, e)}
              className={`${sessionActionButtonClass(
                !reorderBusy && !floating && canMoveSession(item)
              )} touch-none select-none ${
                floating ? 'cursor-grabbing' : canMoveSession(item) ? 'cursor-grab' : 'cursor-not-allowed'
              }`}
              aria-label="Move to change priority"
              title={
                canMoveSession(item)
                  ? 'Hold and drag to change priority'
                  : isFrozenQueueStatus(item.status)
                    ? 'Completed and failed sessions cannot be moved'
                    : 'In-progress sessions cannot be moved'
              }
            >
              Move
            </button>
          )}
          {(item.status === 'pending' || item.status === 'scheduled') && (
            <button
              type="button"
              disabled={!actionsEnabled || floating}
              onClick={() => onEditSessionClick(item)}
              className={sessionActionButtonClass(actionsEnabled && !floating)}
            >
              Edit session
            </button>
          )}
          <button
            type="button"
            disabled={!actionsEnabled || floating}
            onClick={() => onDeleteSessionClick(item)}
            className={sessionActionButtonClass(actionsEnabled && !floating, 'danger')}
          >
            Delete
          </button>
        </div>
      </div>
    )
  }

  const idsWithoutDrag = drag ? displayIds.filter((id) => id !== drag.id) : displayIds
  const listNodes: ReactNode[] = []
  for (let i = 0; i <= idsWithoutDrag.length; i += 1) {
    if (drag && drag.dropIndex === i) {
      listNodes.push(
        <li
          key={`drop-slot-${drag.id}`}
          aria-hidden
          className="rounded-lg border-2 border-dashed border-amber-400/80 bg-amber-400/15 px-3 py-2"
          style={{ minHeight: drag.height }}
        />
      )
    }
    const id = idsWithoutDrag[i]
    if (!id) continue
    const item = byId.get(id)
    if (!item) continue
    listNodes.push(
      <li
        key={item.id}
        ref={(el) => {
          if (el) itemRefs.current.set(item.id, el)
          else itemRefs.current.delete(item.id)
        }}
        className="list-none"
      >
        {renderSessionCard(item)}
      </li>
    )
  }

  const draggingItem = drag ? byId.get(drag.id) : null
  const floatingCard =
    portalReady && drag && draggingItem
      ? createPortal(
          <div
            className="pointer-events-none fixed z-[80] will-change-transform"
            style={{
              left: 0,
              top: 0,
              width: drag.width,
              transform: `translate3d(${drag.x}px, ${drag.y}px, 0)`,
            }}
          >
            {renderSessionCard(draggingItem, { floating: true })}
          </div>,
          document.body
        )
      : null

  return (
    <section className="max-w-3xl min-w-0">
      <h1 className="text-2xl font-semibold text-apple-dark dark:text-white mb-4">Current Sessions</h1>
      <div className="flex flex-col gap-4">
        {queueItems.length === 0 ? (
          <p className="text-sm text-gray-500 dark:text-gray-500">No sessions.</p>
        ) : (
          <ul className="space-y-2">
            {listNodes}
          </ul>
        )}
      </div>
      {deleteError && <p className="mt-3 text-sm text-red-600 dark:text-red-400">{deleteError}</p>}
      {floatingCard}
    </section>
  )
}
