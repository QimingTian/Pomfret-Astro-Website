import type { AuditLogLanguageRow } from '@/lib/audit-log-language'

function text(value: unknown): string {
  return typeof value === 'string' ? value.trim() : ''
}

/** Session id stored on an audit row, including ids that appear only in the saved sentence. */
export function auditSessionId(row: Pick<AuditLogLanguageRow, 'message' | 'detail'>): string | null {
  const detail = row.detail
  for (const key of ['sessionId', 'nightSubId', 'queueId', 'id', 'boardId'] as const) {
    const value = text(detail?.[key])
    if (value) return value
  }
  const fromMessage = row.message.match(
    /\b([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}(?:::night-\d+)?)\b/i
  )
  return fromMessage?.[1] ?? null
}

export function auditRowNeedsSessionName(row: AuditLogLanguageRow): boolean {
  if (text(row.detail?.displayName)) return false
  if (row.kind === 'queue.reorder') return false
  return auditSessionId(row) != null
}

/** Fill display names on older rows that stored only an internal session id. */
export function applyAuditSessionNames(
  entries: AuditLogLanguageRow[],
  names: ReadonlyMap<string, string>
): AuditLogLanguageRow[] {
  return entries.map((entry) => {
    if (!auditRowNeedsSessionName(entry)) return entry
    const id = auditSessionId(entry)
    const displayName = id ? names.get(id) : undefined
    if (!displayName) return entry
    return {
      ...entry,
      detail: {
        ...(entry.detail ?? {}),
        displayName,
      },
    }
  })
}
