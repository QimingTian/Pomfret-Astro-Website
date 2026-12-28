import type { NextRequest } from 'next/server'
import { imagingCorsOptions, withImagingCors } from '@/lib/imaging-queue-auth'
import { getCurrentUser } from '@/lib/member-auth'
import { runWithRequestSite } from '@/lib/imaging/run-with-request-site'
import {
  effectiveProjectStatus,
  listProjects,
  projectSessionDisplayLabel,
  projectTargetCoords,
  projectTargetCoordsForPanel,
  tonightDurationSecondsFromPlans,
  type ImagingProject,
  type ProjectNight,
} from '@/lib/imaging-project-store'
import { projectFilterFrameProgress, projectFrameCounts } from '@/lib/imaging-total-frames'
import { isOpenEndedVariableStarSession } from '@/lib/imaging/core/total-frames'
import { imagingSequenceTemplate } from '@/lib/imaging/sequence-template'
import { listBoardEntries } from '@/lib/imaging-session-board'
import { listAll, toPublicImagingRequest } from '@/lib/imaging-queue-store'
import { hasR2ObjectForQueueId } from '@/lib/r2-session-download'
import { hasPreviewImage } from '@/lib/imaging-preview-store'

export const runtime = 'nodejs'

export function OPTIONS() {
  return imagingCorsOptions()
}

/**
 * Read-only inventory for Remote dashboard. Side-effect maintenance (retention, reconcile)
 * runs via Vercel cron and observatory agent only — see lib/imaging-session-maintenance.ts.
 */
function redactContactFields<T extends { email?: string | null; firstName?: string | null; lastName?: string | null }>(
  row: T,
  includeContact: boolean
): T {
  if (includeContact) return row
  return { ...row, email: null, firstName: null, lastName: null }
}

export async function GET(request: NextRequest) {
  return runWithRequestSite(request, async () => {
  const viewer = await getCurrentUser(request)
  const includeContact = viewer != null

  const queue = await listAll()
  const board = await listBoardEntries()

  type Row = {
    id: string
    target: string
    createdAt: string
    updatedAt: string
    status: string
    firstName?: string | null
    lastName?: string | null
    email?: string | null
    raHours?: number | null
    decDeg?: number | null
    filter?: string | null
    exposureSeconds?: number
    count?: number
    outputMode?: 'raw_zip' | 'accepted_raw' | 'none'
    ditherEnabled?: boolean
    cameraCoolingTempC?: number | null
    estimatedDurationSeconds?: number
    filterPlans?: Array<{ filterName: string; exposureSeconds: number; count: number }>
    plannedStartIso?: string | null
    scheduleReasons?: string[]
    failedAt?: string | null
    scheduleStripNightKey?: string | null
    scheduleBarStartMs?: number | null
    scheduleBarEndMs?: number | null
    hasDownload?: boolean
    downloadPath?: string
    hasPreview?: boolean
    previewPath?: string
    sessionType?: 'dso' | 'variable_star' | 'exoplanet' | 'asteroid_occultation'
    occultationEventIso?: string | null
    occultationDurationSeconds?: number | null
    occultationEventId?: string | null
    variableStarAmplitudeMag?: number | null
    variableStarFrameIntervalMinutes?: number | null
    exoplanetPeriodDays?: number | null
    exoplanetTransitMidJd?: number | null
    exoplanetTransitDurationHours?: number | null
    exoplanetDepthPct?: number | null
    frameIntervalSeconds?: number | null
    projectMode?: boolean
    mosaicMode?: boolean
    adminApprovalPending?: boolean
    mosaicPanels?: ImagingProject['mosaicPanels']
    mosaicFilterPlansByPanel?: ImagingProject['mosaicFilterPlansByPanel']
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

  type ProjectNightRow = NonNullable<Row['nights']>[number]

  async function enrichProjectNights(
    nights: ProjectNightRow[] | undefined,
    outputMode: Row['outputMode']
  ): Promise<ProjectNightRow[] | undefined> {
    if (!nights) return nights
    if (outputMode === 'none') return nights
    return Promise.all(
      nights.map(async (n) => {
        if (n.status !== 'completed' && n.status !== 'failed') return n
        const hasDownload = await hasR2ObjectForQueueId(n.id)
        if (!hasDownload) return n
        return {
          ...n,
          hasDownload: true,
          downloadPath: `/api/imaging/download?queueId=${encodeURIComponent(n.id)}`,
        }
      })
    )
  }

  const sessions: Row[] = []
  const queueIds = new Set<string>()
  const projects = await listProjects()
  const projectById = new Map(projects.map((p) => [p.id, p]))

  function projectRow(p: ImagingProject): Row {
    const boardEntry = board.find((b) => b.id === p.id)
    const status = effectiveProjectStatus(p)
    const { total: projectFramesTotal, captured: projectFramesCaptured } = projectFrameCounts(p)
    const projectFilterProgress = projectFilterFrameProgress(p)
    return {
      id: p.id,
      target: p.target,
      createdAt: p.createdAt,
      updatedAt: p.updatedAt,
      status,
      firstName: p.firstName ?? null,
      lastName: p.lastName ?? null,
      email: p.email ?? null,
      raHours: p.raHours,
      decDeg: p.decDeg,
      filter: p.filterPlansTotal[0]?.filterName ?? null,
      exposureSeconds: p.filterPlansTotal[0]?.exposureSeconds,
      count: p.filterPlansTotal[0]?.count,
      outputMode: p.outputMode,
      ditherEnabled: p.ditherEnabled === true,
      cameraCoolingTempC: p.cameraCoolingTempC,
      estimatedDurationSeconds: p.estimatedDurationSeconds,
      filterPlans: p.filterPlansTotal,
      plannedStartIso:
        p.nights.find((n) => n.status === 'scheduled' || n.status === 'in_progress')?.plannedStartIso ?? null,
      projectMode: true,
      mosaicMode: p.mosaicMode === true,
      ...(p.adminApprovalPending === true ? { adminApprovalPending: true as const } : {}),
      ...(p.mosaicMode && p.mosaicPanels?.length
        ? {
            mosaicPanels: p.mosaicPanels,
            ...(p.mosaicFilterPlansByPanel?.length === p.mosaicPanels.length
              ? { mosaicFilterPlansByPanel: p.mosaicFilterPlansByPanel }
              : {}),
          }
        : {}),
      userId: p.userId ?? null,
      projectFramesTotal,
      projectFramesCaptured,
      projectFilterProgress,
      nights: p.nights.map((n: ProjectNight) => ({
        id: n.id,
        nightIndex: n.nightIndex,
        nightKey: n.nightKey,
        sessionLabel: projectSessionDisplayLabel(n),
        ...(n.mosaicPanelIndex != null ? { mosaicPanelIndex: n.mosaicPanelIndex } : {}),
        ...(n.mosaicSubIndex != null ? { mosaicSubIndex: n.mosaicSubIndex } : {}),
        status: n.status === 'planned' ? 'scheduled' : n.status === 'on_hold' ? 'on_hold' : n.status,
        plannedStartIso: n.plannedStartIso ?? null,
        scheduleStripNightKey: n.scheduleStripNightKey ?? null,
        scheduleBarStartMs: n.scheduleBarStartMs ?? null,
        scheduleBarEndMs: n.scheduleBarEndMs ?? null,
        failedAt: n.failedAt ?? null,
        filterPlans: n.filterPlansTonight,
        estimatedDurationSeconds: (() => {
          const startMs =
            n.plannedStartIso != null && Number.isFinite(Date.parse(n.plannedStartIso))
              ? Date.parse(n.plannedStartIso)
              : undefined
          const sky =
            n.mosaicPanelIndex != null
              ? projectTargetCoordsForPanel(p, n.mosaicPanelIndex)
              : projectTargetCoords(p)
          return tonightDurationSecondsFromPlans(n.filterPlansTonight, {
            startMs,
            raHours: sky.raHours,
            ditherEnabled: p.ditherEnabled,
            cameraCoolingTempC: p.cameraCoolingTempC,
          })
        })(),
      })),
      scheduleStripNightKey: boardEntry?.scheduleStripNightKey ?? null,
      scheduleBarStartMs: boardEntry?.scheduleBarStartMs ?? null,
      scheduleBarEndMs: boardEntry?.scheduleBarEndMs ?? null,
    }
  }

  for (const r of queue) {
    const p = toPublicImagingRequest(r)
    queueIds.add(p.id)
    const project = projectById.get(p.id)
    if (project) {
      sessions.push({ ...projectRow(project), createdAt: p.createdAt })
      continue
    }
    sessions.push({
      id: p.id,
      target: p.target,
      createdAt: p.createdAt,
      updatedAt: p.updatedAt,
      status: p.status,
      firstName: p.firstName ?? null,
      lastName: p.lastName ?? null,
      email: p.email ?? null,
      raHours: p.raHours,
      decDeg: p.decDeg,
      filter: p.filter ?? null,
      exposureSeconds: p.exposureSeconds,
      count: p.count,
      outputMode: p.outputMode,
      ditherEnabled: p.ditherEnabled === true,
      cameraCoolingTempC: p.cameraCoolingTempC,
      estimatedDurationSeconds:
        typeof p.estimatedDurationSeconds === 'number' && Number.isFinite(p.estimatedDurationSeconds)
          ? p.estimatedDurationSeconds
          : undefined,
      filterPlans: Array.isArray(p.filterPlans) ? p.filterPlans : undefined,
      plannedStartIso: p.plannedStartIso ?? null,
      scheduleReasons: Array.isArray(p.scheduleReasons) ? p.scheduleReasons : undefined,
      sessionType: imagingSequenceTemplate(p.sequenceTemplate),
      ...(p.sequenceTemplate === 'asteroid_occultation'
        ? {
            occultationEventIso: p.occultationEventIso ?? null,
            occultationDurationSeconds: p.occultationDurationSeconds ?? null,
            occultationEventId: p.occultationEventId ?? null,
          }
        : {}),
      ...(p.sequenceTemplate === 'variable_star' &&
      typeof p.variableStarAmplitudeMag === 'number' &&
      Number.isFinite(p.variableStarAmplitudeMag)
        ? { variableStarAmplitudeMag: p.variableStarAmplitudeMag }
        : {}),
      ...(p.sequenceTemplate === 'variable_star' &&
      typeof p.variableStarFrameIntervalMinutes === 'number' &&
      Number.isFinite(p.variableStarFrameIntervalMinutes)
        ? { variableStarFrameIntervalMinutes: p.variableStarFrameIntervalMinutes }
        : {}),
      ...(p.sequenceTemplate === 'exoplanet'
        ? {
            ...(typeof p.exoplanetPeriodDays === 'number' && Number.isFinite(p.exoplanetPeriodDays)
              ? { exoplanetPeriodDays: p.exoplanetPeriodDays }
              : {}),
            ...(typeof p.exoplanetTransitMidJd === 'number' && Number.isFinite(p.exoplanetTransitMidJd)
              ? { exoplanetTransitMidJd: p.exoplanetTransitMidJd }
              : {}),
            ...(typeof p.exoplanetTransitDurationHours === 'number' &&
            Number.isFinite(p.exoplanetTransitDurationHours)
              ? { exoplanetTransitDurationHours: p.exoplanetTransitDurationHours }
              : {}),
            ...(p.exoplanetDepthPct === null ||
            (typeof p.exoplanetDepthPct === 'number' && Number.isFinite(p.exoplanetDepthPct))
              ? { exoplanetDepthPct: p.exoplanetDepthPct }
              : {}),
            ...(typeof p.frameIntervalSeconds === 'number' && Number.isFinite(p.frameIntervalSeconds)
              ? { frameIntervalSeconds: p.frameIntervalSeconds }
              : {}),
          }
        : {}),
      scheduleStripNightKey: null,
      scheduleBarStartMs: null,
      scheduleBarEndMs: null,
      ...(p.projectMode || p.mosaicMode ? { projectMode: true } : {}),
      ...(p.mosaicMode
        ? {
            mosaicMode: true as const,
            ...(Array.isArray(p.mosaicPanels) && p.mosaicPanels.length > 0
              ? {
                  mosaicPanels: p.mosaicPanels,
                  ...(Array.isArray(p.mosaicFilterPlansByPanel) &&
                  p.mosaicFilterPlansByPanel.length === p.mosaicPanels.length
                    ? { mosaicFilterPlansByPanel: p.mosaicFilterPlansByPanel }
                    : {}),
                }
              : {}),
          }
        : {}),
      userId: p.userId ?? null,
      ...(p.adminApprovalPending === true ? { adminApprovalPending: true as const } : {}),
    })
  }

  for (const p of projects) {
    if (queueIds.has(p.id)) continue
    queueIds.add(p.id)
    sessions.push(projectRow(p))
  }

  for (const b of board) {
    if (!queueIds.has(b.id)) {
      if (projectById.has(b.id)) continue
      sessions.push({
        id: b.id,
        target: b.target,
        createdAt: b.createdAt,
        updatedAt: b.updatedAt,
        status: b.status,
        firstName: b.firstName ?? null,
        lastName: b.lastName ?? null,
        email: b.email ?? null,
        raHours: b.raHours ?? null,
        decDeg: b.decDeg ?? null,
        filter: b.filter ?? null,
        exposureSeconds: b.exposureSeconds,
        count: b.count,
        outputMode: b.outputMode,
        ditherEnabled: b.ditherEnabled === true,
        ...(b.cameraCoolingTempC === null ||
        (typeof b.cameraCoolingTempC === 'number' && Number.isFinite(b.cameraCoolingTempC))
          ? { cameraCoolingTempC: b.cameraCoolingTempC }
          : {}),
        estimatedDurationSeconds:
          typeof b.estimatedDurationSeconds === 'number' && Number.isFinite(b.estimatedDurationSeconds)
            ? b.estimatedDurationSeconds
            : undefined,
        filterPlans: Array.isArray(b.filterPlans) ? b.filterPlans : undefined,
        plannedStartIso: typeof b.plannedStartIso === 'string' ? b.plannedStartIso : null,
        failedAt: b.failedAt ?? null,
        scheduleStripNightKey: b.scheduleStripNightKey ?? null,
        scheduleBarStartMs:
          typeof b.scheduleBarStartMs === 'number' && Number.isFinite(b.scheduleBarStartMs)
            ? b.scheduleBarStartMs
            : null,
        scheduleBarEndMs:
          typeof b.scheduleBarEndMs === 'number' && Number.isFinite(b.scheduleBarEndMs)
            ? b.scheduleBarEndMs
            : null,
        sessionType:
          b.sequenceTemplate === 'asteroid_occultation'
            ? 'asteroid_occultation'
            : b.sequenceTemplate === 'exoplanet'
              ? 'exoplanet'
              : isOpenEndedVariableStarSession({
                  sequenceTemplate: b.sequenceTemplate,
                  filterPlans: b.filterPlans,
                })
                ? 'variable_star'
                : 'dso',
        ...(typeof b.variableStarAmplitudeMag === 'number' && Number.isFinite(b.variableStarAmplitudeMag)
          ? { variableStarAmplitudeMag: b.variableStarAmplitudeMag }
          : {}),
        ...(typeof b.variableStarFrameIntervalMinutes === 'number' &&
        Number.isFinite(b.variableStarFrameIntervalMinutes)
          ? { variableStarFrameIntervalMinutes: b.variableStarFrameIntervalMinutes }
          : {}),
        ...(b.sequenceTemplate === 'exoplanet'
          ? {
              ...(typeof b.exoplanetPeriodDays === 'number' && Number.isFinite(b.exoplanetPeriodDays)
                ? { exoplanetPeriodDays: b.exoplanetPeriodDays }
                : {}),
              ...(typeof b.exoplanetTransitMidJd === 'number' && Number.isFinite(b.exoplanetTransitMidJd)
                ? { exoplanetTransitMidJd: b.exoplanetTransitMidJd }
                : {}),
              ...(typeof b.exoplanetTransitDurationHours === 'number' &&
              Number.isFinite(b.exoplanetTransitDurationHours)
                ? { exoplanetTransitDurationHours: b.exoplanetTransitDurationHours }
                : {}),
              ...(b.exoplanetDepthPct === null ||
              (typeof b.exoplanetDepthPct === 'number' && Number.isFinite(b.exoplanetDepthPct))
                ? { exoplanetDepthPct: b.exoplanetDepthPct }
                : {}),
              ...(typeof b.frameIntervalSeconds === 'number' && Number.isFinite(b.frameIntervalSeconds)
                ? { frameIntervalSeconds: b.frameIntervalSeconds }
                : {}),
            }
          : {}),
        userId: b.userId ?? null,
        ...(b.projectMode === true
          ? { projectMode: true as const, nights: [] as Row['nights'] }
          : {}),
      })
    }
  }

  // FIFO priority: earliest submission first (matches queue scheduling order).
  sessions.sort((a, b) => a.createdAt.localeCompare(b.createdAt))

  const enriched = await Promise.all(
    sessions.map(async (s) => {
      if (s.projectMode) {
        const nights = await enrichProjectNights(s.nights, s.outputMode)
        const hasDownload =
          s.outputMode !== 'none' && (nights?.some((n) => n.hasDownload === true) ?? false)
        const hasPreview = await hasPreviewImage(s.id)
        return {
          ...s,
          nights,
          ...(hasDownload ? { hasDownload: true as const } : {}),
          ...(hasPreview ? { hasPreview: true, previewPath: `/api/imaging/preview?queueId=${encodeURIComponent(s.id)}` } : {}),
        }
      }
      if (s.outputMode === 'none') {
        return s
      }
      const hasDownload = await hasR2ObjectForQueueId(s.id)
      const hasPreview = await hasPreviewImage(s.id)
      return {
        ...s,
        ...(hasDownload ? { hasDownload: true, downloadPath: `/api/imaging/download?queueId=${encodeURIComponent(s.id)}` } : {}),
        ...(hasPreview ? { hasPreview: true, previewPath: `/api/imaging/preview?queueId=${encodeURIComponent(s.id)}` } : {}),
      }
    })
  )

  const sessionsOut = enriched.map((s) => redactContactFields(s, includeContact))

  return withImagingCors({ ok: true as const, sessions: sessionsOut })
  })
}
