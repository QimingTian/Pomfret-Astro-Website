import { h2, note, ol, p, shot, ul, type DocsPageDef } from '@/lib/documentation/content-types'

export const INTEGRATION_PAGES: DocsPageDef[] = [
  {
    slug: 'integration-overview',
    title: 'Integration Overview',
    summary: 'Honest onboarding path: catalog entry, agent, secrets, validation.',
    kind: 'how-to',
    status: 'available',
    keywords: ['integration', 'agent', 'onboarding'],
    blocks: [
      p(
        'Bringing an independent observatory into PAN is a guided engineering project, not a self-serve signup form. The goal is a site that appears in the switcher, scopes weather and scheduling to the correct sky, isolates its queue from other observatories, and can receive NINA sequences through a trusted on-site agent—without transferring ownership of the dome to the network.'
      ),
      p(
        'Integration succeeds when three identities agree: the catalog entry members select in the header, the agent credentials that poll for that site, and the delivery prefix that receives finished products. If any of those drift, nights fail in confusing ways that look like “scheduler bugs” but are really wiring mistakes.'
      ),
      ol([
        'Discovery — agree on geography, timezone, equipment, and who operates the Windows PC',
        'Identity — register the observatory in the live catalog with coordinates and schedule-strip hours',
        'Isolation — ensure queue and delivery storage cannot collide with another site',
        'Agent — install and configure the local agent to poll as that site',
        'Validation — prove UI clocks, weather, poll/deliver, and a supervised test session',
        'Activation — enable real memberships and hand operations to site admins',
      ]),
      note(
        'PAN does not claim universal hardware compatibility. The supported path is NINA-centered automation with a Windows agent.'
      ),
    ],
  },
  {
    slug: 'eligibility-and-requirements',
    title: 'Eligibility and Requirements',
    summary: 'What an observatory needs before integration.',
    kind: 'how-to',
    status: 'available',
    keywords: ['requirements', 'hardware', 'people'],
    blocks: [
      p(
        'Eligibility is as much about people and process as about mounts. An observatory that cannot keep a Windows PC online, or that has no one authorized to engage ESTOP, is not ready—even if the telescope is excellent.'
      ),
      h2('People and process'),
      ul([
        'An observatory operator who can maintain the on-site computer and physical safety',
        'A site administrator for membership and stop/policy decisions',
        'A PAN engineer to register identity and validate first nights',
        'A clear communication path for closed windows and emergencies',
      ]),
      h2('Technical baseline'),
      ul([
        'Reliable internet from the observatory PC (outbound HTTPS to the platform)',
        'Windows machine capable of running NINA and the agent',
        'Known latitude, longitude, elevation, and IANA timezone',
        'Secure place to store agent credentials (never in public docs or chat)',
        'NINA already able to talk to the local camera, mount, and related devices',
      ]),
      h2('Optional capabilities'),
      ul([
        'All-sky camera integrations where the product surfaces them',
        'Satellite or radar overlays where enabled for that site',
        'Additional NINA plugins such as mount telemetry when already in use',
      ]),
    ],
  },
  {
    slug: 'observatory-registration',
    title: 'Observatory Registration',
    summary: 'How a site enters the PAN catalog and why isolation matters.',
    kind: 'how-to',
    status: 'available',
    keywords: ['registration', 'catalog', 'identity'],
    blocks: [
      p(
        'Registration means the observatory becomes a first-class site identity in the platform: stable id, display name, timezone, weather pin, observer coordinates, schedule-strip bounds, storm-alert routing, and delivery prefix. Until that identity exists, the switcher cannot offer the site and agents cannot poll safely.'
      ),
      p(
        'Pomfret keeps the historical default data layout. Additional sites use isolated namespaces so a misconfigured agent cannot write Cygnus work into Pomfret’s queue (or the reverse). After registration, UI clocks and astronomy helpers must use the site timezone—never a hard-coded Eastern label on a European observatory.'
      ),
      h2('What “registered” looks like to members'),
      ul([
        'The site appears in the observatory switcher with the correct display name',
        'Weather and Remote label nights in that site’s local time',
        'Submitting a test session only affects that site’s schedule',
      ]),
      p(
        'Registration is performed with the platform team. There is no self-serve “add my observatory” wizard in production today—treat claims of one as planned, not shipped.'
      ),
    ],
  },
  {
    slug: 'hardware-compatibility',
    title: 'Hardware Compatibility',
    summary: 'Supported and tested hardware boundaries.',
    kind: 'reference',
    status: 'available',
    keywords: ['hardware', 'nina', 'compatibility'],
    blocks: [
      p(
        'PAN’s automation path assumes NINA can already talk to your camera, mount, filter wheel, and focuser. The platform delivers sequences and receives progress; it does not replace vendor drivers. Compatibility is therefore “what NINA can run at that observatory,” plus the agent’s ability to load sequences and upload products.'
      ),
      p(
        'That boundary is deliberate. Supporting every dome controller and every proprietary mount API from the central website would turn PAN into a hardware abstraction layer it is not. Instead, the network standardizes the decision and delivery path, and leaves device ownership on site where operators can see cables and hear gearboxes.'
      ),
      ul([
        'Supported pattern — NINA + Windows agent + platform poll/deliver',
        'Site-specific extras — plugins and cameras already proven at that site',
        'Unsupported claim — promising every dome or mount API without a tested path',
      ]),
    ],
  },
  {
    slug: 'local-agent-installation',
    title: 'Local Agent Installation',
    summary: 'Install and run the Windows agent beside NINA.',
    kind: 'how-to',
    status: 'available',
    keywords: ['agent', 'windows', 'install'],
    blocks: [
      p(
        'The local agent is the observatory’s bridge to the central platform. Installed on the Windows imaging PC, it polls for work on a day/night aware schedule, receives sequence payloads when gates pass, hands them to NINA, reports progress, and uploads finished archives. It should run as a supervised service or console that operators know how to restart.'
      ),
      ol([
        'Install the agent package beside NINA on the observatory PC, including the bundled pan_frame_eval folder shipped with the agent',
        'Configure API base URL, site identity, and secrets in a private local environment—never commit them',
        'On first start the agent checks Accepted Raw dependencies and runs pip for astropy, photutils, scipy, and numpy when they are missing',
        'Confirm the agent polls as the same site members select in the header',
        'Run a supervised smoke poll and, if you use Accepted Raw, a supervised test grading night before unattended operation',
        'Document who restarts the agent after Windows updates or power loss',
      ]),
      p(
        'A healthy install is boring: polls succeed, empty nights return “nothing to do,” and a supervised test delivery loads into NINA without manual file copying. Accepted Raw additionally needs outbound HTTPS for pip on the first bootstrap and a successful grading log after a test DSO session. If the agent is “running” but identity is wrong, you will get the worst failure mode—quiet empty polls while the wrong site’s schedule looks busy.'
      ),
      shot(
        '008',
        'Agent host — NINA + agent running (optional ops shot)',
        'Windows desktop showing NINA open and the agent console or service status. Redact secrets, tokens, and internal IPs. If unavailable, leave placeholder.'
      ),
    ],
  },
  {
    slug: 'configuration',
    title: 'Configuration',
    summary: 'Site env, agent config, and platform endpoints—categories only, no secrets.',
    kind: 'reference',
    status: 'available',
    keywords: ['config', 'env', 'secrets'],
    blocks: [
      p(
        'Configuration splits cleanly across trust domains. The hosted platform holds member auth, policy storage, and hot imaging state. The observatory PC holds agent credentials and local NINA paths. Site identity is the shared key that must match on both sides.'
      ),
      ul([
        'Site identity — which observatory UI and agent claim to be',
        'Member auth — how humans sign in and verify',
        'Data plane — hot queue state and durable membership/policy storage',
        'Delivery storage — per-site upload prefix for finished products',
        'Agent credentials — machine auth for poll, progress, and upload',
      ]),
      p(
        'Public documentation lists categories only—never live tokens, connection strings, or private hostnames. Training screenshots must show empty fields or redaction. If you need to rotate a secret, rotate it on the host and in the hosted secret store together, then confirm a poll still succeeds before the next clear night.'
      ),
    ],
  },
  {
    slug: 'network-connection',
    title: 'Network Connection',
    summary: 'How the agent polls and delivers against the central platform.',
    kind: 'explanation',
    status: 'available',
    keywords: ['poll', 'delivery', 'api', 'outbound'],
    blocks: [
      p(
        'The agent initiates outbound HTTPS to the platform. It asks whether work is available for its site. If a session is due and weather, altitude, moon, and stop rules still allow delivery, the platform returns a sequence. The agent never needs inbound ports opened to the public internet for that poll loop—an important safety and IT property for school and institutional networks.'
      ),
      p(
        'Progress and completion travel the same trust boundary: the observatory pushes status and products; the platform updates Remote Progress and storage. If poll identity is wrong, the agent may see an empty queue while members watch a different site’s schedule fill up. If the network drops mid-run, NINA continues only as local operators allow; the platform simply stops receiving updates until connectivity returns.'
      ),
      h2('What “connected” means'),
      ul([
        'Recent successful polls with the expected site identity',
        'Delivery only when gates pass—not a permanent open socket to the mount',
        'Uploads landing in the correct per-site prefix',
      ]),
    ],
  },
  {
    slug: 'validation-and-testing',
    title: 'Validation and Testing',
    summary: 'Checks before an observatory goes live.',
    kind: 'how-to',
    status: 'available',
    keywords: ['validation', 'smoke test'],
    blocks: [
      p(
        'Validation is a supervised dress rehearsal. Skip it and the first “real” night becomes the rehearsal—with science on the line. Work through the checklist with a PAN engineer and the on-site operator present.'
      ),
      ol([
        'Site appears in the switcher with the correct display name',
        'Weather and schedule labels use the site timezone',
        'A test session enters the correct site queue (no cross-site leakage)',
        'Agent poll returns coherent empty-or-work responses for that site',
        'A supervised delivery into NINA succeeds on a clear test target',
        'ESTOP and a sample closed window behave as operators expect',
        'Progress updates appear for the same site the agent serves',
      ]),
      p(
        'Record what you tested and when. Future upgrades are easier when you can repeat the same smoke path instead of inventing a new one under pressure.'
      ),
    ],
  },
  {
    slug: 'going-live',
    title: 'Going Live',
    summary: 'Activation steps once validation passes.',
    kind: 'how-to',
    status: 'available',
    keywords: ['activation', 'go-live'],
    blocks: [
      p(
        'Going live is a handoff, not a flip of an invisible switch. Coordinates and timezone freeze after validation. Real member and admin accounts replace test identities. The first nights stay supervised even if the sky is perfect.'
      ),
      ol([
        'Freeze coordinates and timezone after validation',
        'Enable real member and admin accounts; remove temporary test grants you no longer need',
        'Run the first nights with an operator watching agent and NINA',
        'Publish site-specific operator notes (who may ESTOP, how to close windows, who to call)',
        'Confirm scheduling customization defaults match what the site wants—or change them deliberately',
      ]),
      p(
        'After go-live, treat unexpected empty schedules as a checklist (weather, windows, ESTOP, agent), not as proof the integration “broke.” Most early incidents are policy or identity mismatches, not mysterious scheduler failures.'
      ),
    ],
  },
  {
    slug: 'troubleshooting-integration',
    title: 'Troubleshooting Integration',
    summary: 'Common integration failures and how to recover.',
    kind: 'how-to',
    status: 'available',
    keywords: ['troubleshoot', 'agent'],
    blocks: [
      p(
        'Integration failures usually cluster around identity, time, auth, or gates. Work the symptom backward to the layer that owns it before reinstalling everything.'
      ),
      h2('Wrong or empty work'),
      ul([
        'Wrong site identity — work appears on the wrong schedule or poll stays empty while another site looks busy',
        'Timezone mistakes — dusk/dawn and strip labels look shifted by hours',
        'Cross-site leakage suspicion — stop and verify queue isolation before running science',
      ]),
      h2('Auth and connectivity'),
      ul([
        'Auth failures — agent cannot poll or push progress; rotate credentials only with a known-good procedure',
        'Outbound network blocks — institutional firewalls can allow browsing but block the agent’s API calls',
      ]),
      h2('Gates and stop state'),
      ul([
        'Gate failures — sequences never deliver despite clear-looking skies in a different region’s forecast; check the site’s own Weather tool',
        'ESTOP left engaged — nothing runs until an admin clears it',
        'Closed window still active — planned dark time mistaken for an outage',
      ]),
    ],
  },
]
