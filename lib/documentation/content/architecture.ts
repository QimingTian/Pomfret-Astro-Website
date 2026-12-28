import { h2, note, p, ul, type DocsPageDef } from '@/lib/documentation/content-types'

export const ARCHITECTURE_PAGES: DocsPageDef[] = [
  {
    slug: 'system-architecture',
    title: 'System Architecture',
    summary: 'Central platform, local agent, NINA, and storage.',
    kind: 'explanation',
    status: 'available',
    keywords: ['architecture', 'platform', 'agent'],
    blocks: [
      p(
        'PAN is intentionally split. Humans and policies live on a central hosted platform. Telescopes live at independent observatories. A local agent is the only component that bridges those worlds during automated nights. That split is a safety feature: the public internet never becomes a direct joystick for the mount.'
      ),
      h2('Central platform'),
      p(
        'The website serves members and administrators, exposes imaging APIs the agent calls, runs weather and altitude gates, maintains per-site queues, and stores membership and policy state. Hot imaging state is kept in a fast key-value layer so Remote and Progress stay responsive. Durable membership and policy data live in a relational database. Delivered products land in object storage under per-site prefixes.'
      ),
      h2('Observatory'),
      p(
        'NINA owns devices. The agent polls for permitted work, loads sequences, reports progress, and uploads products into that site’s delivery prefix. If the internet drops, the observatory does not become a remotely driven mount over an inbound tunnel—the poll model fails safe toward “no new automated deliveries,” while anything already running in NINA remains a local operator decision.'
      ),
      note(
        'Architecture questions always reduce to: who decides, who executes, and what happens when one side is offline.'
      ),
    ],
  },
  {
    slug: 'central-platform-architecture',
    title: 'Central Platform Architecture',
    summary: 'Member tools, imaging services, and site identity on every request.',
    kind: 'explanation',
    status: 'available',
    keywords: ['platform', 'api', 'site'],
    blocks: [
      p(
        'The central application is organized around member-facing tools and machine-facing imaging services. About, Weather, Plan, Remote, Account, and Documentation are the human surfaces. Queue operations, sequence delivery, weather prediction, visibility checks, and progress updates are the machine surfaces. Admin tools sit between them: they change policy that both humans and machines must obey.'
      ),
      p(
        'Every site-scoped request carries observatory identity. That identity selects weather pins, queue keys, schedule math, and delivery prefixes. Without it, the platform would silently mix Pomfret nights with Cygnus nights—an unacceptable class of bug. Guests without a chosen site therefore cannot open Weather, Plan, or Remote until they pick an observatory; Documentation stays available because it is not site-scoped.'
      ),
      ul([
        'Member UI for planning and operations',
        'Admin UI for stop, windows, access, and scheduling customization',
        'Imaging services for queue reconcile and sequence delivery',
        'Site context that travels with each request for the duration of that request',
      ]),
    ],
  },
  {
    slug: 'observatory-architecture',
    title: 'Observatory Architecture',
    summary: 'What must exist on site for the network to be useful.',
    kind: 'explanation',
    status: 'available',
    keywords: ['on-site', 'hardware', 'nina'],
    blocks: [
      p(
        'On site you need a trustworthy Windows imaging PC, NINA configured for local devices, the agent with private credentials, and network egress to the platform. The physical observatory—roof, power, cabling, climate—remains outside software’s full view. Operators are responsible for whether the roof is actually open and whether it is safe to leave automation running.'
      ),
      ul([
        'NINA as the device owner and sequencer',
        'Local agent as the only automated bridge to the platform',
        'Outbound HTTPS; no requirement for inbound mount control tunnels',
        'Local disk paths for working frames before upload',
      ]),
      p(
        'Site differences matter. Pomfret may expose richer weather and all-sky camera surfaces than Cygnus. Architecture should stay common; capabilities may differ without breaking the shared poll and delivery model.'
      ),
    ],
  },
  {
    slug: 'local-agent-architecture',
    title: 'Local Agent Architecture',
    summary: 'Narrow responsibilities: poll, load, report, upload.',
    kind: 'explanation',
    status: 'available',
    keywords: ['agent', 'poll', 'delivery'],
    blocks: [
      p(
        'The agent’s job is narrow and critical: speak the platform’s site-scoped protocol, translate cleared work into NINA, and report truthfully. It does not invent schedule policy. It does not override ESTOP. It does not decide weather. Those decisions already happened on the platform before a sequence payload is offered.'
      ),
      p(
        'Poll cadence adapts to day versus night so idle daylight does not hammer the API, while nights stay responsive to delivery windows. When there is nothing safe to run, “nothing to do” is a success—not a failure to retry aggressively.'
      ),
    ],
  },
  {
    slug: 'communication-protocol',
    title: 'Communication Protocol',
    summary: 'Outbound HTTPS JSON between agent and platform.',
    kind: 'reference',
    status: 'available',
    keywords: ['protocol', 'http', 'json'],
    blocks: [
      p(
        'Communication is outbound HTTPS JSON from the observatory to the platform. The agent identifies its site on every call. Delivery responses include a sequence payload only when operational gates pass. Progress endpoints accept status updates and optional media metadata as the run proceeds. Uploads target the site’s configured delivery prefix.'
      ),
      p(
        'This handbook explains intent and flow. Exact field names belong to the live contract between platform handlers and the agent client; freeze them in operator runbooks when needed, not in marketing-shaped prose that will drift.'
      ),
    ],
  },
  {
    slug: 'authentication-and-authorization',
    title: 'Authentication and Authorization',
    summary: 'Member sessions, roles, site policies, and machine credentials.',
    kind: 'explanation',
    status: 'available',
    keywords: ['auth', 'roles', 'credentials'],
    blocks: [
      p(
        'Humans authenticate to the website with member sessions. Authorization for imaging combines membership, admin role, guest policy, and cross-observatory rules for the selected site. Seeing a schedule and being allowed to enqueue work are different privileges—Remote may show situational awareness while still requiring login to create sessions.'
      ),
      p(
        'Machines authenticate separately. The agent uses credentials provisioned for poll, progress, and upload. Never paste a human password into an agent config, and never put agent tokens in public documentation or screenshots. Those are different trust domains on purpose.'
      ),
    ],
  },
  {
    slug: 'scheduling-engine',
    title: 'Scheduling Engine',
    summary: 'How reconcile and the planner turn pending work into placements.',
    kind: 'explanation',
    status: 'available',
    keywords: ['planner', 'reconcile', 'gates'],
    blocks: [
      p(
        'When a member submits a session, the request enters the site’s imaging queue. Reconcile loads that observatory’s automatic scheduling customization, then asks the planner to fit pending sessions into free intervals for the night. The planner evaluates weather coverage, altitude coverage, moon avoidance when enabled, closed windows, ESTOP, and reservations from in-progress work.'
      ),
      p(
        'Success produces placements visible on Tonight’s Schedule. Failure produces reasons members and admins can act on—raise the target later, wait for clearer weather, open a window, or clear a stop. Silent drops are treated as bugs, not as acceptable scheduler behavior.'
      ),
      ul([
        'Weather coverage percent versus site threshold',
        'Altitude coverage versus minimum altitude',
        'Moon avoidance when the site has moon gating enabled',
        'Closed windows and emergency stop as hard blocks',
      ]),
    ],
  },
  {
    slug: 'data-pipeline',
    title: 'Data Pipeline',
    summary: 'From NINA working directories to member-visible delivery.',
    kind: 'explanation',
    status: 'available',
    keywords: ['pipeline', 'delivery', 'gallery'],
    blocks: [
      p(
        'Science products move from NINA’s working directories through the agent upload into the site’s object-storage prefix, then into whatever gallery or member delivery views the platform exposes. Intermediate queue and progress state stay in the platform’s hot store so Remote and Progress can update without scanning object storage on every refresh.'
      ),
      p(
        'For deep-sky Output Type Raw, the agent zips new lights and uploads without grading. For Accepted Raw, the agent grades after the run, uploads only accepted lights (or a small status file when none pass or grading fails), and reports per-filter accepted counts so Project Mode progress and reconcile stay aligned. Live preview is unchanged and does not carry accept/reject metadata.'
      ),
      p(
        'Ownership of the frames remains governed by observatory and user agreements. The pipeline is a delivery path, not a claim of intellectual-property transfer to the network.'
      ),
    ],
  },
  {
    slug: 'failure-handling',
    title: 'Failure Handling',
    summary: 'What happens when weather, agent, or platform fails.',
    kind: 'explanation',
    status: 'available',
    keywords: ['failure', 'recovery', 'estop'],
    blocks: [
      p(
        'Each failure mode should be boring and predictable. Operators should know whether to wait, stop, or intervene locally.'
      ),
      ul([
        'Weather, altitude, or moon gates — leave work unplaced or undelivered with readable reasons',
        'Agent offline — no new deliveries; operators intervene locally if hardware needs attention',
        'ESTOP — immediate halt of automated delivery until an admin clears it',
        'Platform outage — polls fail; already-running NINA sequences continue only as local operators allow',
        'Closed windows — planned dark time; not an emergency, but not a night for automatic placement either',
      ]),
    ],
  },
  {
    slug: 'security-model',
    title: 'Security Model',
    summary: 'Secrets, trust domains, and screenshot hygiene.',
    kind: 'explanation',
    status: 'available',
    keywords: ['security', 'secrets'],
    blocks: [
      p(
        'Secrets never belong in public documentation or screenshots. Platform secrets stay in the hosted environment; agent secrets stay on the observatory host. Member sessions and machine credentials are different trust domains. Deployment protection and admin roles further limit who can change stop conditions and access policy.'
      ),
      p(
        'Screenshot captures for this handbook must redact emails, tokens, and internal hostnames. Prefer empty forms and role labels over live personal data. If a capture would expose something private, leave the numbered placeholder until a safe shot exists.'
      ),
    ],
  },
]
