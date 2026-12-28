import { h2, note, p, ul, type DocsPageDef } from '@/lib/documentation/content-types'

export const GOVERNANCE_PAGES: DocsPageDef[] = [
  {
    slug: 'network-membership',
    title: 'Network Membership',
    summary: 'What it means for an observatory to be affiliated with PAN.',
    kind: 'explanation',
    status: 'available',
    keywords: ['membership', 'governance', 'affiliation'],
    blocks: [
      p(
        'Affiliation with the Pomfret Astro Network means an observatory is operationally wired into the platform: it has a catalog identity, site-scoped queues and weather, an agent that can receive work, and membership policies that decide who may use that site. It does not automatically create a legal consortium, transfer ownership of equipment, or force the observatory to open telescope time to outsiders.'
      ),
      p(
        'In practice, membership is a technical and operational relationship. Formal agreements—memoranda, insurance, publication rights, fee schedules—live outside this product handbook. Software can enforce access modes and stop conditions; it cannot replace the conversations institutions need before sharing a dome.'
      ),
      note(
        'Anything described as a future governance process must be labeled planned, not presented as current network policy.'
      ),
    ],
  },
  {
    slug: 'observatory-responsibilities',
    title: 'Observatory Responsibilities',
    summary: 'What affiliated sites are expected to keep healthy.',
    kind: 'explanation',
    status: 'available',
    keywords: ['responsibilities', 'operators'],
    blocks: [
      p(
        'The platform can schedule and refuse work. It cannot tighten a bolt, clear ice from a roof, or notice that a USB cable fell out. Affiliated observatories therefore carry responsibilities that sit beside the software.'
      ),
      h2('Keep the on-site stack alive'),
      ul([
        'Maintain a trustworthy Windows imaging PC with NINA configured for local devices',
        'Keep the local agent running with current credentials and successful polls',
        'Protect network egress so the agent can reach the platform without exposing mounts inbound',
      ]),
      h2('Protect access and safety'),
      ul([
        'Decide who may engage ESTOP and who may open or close schedule windows',
        'Never paste agent secrets or admin passwords into public channels or screenshots',
        'Supervise first nights after platform or agent upgrades before leaving automation unattended',
      ]),
      h2('Keep site truth accurate'),
      ul([
        'Maintain correct coordinates and timezone as seasons and any site moves require',
        'Announce closed windows for maintenance so members do not treat silence as a platform outage',
        'Update weather and camera expectations when on-site instrumentation changes',
      ]),
    ],
  },
  {
    slug: 'network-policies',
    title: 'Network Policies',
    summary: 'Where technical policy ends and organizational policy begins.',
    kind: 'explanation',
    status: 'available',
    keywords: ['policy', 'technical', 'organizational'],
    blocks: [
      p(
        'PAN encodes technical policies in software: guest modes, cross-observatory access, automatic scheduling thresholds, emergency stop, and closed time windows. Those controls are real—they change who can submit and when work may run. They are not a substitute for organizational policy.'
      ),
      h2('Technical policies (in product)'),
      ul([
        'Who may use a site (members, guests, cross-observatory rules)',
        'When automation must stop (ESTOP) or must not place work (closed windows)',
        'How aggressively weather, altitude, and moon gates filter the night',
      ]),
      h2('Organizational policies (outside product)'),
      ul([
        'Codes of conduct and acceptable use between institutions',
        'Publication and data-sharing agreements',
        'Insurance, liability, and fee arrangements',
      ]),
      p(
        'UI copy should never imply that clicking a toggle creates a legal obligation. When in doubt, separate “what the software will do tonight” from “what our institutions agreed to do this year.”'
      ),
    ],
  },
  {
    slug: 'data-ownership',
    title: 'Data Ownership',
    summary: 'Facilities, frames, and metadata remain under observatory and user agreements.',
    kind: 'explanation',
    status: 'available',
    keywords: ['ownership', 'data', 'ip'],
    blocks: [
      p(
        'Facilities and instruments remain under observatory control. Imaging products that travel through PAN storage do so as a delivery convenience, not as a claim that the network owns the science. Intellectual property and reuse rights follow whatever agreements exist between that observatory and its users—or between collaborating institutions—not from the mere fact that files crossed the platform.'
      ),
      p(
        'Operational metadata (queue state, schedule placements, admin activity) exists so the platform can run nights safely. Treat it as operational record, not as a public dataset, unless a site explicitly chooses to publish something.'
      ),
      note(
        'This handbook does not assert a transfer of intellectual property to PAN simply because automation delivered a FITS file.'
      ),
    ],
  },
  {
    slug: 'collaboration-guidelines',
    title: 'Collaboration Guidelines',
    summary: 'Norms when more than one institution shares a night or a site.',
    kind: 'explanation',
    status: 'available',
    keywords: ['collaboration', 'cross-observatory', 'guests'],
    blocks: [
      p(
        'When a site enables guest or cross-observatory access, visiting members inherit that site’s weather gates, schedule rules, and stop conditions. Collaboration therefore starts with clarity: which site is selected, who can ESTOP, and when the dome is intentionally closed.'
      ),
      ul([
        'Announce closed windows and ESTOP drills ahead of shared campaigns',
        'Agree who watches Progress during long automated stretches',
        'Prefer readable rejection reasons over silent resubmits when a session will not place',
        'Do not interpret an empty schedule as a platform outage until weather, windows, and ESTOP are checked',
      ]),
      p(
        'Good collaboration looks boring: fewer surprises, fewer conflicting assumptions about who “owns” the night, and a shared habit of saying when automation is intentionally dark.'
      ),
    ],
  },
  {
    slug: 'community-and-support',
    title: 'Community and Support',
    summary: 'How to get help without escalating the wrong layer.',
    kind: 'how-to',
    status: 'available',
    keywords: ['support', 'contact', 'help'],
    blocks: [
      p(
        'Support paths should match the failure. Hardware emergencies go to people who can touch the dome. Account and policy questions go to site admins. Platform defects go to the PAN team. Mixing those paths wastes the night.'
      ),
      h2('Start here'),
      ul([
        'Team / Contact inside the dashboard for general inquiries',
        'contact@pomfretastro.org for email that needs a durable record',
        'On-site operator first for roof, power, mount, or cable emergencies—then platform admins if automation must stay stopped',
      ]),
      p(
        'When you write for help, include the observatory name, approximate local time, what you expected, and what the UI showed (status, weather, ESTOP, closed windows). That short context usually saves a round trip.'
      ),
    ],
  },
]
