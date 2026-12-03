'use client'

import { useEffect, useState, type Dispatch, type SetStateAction } from 'react'
import type { MosaicPanel } from '@/lib/mosaic/framing-rectangle'
import { queueStatusLabel } from '@/lib/remote/queue-status'
import { rememberSessionPassword } from '@/lib/remote/session-password-store'
import { nightDisplayLabel } from '@/lib/remote/night-label'
import { queueStatusBadgeClass } from '@/lib/remote/ui-status'
import {
  loadMemberSavedSessionByName,
  saveMemberSavedSession,
  type MemberSavedSessionApiEntry,
  type RemoteSavedSessionFormV1,
} from '@/lib/remote-saved-session'
import {
  glassPillDangerSolid,
  glassPillFullWidthSm,
  glassPillMd,
  glassPillMuted,
  glassPillXs,
} from '@/lib/glass-ui'

export type SessionProgressLine = { at: string; text: string }

export type AuthModalAction = 'progress' | 'project_progress' | 'project_download' | 'download' | 'edit'

export type RemoteModalQueueItem = {
  id: string
  target: string
  createdAt: string
  status: string
  firstName?: string | null
  lastName?: string | null
  email?: string | null
  raHours?: number | null
  decDeg?: number | null
  filter?: string | null
  exposureSeconds?: number
  count?: number
  outputMode?: 'raw_zip' | 'stacked_master' | 'none'
  ditherEnabled?: boolean
  cameraCoolingTempC?: -10 | 0 | null
  estimatedDurationSeconds?: number
  filterPlans?: Array<{ filterName: string; exposureSeconds: number; count: number }>
  plannedStartIso?: string | null
  scheduleReasons?: string[]
  hasDownload?: boolean
  downloadPath?: string
  hasPreview?: boolean
  previewPath?: string
  sessionType?: 'dso' | 'variable_star' | 'exoplanet' | 'asteroid_occultation'
  variableStarAmplitudeMag?: number | null
  variableStarFrameIntervalMinutes?: number | null
  exoplanetPeriodDays?: number | null
  exoplanetTransitMidJd?: number | null
  exoplanetTransitDurationHours?: number | null
  exoplanetDepthPct?: number | null
  frameIntervalSeconds?: number | null
  failedAt?: string | null
  scheduleStripNightKey?: string | null
  scheduleBarStartMs?: number | null
  scheduleBarEndMs?: number | null
  projectMode?: boolean
  mosaicMode?: boolean
  mosaicPanels?: MosaicPanel[]
  mosaicFilterPlansByPanel?: Array<Array<{ filterName: string; exposureSeconds: number; count: number }>>
  userId?: string | null
  projectFramesTotal?: number
  projectFramesCaptured?: number
  projectFilterProgress?: Array<{ filterName: string; total: number; captured: number }>
  nights?: Array<{
    id: string
    nightIndex: number
    nightKey: string
    sessionLabel?: string
    mosaicPanelIndex?: number
    mosaicSubIndex?: number
    status: string
    plannedStartIso?: string | null
    scheduleStripNightKey?: string | null
    scheduleBarStartMs?: number | null
    scheduleBarEndMs?: number | null
    failedAt?: string | null
    estimatedDurationSeconds?: number
    filterPlans?: Array<{ filterName: string; exposureSeconds: number; count: number }>
    hasDownload?: boolean
    downloadPath?: string
  }>
}

export type RemoteModalsProps = {
  onOpenProgress: (sessionId: string) => void
  nightPickerProjectId: string | null
  nightPickerPurpose: 'progress' | 'download' | null
  queueItems: RemoteModalQueueItem[]
  sessionOwnedByMe: (item: { userId?: string | null; email?: string | null }) => boolean
  sessionPasswords: Record<string, string>
  isAdmin: boolean
  downloadSessionFile: (queueId: string, password: string) => Promise<string | null>
  setDeleteError: Dispatch<SetStateAction<string | null>>
  saveProjectProgress: (projectId: string, capturedByRow: number[]) => Promise<string | null>
  setNightPickerProjectId: Dispatch<SetStateAction<string | null>>
  setNightPickerPurpose: Dispatch<SetStateAction<'progress' | 'download' | null>>
  setAuthModalSessionId: Dispatch<SetStateAction<string | null>>
  setAuthModalAction: Dispatch<SetStateAction<AuthModalAction | null>>
  setAuthError: Dispatch<SetStateAction<string | null>>
  setSessionPasswords: Dispatch<SetStateAction<Record<string, string>>>
  authModalSessionId: string | null
  authModalAction: AuthModalAction | null
  authPassword: string
  setAuthPassword: Dispatch<SetStateAction<string>>
  authError: string | null
  authSubmitting: boolean
  setAuthSubmitting: Dispatch<SetStateAction<boolean>>
  beginEditSession: (item: RemoteModalQueueItem) => void
  showDeleteModal: boolean
  deleteTargetId: string | null
  deletePassword: string
  setDeletePassword: Dispatch<SetStateAction<string>>
  deleteError: string | null
  deleteSubmitting: boolean
  setDeleteSubmitting: Dispatch<SetStateAction<boolean>>
  setShowDeleteModal: Dispatch<SetStateAction<boolean>>
  setDeleteTargetId: Dispatch<SetStateAction<string | null>>
  handleDeleteRequest: (id: string, password: string) => Promise<void>
  showSaveRemoteSessionModal: boolean
  saveModalName: string
  setSaveModalName: Dispatch<SetStateAction<string>>
  saveModalError: string | null
  setSaveModalError: Dispatch<SetStateAction<string | null>>
  setShowSaveRemoteSessionModal: Dispatch<SetStateAction<boolean>>
  captureRemoteSavedForm: () => RemoteSavedSessionFormV1
  refreshCloudSavedSessions: () => Promise<void>
  setRequestName: Dispatch<SetStateAction<string>>
  setSubmitError: Dispatch<SetStateAction<string | null>>
  setSubmitSuccess: Dispatch<SetStateAction<string | null>>
  showRunRemoteSessionModal: boolean
  cloudSavedSessions: MemberSavedSessionApiEntry[]
  runModalName: string
  setRunModalName: Dispatch<SetStateAction<string>>
  runModalError: string | null
  setRunModalError: Dispatch<SetStateAction<string | null>>
  setShowRunRemoteSessionModal: Dispatch<SetStateAction<boolean>>
  applyRemoteSavedForm: (form: RemoteSavedSessionFormV1) => void
}

export function RemoteModals({
  onOpenProgress,
  nightPickerProjectId,
  nightPickerPurpose,
  queueItems,
  sessionOwnedByMe,
  sessionPasswords,
  isAdmin,
  downloadSessionFile,
  setDeleteError,
  saveProjectProgress,
  setNightPickerProjectId,
  setNightPickerPurpose,
  setAuthModalSessionId,
  setAuthModalAction,
  setAuthError,
  setSessionPasswords,
  authModalSessionId,
  authModalAction,
  authPassword,
  setAuthPassword,
  authError,
  authSubmitting,
  setAuthSubmitting,
  beginEditSession,
  showDeleteModal,
  deleteTargetId,
  deletePassword,
  setDeletePassword,
  deleteError,
  deleteSubmitting,
  setDeleteSubmitting,
  setShowDeleteModal,
  setDeleteTargetId,
  handleDeleteRequest,
  showSaveRemoteSessionModal,
  saveModalName,
  setSaveModalName,
  saveModalError,
  setSaveModalError,
  setShowSaveRemoteSessionModal,
  captureRemoteSavedForm,
  refreshCloudSavedSessions,
  setRequestName,
  setSubmitError,
  setSubmitSuccess,
  showRunRemoteSessionModal,
  cloudSavedSessions,
  runModalName,
  setRunModalName,
  runModalError,
  setRunModalError,
  setShowRunRemoteSessionModal,
  applyRemoteSavedForm,
}: RemoteModalsProps) {
  const [editingProjectProgress, setEditingProjectProgress] = useState(false)
  const [projectProgressDraft, setProjectProgressDraft] = useState<string[]>([])
  const [projectProgressSaving, setProjectProgressSaving] = useState(false)
  const [projectProgressError, setProjectProgressError] = useState<string | null>(null)
  const activeProjectProgress = queueItems.find((item) => item.id === nightPickerProjectId)?.projectFilterProgress ?? []
  useEffect(() => {
    if (nightPickerPurpose === 'progress' && nightPickerProjectId) {
      setEditingProjectProgress(false)
      setProjectProgressDraft(activeProjectProgress.map((row) => String(row.captured)))
      setProjectProgressError(null)
    }
  }, [nightPickerProjectId, nightPickerPurpose])
  return (
    <>
      {nightPickerProjectId && nightPickerPurpose === 'download' && (
        <div className="fixed inset-0 z-50 bg-black/40 flex items-center justify-center p-4">
          <div
            role="dialog"
            aria-labelledby="night-picker-title"
            className="w-full max-w-md rounded-xl bg-[#09090a] border border-gray-700 p-6 space-y-4"
          >
            <h2 id="night-picker-title" className="text-lg font-semibold text-white">
              Select session to download
            </h2>
            {(() => {
              const projectItem = queueItems.find((x) => x.id === nightPickerProjectId)
              const projectOwned = projectItem ? sessionOwnedByMe(projectItem) : false
              const pickerNights = (projectItem?.nights ?? []).filter(
                (n) =>
                  (n.status === 'completed' || n.status === 'failed') && n.hasDownload === true
              )
              if (pickerNights.length === 0) {
                return <p className="text-sm text-gray-400 py-2">No session with a download yet.</p>
              }
              return (
                <ul className="space-y-2 max-h-64 overflow-y-auto">
                  {pickerNights.map((night) => (
                    <li key={night.id}>
                      <div className="flex items-center justify-between gap-2 rounded-lg border border-gray-600 px-3 py-2">
                        <div className="min-w-0 text-sm text-white">
                          <span className="font-medium">{nightDisplayLabel(night)}</span>
                          <span className="text-gray-400"> · {night.nightKey}</span>
                        </div>
                        <button
                          type="button"
                          onClick={async () => {
                            const projectId = nightPickerProjectId
                            const password = projectId ? sessionPasswords[projectId] ?? '' : ''
                            if (!password && !isAdmin && !projectOwned) return
                            const err = await downloadSessionFile(night.id, password)
                            if (err) setDeleteError(err)
                          }}
                          className={`shrink-0 ${glassPillXs}`}
                        >
                          Download
                        </button>
                      </div>
                    </li>
                  ))}
                </ul>
              )
            })()}
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => {
                  setNightPickerProjectId(null)
                  setNightPickerPurpose(null)
                }}
                className={glassPillMuted}
              >
                Cancel
              </button>
            </div>
          </div>
        </div>
      )}

      {nightPickerProjectId && nightPickerPurpose === 'progress' && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4"
          onClick={() => {
            setNightPickerProjectId(null)
            setNightPickerPurpose(null)
          }}
        >
          <div
            role="dialog"
            aria-labelledby="night-picker-title"
            className="flex h-[min(36rem,85vh)] w-full max-w-3xl min-w-0 flex-col overflow-hidden rounded-xl border border-gray-700 bg-[#09090a]"
            onClick={(event) => event.stopPropagation()}
          >
            {(() => {
              const projectItem = queueItems.find((x) => x.id === nightPickerProjectId)
              const projectOwned = projectItem ? sessionOwnedByMe(projectItem) : false
              const projectFilterProgress = projectItem?.projectFilterProgress ?? []
              const showProjectProgress =
                projectItem?.projectMode === true && projectFilterProgress.length > 0
              const pickerNights = (projectItem?.nights ?? []).filter(
                (n) =>
                  n.status === 'scheduled' ||
                  n.status === 'in_progress' ||
                  n.status === 'completed' ||
                  n.status === 'failed' ||
                  n.status === 'on_hold'
              )
              if (pickerNights.length === 0 && !showProjectProgress) {
                return (
                  <div className="flex min-h-0 flex-1 flex-col px-5 py-4">
                    <h2 id="night-picker-title" className="shrink-0 text-lg font-semibold text-white">
                      Select session
                    </h2>
                    <p className="mt-3 text-sm text-gray-400">No Session Scheduled</p>
                  </div>
                )
              }
              const sessionColumn = (
                <div className="flex min-h-0 min-w-0 flex-1 flex-col items-center px-4 sm:px-6">
                  <div className="flex min-h-0 w-full max-w-sm flex-1 flex-col">
                    <h2 id="night-picker-title" className="shrink-0 text-lg font-semibold text-white">
                      Select session
                    </h2>
                    <div className="mt-3 min-h-0 flex-1 overflow-y-auto overflow-x-hidden pr-1">
                      {pickerNights.length === 0 ? (
                        <p className="text-sm text-gray-400 py-2">No Session Scheduled</p>
                      ) : (
                        <ul className="space-y-2">
                          {pickerNights.map((night) => (
                            <li key={night.id} className="min-w-0">
                              <button
                                type="button"
                                onClick={() => {
                                  const projectId = nightPickerProjectId
                                  const password = projectId ? sessionPasswords[projectId] ?? '' : ''
                                  setNightPickerProjectId(null)
                                  setNightPickerPurpose(null)
                                  if (!password && !isAdmin && !projectOwned) {
                                    setAuthModalSessionId(projectId)
                                    setAuthModalAction('project_progress')
                                    setAuthError('Session password required.')
                                    return
                                  }
                                  if (password) {
                                    setSessionPasswords((prev) => ({
                                      ...prev,
                                      [night.id]: password,
                                      ...(projectId ? { [projectId]: password } : {}),
                                    }))
                                    rememberSessionPassword(night.id, password)
                                    if (projectId) rememberSessionPassword(projectId, password)
                                  }
                                  onOpenProgress(night.id)
                                }}
                                className="flex w-full min-w-0 items-center gap-2 rounded-lg border border-gray-600 px-3 py-2 text-left text-sm text-white hover:bg-[#151616]"
                              >
                                <span className="min-w-0 flex-1 truncate">
                                  <span className="font-medium">{nightDisplayLabel(night)}</span>
                                  <span className="text-gray-400"> · {night.nightKey}</span>
                                </span>
                                <span
                                  className={`shrink-0 text-xs font-semibold uppercase ${queueStatusBadgeClass(
                                    night.status === 'in_progress' ? 'in_progress' : night.status
                                  )}`}
                                >
                                  {queueStatusLabel(night.status)}
                                </span>
                              </button>
                            </li>
                          ))}
                        </ul>
                      )}
                    </div>
                  </div>
                </div>
              )
              const progressColumn = showProjectProgress ? (
                <div className="flex min-h-0 min-w-0 flex-1 flex-col items-center border-t border-gray-800 px-4 pt-4 sm:border-l sm:border-t-0 sm:px-6 sm:pt-0">
                  <div className="flex min-h-0 w-full max-w-sm flex-1 flex-col">
                    <h2 className="shrink-0 text-lg font-semibold text-white">Project progress</h2>
                    <div className="mt-3 min-h-0 flex-1 space-y-2.5 overflow-y-auto overflow-x-hidden pr-1">
                      {projectFilterProgress.map((filter, filterIndex) => {
                        const captured = editingProjectProgress
                          ? Number(projectProgressDraft[filterIndex] ?? filter.captured) || 0
                          : filter.captured
                        const pct =
                          filter.total > 0
                            ? Math.min(100, Math.round((captured / filter.total) * 100))
                            : 0
                        const complete = captured >= filter.total
                        return (
                          <div key={filter.filterName} className="min-w-0 space-y-1">
                            <div className="flex min-w-0 items-baseline justify-between gap-2 text-xs">
                              <span className="min-w-0 truncate font-medium text-white" title={filter.filterName}>
                                {filter.filterName}
                              </span>
                              <span className="shrink-0 text-gray-400">
                                {editingProjectProgress ? (
                                  <input
                                    aria-label={`${filter.filterName} completed frames`}
                                    type="number"
                                    min={0}
                                    max={filter.total}
                                    step={1}
                                    value={projectProgressDraft[filterIndex] ?? String(filter.captured)}
                                    onChange={(event) => {
                                      const value = event.currentTarget.value
                                      setProjectProgressDraft((draft) =>
                                        draft.map((current, i) => (i === filterIndex ? value : current))
                                      )
                                    }}
                                    className="w-20 rounded border border-gray-600 bg-gray-900 px-2 py-1 text-right text-white"
                                  />
                                ) : (
                                  captured
                                )}{' '}
                                / {filter.total}
                                {complete ? ' · complete' : ''}
                              </span>
                            </div>
                            <div
                              className="flex h-2 w-full min-w-0 overflow-hidden rounded-full"
                              role="progressbar"
                              aria-valuenow={filter.captured}
                              aria-valuemin={0}
                              aria-valuemax={filter.total}
                              aria-label={`${filter.filterName} frames captured`}
                            >
                              <div
                                className="h-full shrink-0 bg-emerald-500 transition-[width] duration-300"
                                style={{ width: `${pct}%` }}
                              />
                              <div className="h-full min-w-0 flex-1 bg-gray-600" aria-hidden />
                            </div>
                          </div>
                        )
                      })}
                      {projectProgressError && (
                        <p role="alert" className="text-sm text-red-300">
                          {projectProgressError}
                        </p>
                      )}
                    </div>
                  </div>
                </div>
              ) : null
              return (
                <div
                  className={`min-h-0 flex-1 py-4 ${
                    showProjectProgress ? 'grid grid-cols-1 sm:grid-cols-2' : 'flex flex-col px-5'
                  }`}
                >
                  {sessionColumn}
                  {progressColumn}
                </div>
              )
            })()}
            <div className="flex shrink-0 justify-start gap-2 border-t border-gray-800 px-5 py-3">
              <button
                type="button"
                onClick={() => {
                  setNightPickerProjectId(null)
                  setNightPickerPurpose(null)
                }}
                className={glassPillMuted}
              >
                Back
              </button>
              {activeProjectProgress.length > 0 &&
                (editingProjectProgress ? (
                  <button
                    type="button"
                    disabled={
                      projectProgressSaving ||
                      projectProgressDraft.some(
                        (value, index) =>
                          !/^\d+$/.test(value) || Number(value) > activeProjectProgress[index]!.total
                      )
                    }
                    onClick={async () => {
                      if (!nightPickerProjectId) return
                      setProjectProgressSaving(true)
                      setProjectProgressError(null)
                      const error = await saveProjectProgress(
                        nightPickerProjectId,
                        projectProgressDraft.map(Number)
                      )
                      setProjectProgressSaving(false)
                      if (error) setProjectProgressError(error)
                      else setEditingProjectProgress(false)
                    }}
                    className={`${glassPillMuted} disabled:opacity-50`}
                  >
                    {projectProgressSaving ? 'Saving…' : 'Save'}
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={() => setEditingProjectProgress(true)}
                    className={glassPillMuted}
                  >
                    Edit
                  </button>
                ))}
            </div>
          </div>
        </div>
      )}

      {authModalSessionId && authModalAction && (
        <div className="fixed inset-0 z-50 bg-black/40 flex items-center justify-center p-4">
          <form
            className="w-full max-w-md rounded-xl bg-[#09090a] border border-gray-700 p-6 space-y-4"
            onSubmit={async (e) => {
              e.preventDefault()
              if (!authModalSessionId || !authModalAction) return
              const password = authPassword.trim()
              if (!password) {
                setAuthError('Session/Admin password is required.')
                return
              }
              setAuthSubmitting(true)
              setAuthError(null)
              try {
                setSessionPasswords((prev) => ({ ...prev, [authModalSessionId]: password }))
                if (authModalAction === 'project_progress') {
                  const res = await fetch(
                    `/api/imaging/queue/${encodeURIComponent(authModalSessionId)}/progress`,
                    { headers: { 'x-session-password': password } }
                  )
                  const data = await res.json().catch(() => ({}))
                  if (!res.ok || data?.ok !== true) {
                    setAuthError(typeof data.error === 'string' ? data.error : 'Invalid session password.')
                    return
                  }
                  rememberSessionPassword(authModalSessionId, password)
                  setNightPickerProjectId(authModalSessionId)
                  setNightPickerPurpose('progress')
                  setAuthModalSessionId(null)
                  setAuthModalAction(null)
                  setAuthPassword('')
                  return
                }
                if (authModalAction === 'project_download') {
                  const res = await fetch(
                    `/api/imaging/queue/${encodeURIComponent(authModalSessionId)}/progress`,
                    { headers: { 'x-session-password': password } }
                  )
                  const data = await res.json().catch(() => ({}))
                  if (!res.ok || data?.ok !== true) {
                    setAuthError(typeof data.error === 'string' ? data.error : 'Invalid session password.')
                    return
                  }
                  setNightPickerProjectId(authModalSessionId)
                  setNightPickerPurpose('download')
                  setAuthModalSessionId(null)
                  setAuthModalAction(null)
                  setAuthPassword('')
                  return
                }
                if (authModalAction === 'progress') {
                  rememberSessionPassword(authModalSessionId, password)
                  onOpenProgress(authModalSessionId)
                  setAuthModalSessionId(null)
                  setAuthModalAction(null)
                  setAuthPassword('')
                  return
                }
                if (authModalAction === 'edit') {
                  const target = queueItems.find((x) => x.id === authModalSessionId)
                  if (!target) {
                    setAuthError('Session not found.')
                    return
                  }
                  beginEditSession(target)
                  setAuthModalSessionId(null)
                  setAuthModalAction(null)
                  setAuthPassword('')
                  return
                }
                const err = await downloadSessionFile(authModalSessionId, password)
                if (err) {
                  setAuthError(err)
                  return
                }
                setAuthModalSessionId(null)
                setAuthModalAction(null)
                setAuthPassword('')
              } finally {
                setAuthSubmitting(false)
              }
            }}
          >
            <h2 className="text-lg font-semibold text-white">
              {authModalAction === 'project_progress'
                ? 'Check Project Progress'
                : authModalAction === 'project_download'
                  ? 'Download Project Session'
                  : authModalAction === 'progress'
                    ? 'Check Session Progress'
                    : authModalAction === 'edit'
                      ? 'Edit Session'
                      : 'Download Session File'}
            </h2>
            {authModalAction === 'edit' && (
              <p className="text-sm text-gray-400">
                Enter session password or admin password to edit this pending session.
              </p>
            )}
            <label className="block space-y-1">
              <span className="text-sm font-medium text-white">Session/Admin Password</span>
              <input
                type="password"
                value={authPassword}
                onChange={(e) => setAuthPassword(e.target.value)}
                className="w-full rounded-full border border-gray-300 dark:border-gray-600 bg-transparent dark:bg-transparent px-3 py-2 text-sm"
              />
            </label>
            {authError && <p className="text-sm text-red-400">{authError}</p>}
            <div className="flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => {
                  setAuthModalSessionId(null)
                  setAuthModalAction(null)
                  setAuthPassword('')
                  setAuthError(null)
                }}
                className={`${glassPillFullWidthSm} disabled:opacity-60`}
                disabled={authSubmitting}
              >
                Cancel
              </button>
              <button
                type="submit"
                className={`${glassPillFullWidthSm} disabled:opacity-60`}
                disabled={authSubmitting}
              >
                Continue
              </button>
            </div>
          </form>
        </div>
      )}

      {showDeleteModal && (
        <div className="fixed inset-0 z-50 bg-black/40 flex items-center justify-center p-4">
          <form
            className="w-full max-w-md rounded-xl bg-[#09090a] border border-gray-700 p-6 space-y-4"
            onSubmit={async (e) => {
              e.preventDefault()
              if (!deleteTargetId) return
              const pwd = deletePassword.trim()
              const deleteTargetItem = queueItems.find((item) => item.id === deleteTargetId)
              const deleteOwned = deleteTargetItem ? sessionOwnedByMe(deleteTargetItem) : false
              if (!isAdmin && !deleteOwned && !pwd) {
                setDeleteError('Password is required.')
                return
              }
              setDeleteSubmitting(true)
              setDeleteError(null)
              try {
                await handleDeleteRequest(deleteTargetId, isAdmin || deleteOwned ? '' : pwd)
              } finally {
                setDeleteSubmitting(false)
              }
            }}
          >
            <h2 className="text-lg font-semibold text-white">Delete Session</h2>
            {(() => {
              const deleteTargetItem = deleteTargetId
                ? queueItems.find((item) => item.id === deleteTargetId)
                : undefined
              const deleteOwned = deleteTargetItem ? sessionOwnedByMe(deleteTargetItem) : false
              if (isAdmin || deleteOwned) {
                return (
                  <p className="text-sm text-gray-300">
                    Delete this session permanently? This cannot be undone.
                  </p>
                )
              }
              return (
                <label className="block space-y-1">
                  <span className="text-sm font-medium text-white">Password</span>
                  <input
                    type="password"
                    value={deletePassword}
                    onChange={(e) => setDeletePassword(e.target.value)}
                    className="w-full rounded-full border border-gray-600 bg-transparent px-3 py-2 text-sm text-white placeholder:text-gray-500"
                  />
                </label>
              )
            })()}
            {deleteError && <p className="text-sm text-red-400">{deleteError}</p>}
            <div className="flex items-center justify-end gap-3">
              <button
                type="button"
                onClick={() => {
                  setShowDeleteModal(false)
                  setDeleteTargetId(null)
                  setDeletePassword('')
                  setDeleteError(null)
                }}
                className={`${glassPillMd} disabled:opacity-60`}
                disabled={deleteSubmitting}
              >
                Cancel
              </button>
              <button
                type="submit"
                className={`${glassPillDangerSolid} disabled:opacity-60`}
                disabled={deleteSubmitting}
              >
                {deleteSubmitting ? 'Deleting…' : 'Delete'}
              </button>
            </div>
          </form>
        </div>
      )}

      {showSaveRemoteSessionModal && (
        <div className="fixed inset-0 z-50 bg-black/40 flex items-center justify-center p-4">
          <div className="w-full max-w-md rounded-xl bg-[#09090a] border border-gray-700 p-6 space-y-4">
            <h2 className="text-lg font-semibold text-white">Save Session</h2>
            <p className="text-sm text-gray-400">Save this form as a reusable template on your account.</p>
            <label className="block space-y-1">
              <span className="text-sm font-medium text-white">Session name</span>
              <input
                type="text"
                value={saveModalName}
                onChange={(e) => setSaveModalName(e.target.value)}
                className="w-full rounded-full border border-gray-600 bg-transparent px-3 py-2 text-sm text-white placeholder:text-gray-500"
              />
            </label>
            {saveModalError && <p className="text-sm text-red-400">{saveModalError}</p>}
            <div className="flex items-center justify-end gap-3">
              <button
                type="button"
                onClick={() => {
                  setShowSaveRemoteSessionModal(false)
                  setSaveModalError(null)
                }}
                className={`${glassPillMd}`}
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => {
                  void (async () => {
                    const name = saveModalName.trim()
                    if (!name) {
                      setSaveModalError('Session name is required.')
                      return
                    }
                    const form = captureRemoteSavedForm()
                    form.requestName = name
                    form.sessionPassword = ''
                    const result = await saveMemberSavedSession({ name, form })
                    if (!result.ok) {
                      setSaveModalError(result.error)
                      return
                    }
                    await refreshCloudSavedSessions()
                    setRequestName(name)
                    setShowSaveRemoteSessionModal(false)
                    setSaveModalError(null)
                    setSubmitError(null)
                    setSubmitSuccess(`Saved session "${name}" to your account.`)
                  })()
                }}
                className={`${glassPillMd} glass-pill-active`}
              >
                Save
              </button>
            </div>
          </div>
        </div>
      )}

      {showRunRemoteSessionModal && (
        <div className="fixed inset-0 z-50 bg-black/40 flex items-center justify-center p-4">
          <div className="w-full max-w-md rounded-xl bg-[#09090a] border border-gray-700 p-6 space-y-4">
            <h2 className="text-lg font-semibold text-white">Run A Saved Session</h2>
            {cloudSavedSessions.length > 0 ? (
              <label className="block space-y-1">
                <span className="text-sm font-medium text-white">Saved templates</span>
                <select
                  value={runModalName}
                  onChange={(e) => setRunModalName(e.target.value)}
                  className="w-full appearance-none rounded-full border border-gray-600 bg-transparent px-3 py-2 text-sm text-white"
                >
                  <option value="">Select…</option>
                  {cloudSavedSessions.map((s) => (
                    <option key={s.id} value={s.name}>
                      {s.name}
                    </option>
                  ))}
                </select>
              </label>
            ) : null}
            <label className="block space-y-1">
              <span className="text-sm font-medium text-white">Session name</span>
              <input
                type="text"
                value={runModalName}
                onChange={(e) => setRunModalName(e.target.value)}
                className="w-full rounded-full border border-gray-600 bg-transparent px-3 py-2 text-sm text-white placeholder:text-gray-500"
              />
            </label>
            {runModalError && <p className="text-sm text-red-400">{runModalError}</p>}
            <div className="flex items-center justify-end gap-3">
              <button
                type="button"
                onClick={() => {
                  setShowRunRemoteSessionModal(false)
                  setRunModalError(null)
                }}
                className={`${glassPillMd}`}
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => {
                  void (async () => {
                    const name = runModalName.trim()
                    if (!name) {
                      setRunModalError('Session name is required.')
                      return
                    }
                    const found = await loadMemberSavedSessionByName(name)
                    if (!found) {
                      setRunModalError('No saved session with that name.')
                      return
                    }
                    if (found.form.sessionType === 'asteroid_occultation') {
                      setRunModalError('Asteroid occultation sessions are unavailable.')
                      return
                    }
                    applyRemoteSavedForm(found.form)
                    setShowRunRemoteSessionModal(false)
                    setRunModalError(null)
                    setSubmitError(null)
                    setSubmitSuccess(`Loaded saved session "${found.name}".`)
                  })()
                }}
                className={`${glassPillMd} glass-pill-active`}
              >
                Load
              </button>
            </div>
          </div>
        </div>
      )}

    </>
  )
}
