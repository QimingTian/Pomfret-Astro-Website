import { h2, note, ol, p, shot, ul, type DocsPageDef } from '@/lib/documentation/content-types'

export const OPERATIONS_PAGES: DocsPageDef[] = [
  {
    slug: 'observation-lifecycle',
    title: 'Observation Lifecycle',
    summary: 'From request through queue, delivery, and completion.',
    kind: 'explanation',
    status: 'available',
    keywords: ['lifecycle', 'queue', 'delivery'],
    blocks: [
      p(
        'Every automated session follows the same lifecycle. Understanding it makes Remote errors and empty schedule slots much less mysterious—and keeps operators from “fixing” the wrong layer.'
      ),
      ol([
        'Create — a member submits a session from Remote with target, filters, and timing needs',
        'Queue — the request is stored for that observatory’s imaging queue',
        'Place — periodic reconcile asks the planner to fit pending work into free clear intervals',
        'Wait — the session holds a planned window while weather, altitude, moon, and stop rules still apply',
        'Deliver — when the window arrives and gates pass, the on-site agent receives a NINA sequence',
        'Execute — NINA runs; progress streams back to the platform',
        'Complete — products upload to the site’s delivery storage; UI and gallery can reflect outcomes',
      ]),
      p(
        'A session can stall at several points without being “lost.” It may sit unplaced because no interval satisfies coverage rules. It may be placed but never delivered because ESTOP engaged, weather collapsed, or the agent was offline. Operators should check status headlines, the schedule strip, and Progress—not only the original form.'
      ),
      note(
        'Resubmitting the same session without reading the rejection reason rarely helps. The gates that blocked placement will block the duplicate too.'
      ),
    ],
  },
  {
    slug: 'creating-observation-sessions',
    title: 'Creating Observation Sessions',
    summary: 'Remote DSO, mosaic, and variable-star flows.',
    kind: 'how-to',
    status: 'available',
    keywords: ['remote', 'create session'],
    blocks: [
      p(
        'Remote’s New Imaging Session form is the human entry point. You choose a session family (deep-sky and mosaic style paths, variable star, or exoplanet), resolve coordinates, configure filter exposures, and submit if imaging access allows. Tonight’s Schedule beside the form shows how the night is already filling.'
      ),
      p(
        'Catalog search and star lookup exist so you do not hand-enter every coordinate. Duration estimates help the planner know how much free time the run needs. Mosaic and variable-star branches add their own fields, but they still land in the same per-site queue afterward—there is not a separate “special” scheduler for each form.'
      ),
      h2('Before you submit'),
      ul([
        'Confirm the header shows the observatory you intend',
        'Glance at status and tonight weather headlines',
        'Keep first tests modest: bright target, short filter plan',
        'Read access errors as policy, not as a broken form',
      ]),
      note(
        'Asteroid occultation is not a supported session type.'
      ),
      shot(
        '014',
        'Remote session type controls',
        'Close-up of session type selector / tabs on Remote (DSO / variable star / exoplanet).'
      ),
    ],
  },
  {
    slug: 'queue-management',
    title: 'Queue Management',
    summary: 'How the imaging queue is ordered and reconciled.',
    kind: 'explanation',
    status: 'available',
    keywords: ['queue', 'reconcile'],
    blocks: [
      p(
        'Each observatory has its own imaging queue. Requests from Pomfret and Cygnus do not share the same working set. That isolation is intentional: a busy campaign at one school must not starve or overwrite another site’s night.'
      ),
      p(
        'Reconcile walks that site’s pending and in-progress work for the current night and updates placements. It is a continuous housekeeping pass, not a one-shot lottery at dusk. As weather forecasts evolve and closed windows appear, placements can change—Tonight’s Schedule is the member-visible summary of the latest pass.'
      ),
      h2('What competes for time'),
      ul([
        'New single-night sessions that need a contiguous clear window',
        'In-progress multi-night projects that can reserve altitude windows so another session does not steal the only time the active target is high enough',
        'Admin closed windows that carve holes in availability',
        'Weather-blocked spans that are not free time even if the clock says night',
      ]),
      p(
        'Members do not drag bars on a Gantt chart to reorder the universe. They submit good requests and read placements. Admins influence the queue through policy, windows, stop, and exceptional overrides—not by secretly editing someone else’s coordinates.'
      ),
    ],
  },
  {
    slug: 'automatic-scheduling',
    title: 'Automatic Scheduling',
    summary: 'Planner placement, altitude, and weather coverage rules.',
    kind: 'explanation',
    status: 'available',
    keywords: ['planner', 'schedule', 'altitude'],
    blocks: [
      p(
        'Automatic scheduling is not “first come, first served until dawn.” The planner searches free intervals and only keeps a candidate start when the full proposed run clears its gates. A session that cannot fit honestly stays unplaced with a reason—not silently truncated into useless fragments.'
      ),
      h2('Weather coverage'),
      p(
        'By default, at least 90% of the session window must fall inside weather-permitted time. A run may span multiple clear spells if that coverage still holds. Administrators can raise or lower the required fraction per site when local climate or campaign needs justify it.'
      ),
      h2('Altitude'),
      p(
        'The target must stay at or above the minimum altitude for the entire run (sampled across the window). The default minimum is 30°. Administrators can change it. Variable-star planning may use a stricter estimate altitude for duration math without changing the hard gate that decides whether a placement is legal.'
      ),
      h2('Free time and overhead'),
      p(
        'Placement also needs enough contiguous opportunity after sequencing overhead. If the free window is too short for the requested frames, the planner leaves the request unplaced and surfaces a reason rather than pretending a half-night is a full program.'
      ),
    ],
  },
  {
    slug: 'moon-avoidance',
    title: 'Moon Avoidance',
    summary: 'Filter-aware moon separation rules and the admin toggle.',
    kind: 'explanation',
    status: 'available',
    keywords: ['moon', 'filters'],
    blocks: [
      p(
        'Moon avoidance protects broadband and certain filters when the Moon is up and close on the sky. Required separation depends on filter and lunar age; when the Moon is low, the rule relaxes. The check is applied across the session window, not only at a single instant at dusk—so a target that is fine at 8 PM can still fail if the Moon climbs into the frame later.'
      ),
      p(
        'Site administrators can turn moon avoidance off for their observatory. When it is off, scheduling ignores moon separation. When it is on (the default), a bright Moon can force the planner to wait, shorten usable windows, or—when only some filters remain viable—use narrower clear sub-windows rather than abandoning the night entirely.'
      ),
      h2('Operational advice'),
      ul([
        'Leave moon avoidance on unless you have a campaign reason to accept lunar contamination',
        'If broadband never places around full Moon, check filters and avoidance before blaming weather',
        'Announce when you disable moon avoidance so members do not expect historical behavior',
      ]),
    ],
  },
  {
    slug: 'weather-and-safety',
    title: 'Weather and Safety',
    summary: 'Weather gates, precipitation vetoes, and emergency stop.',
    kind: 'explanation',
    status: 'available',
    keywords: ['weather', 'safety', 'estop'],
    blocks: [
      p(
        'Weather gates combine forecast fields such as cloud, precipitation, and wind into permitted intervals for the imaging night. Remote can show a tonight prediction headline before the night is underway. Delivery re-checks conditions so a sequence is not handed to NINA into a newly failed forecast—placement earlier in the day is not a forever promise.'
      ),
      p(
        'Some precipitation patterns can veto an entire civil night even outside a single session window—the safety logic prefers losing a night to risking equipment. Separately, administrators can engage Emergency STOP, which halts automated imaging for the site until cleared, regardless of how clear the sky looks on a webcam.'
      ),
      ul([
        'Forecast gates — automatic, per site coordinates',
        'Storm alert configuration — region-appropriate warning sources per observatory',
        'ESTOP — human override for immediate stop of automated delivery',
        'Closed windows — planned downtime without declaring an emergency',
      ]),
      note(
        'ESTOP blocks new automated delivery. Physical abort of a sequence already running in NINA remains a local operator decision coordinated with site safety rules.'
      ),
    ],
  },
  {
    slug: 'session-monitoring',
    title: 'Session Monitoring',
    summary: 'Progress monitor and live session status.',
    kind: 'how-to',
    status: 'available',
    keywords: ['progress', 'monitor'],
    blocks: [
      p(
        'Once a session is executing, Progress gives a full-bleed operations view: what the platform believes is running, telemetry the agent and NINA path report, and—when the site supports it—weather or all-sky context beside the run. It answers “is this sequence actually moving?” without requiring a remote desktop into the observatory PC.'
      ),
      p(
        'Progress is not a substitute for being on-site during anomalies. If Progress is empty while the schedule strip shows a live bar, check agent connectivity and whether you are viewing the same observatory the agent serves. If Progress looks frozen mid-exposure, check NINA on site before restarting platform services in a panic.'
      ),
      ul([
        'Match the header site to the agent’s site before trusting an empty Progress view',
        'Use status headlines and the schedule strip together with Progress',
        'Redact private URLs and credentials if you capture Progress for training',
      ]),
      shot(
        '015',
        'Session Progress monitor',
        'Remote Progress full-bleed UI during a run or demo mode. Redact credentials and private URLs.'
      ),
    ],
  },
  {
    slug: 'troubleshooting-observations',
    title: 'Troubleshooting Observations',
    summary: 'Operational failure modes from submit through Progress.',
    kind: 'how-to',
    status: 'available',
    keywords: ['troubleshoot', 'observations'],
    blocks: [
      p(
        'Most observation failures are explainable if you ask which lifecycle stage stopped. Start with the stage, then the gate or identity that owns it.'
      ),
      h2('Not placed on the schedule'),
      ul([
        'Target never reaches minimum altitude in remaining free time',
        'Weather-permitted coverage below the required percentage',
        'Moon avoidance leaves no usable window for the remaining filters',
        'Admin closed window or ESTOP removed availability',
        'Requested duration longer than remaining free opportunity',
      ]),
      h2('Placed but not running'),
      ul([
        'Agent offline or polling the wrong site',
        'Delivery-time weather or altitude failure after an earlier placement',
        'ESTOP engaged after placement',
        'NINA busy or rejecting the sequence on site',
      ]),
      h2('Running but Progress looks dead'),
      ul([
        'Progress authentication or network path from the observatory PC',
        'Browser pointed at a different site than the agent',
        'Sequence finished or aborted locally without a final UI refresh yet',
      ]),
    ],
  },
]
