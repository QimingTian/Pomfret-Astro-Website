import { h2, note, ol, p, ul, type DocsPageDef } from '@/lib/documentation/content-types'

export const RELIABILITY_PAGES: DocsPageDef[] = [
  {
    slug: 'deployment-architecture',
    title: 'Deployment Architecture',
    summary: 'How production PAN is split across hosting, data services, and observatory hosts.',
    kind: 'explanation',
    status: 'available',
    keywords: ['deploy', 'ops', 'production'],
    blocks: [
      p(
        'Production PAN is not a single machine. It runs as three cooperating zones, and each zone fails in a different way. Understanding that split is the difference between “the website looks down” and “the telescope is unsafe to leave unattended.”'
      ),
      h2('Zone 1 — Central application'),
      p(
        'The public website and imaging APIs live on managed application hosting. This is where members log in, admins change policy, Weather and Remote render, and the scheduler decides whether a session may be placed. When this zone is unhealthy, people cannot submit or administer—but an observatory that already has a sequence running in NINA is not automatically stopped by a web outage. Operators still decide what to do with hardware on the ground.'
      ),
      h2('Zone 2 — Data plane'),
      p(
        'Two kinds of data matter. Hot imaging state (queues, placements, live status) sits in a fast key-value store so Remote and Progress can refresh without heavy joins. Durable membership, guest grants, and site policies sit in a relational database. Object storage holds delivered frames and products under per-site prefixes. Losing the hot store stalls automation visibility; losing durable policy data is a platform recovery problem; losing object storage affects delivery more than tonight’s schedule math.'
      ),
      h2('Zone 3 — Observatory hosts'),
      p(
        'Each affiliated site runs a Windows imaging PC with NINA and the local agent. That machine has egress to the platform; it does not expose the mount as a public remote desktop. If the agent stops polling, new automated work cannot be delivered. Physical safety (roof, power, cables) remains a human responsibility regardless of what the cloud believes.'
      ),
      note(
        'A healthy night needs all three zones coherent: policy and gates on the platform, reachable data stores, and a living agent beside NINA.'
      ),
    ],
  },
  {
    slug: 'monitoring-and-logging',
    title: 'Monitoring and Logging',
    summary: 'Where operators look when something feels wrong.',
    kind: 'how-to',
    status: 'available',
    keywords: ['monitoring', 'logs', 'observability'],
    blocks: [
      p(
        'PAN does not pretend to be a full SRE console. Operators piece together truth from product surfaces and host-side logs. Start with the symptom (“schedule empty,” “status stuck Busy,” “progress frozen”), then check the layer that owns that symptom.'
      ),
      h2('In the product'),
      ul([
        'Remote status headline — whether the observatory thinks it is free, busy, or stopped',
        'Tonight’s Schedule — whether reconcile placed anything for the selected night',
        'Weather tool — whether environmental gates would permit imaging now',
        'Session Progress — live sequence state once a run is underway',
        'Admin activity log — who changed ESTOP, windows, access, or scheduling customization',
      ]),
      h2('Outside the product'),
      ul([
        'Hosting provider logs and deploy history for platform incidents',
        'Agent console or service output on the observatory PC',
        'NINA’s own equipment and sequence logs for device failures',
      ]),
      p(
        'When writing an incident note, record site, approximate local time, what the UI showed, and whether ESTOP or a closed window was intentional. That context matters more than a raw stack trace for the next operator on shift.'
      ),
    ],
  },
  {
    slug: 'health-checks',
    title: 'Health Checks',
    summary: 'Pre-night and post-deploy smoke checks that catch the usual failures.',
    kind: 'reference',
    status: 'available',
    keywords: ['health', 'smoke', 'readiness'],
    blocks: [
      p(
        'Health checks here are operational habits, not a single green dashboard light. Run them before a critical campaign and after any platform or agent change that could affect scheduling or delivery.'
      ),
      h2('Before a critical night'),
      ol([
        'Confirm the correct observatory is selected in the header—wrong site means wrong weather, queue, and schedule',
        'Open Weather and confirm forecasts and gates load for that site',
        'Open Remote and confirm the status headline is coherent (not stuck in a stale busy state without a real session)',
        'Confirm ESTOP is clear unless you intentionally stopped the site',
        'Confirm the on-site agent is running and has recently polled successfully',
        'Spot-check Tonight’s Schedule after a test submit or known pending work',
      ]),
      h2('After a platform deploy'),
      ol([
        'Load Documentation and a site-scoped tool to confirm the app boots',
        'Verify Remote still rejects unauthorized or weather-blocked submits with readable reasons',
        'If scheduling customization defaults changed, confirm existing sites still behave as operators expect',
      ]),
      note('If any check fails, fix or escalate before leaving the dome unattended under automation.'),
    ],
  },
  {
    slug: 'backup-and-recovery',
    title: 'Backup and Recovery',
    summary: 'What durability you get from managed services—and what you must rehearse yourselves.',
    kind: 'how-to',
    status: 'available',
    keywords: ['backup', 'recovery', 'durability'],
    blocks: [
      p(
        'Relational data, object storage, and the hot imaging store each follow the durability model of their managed providers. PAN does not currently expose a one-click “restore the whole network” button inside the admin UI. Recovery is therefore a combination of provider restore procedures and operator playbooks you have actually practiced.'
      ),
      h2('What to document for your site'),
      ul([
        'Who can request a database or object-storage restore from the hosting vendors',
        'How to rebuild or reinstall the agent on a replacement Windows PC',
        'Where NINA profiles and local calibration libraries live on disk',
        'How members retrieve recently delivered products if gallery views are temporarily offline',
      ]),
      p(
        'Do not invent disaster-recovery steps in this handbook that nobody has run. Prefer short, honest procedures: who to call, which console to open, and what “restored” looks like for members (login works, queues repopulate, uploads resume).'
      ),
    ],
  },
  {
    slug: 'incident-response',
    title: 'Incident Response',
    summary: 'ESTOP, hardware reality, and planned downtime versus emergencies.',
    kind: 'how-to',
    status: 'available',
    keywords: ['incident', 'estop', 'emergency'],
    blocks: [
      p(
        'Incidents divide into “stop automation now,” “something is wrong on site,” and “the platform is degraded.” Treat them differently so ESTOP does not become a permanent substitute for a closed window, and so a cloud blip does not force unnecessary hardware panic.'
      ),
      h2('Stop automation immediately'),
      ol([
        'Engage Emergency STOP from the admin tools for that observatory',
        'Confirm Remote and schedule surfaces reflect the stop',
        'If a sequence is already running in NINA, coordinate with the on-site operator—ESTOP blocks new automated delivery; physical abort is still a local decision',
      ]),
      h2('Hardware or weather emergency'),
      ul([
        'Roof, power, cable, or mount issues belong to the on-site operator first',
        'Use ESTOP to keep the platform from handing out more work while the site is unsafe',
        'Clear ESTOP only after hardware and weather are explicitly judged safe',
      ]),
      h2('Planned downtime'),
      p(
        'For maintenance nights, prefer closed schedule windows (or an announced outage) over leaving ESTOP engaged for days. Closed windows communicate intent to members; ESTOP communicates emergency. Mixing the two trains people to ignore both.'
      ),
    ],
  },
  {
    slug: 'version-compatibility',
    title: 'Version Compatibility',
    summary: 'Keeping the website and observatory agents aligned when contracts change.',
    kind: 'reference',
    status: 'available',
    keywords: ['version', 'compatibility', 'agent'],
    blocks: [
      p(
        'The central platform and the local agent speak a shared operational contract: how a site identifies itself, what a “nothing to do” poll looks like, how a sequence payload is shaped, and how progress is acknowledged. Most releases keep that contract stable. When it changes, both sides must move together—or nights fail in confusing ways (empty deliveries, rejected progress, or sequences that NINA cannot load).'
      ),
      ul([
        'Platform-only UI changes usually need no agent update',
        'Sequence template or delivery-field changes usually need an agent update before the next automated night',
        'Publish a short operator note when an observatory-side upgrade is required—do not rely on members discovering it from a failed poll',
      ]),
      p(
        'Compatibility is judged by behavior on a clear night, not by matching version numbers alone. After an agent upgrade, run a controlled smoke session before leaving a campaign unattended.'
      ),
    ],
  },
  {
    slug: 'upgrade-and-migration',
    title: 'Upgrade and Migration',
    summary: 'How platform deploys and site policy changes stay safe for existing observatories.',
    kind: 'how-to',
    status: 'available',
    keywords: ['upgrade', 'migration', 'defaults'],
    blocks: [
      p(
        'Platform upgrades are ordinary production deploys of the central application. Agent upgrades are manual per observatory: install the new agent build, confirm credentials still work, and verify a poll succeeds. Migrations of policy shape (for example new automatic scheduling fields) must ship with defaults that preserve historical behavior so a site that never opened the admin panel does not suddenly change moon or weather thresholds overnight.'
      ),
      h2('Safe change pattern'),
      ol([
        'Ship additive policy fields with documented defaults',
        'Deploy the platform',
        'Verify existing sites still schedule as before',
        'Roll agent updates only when the release notes say they are required',
        'Announce operator-facing changes in plain language (what changed, who must act, when)',
      ]),
      note(
        'A git tag or commit is not the same as a product release announcement. Versioned notes for operators should call out agent work explicitly when contracts move.'
      ),
    ],
  },
]
