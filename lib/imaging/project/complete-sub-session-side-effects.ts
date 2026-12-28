import { appendAuditLog } from '@/lib/imaging-audit-log'
import {
  notifyProjectNightCompletionEmail,
  projectFilterProgressEmailLines,
  projectNightMailContext,
} from '@/lib/imaging/project/night-email'
import { publishProgress } from '@/lib/imaging-progress-live'
import { logEndNightDue } from '@/lib/imaging-end-night-audit'
import { reconcilePendingScheduleStatus } from '@/lib/imaging-queue-reconcile'
import { hasRemainingTonightImagingWork } from '@/lib/imaging-tonight-complete'
import { boardMarkCompleted, getBoardEntry } from '@/lib/imaging-session-board'
import { getTonightScheduleStrip } from '@/lib/schedule-strip'
import { getTonightSchedulingWindow } from '@/lib/sunrise-window'
import type { ImagingProject, ProjectNight } from '@/lib/imaging/project/store'

async function markEndNightDueIfTonightComplete(): Promise<void> {
  const now = new Date()
  const schedulingWindow = getTonightSchedulingWindow(now)
  const nightKey = getTonightScheduleStrip(now).nightKey
  await reconcilePendingScheduleStatus({ force: true })
  const remaining = await hasRemainingTonightImagingWork(
    nightKey,
    schedulingWindow.nauticalDuskUtc.getTime(),
    schedulingWindow.nauticalDawnUtc.getTime()
  )
  if (remaining) {
    const { clearEndNightDue } = await import('@/lib/end-night-state')
    await clearEndNightDue(nightKey)
    return
  }
  await logEndNightDue(nightKey, 'tonight imaging complete (project sub-session frames accounted)')
}

/** Email, board, audit, and reconcile after a project sub-session's frames are accounted for. */
export async function runProjectSubSessionCompletionSideEffects(
  project: ImagingProject,
  night: ProjectNight,
  projectCompleted: boolean,
  options?: { completedAtIso?: string; auditMessage?: string }
): Promise<void> {
  const completedAtIso = options?.completedAtIso ?? new Date().toISOString()
  publishProgress(night.id, { type: 'status', queueStatus: 'completed' })
  void appendAuditLog({
    kind: 'queue.status',
    message:
      options?.auditMessage ??
      `Project sub-session ${night.id} completed (frames accounted).`,
    detail: { id: night.id, projectId: project.id, target: project.target },
  })
  notifyProjectNightCompletionEmail(
    projectNightMailContext(project, night, {
      filterProgressLines: projectFilterProgressEmailLines(project),
      projectFinished: projectCompleted,
    }),
    completedAtIso
  )
  if (projectCompleted) {
    const board = await getBoardEntry(project.id)
    if (board?.status === 'in_progress') {
      await boardMarkCompleted(project.id)
    }
    publishProgress(project.id, { type: 'status', queueStatus: 'completed' })
  }
  await markEndNightDueIfTonightComplete()
}