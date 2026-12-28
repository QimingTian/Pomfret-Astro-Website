import { h2, note, ol, p, ul, type DocsPageDef } from '@/lib/documentation/content-types'

export const DEVELOPER_PAGES: DocsPageDef[] = [
  {
    slug: 'developer-overview',
    title: 'Developer Overview',
    summary: 'How to approach PAN development without treating the handbook as a code tour.',
    kind: 'tutorial',
    status: 'available',
    keywords: ['developer', 'contribute'],
    blocks: [
      p(
        'PAN development splits across two worlds. The hosted web application owns what members and admins see, how site identity travels with every request, and how scheduling decisions are computed. The on-site agent owns how those decisions become NINA actions and uploaded products. Changing one without understanding the other is how silent night failures appear.'
      ),
      p(
        'This handbook is written as a product and operations guide. Even for engineers, start from the observation lifecycle and site-scoping rules, then change one surface at a time—UI, gate logic, or agent—with tests that lock the behavior you meant to preserve. The project may be distributed privately; never assume readers can open a public repository to decode shorthand. Describe processes and contracts in prose.'
      ),
      h2('A practical starting path'),
      ol([
        'Read Overview and Architecture until the central-platform versus observatory split is obvious',
        'Exercise Weather → Plan → Remote on a selected site in a local or staging environment',
        'Trace what happens on submit: validation, queue entry, reconcile, delivery gates',
        'Only then change a single layer, with a focused test for the gate or UI you touched',
      ]),
    ],
  },
  {
    slug: 'repository-structure',
    title: 'Repository Structure',
    summary: 'Logical map of major packages—without relying on public source browsing.',
    kind: 'reference',
    status: 'available',
    keywords: ['repo', 'structure', 'packages'],
    blocks: [
      p(
        'Whether the tree lives in a private workspace or a locked-down host, the same logical packages matter:'
      ),
      ul([
        'Web application — member tools, admin surfaces, imaging APIs, shared domain logic for weather and planning',
        'Observatory agent — poll, sequence load, progress, upload beside NINA on Windows',
        'Product definition notes — capability and maturity statements that should stay honest',
        'Documentation assets — handbook content and numbered screenshots kept free of secrets',
      ]),
      p(
        'Keep agent secrets out of web environment samples. Keep screenshots free of emails, tokens, and internal hostnames. When you add a handbook page, write for operators first; engineers can read the same truth without a filename scavenger hunt.'
      ),
    ],
  },
  {
    slug: 'development-environment',
    title: 'Development Environment',
    summary: 'Local web development, tests, and where agent work must happen.',
    kind: 'tutorial',
    status: 'available',
    keywords: ['local', 'npm', 'env'],
    blocks: [
      p(
        'Web development can happen on any machine that builds the application. Agent development needs Windows near a NINA install (or a carefully staged substitute) because the agent’s job is to talk to real sequencer surfaces.'
      ),
      ol([
        'Install the Node toolchain expected by the web app',
        'Install dependencies for the website package',
        'Configure a private local environment file—never commit real secrets',
        'Run the unit tests for the area you touch (gates, planner, catalog, docs integrity)',
        'Run the local development server and select an observatory before exercising Weather, Plan, or Remote',
      ]),
      note(
        'If you are only changing documentation prose or screenshots, you still benefit from a running local app so captures match production chrome.'
      ),
    ],
  },
  {
    slug: 'api-reference',
    title: 'API Reference',
    summary: 'What imaging and policy APIs are for—purpose and flow, not a rotting field dump.',
    kind: 'reference',
    status: 'available',
    keywords: ['api', 'routes', 'http'],
    blocks: [
      p(
        'Machine and UI clients call HTTPS JSON endpoints for queue operations, sequence delivery, weather prediction, visibility checks, session progress, and admin policy updates such as scheduling customization. Site-scoped calls must carry observatory identity so weather pins, queues, and schedule math cannot silently fall back to the wrong dome.'
      ),
      h2('How to document an endpoint for operators'),
      ul([
        'State who calls it (browser UI, agent, admin action)',
        'State what success and refusal look like in product language',
        'Call out site scoping and authentication domain (member session versus machine credential)',
        'Copy parameter names from the live handler when you need exact fields—do not invent them from memory',
      ]),
      p(
        'Public handbook pages prefer purpose and flow over exhaustive schemas that drift from production. Internal operator runbooks may be more detailed; keep secrets out of both.'
      ),
    ],
  },
  {
    slug: 'data-models',
    title: 'Data Models',
    summary: 'Durable membership/policy state versus hot imaging state.',
    kind: 'reference',
    status: 'available',
    keywords: ['schema', 'models', 'postgres', 'redis'],
    blocks: [
      p(
        'Think in two speeds. Durable models cover members, site membership, guest grants, and site policies (access control and scheduling customization). Hot imaging models cover queue requests, placements, observatory status, and related night state. Object storage holds delivered products under per-site prefixes.'
      ),
      p(
        'Typed definitions inside the application are the contract between UI and APIs. When a policy field gains a new default—for example moon avoidance on with a thirty-degree altitude floor—document the operator-facing meaning here and keep migrations backward compatible so untouched sites do not change behavior overnight.'
      ),
    ],
  },
  {
    slug: 'agent-interface',
    title: 'Agent Interface',
    summary: 'What the local agent expects from the platform each night.',
    kind: 'reference',
    status: 'available',
    keywords: ['agent', 'interface', 'poll'],
    blocks: [
      p(
        'The agent’s contract is intentionally narrow. It identifies its observatory, polls for work, receives either “nothing to do” or a sequence payload, acknowledges progress, and uploads products to the matching delivery prefix. Sequence documents are generated from NINA templates filled with target coordinates, filters, and timing constraints—only after operational gates pass.'
      ),
      ul([
        'Outbound HTTPS from the observatory; no inbound mount tunnel required for automation',
        'Poll cadence adapts so daylight idle does not hammer the API while nights stay responsive',
        'Progress updates should be truthful; lying about completion breaks operator trust more than a failed frame',
      ]),
      p(
        'When the contract changes, upgrade agents in lockstep with the platform release that expects the new shape, and tell operators in release notes—not only in chat.'
      ),
    ],
  },
  {
    slug: 'configuration-reference',
    title: 'Configuration Reference',
    summary: 'What may be named in docs versus what must stay secret.',
    kind: 'reference',
    status: 'available',
    keywords: ['configuration', 'secrets'],
    blocks: [
      p(
        'Shared documentation may name non-secret configuration: public site URL patterns, feature flags that are safe to discuss, and operator-facing policy labels. Secret values stay in the hosted secret store and on the observatory host. Training materials and screenshots must show empty fields or redaction bars—never live credentials.'
      ),
      ul([
        'Safe to discuss: which observatory is selected, whether ESTOP is engaged, scheduling thresholds as numbers an admin can see',
        'Never publish: agent tokens, database URLs with passwords, session cookies, private object-storage keys',
      ]),
    ],
  },
  {
    slug: 'testing',
    title: 'Testing',
    summary: 'What automated tests protect and how to run them while iterating.',
    kind: 'how-to',
    status: 'available',
    keywords: ['test', 'regression'],
    blocks: [
      p(
        'Automated tests exist to lock scheduling and multi-site behavior that is easy to break accidentally: weather gates, moon avoidance, altitude helpers, planner edge cases, site catalog rules, and documentation catalog integrity. Run the focused suite while iterating; run the broader suite before shipping scheduling or site-scoping changes.'
      ),
      p(
        'Tests that would touch live shared queues must skip or isolate so a laptop run cannot corrupt production state. Prefer deterministic fixtures over “call the real weather API and hope.” When you change a gate, add or update a case that would have caught the bug you just fixed.'
      ),
    ],
  },
  {
    slug: 'deployment',
    title: 'Deployment',
    summary: 'How the central platform ships—and how agents follow.',
    kind: 'how-to',
    status: 'available',
    keywords: ['deploy', 'production', 'release'],
    blocks: [
      p(
        'The central platform deploys to production hosting and is aliased to the public domain. Agent updates are rolled to each observatory host separately after contracts change. Shipping a git tag is not the same as publishing a product release: follow the project’s release checklist when you intend a versioned operator announcement.'
      ),
      ol([
        'Confirm tests for the touched area pass',
        'Deploy the platform and verify critical paths (login, site select, Remote, Documentation)',
        'If agent changes are required, coordinate observatory upgrades before the next clear night',
        'Write operator-facing notes when behavior or thresholds change',
      ]),
    ],
  },
]
