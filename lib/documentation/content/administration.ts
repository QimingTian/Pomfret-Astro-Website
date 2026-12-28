import { h2, note, ol, p, shot, ul, type DocsPageDef } from '@/lib/documentation/content-types'

export const ADMINISTRATION_PAGES: DocsPageDef[] = [
  {
    slug: 'observatory-dashboard',
    title: 'Observatory Dashboard',
    summary: 'Admin grid: ESTOP, schedule control, access, scheduling customization.',
    kind: 'how-to',
    status: 'available',
    keywords: ['admin', 'dashboard', 'estop'],
    blocks: [
      p(
        'Observatory administrators manage a live site from Account. The admin grid is not a analytics dashboard—it is the night desk: stop imaging immediately, declare closed time, tune automatic scheduling thresholds, decide who may image as a guest or cross-observatory member, review requests, and inspect what changed.'
      ),
      p(
        'Before you touch anything, confirm which observatory the header shows. System administrators may operate across sites; site administrators stay scoped to their observatory. Changing ESTOP or altitude policy on the wrong site is an operational incident waiting to happen.'
      ),
      h2('What the grid groups together'),
      ul([
        'Emergency STOP — hard stop for automated imaging on the operating site until an admin clears it',
        'Schedule Control — describe and post closed windows so the planner will not place work there',
        'Automatic Scheduling Customization — moon avoidance, minimum altitude, weather coverage percent',
        'Access Control — guest mode and cross-observatory policy',
        'Requests, members, equipment, optional all-sky controls, and the activity log',
      ]),
      p(
        'Think of the grid as three tempos. ESTOP is immediate. Closed windows and access policy are deliberate. Scheduling customization is seasonal tuning—change it with a note to operators, not mid-campaign without explanation.'
      ),
      shot(
        '009',
        'Admin dashboard grid overview',
        'Account admin view for a site admin. Show Emergency STOP, Schedule Control, and neighboring panels. Redact member emails if visible.'
      ),
    ],
  },
  {
    slug: 'equipment-management',
    title: 'Equipment Management',
    summary: 'How equipment metadata relates to NINA and on-site reality.',
    kind: 'how-to',
    status: 'available',
    keywords: ['equipment', 'inventory'],
    blocks: [
      p(
        'The Imaging Equipment admin section records site-facing equipment metadata used by the product: what members and operators should believe about the optical train, sensors, and related context. It is inventory and configuration context for the platform—not a remote device console.'
      ),
      p(
        'Mounts, cameras, filter wheels, and focusers are still commanded on the observatory PC through NINA and vendor drivers. Updating a label in the admin panel does not reconnect a USB cable or change a NINA profile. Conversely, changing hardware on site without updating platform metadata leaves planners and humans reasoning about the wrong setup.'
      ),
      h2('Good practice'),
      ul([
        'Keep names and notes accurate enough for a visiting operator to recognize the setup',
        'Update metadata when you swap a camera or filter set that changes science expectations',
        'Do not invent dome, PLC, or power consoles in training materials if they are not in the admin surface',
      ]),
      note(
        'If a control is not visible in the admin equipment panel, it is not part of the supported admin surface.'
      ),
    ],
  },
  {
    slug: 'user-and-permission-management',
    title: 'User and Permission Management',
    summary: 'Memberships, roles, and guest / cross-observatory policies.',
    kind: 'how-to',
    status: 'available',
    keywords: ['permissions', 'roles', 'access control'],
    blocks: [
      p(
        'Permission checks answer a practical question: may this person image at this observatory right now? The platform evaluates system admin status, site membership or site-admin role, optional cross-observatory membership when the destination site allows it, and finally guest policy. Login alone never means “every dome on the network.”'
      ),
      h2('How the decision flows'),
      ol([
        'Is the caller a network-level admin who may operate this site?',
        'Are they a member or administrator of this observatory?',
        'If not, does the site allow cross-observatory members, and do they qualify?',
        'If still not, does guest policy allow them—directly, or only after an approved grant?',
      ]),
      h2('Guest modes'),
      ul([
        'Closed — guests cannot image',
        'Direct — eligible guests may proceed without a manual grant workflow',
        'Open approval — guests need an approved grant; pending or rejected grants block imaging',
      ]),
      p(
        'Access Control is where administrators set those policies. Member lists help review who is affiliated. Changing guest mode mid-season affects new imaging attempts immediately. Tell operators and visiting users before you flip a mode that used to be open into closed—or the reverse.'
      ),
      shot(
        '010',
        'Access Control panel',
        'Admin Access Control section showing guest/cross-obs controls. No personal PII beyond role labels if avoidable.'
      ),
    ],
  },
  {
    slug: 'availability-configuration',
    title: 'Availability Configuration',
    summary: 'How site availability is expressed: windows, stop, weather, and agent health.',
    kind: 'how-to',
    status: 'available',
    keywords: ['availability', 'closed window', 'maintenance'],
    blocks: [
      p(
        'Availability in PAN is not a consumer booking calendar with hourly reservations. It is an operational picture built from several layers that the planner and delivery path must all respect.'
      ),
      h2('Layers that remove capacity'),
      ul([
        'Closed windows — admin-defined intervals with no automatic placement; use these for maintenance and planned dark time',
        'ESTOP — removes automated delivery capacity entirely until cleared; reserve for emergencies or unsafe conditions',
        'Weather and altitude gates — remove capacity dynamically as forecasts and sky geometry change',
        'Agent offline — removes delivery capacity even if the schedule still shows a hopeful bar',
      ]),
      p(
        'For planned maintenance, prefer closed windows with a clear description members can understand. Reserve ESTOP for true emergencies. Leaving ESTOP on for a week of roof work trains everyone to treat emergency stop as background noise.'
      ),
      p(
        'When you open a closed window, say what is happening and when you expect to reopen. When you clear ESTOP, confirm with the on-site operator that hardware and weather are actually safe—not only that the sky looks pretty in a webcam.'
      ),
    ],
  },
  {
    slug: 'scheduling-configuration',
    title: 'Scheduling Configuration',
    summary: 'Automatic Scheduling Customization and how the three levers change nights.',
    kind: 'how-to',
    status: 'available',
    keywords: ['scheduling', 'altitude', 'moon', 'weather coverage'],
    blocks: [
      p(
        'Automatic Scheduling Customization lets each observatory tune three levers that used to be fixed platform constants. They are stored per site and applied on the hot scheduling and delivery paths—so what you set here is what tonight’s planner and agent delivery will obey.'
      ),
      ul([
        'Moon avoidance — on or off (default on)',
        'Minimum altitude in degrees (default 30°)',
        'Required weather-permitted coverage of a session window (default 90%)',
      ]),
      h2('How to think about changes'),
      p(
        'Leaving defaults preserves historical planner behavior for sites that never opened this panel. Tightening altitude or coverage makes placement stricter: fewer sessions fit, but those that fit are higher and clearer. Loosening them accepts lower targets or murkier windows—useful for photometry campaigns or sites with chronically soft forecasts, dangerous if operators assume “scheduled” still means “excellent.”'
      ),
      p(
        'Change one lever at a time when possible, announce it to operators, and watch a few nights of placements before stacking more changes. Force-run and other overrides are not a substitute for honest thresholds.'
      ),
      shot(
        '011',
        'Automatic Scheduling Customization',
        'Admin ASC panel showing Moon On/Off, altitude input, and weather coverage percent. Capture the whole panel.'
      ),
    ],
  },
  {
    slug: 'weather-configuration',
    title: 'Weather Configuration',
    summary: 'Site weather surfaces, forecast gates, and regional differences.',
    kind: 'how-to',
    status: 'available',
    keywords: ['weather', 'forecast', 'storm'],
    blocks: [
      p(
        'Scheduling weather gates use forecast-driven permitted intervals for the selected observatory’s coordinates. The Weather tool presents those conditions to humans; Remote surfaces a tonight prediction when appropriate; delivery re-checks so a sequence is not handed to NINA into a newly failed forecast.'
      ),
      p(
        'Administrators do not usually “edit the sky.” What they configure is how strictly the site uses weather (via scheduling customization coverage percent), how storm alerts are routed for that region, and—where the product exposes them—how all-sky or satellite views help operators judge conditions that a table of percentages cannot.'
      ),
      h2('Site differences'),
      p(
        'Pomfret exposes additional all-sky and satellite-oriented views that Cygnus does not mirror one-for-one. Storm alerting also differs by region (US versus European feeds). Train operators on the surfaces their site actually shows—not on a generic screenshot from another observatory.'
      ),
      shot(
        '012',
        'Weather tool for the selected site',
        'Tools → Weather first viewport for Pomfret or Cygnus. Label in your notes which site was selected.'
      ),
    ],
  },
  {
    slug: 'session-management',
    title: 'Session Management',
    summary: 'Reviewing requests, force-run, and when overrides are appropriate.',
    kind: 'how-to',
    status: 'available',
    keywords: ['session', 'force-run', 'requests'],
    blocks: [
      p(
        'Most nights, session management means watching the queue and schedule do their job: members submit, reconcile places, the agent delivers. Administrators step in when something is stuck, when a campaign needs an intentional override, or when a request should never have been accepted under current policy.'
      ),
      p(
        'Force-run style overrides still respect altitude and weather validation. They are exceptional tools: you are saying “run this even though automatic placement did not,” not “ignore physics.” Prefer letting automatic scheduling place work. Use overrides only when you intentionally accept operational risk under clear sky and safe hardware state, and after coordinating with the on-site operator.'
      ),
      ul([
        'Inspect pending and active requests in the admin requests area',
        'Read rejection reasons before overriding—altitude and weather failures are information',
        'Coordinate with the on-site operator before forcing delivery',
        'Keep ESTOP ready if conditions change after you force a run',
      ]),
    ],
  },
  {
    slug: 'data-management',
    title: 'Data Management',
    summary: 'Delivery prefixes, gallery surfaces, and retention outside the UI.',
    kind: 'how-to',
    status: 'available',
    keywords: ['data', 'gallery', 'delivery'],
    blocks: [
      p(
        'When a sequence finishes, the observatory uploads products into that site’s delivery storage prefix so sites do not overwrite each other’s archives. Members explore showcase and gallery surfaces under Data according to what the platform publishes for that context.'
      ),
      p(
        'The product moves files and presents them. It does not decide intellectual property, publication rights, or how long raw frames must be kept. Organizational retention and ownership agreements sit outside the UI. Administrators should document locally how long products remain available, who may redistribute them, and what happens when a member leaves.'
      ),
      ul([
        'Per-site delivery prefixes keep Pomfret and Cygnus archives isolated',
        'Gallery views show what the platform intends for public or member showcase—not every private frame',
        'Redact personal identifiers in any handbook screenshots of Data',
      ]),
      shot(
        '013',
        'Gallery / Data page',
        'Dashboard Data (gallery) first viewport with publicly intended showcase content only.'
      ),
    ],
  },
]
