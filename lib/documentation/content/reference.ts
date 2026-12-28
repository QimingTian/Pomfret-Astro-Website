import { h2, note, p, ul, type DocsPageDef } from '@/lib/documentation/content-types'

export const REFERENCE_PAGES: DocsPageDef[] = [
  {
    slug: 'glossary',
    title: 'Glossary',
    summary: 'Canonical terms used across PAN documentation.',
    kind: 'reference',
    status: 'available',
    keywords: ['glossary', 'terms'],
    blocks: [
      p(
        'These terms appear throughout the handbook. Prefer the same wording in UI, training, and incident notes so operators are not translating synonyms under pressure.'
      ),
      ul([
        'All-sky camera — on-site sky camera surfaces used for situational awareness (especially rich at Pomfret)',
        'Automatic Scheduling Customization — admin controls for moon avoidance, minimum altitude, and weather coverage percent',
        'Closed window — an admin-defined interval where automatic placement must not schedule work',
        'ESTOP — emergency stop that blocks automated imaging delivery until cleared',
        'NINA — the on-site sequencer that runs delivered sequences against local hardware',
        'Placement — a scheduled interval assigned to a session on a site night',
        'Reconcile — the server pass that updates placements for a site night given current gates and free time',
        'Schedule strip — Tonight’s Schedule visualization of the night for the selected observatory',
        'Site switcher — header control that selects the active observatory for Weather, Plan, and Remote',
        'Sequence delivery — handing a cleared NINA sequence to the local agent for execution',
      ]),
      p('See Overview → Key Terminology for audience-facing role names (member, admin, operator, guest).'),
    ],
  },
  {
    slug: 'faq',
    title: 'Frequently Asked Questions',
    summary: 'Common questions with accurate short answers.',
    kind: 'reference',
    status: 'available',
    keywords: ['faq'],
    blocks: [
      h2('Do I need a site to read Documentation?'),
      p(
        'No. Documentation lives under Tools and does not require choosing an observatory. Weather, Plan, and Remote do require a site because they are scoped to one dome’s weather, sky, and queue.'
      ),
      h2('Why are Weather, Plan, and Remote locked?'),
      p(
        'Those tools are site-scoped. Open the observatory switcher in the header, choose Pomfret School or Cygnus Gymnasium (or another affiliated site), then reopen Tools. Until a site is chosen, the product refuses to invent a default dome for guests.'
      ),
      h2('Why was my session not scheduled?'),
      p(
        'Usually one of: insufficient altitude coverage, weather coverage below the site threshold, moon avoidance when enabled, a closed window overlapping the only free time, ESTOP engaged, or simply not enough free night left. Read the rejection or insight reason in Remote instead of resubmitting blindly—resubmits do not override gates.'
      ),
      h2('Can I register a new observatory myself in the UI?'),
      p(
        'Not yet. Bringing a site online is an assisted integration: catalog identity, agent install, credential provisioning, and a validation night with the platform team. A self-serve wizard is not part of production today.'
      ),
      h2('Does joining PAN give away my telescope?'),
      p(
        'No. Ownership and local control stay with the observatory. Sharing telescope time is optional and driven by that site’s access policies. Affiliation means the site is wired into the platform, not that the network owns the dome.'
      ),
      h2('Why does Remote ask me to log in when I can already see the schedule?'),
      p(
        'Tonight’s Schedule and status can be visible for situational awareness, while creating or managing sessions still requires a member session. That split keeps the night observable without letting anonymous visitors enqueue work.'
      ),
    ],
  },
  {
    slug: 'release-notes',
    title: 'Release Notes',
    summary: 'How product releases are communicated to operators.',
    kind: 'reference',
    status: 'available',
    keywords: ['releases', 'changelog'],
    blocks: [
      p(
        'Operator-facing release notes describe what changed for people who run nights: new admin controls, scheduling default changes, agent upgrade requirements, and known regressions. A source control tag alone is not a release announcement—shipping code and telling operators are separate acts.'
      ),
      ul([
        'Call out agent upgrades when delivery or progress contracts change',
        'Call out scheduling customization default changes that could alter placement behavior',
        'Prefer plain language over internal ticket numbers',
      ]),
      p(
        'Historical notes accumulate with the project’s release process for the website package. If you need the latest operator bulletin, ask the platform team rather than inferring from commit messages.'
      ),
    ],
  },
  {
    slug: 'known-limitations',
    title: 'Known Limitations',
    summary: 'Honest maturity and site capability gaps.',
    kind: 'reference',
    status: 'available',
    keywords: ['limitations', 'maturity'],
    blocks: [
      p(
        'PAN is production software with sharp edges. Listing limitations prevents false confidence more effectively than polishing them away in marketing copy.'
      ),
      ul([
        'No self-serve observatory registration wizard—integration is assisted',
        'Guest approval workflows only matter when a site actually uses open-approval mode operationally',
        'Pomfret weather and camera surfaces are not identical on Cygnus; do not assume feature parity',
        'Some handbook screenshots remain placeholders until a safe capture is available (especially admin-only panels)',
        'Documentation describes behavior; it is not a substitute for on-site safety judgment',
      ]),
      note('Maturity labels used in this handbook: Stable · Beta · Experimental · Planned · Deprecated.'),
    ],
  },
  {
    slug: 'roadmap',
    title: 'Roadmap',
    summary: 'Directional plans—never presented as shipped.',
    kind: 'reference',
    status: 'available',
    keywords: ['roadmap', 'planned'],
    blocks: [
      p(
        'Ideas under consideration are not promises. Until something ships in production and appears here without a “planned” label, treat it as directional only.'
      ),
      ul([
        'Richer generated API handbooks for internal operators',
        'Optional dedicated documentation hostname',
        'Deeper equipment consoles where sites choose to expose them',
        'Expanded governance pages if network membership becomes more formal',
      ]),
      note('If a feature is planned, say planned. If it is shipped, describe how it works—not how we wish it worked.'),
    ],
  },
  {
    slug: 'contact-and-support',
    title: 'Contact and Support',
    summary: 'How to reach the PAN team.',
    kind: 'reference',
    status: 'available',
    keywords: ['contact', 'email', 'support'],
    blocks: [
      p(
        'Use the path that matches urgency. Hardware emergencies need humans at the observatory. Account and policy questions need a site admin. Platform defects need the PAN team with enough context to reproduce.'
      ),
      ul([
        'Team page inside the dashboard',
        'contact@pomfretastro.org',
        'https://www.pomfretastro.org',
      ]),
      p(
        'Include observatory name, local time window, and what the UI showed. Redact passwords and agent tokens—even in private email threads that might be forwarded later.'
      ),
    ],
  },
]
