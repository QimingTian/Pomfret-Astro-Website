import { emergencyStopActorLabel } from '@/lib/imaging/session/emergency-stop-display'
import { normalizeLegacyAuditStatus } from '@/lib/imaging/session/status-audit'

export type AuditLogLanguageRow = {
  id: string
  at: string
  kind: string
  message: string
  detail?: Record<string, unknown>
}

export type AuditFact = {
  label: string
  value: string
  emphasis?: boolean
}

export type AuditOrderLine = {
  position: number
  name: string
}

export type AuditLogPresentation = {
  headline: string
  eventName: string
  summary: string
  facts: AuditFact[]
  reasons: string[]
  previousOrder: AuditOrderLine[]
  nextOrder: AuditOrderLine[]
  orderNote: string | null
}

const STATUS_WORDS: Record<string, string> = {
  pending: 'waiting',
  scheduled: 'scheduled',
  in_progress: 'in progress',
  completed: 'completed',
  failed: 'failed',
  on_hold: 'on hold',
  rejected: 'rejected',
}

const EVENT_NAMES: Record<string, string> = {
  'session.status_changed': 'Schedule status',
  'session.imaging_plan_changed': 'Tonight’s plan',
  'session.schedule_changed': 'Schedule status',
  'queue.reorder': 'Session order',
  'queue.on_hold': 'Hold',
  'queue.status': 'Session outcome',
  'queue.created': 'New session',
  'queue.edited': 'Session edit',
  'queue.deleted': 'Session removed',
  'queue.rejected': 'Submission rejected',
  'queue.create_failed': 'Submission failed',
  'queue.schedule_decision': 'Schedule decision',
  'queue.admin_run': 'Administrator run',
  'queue.admin_approval_pending': 'Approval',
  'queue.admin_approval_granted': 'Approval',
  'queue.admin_approval_rejected': 'Approval',
  'nina.delivered': 'Sent to NINA',
  'nina.redelivered': 'Sent to NINA again',
  'observatory.auto_transition': 'Observatory status',
  'observatory.patch': 'Observatory setting',
  emergency_stop: 'Emergency STOP',
  end_night: 'End of night',
  'schedule_control.add': 'Closed window',
  'schedule_control.remove': 'Closed window',
  'project.progress.edited': 'Frame progress',
  'guest.access_decision': 'Guest access',
  'membership.affiliation_decision': 'Membership',
  'session.progress': 'Session progress',
}

function text(value: unknown): string {
  return typeof value === 'string' ? value.trim() : ''
}

function num(value: unknown): number | null {
  return typeof value === 'number' && Number.isFinite(value) ? value : null
}

function statusWord(value: unknown): string {
  const normalized = normalizeLegacyAuditStatus(value)
  if (normalized) return STATUS_WORDS[normalized] ?? normalized
  const raw = text(value)
  return raw ? raw.replace(/_/g, ' ') : 'unknown'
}

export function formatAuditClock(iso: string | null | undefined, timeZone?: string): string {
  if (!iso) return 'not set'
  const ms = Date.parse(iso)
  if (!Number.isFinite(ms)) return iso
  return new Date(ms).toLocaleString('en-US', {
    timeZone: timeZone || 'UTC',
    month: 'short',
    day: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
    timeZoneName: 'short',
  })
}

function sessionName(detail: Record<string, unknown> | undefined, message: string): string {
  const displayName = text(detail?.displayName)
  if (displayName) return displayName
  const target = text(detail?.target)
  const sessionLabel = text(detail?.sessionLabel)
  if (target && sessionLabel) return `${target} ${sessionLabel}`
  const panel = num(detail?.mosaicPanelIndex)
  const sub = num(detail?.mosaicSubIndex)
  if (target && panel != null && sub != null) return `${target} Session ${panel}-${sub}`
  const nightIndex = num(detail?.nightIndex)
  if (target && nightIndex != null) return `${target} Session ${nightIndex}`
  if (target) return target
  const fromMessage = message.match(
    /(?:Session status:|imaging plan changed:|delivered:|placed on hold:|hold released:)\s*(.+?)\s*\(/i
  )
  if (fromMessage?.[1]) return fromMessage[1].trim()
  const sessionMatch = message.match(/([A-Za-z0-9][^()]*?)\s+Session\s+(\d+)/)
  if (sessionMatch) return `${sessionMatch[1].trim()} Session ${sessionMatch[2]}`
  return 'This session'
}

function framesLabel(value: unknown): string | null {
  if (!Array.isArray(value) || value.length === 0) return null
  const parts: string[] = []
  let total = 0
  for (const row of value) {
    if (!row || typeof row !== 'object') continue
    const item = row as { filterName?: unknown; count?: unknown; exposureSeconds?: unknown }
    const filter = text(item.filterName)
    const count = num(item.count)
    const exposure = num(item.exposureSeconds)
    if (!filter || count == null) continue
    total += count
    parts.push(exposure != null ? `${filter} ${count} × ${exposure}s` : `${filter} ${count}`)
  }
  if (parts.length === 0) return null
  return `${parts.join(', ')} (${total} frame${total === 1 ? '' : 's'})`
}

function stripFakeEt(value: string): string {
  return value.replace(/\s+ET\b/g, '')
}

/** Turn a stored schedule reason into a sentence an administrator can read. */
export function plainScheduleReason(raw: string): string {
  const line = stripFakeEt(raw.replace(/\s+/g, ' ').trim())
  if (!line) return ''

  let match = line.match(/^Weather-permitted segments overlapping this run:\s*(.+)\.?$/i)
  if (match) return `Clear weather covering this run: ${match[1].replace(/\.$/, '')}.`

  match = line.match(/^Frames in this session:\s*(.+)\.?$/i)
  if (match) return `Frames in this session: ${match[1].replace(/\.$/, '')}.`

  match = line.match(
    /^Moon avoidance: filter\(s\)\s+(.+?)\s+skipped for this run \(Moon too close\); their frames carry to a later night\/window\.?$/i
  )
  if (match) {
    return `The Moon is too close for ${match[1]}, so those frames wait for a later window.`
  }

  match = line.match(/^Start at (.+?): target at ([\d.]+)° \(≥30° required\)\.?$/i)
  if (match) return `Starts at ${match[1]}, with the target at ${match[2]}°. The minimum altitude is 30°.`

  match = line.match(
    /^Start at (.+?): target reaches 30° altitude at (.+?) \(now ([\d.]+)° at start\)\.?$/i
  )
  if (match) {
    return `Starts at ${match[1]}. The target reaches 30° at ${match[2]}, and is at ${match[3]}° at the start.`
  }

  match = line.match(
    /^Not placed at (.+?): waiting for target altitude, ≥90% weather-permitted coverage, or a long enough free interval\.?$/i
  )
  if (match) {
    return `This entry did not record why the session was not started at ${match[1]}.`
  }

  match = line.match(
    /^It was not started at (.+?), because the target altitude, the clear-weather coverage, or the free time was not ready\.?$/i
  )
  if (match) {
    return `This entry did not record why the session was not started at ${match[1]}.`
  }

  if (/^Fewer frames than the free window could fit/i.test(line)) {
    return 'This entry did not record why fewer frames were taken. The saved note only said the whole run must stay on clear weather and above the minimum altitude.'
  }
  if (/^This session takes fewer frames than the open window could hold/i.test(line)) {
    return 'This entry did not record why fewer frames were taken. The saved note only said the whole run must stay on clear weather and above the minimum altitude.'
  }

  match = line.match(
    /^End at (.+?): ([\d.]+) h exposure \+ (\d+) min session overhead \(([\d.]+) h block\)\.?$/i
  )
  if (match) {
    return `Ends at ${match[1]}, after ${match[2]} hours of exposure and ${match[3]} minutes of setup. The reserved block is ${match[4]} hours.`
  }

  if (/^End aligned with the end of the available free scheduling window\.?$/i.test(line)) {
    return 'The session ends when the free scheduling window ends.'
  }
  if (/^End limited by nautical-dawn scheduling deadline\.?$/i.test(line)) {
    return 'The session ends at the nautical-dawn cutoff.'
  }

  match = line.match(
    /^Coverage checks: weather-permitted ([\d.]+)% \(≥90% required\), target ≥30° ([\d.]+)% \(100% required\)\.?$/i
  )
  if (match) {
    return `Clear weather covers ${match[1]}% of the run. The requirement is 90%. The target stays above 30° for ${match[2]}% of the run. The requirement is 100%.`
  }

  if (/Keeping existing tonight sub-session/i.test(line)) {
    return 'The session already on tonight’s schedule still sits inside free time, and clear weather still covers the run, so it stays.'
  }
  if (
    /Tonight sub-session cleared: no schedulable plan/i.test(line) ||
    /Taken off tonight’s schedule because the weather, a closed window, the target altitude, or the free time no longer supports a run/i.test(
      line
    ) ||
    /^Tonight sub-session removed from schedule\.?$/i.test(line)
  ) {
    return 'This entry was saved without the specific cause. The session was taken off tonight’s schedule, and the cause was not written down.'
  }
  if (/^Weather forecast unavailable\.?$/i.test(line)) {
    return 'The weather forecast could not be read, so the session was taken off the schedule.'
  }
  if (/^Unable to evaluate tonight weather\.?$/i.test(line)) {
    return 'Tonight’s weather could not be evaluated, so the session was taken off the schedule.'
  }
  if (/^Tonight blocked by global weather trigger\.?$/i.test(line)) {
    return 'A night-wide weather trigger blocked tonight, and the saved note did not record which forecast value caused it.'
  }
  match = line.match(
    /^Global weather trigger: precipitation probability (\d+)% at (.+?) is at least 80% during the sunset-to-sunrise night\. Entire night blocked\.?$/i
  )
  if (match) {
    return `Precipitation probability was ${match[1]}% at ${match[2]}. That is at least 80%, so the whole night was blocked.`
  }
  match = line.match(
    /^Global weather trigger: snowfall ([\d.]+) cm at (.+?) is at least ([\d.]+) cm\/h during the sunset-to-sunrise night\. Entire night blocked\.?$/i
  )
  if (match) {
    return `Forecast snowfall was ${match[1]} cm at ${match[2]}. That is at least ${match[3]} cm an hour, so the whole night was blocked.`
  }
  if (/^No weather-permitted scheduling window remains tonight\.?$/i.test(line)) {
    return 'No clear-weather window remains tonight.'
  }
  if (/^At least one hour in the session window has precipitation probability >= 10%\.?$/i.test(line)) {
    return 'At least one hour in the session window has precipitation probability of 10% or higher.'
  }
  if (/^At least one hour in the session window has forecast snowfall\.?$/i.test(line)) {
    return 'At least one hour in the session window has forecast snowfall.'
  }
  match = line.match(/^Weather-permitted coverage is below (\d+)% for the session after the latest forecast\.?$/i)
  if (match) {
    return `After the latest forecast, clear weather covers less than ${match[1]}% of the session.`
  }
  if (/cannot finish at least 2 hours before forecast precipitation/i.test(line)) {
    return 'This entry did not record whether the cutoff was forecast rain or snow, or the end of the scheduling night.'
  }
  if (/^Replaced by updated tonight sub-session plan\.?$/i.test(line)) {
    return 'Tonight’s plan was rewritten, and this session was replaced by the updated plan.'
  }

  match = line.match(
    /^Weather-permitted coverage over session window is ([\d.]+)% \(required >= 90%\)\.?$/i
  )
  if (match) return `Clear weather covers ${match[1]}% of this session. The requirement is 90%.`

  match = line.match(/^Placed after (\d+) earlier session\(s\) with a committed scheduled time tonight\.?$/i)
  if (match) {
    return `Placed after ${match[1]} earlier session${match[1] === '1' ? '' : 's'} that already had a start time tonight.`
  }

  match = line.match(/^Earliest free queue slot opens at (.+)\.?$/i)
  if (match) return `The earliest free time opens at ${match[1].replace(/\.$/, '')}.`

  match = line.match(/^Target reaches 30° at (.+)\.?$/i)
  if (match) return `The target reaches 30° at ${match[1].replace(/\.$/, '')}.`

  match = line.match(/^Target currently below 30° \(([\d.]+)°\)\.?$/i)
  if (match) return `The target is currently at ${match[1]}°, below the 30° minimum.`

  if (/^Scheduled at earliest available slot under current rules\.?$/i.test(line)) {
    return 'Placed at the earliest time that meets tonight’s rules.'
  }
  if (/^No free scheduling window remains/i.test(line)) {
    return 'No free time remains tonight after earlier sessions and reservations.'
  }

  match = line.match(
    /^Session needs (.+) contiguous time; longest open slot tonight is (.+) \((\d+) gaps?, (.+) total free\)\.?$/i
  )
  if (match) {
    return `This session needs ${match[1]} in one block. The longest open slot tonight is ${match[2]}. There ${match[3] === '1' ? 'is' : 'are'} ${match[3]} gap${match[3] === '1' ? '' : 's'}, ${match[4]} free in total.`
  }

  match = line.match(
    /^Earlier scheduled (project|session) "(.+?)"(?: Session (\d+))? blocks (.+) \(~(.+)\)\.?$/i
  )
  if (match) {
    const who = match[3] ? `${match[2]} Session ${match[3]}` : match[2]
    return `${who} is already scheduled and occupies ${match[4]}, about ${match[5]}.`
  }

  match = line.match(/^No remaining slot has weather-permitted coverage >= 90%/i)
  if (match) return 'No remaining slot has clear weather for at least 90% of the session.'

  match = line.match(
    /^Moon is too close for filter\(s\) (.+) during every otherwise-valid slot tonight/i
  )
  if (match) return `The Moon is too close for ${match[1]} in every slot that would otherwise work tonight.`

  if (/^Target does not rise above 30°/i.test(line)) {
    return 'The target does not rise above 30° in any remaining free time.'
  }
  if (/^Target altitude coverage is below 100%/i.test(line)) {
    return 'The target does not stay above 30° for the whole session in the remaining free time.'
  }
  if (/shorter than (the )?session duration/i.test(line)) {
    return 'Every remaining free slot is shorter than this session.'
  }
  if (/two-hour forecast precipitation safety cutoff/i.test(line)) {
    return 'The session falls after the two-hour cutoff before forecast rain or snow.'
  }
  if (/nautical-dawn scheduling cutoff/i.test(line)) {
    return 'The session falls after the nautical-dawn cutoff.'
  }

  return line
}

function storedReasons(detail: Record<string, unknown> | undefined): string[] {
  const out: string[] = []
  if (typeof detail?.reason === 'string' && detail.reason.trim()) out.push(detail.reason.trim())
  if (Array.isArray(detail?.reasons)) {
    for (const reason of detail.reasons) {
      if (typeof reason === 'string' && reason.trim()) out.push(reason.trim())
    }
  }
  return out
}

function reasonsOf(detail: Record<string, unknown> | undefined): string[] {
  return storedReasons(detail)
    .map((reason) => plainAuditReason(reason))
    .filter(Boolean)
}

function orderLines(value: unknown): AuditOrderLine[] {
  if (!Array.isArray(value)) return []
  return value.map((item, index) => {
    if (typeof item === 'string') return { position: index + 1, name: item }
    if (item && typeof item === 'object') {
      const row = item as { name?: unknown; target?: unknown; label?: unknown; id?: unknown }
      const name = text(row.name) || text(row.label) || text(row.target) || text(row.id) || 'Unknown session'
      return { position: index + 1, name }
    }
    return { position: index + 1, name: 'Unknown session' }
  })
}

function failureReason(raw: string): string {
  if (raw === 'nina_stopped_without_completion') {
    return 'NINA stopped before a completion report arrived.'
  }
  if (raw === 'admin_mark_failed') return 'An administrator marked the session failed.'
  if (raw === 'emergency_stop') return 'Emergency STOP ended the session.'
  if (raw === 'interrupted_before_new_nina_delivery') {
    return 'The session was interrupted before the next sequence was delivered to NINA.'
  }
  if (raw === 'interrupted_before_admin_force_run_delivery') {
    return 'The session was interrupted before an administrator run was delivered.'
  }
  return raw.replace(/_/g, ' ')
}

function plainAuditReason(raw: string): string {
  const translated = failureReason(raw)
  if (translated !== raw.replace(/_/g, ' ')) return translated
  return plainScheduleReason(raw)
}

function isObservatoryLockAfterFailure(message: string): boolean {
  return /observatory locked|failed to lock observatory|observatory lock threw/i.test(message)
}

function isHoldRefreshAfterFailure(message: string): boolean {
  return /refreshed holds while observatory stop already active/i.test(message)
}

function observatorySentence(message: string, detail: Record<string, unknown> | undefined): string {
  const from = text(detail?.from)
  const to = text(detail?.to)
  if (from && to) {
    const busy = /Busy -- In Use/i.test(message)
      ? ' The display shows Busy because NINA is running.'
      : ''
    return `The observatory changed from ${labelStatus(text(detail?.from))} to ${labelStatus(text(detail?.to))}.${busy}`
  }
  return message.replace(/^Auto observatory base:\s*/i, 'The observatory changed: ')
}

function labelStatus(status: string): string {
  const map: Record<string, string> = {
    ready: 'Ready',
    busy_in_use: 'Busy',
    disconnected: 'Disconnected',
    closed_weather_not_permitted: 'Closed, weather not permitted',
    closed_daytime: 'Closed, daytime',
    closed_observatory_maintenance: 'Closed, maintenance',
  }
  return map[status] ?? status.replace(/_/g, ' ')
}

function actorFromReorder(message: string, detail: Record<string, unknown> | undefined): string {
  const stored = text(detail?.actor)
  if (stored) return stored
  const changed = message.match(/^(.+?) changed the session order/i)
  if (changed?.[1]) return changed[1].trim()
  const legacy = message.match(/^(.+?) reordered \d+ session/i)
  return legacy?.[1]?.trim() || 'An administrator'
}

export function presentAuditLog(row: AuditLogLanguageRow, timeZone?: string): AuditLogPresentation {
  const detail = row.detail && typeof row.detail === 'object' && !Array.isArray(row.detail) ? row.detail : undefined
  const name = sessionName(detail, row.message)
  let eventName = EVENT_NAMES[row.kind] ?? row.kind.replace(/[._]/g, ' ')
  const facts: AuditFact[] = []
  let headline = row.message.replace(/\s+/g, ' ').trim()
  let summary = headline
  let previousOrder: AuditOrderLine[] = []
  let nextOrder: AuditOrderLine[] = []
  let orderNote: string | null = null

  const pushFact = (label: string, value: string | null | undefined, emphasis = false) => {
    if (!value) return
    facts.push({ label, value, emphasis })
  }

  if (row.kind === 'session.status_changed' || row.kind === 'session.schedule_changed') {
    const previous = statusWord(detail?.previousStatus)
    const next = statusWord(detail?.nextStatus)
    headline = `${name}: ${previous} → ${next}`
    if (detail?.nextStatus === 'scheduled') {
      summary = `${name} was placed on tonight’s schedule.`
    } else if (detail?.previousStatus === 'scheduled' && detail?.nextStatus === 'pending') {
      summary = `${name} was taken off tonight’s schedule and is waiting again.`
    } else {
      summary = `${name} changed from ${previous} to ${next}.`
    }
    pushFact('Session', name, true)
    pushFact('From', previous, true)
    pushFact('To', next, true)
    pushFact('Previous start', detail?.previousPlannedStartIso ? formatAuditClock(text(detail.previousPlannedStartIso), timeZone) : null)
    pushFact('Start', detail?.plannedStartIso ? formatAuditClock(text(detail.plannedStartIso), timeZone) : null, true)
  } else if (row.kind === 'session.imaging_plan_changed') {
    const previousStart = text(detail?.previousPlannedStartIso)
    const nextStart = text(detail?.plannedStartIso)
    const startMoved = previousStart && nextStart && previousStart !== nextStart
    headline = startMoved ? `${name}: start time changed` : `${name}: tonight’s frames changed`
    summary = startMoved
      ? `${name} stays on tonight’s schedule. The start moved from ${formatAuditClock(previousStart, timeZone)} to ${formatAuditClock(nextStart, timeZone)}.`
      : `${name} stays on tonight’s schedule. The frames or the end time changed.`
    pushFact('Session', name, true)
    pushFact('Previous start', previousStart ? formatAuditClock(previousStart, timeZone) : null)
    pushFact('Start', nextStart ? formatAuditClock(nextStart, timeZone) : null, true)
    pushFact('End', detail?.plannedEndIso ? formatAuditClock(text(detail.plannedEndIso), timeZone) : null)
    pushFact('Frames', framesLabel(detail?.filterPlansTonight), true)
  } else if (row.kind === 'queue.reorder') {
    const actor = actorFromReorder(row.message, detail)
    previousOrder = orderLines(detail?.previousOrder)
    nextOrder = orderLines(detail?.nextOrder)
    if (nextOrder.length === 0) nextOrder = orderLines(detail?.orderedIds)
    headline = `${actor} changed the session order`
    if (previousOrder.length > 0 && nextOrder.length > 0) {
      summary = `${actor} changed the Current Sessions order. The lists below are the order before and after, from first to last.`
    } else {
      summary = `${actor} changed the Current Sessions order.`
      orderNote =
        'This older entry recorded only the order after the change. The order before the change was not stored.'
    }
  } else if (row.kind === 'nina.delivered' || row.kind === 'nina.redelivered') {
    headline = row.kind === 'nina.redelivered' ? `${name} was sent to NINA again` : `${name} was sent to NINA`
    summary = headline + '.'
    pushFact('Session', name, true)
  } else if (row.kind === 'queue.on_hold') {
    const released = /released/i.test(row.message)
    headline = released ? `${name} was released from hold` : `${name} was placed on hold`
    summary = /Auto-held after failed/i.test(row.message)
      ? `${name} was placed on hold because another session of this project failed tonight.`
      : headline + '.'
    pushFact('Session', name, true)
  } else if (row.kind === 'observatory.auto_transition') {
    summary = observatorySentence(row.message, detail)
    headline = summary.replace(/\.$/, '')
    pushFact('From', labelStatus(text(detail?.from)), true)
    pushFact('To', labelStatus(text(detail?.to)), true)
  } else if (row.kind === 'observatory.patch') {
    headline = 'An administrator changed the observatory setting'
    summary = row.message.replace(/^Observatory updated/i, 'The observatory setting was updated')
    pushFact('Mode', text(detail?.mode) || null, true)
    pushFact('Status', detail?.status ? labelStatus(text(detail.status)) : null, true)
  } else if (row.kind === 'emergency_stop') {
    const who = emergencyStopActorLabel({
      requestedBy: text(detail?.requestedBy) || null,
      requestedByEmail: text(detail?.requestedByEmail) || null,
      requestedByUsername: text(detail?.requestedByUsername) || null,
    })
    headline = row.message.replace(/\s+/g, ' ').trim()
    if (headline.length > 140) headline = `${headline.slice(0, 137)}…`
    summary = row.message
    pushFact('Triggered by', who, true)
  } else if (row.kind === 'queue.status') {
    const reason = text(detail?.reason)
    if (isObservatoryLockAfterFailure(row.message)) {
      eventName = 'Observatory status'
      const failed = /failed to lock|lock threw/i.test(row.message)
      headline = failed
        ? 'The observatory could not be closed after a session failure'
        : 'The observatory was closed after a session failure'
      summary = reason
        ? `${headline}. ${failureReason(reason)}`
        : `${headline}.`
    } else if (isHoldRefreshAfterFailure(row.message)) {
      eventName = 'Hold'
      headline = 'Waiting sessions stayed on hold after a session failure'
      summary = reason
        ? `The observatory stop was already active, so waiting sessions stayed on hold. ${failureReason(reason)}`
        : 'The observatory stop was already active, so waiting sessions stayed on hold.'
    } else if (/marked failed|marked .* failed/i.test(row.message)) {
      headline = `${name} was marked failed`
      summary = reason ? `${name} was marked failed. ${failureReason(reason)}` : `${name} was marked failed.`
      pushFact('Session', name !== 'This session' ? name : null, true)
    } else if (/completed/i.test(row.message)) {
      headline = `${name} completed`
      summary = `${name} completed.`
      pushFact('Session', name !== 'This session' ? name : null, true)
    } else if (/restored/i.test(row.message)) {
      headline = `${name} was restored to in progress`
      summary = headline + '.'
      pushFact('Session', name !== 'This session' ? name : null, true)
    } else {
      headline = row.message
      summary = row.message
    }
  } else if (row.kind === 'end_night') {
    headline = /delivered/i.test(row.message) ? 'The end-of-night sequence was sent to NINA' : 'The end of the night was armed'
    summary = headline + '.'
    pushFact('Night', text(detail?.nightKey) || null, true)
  } else if (row.kind === 'project.progress.edited') {
    headline = `${text(detail?.target) || 'A project'} frame progress was changed`
    summary = 'An administrator changed the recorded frame progress for this project.'
  } else if (row.kind === 'queue.created') {
    headline = `${name} was added to the queue`
    summary = headline + '.'
    pushFact('Session', name, true)
  } else if (row.kind === 'queue.deleted') {
    headline = `${name} was removed`
    summary = headline + '.'
  } else if (row.kind === 'queue.edited') {
    headline = `${name} was edited`
    summary = headline + '.'
  } else if (row.kind === 'schedule_control.add') {
    headline = 'A closed scheduling window was added'
    summary = row.message
  } else if (row.kind === 'schedule_control.remove') {
    headline = 'A closed scheduling window was removed'
    summary = row.message
  } else {
    headline = row.message.replace(/\s+/g, ' ').trim()
    summary = headline
  }

  return {
    headline,
    eventName,
    summary,
    facts,
    reasons: reasonsOf(detail),
    previousOrder,
    nextOrder,
    orderNote,
  }
}
