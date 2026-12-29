import { appendAuditLog } from '@/lib/imaging-audit-log'
import type { ImagingRequestStatus } from '@/lib/imaging-queue-store'
import type { ProjectNight } from '@/lib/imaging-project-store'

export type SessionAuditStatus =
  | 'pending'
  | 'scheduled'
  | 'in_progress'
  | 'completed'
  | 'failed'
  | 'on_hold'
  | 'rejected'

export type SessionAuditSubject = {
  id: string
  target: string
  projectMode?: boolean
  projectId?: string
  nightSubId?: string
  nightIndex?: number
  nightKey?: string
}

export function queueStatusToAuditStatus(status: ImagingRequestStatus): SessionAuditStatus {
  return status
}

export function projectNightStatusToAuditStatus(
  status: ProjectNight['status'] | 'planned'
): SessionAuditStatus {
  if (status === 'planned') return 'pending'
  return status
}

/** Map legacy schedule-insight / audit rows for display. */
export function normalizeLegacyAuditStatus(value: unknown): SessionAuditStatus | null {
  if (value === 'unscheduled') return 'pending'
  if (
    value === 'pending' ||
    value === 'scheduled' ||
    value === 'in_progress' ||
    value === 'completed' ||
    value === 'failed' ||
    value === 'on_hold' ||
    value === 'rejected'
  ) {
    return value
  }
  return null
}

export async function logSessionStatusChange(input: {
  subject: SessionAuditSubject
  previousStatus: SessionAuditStatus
  nextStatus: SessionAuditStatus
  reason?: string
  reasons?: string[]
  plannedStartIso?: string | null
  previousPlannedStartIso?: string | null
  source?: string
}): Promise<void> {
  if (input.previousStatus === input.nextStatus) return

  const plain =
    input.nextStatus === 'scheduled'
      ? `${input.subject.target}${input.subject.nightIndex != null ? ` Session ${input.subject.nightIndex}` : ''} was placed on tonight’s schedule.`
      : input.previousStatus === 'scheduled' && input.nextStatus === 'pending'
        ? `${input.subject.target}${input.subject.nightIndex != null ? ` Session ${input.subject.nightIndex}` : ''} was taken off tonight’s schedule.`
        : `${input.subject.target}${input.subject.nightIndex != null ? ` Session ${input.subject.nightIndex}` : ''} changed from ${input.previousStatus.replace(/_/g, ' ')} to ${input.nextStatus.replace(/_/g, ' ')}.`

  await appendAuditLog({
    kind: 'session.status_changed',
    message: plain,
    detail: {
      id: input.subject.id,
      target: input.subject.target,
      ...(input.subject.projectMode != null ? { projectMode: input.subject.projectMode } : {}),
      ...(input.subject.projectId ? { projectId: input.subject.projectId } : {}),
      ...(input.subject.nightSubId ? { nightSubId: input.subject.nightSubId } : {}),
      ...(input.subject.nightIndex != null ? { nightIndex: input.subject.nightIndex } : {}),
      ...(input.subject.nightKey ? { nightKey: input.subject.nightKey } : {}),
      previousStatus: input.previousStatus,
      nextStatus: input.nextStatus,
      ...(input.previousPlannedStartIso !== undefined
        ? { previousPlannedStartIso: input.previousPlannedStartIso }
        : {}),
      ...(input.plannedStartIso !== undefined ? { plannedStartIso: input.plannedStartIso } : {}),
      ...(input.reason ? { reason: input.reason } : {}),
      ...(input.reasons?.length ? { reasons: input.reasons } : {}),
      ...(input.source ? { source: input.source } : {}),
    },
  })
}

export async function logSessionImagingPlanChanged(input: {
  subject: SessionAuditSubject
  previousPlannedStartIso?: string | null
  plannedStartIso?: string | null
  plannedEndIso?: string | null
  filterPlansTonight?: Array<{ filterName: string; exposureSeconds: number; count: number }>
  reasons?: string[]
  source?: string
}): Promise<void> {
  const plainName =
    input.subject.nightIndex != null
      ? `${input.subject.target} Session ${input.subject.nightIndex}`
      : input.subject.target

  await appendAuditLog({
    kind: 'session.imaging_plan_changed',
    message: `${plainName} stayed on tonight’s schedule, and the start time or frames changed.`,
    detail: {
      id: input.subject.id,
      target: input.subject.target,
      ...(input.subject.projectMode != null ? { projectMode: input.subject.projectMode } : {}),
      ...(input.subject.projectId ? { projectId: input.subject.projectId } : {}),
      ...(input.subject.nightSubId ? { nightSubId: input.subject.nightSubId } : {}),
      ...(input.subject.nightIndex != null ? { nightIndex: input.subject.nightIndex } : {}),
      ...(input.subject.nightKey ? { nightKey: input.subject.nightKey } : {}),
      status: 'scheduled' as const,
      ...(input.previousPlannedStartIso !== undefined
        ? { previousPlannedStartIso: input.previousPlannedStartIso }
        : {}),
      ...(input.plannedStartIso !== undefined ? { plannedStartIso: input.plannedStartIso } : {}),
      ...(input.plannedEndIso !== undefined ? { plannedEndIso: input.plannedEndIso } : {}),
      ...(input.filterPlansTonight ? { filterPlansTonight: input.filterPlansTonight } : {}),
      ...(input.reasons?.length ? { reasons: input.reasons } : {}),
      ...(input.source ? { source: input.source } : {}),
    },
  })
}
