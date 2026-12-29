import { presentAuditLog } from '@/lib/audit-log-language'

export type AuditLogRowLike = {
  id: string
  at: string
  kind: string
  message: string
  detail?: Record<string, unknown>
}

const FAILED_KINDS = new Set(['queue.rejected', 'queue.create_failed'])
const FAILED_MESSAGE_RE = /fail|rejected|unauthorized|error/i

/** Hide reconcile spam; full history remains in CSV export. */
export function auditLogRowVisible(row: AuditLogRowLike): boolean {
  if (
    row.kind !== 'session.schedule_changed' &&
    row.kind !== 'session.status_changed' &&
    row.kind !== 'session.imaging_plan_changed'
  ) {
    return true
  }
  const d = row.detail
  // Parent project queue row mirrors sub-sessions — only sub-session lines are useful.
  if (d?.projectMode === true && typeof d?.nightSubId !== 'string') return false
  return true
}

export function auditLogLineFailed(row: AuditLogRowLike): boolean {
  if (FAILED_KINDS.has(row.kind)) return true
  if (row.kind === 'queue.status' && FAILED_MESSAGE_RE.test(row.message)) return true
  if (
    row.kind === 'project.sub_session_unscheduled' ||
    row.kind === 'session.schedule_changed' ||
    row.kind === 'session.status_changed' ||
    row.kind === 'session.imaging_plan_changed'
  ) {
    return false
  }
  return FAILED_MESSAGE_RE.test(row.message) && !/completed|scheduled/i.test(row.message)
}

/** One-line headline for the log list. */
export function auditLogHeadline(row: AuditLogRowLike): string {
  return presentAuditLog(row).headline
}

export type AuditDetailField = { label: string; value: string }

/** List-row clock in the observatory's IANA timezone (not the viewer's browser). */
export function auditLogListTimeLabel(at: string, timeZone: string): string {
  const ms = Date.parse(at)
  if (!Number.isFinite(ms)) return at
  return new Date(ms).toLocaleTimeString(undefined, { timeZone })
}

/** Plain detail rows, kept for callers that still want a flat list. */
export function auditLogDetailFields(row: AuditLogRowLike, timeZone?: string): AuditDetailField[] {
  const view = presentAuditLog(row, timeZone)
  const fields: AuditDetailField[] = [
    { label: 'What happened', value: view.summary },
    ...view.facts.map((fact) => ({ label: fact.label, value: fact.value })),
  ]
  view.reasons.forEach((reason, index) => {
    fields.push({ label: `Why ${index + 1}`, value: reason })
  })
  return fields
}
