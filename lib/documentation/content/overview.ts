import { h2, note, p, shot, ul, type DocsPageDef } from '@/lib/documentation/content-types'

export const OVERVIEW_PAGES: DocsPageDef[] = [
  {
    slug: 'introduction',
    title: 'Introduction',
    summary: 'What the Pomfret Astro Network is and who this documentation is for.',
    kind: 'explanation',
    status: 'available',
    keywords: ['pan', 'introduction', 'network'],
    blocks: [
      p(
        'Pomfret Astro began with a practical problem at Pomfret School’s Olmsted Observatory: valuable telescope time was wasted whenever a trained operator could not be physically present. The software that grew from that problem is now a full remote-operations platform—planning, weather-aware scheduling, queueing, telescope control through NINA, live progress, and data delivery in one place.'
      ),
      p(
        'The Pomfret Astro Network (PAN) takes the same idea across independently owned observatories. A shared central platform handles accounts, policies, scheduling logic, and delivery APIs. Each affiliated observatory keeps ownership of its buildings and instruments. On site, a Windows computer runs NINA and a local agent that talks to the platform: the cloud decides what is allowed to run; the observatory executes it.'
      ),
      p(
        'This documentation is the product handbook for that system as it works in production today. It is written for people who will use PAN, administer a site, integrate a new observatory, or operate nights—not as a code walkthrough. Where a feature is incomplete, site-specific, or intentionally disabled, we say so instead of describing an idealized future.'
      ),
      h2('What you will learn'),
      ul([
        'How the network is organized: central platform versus observatory-side control',
        'How members choose a site and use Weather, Plan, and Remote',
        'How automatic scheduling decides when a session may run (weather, altitude, moon, free time)',
        'How administrators stop imaging, close time windows, and tune scheduling thresholds',
        'How a new observatory is brought online in practice',
        'How the major moving parts fit together during a night of observing',
      ]),
      h2('Who this is for'),
      ul([
        'Network users who want to request imaging and understand what happens after submit',
        'Observatory administrators who manage access, stop conditions, and scheduling policy',
        'Observatory operators who keep the on-site computer, NINA, and agent healthy',
        'Engineers integrating another independent observatory into the network',
      ]),
      note(
        'PAN documentation describes implemented behavior. Planned ideas are labeled as planned. Site differences (for example Pomfret versus Cygnus weather surfaces) are called out when they matter.'
      ),
      shot(
        '001',
        'Dashboard header with Tools menu open',
        'Signed-in dashboard. Open Tools. Show Weather, Plan, Remote, and Documentation. Include the Pomfret Astro brand and site switcher in frame.'
      ),
    ],
  },
  {
    slug: 'what-is-pan',
    title: 'What Is PAN?',
    summary: 'Product definition and the relationship between the central platform and observatories.',
    kind: 'explanation',
    status: 'available',
    keywords: ['definition', 'platform', 'observatory'],
    blocks: [
      p(
        'PAN is infrastructure for autonomous and remote observing across independent sites. It is not a single shared telescope, and joining does not transfer ownership of equipment. Each observatory remains responsible for hardware, local safety, and who may use that site.'
      ),
      h2('The central platform'),
      p(
        'Members interact with a web application: account and membership, site selection, Weather, Plan (sky atlas and framing helpers), Remote (session creation and tonight’s schedule), progress monitoring, gallery/data views, and—for administrators—an account admin grid. Behind that UI, server-side services maintain the imaging queue, run reconcile/placement for the night, apply weather and altitude gates, and hand sequence instructions to the local agent when it is safe to do so.'
      ),
      h2('The observatory side'),
      p(
        'On site, the local agent periodically asks the platform whether there is work for that observatory. When a session is cleared to run, the platform returns a NINA sequence tailored to the target, filters, and timing. The agent loads that sequence into NINA, reports progress back, and uploads finished products to the site’s delivery storage. Instruments stay under NINA and the operator’s control; the platform never drives mounts or cameras directly over the public internet.'
      ),
      h2('Independence by design'),
      p(
        'A site can use PAN privately—automation for its own members—without opening telescope time to the wider network. Cross-observatory and guest access exist as configurable policies, not as a forced sharing model. Catalog membership means “this observatory is wired into the platform,” not “the network owns the dome.”'
      ),
    ],
  },
  {
    slug: 'why-pan',
    title: 'Why PAN?',
    summary: 'The problem PAN addresses for networked astronomy operations.',
    kind: 'explanation',
    status: 'available',
    keywords: ['motivation', 'multi-site'],
    blocks: [
      p(
        'Building a complete remote-observing stack for one school or club is already hard: accounts, weather logic, queuing, sequencer integration, and delivery. Duplicating that stack at every independent site multiplies cost and inconsistency. PAN exists so those sites can share one battle-tested operations layer while keeping local ownership.'
      ),
      p(
        'Multi-site support is first-class. Observatories live in different timezones and climates. Tonight’s schedule strip, weather forecasts, altitude calculations, and storm-alert sources follow the selected site’s geography. Today the live catalog includes Pomfret School (Eastern Time, US storm alerts) and Cygnus Gymnasium (Central European Time, European alert feed), each with its own schedule-strip hours and storage prefix so one platform can serve both without mixing their queues.'
      ),
      h2('What that means for users'),
      ul([
        'Pick an observatory before using Weather, Plan, or Remote—those tools are site-scoped',
        'Clocks, dusk/dawn logic, and weather gates follow that site',
        'Documentation is network-wide and does not require choosing a site first',
      ]),
    ],
  },
  {
    slug: 'core-principles',
    title: 'Core Principles',
    summary: 'Operating principles that shape how PAN is built and documented.',
    kind: 'explanation',
    status: 'available',
    keywords: ['principles', 'accuracy'],
    blocks: [
      p(
        'These principles guide both product decisions and how we write this handbook. When a feature request conflicts with them, the handbook and the product should both refuse the prettier lie.'
      ),
      ul([
        'Truth over aspiration — document what ships; mark gaps honestly',
        'Observatory independence — automation is shared; ownership and local control are not surrendered',
        'Site honesty — do not pretend every site has identical weather or camera surfaces',
        'Safety before throughput — ESTOP, weather vetoes, and altitude rules can block work even when the queue is full',
        'Operator clarity — a member should understand why a session was delayed or rejected',
        'Closed-source clarity — explain process and logic in prose; do not make readers chase internal filenames',
      ]),
      p(
        'In practice that means: Pomfret-only camera surfaces stay labeled as Pomfret-only; planned ideas stay labeled planned; and a rejected session always has a reason someone can act on.'
      ),
      note(
        'Preferred vocabulary in official docs: Network, Observatory, Observatory Administrator, Observatory Operator, Network User, Session, Queue, Local Agent, Central Platform.'
      ),
    ],
  },
  {
    slug: 'network-overview',
    title: 'Network Overview',
    summary: 'Catalog sites, feature matrix, and how multi-site selection works.',
    kind: 'explanation',
    status: 'available',
    keywords: ['sites', 'pomfret', 'cygnus', 'feature matrix'],
    blocks: [
      p(
        'Every affiliated observatory is an entry in the live site catalog: display name, timezone, weather and observer coordinates, elevation, the local hours used for Tonight’s Schedule, storm-alert routing, and the storage prefix for delivered data. When you select a site in the header switcher, subsequent Weather, Plan, and Remote requests run in that observatory’s context.'
      ),
      h2('Sites in the live catalog'),
      ul([
        'Pomfret School — America/New_York; schedule strip oriented around late afternoon into next morning; US NWS-oriented storm alerts; primary all-sky / GOES-oriented weather surfaces in the product UI',
        'Cygnus Gymnasium — Europe/Amsterdam; wider winter-friendly schedule strip hours; European MeteoAlarm-oriented storm configuration; shared forecast and scheduling stack with Cygnus geography',
      ]),
      h2('What is shared versus what differs'),
      p(
        'Shared: member accounts, Remote session creation patterns, automatic planner rules (altitude, weather coverage, moon avoidance), queue reconcile, agent delivery model. Different: coordinates and clocks, queue and delivery isolation between sites, delivery folder prefixes, and some Pomfret-only weather and camera surfaces.'
      ),
      h2('Tools and site selection'),
      ul([
        'Weather, Plan, Remote — require an observatory selection',
        'Documentation — available without selecting a site',
        'Admin tools — scoped to the administrator’s operating site (system admins may switch)',
      ]),
      note(
        'Supported session families on Remote are deep-sky (including project/mosaic), variable star, and exoplanet.'
      ),
      shot(
        '002',
        'Observatory site switcher',
        'Dashboard header. Open the site switcher and show Pomfret School and Cygnus Gymnasium options. Do not include private admin-only panels.'
      ),
    ],
  },
  {
    slug: 'key-terminology',
    title: 'Key Terminology',
    summary: 'Shared vocabulary for network, roles, sessions, and the local agent.',
    kind: 'reference',
    status: 'available',
    keywords: ['glossary', 'terminology', 'roles'],
    blocks: [
      p(
        'Using consistent words avoids mixing “user,” “member,” “guest,” and “admin” in ways that hide real permission differences. Prefer these terms in UI copy, training, and incident notes.'
      ),
      ul([
        'Network — the Pomfret Astro Network as a multi-observatory system',
        'Central Platform — the hosted website and APIs members and agents talk to',
        'Observatory — an affiliated site in the catalog (Pomfret, Cygnus, …)',
        'Observatory Administrator — admin for a specific site’s policies and stop controls',
        'Observatory Operator — person responsible for the on-site PC, NINA, and agent',
        'Network User — authenticated person using Weather, Plan, Remote',
        'Guest — someone imaging under a site’s guest policy rather than full membership',
        'Session — one imaging request (for example a DSO or variable-star run)',
        'Queue — the site’s ordered set of imaging requests waiting for or holding placement',
        'Placement — a scheduled interval assigned to a session on a site night',
        'Local Agent — on-site process that polls for work and drives NINA',
        'ESTOP — administrator emergency stop for that observatory’s automated imaging',
        'Closed window — administrator-defined interval when scheduling must not place work',
        'Scheduling customization — per-site moon / altitude / weather-coverage thresholds',
      ]),
    ],
  },
]
