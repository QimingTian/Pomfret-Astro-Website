import { h2, note, ol, p, shot, ul, type DocsPageDef } from '@/lib/documentation/content-types'

export const GETTING_STARTED_PAGES: DocsPageDef[] = [
  {
    slug: 'getting-started-with-pan',
    title: 'Getting Started with PAN',
    summary: 'Path from account to first imaging tools.',
    kind: 'tutorial',
    status: 'available',
    keywords: ['onboarding', 'account', 'first steps'],
    blocks: [
      p(
        'A first successful night on PAN follows a simple path: create an account, choose which observatory you will use, understand tonight’s conditions, optionally frame a target in Plan, then submit a session in Remote and watch how the scheduler places it. You are learning a workflow, not learning to remote-desktop a mount.'
      ),
      ol([
        'Open the platform and create an account or log in from Account.',
        'Use the observatory switcher in the header to select a site. Weather, Plan, and Remote stay unavailable until a site is chosen; Documentation does not require one.',
        'Open Weather to see forecast-driven conditions for that observatory’s location and night window.',
        'Open Plan if you want to explore the sky atlas, search targets, and send framing into Remote.',
        'Open Remote to build a session, review Tonight’s Schedule, and submit when your membership allows imaging.',
        'If a run is active, open Progress to monitor execution reported from the observatory.',
      ]),
      p(
        'After you submit, you are not manually driving the telescope from the browser. The platform queues the request, places it into free clear time when altitude and weather rules allow, and the on-site agent pulls a ready sequence into NINA when delivery is permitted. Your job is to request good work and understand the reasons when the night cannot take it.'
      ),
      note(
        'If Tools only offers Documentation, choose an observatory first. The header message explains that Weather, Plan, and Remote need a site.'
      ),
      shot(
        '003',
        'Account / Log In entry in the dashboard header',
        'Dashboard header showing Account or Log In, with Tools and site switcher visible. Crop tightly to the header.'
      ),
    ],
  },
  {
    slug: 'creating-an-account',
    title: 'Creating an Account',
    summary: 'Member signup and verification as implemented today.',
    kind: 'how-to',
    status: 'available',
    keywords: ['signup', 'login', 'member'],
    blocks: [
      p(
        'Accounts are created through Sign up and unlocked through Log in. After you authenticate, Account becomes your personal hub: profile identity, membership context, and—if you administer a site—the admin controls for that observatory.'
      ),
      p(
        'Being logged in is not the same as being allowed to image at every site. Access is evaluated per observatory. You may be a member or admin of one site, a guest under that site’s guest policy, a cross-observatory member when a site allows it, or blocked until a grant is approved. Imaging submit in Remote checks those rules before a session is accepted.'
      ),
      h2('What happens after signup'),
      ul([
        'You can browse About, Documentation, and other non-site tools',
        'You select an observatory to unlock site-scoped tools',
        'Administrators see additional panels for stop, schedule windows, access, and scheduling customization',
        'Guests without affiliation start from Observatories until they choose a site—PAN will not invent a default dome for them',
      ]),
      p(
        'If signup or login fails, fix credentials or verification first. Do not treat an access rejection on Remote as a broken account—those are often site policy telling you this observatory is not open to your role tonight.'
      ),
      shot(
        '004',
        'Signup or login page',
        'Public /login or /signup page at full desktop width. No filled credentials. Show the form fields and primary action only.'
      ),
    ],
  },
  {
    slug: 'exploring-the-network',
    title: 'Exploring the Network',
    summary: 'Discovering observatories and site-scoped capabilities.',
    kind: 'tutorial',
    status: 'available',
    keywords: ['explore', 'sites'],
    blocks: [
      p(
        'Today the network is explored from inside the product, not through a separate marketplace. Affiliated observatories appear in the header site switcher. Choosing one changes the geography, timezone, and data plane used by Weather, Plan, and Remote. That single choice is how PAN keeps two independent domes from sharing one night by accident.'
      ),
      p(
        'About explains the product story—automation and optional sharing across independent sites. Data (Gallery) showcases imaging products. Team / Contact is how people reach the network operators. None of those replace the site switcher for operational tools.'
      ),
      ul([
        'Switching from Pomfret to Cygnus retargets clocks, forecast pins, and schedule-strip hours',
        'Some weather and all-sky surfaces are richer at Pomfret than at Cygnus',
        'Documentation stays readable without picking a site so newcomers can learn first',
        'Affiliation in the switcher means “wired into the platform,” not “open to every visitor”',
      ]),
      shot(
        '005',
        'About / Overview landing inside the dashboard',
        'Open About (Overview). Capture the first viewport of the branded About home. Avoid personal account drawers.'
      ),
    ],
  },
  {
    slug: 'understanding-observatories',
    title: 'Understanding Observatories',
    summary: 'What an affiliated observatory means in PAN.',
    kind: 'explanation',
    status: 'available',
    keywords: ['observatory', 'affiliation'],
    blocks: [
      p(
        'An observatory in PAN is more than a name on a map. It is a fully specified operating context: where the telescope sits, which timezone labels the night, how long Tonight’s Schedule runs, how storm alerts are sourced, how imaging queue data is isolated from other sites, and where finished products are stored.'
      ),
      p(
        'On the ground, that context is paired with a Windows computer running NINA and the local agent. The agent must poll as the same site the UI selected. If those identities drift apart, sessions can land in the wrong queue or never appear for the operator who is watching the wrong site. Most “ghost schedule” stories begin here.'
      ),
      p(
        'Adding a brand-new observatory is still an assisted process: geography and identity are registered with the platform team, the agent is installed and validated, then memberships are enabled. There is not yet a self-serve “register my dome” wizard in the product. Until that changes, treat integration as a project with a go-live checklist—not as creating an account.'
      ),
      h2('What stays local'),
      ul([
        'Physical safety, roof, power, and cabling',
        'NINA device connections and local calibration libraries',
        'Who may walk into the building after hours',
      ]),
    ],
  },
  {
    slug: 'first-observation-session',
    title: 'Your First Observation Session',
    summary: 'Submit a DSO or variable-star session through Remote.',
    kind: 'tutorial',
    status: 'available',
    keywords: ['remote', 'session', 'dso', 'variable star'],
    blocks: [
      p(
        'Remote is where sessions are born. The left side is New Imaging Session: pick a session type, resolve coordinates (catalog or star search), set filters and exposures, and submit. The right side shows telescope and status context and Tonight’s Schedule—the night strip that visualizes weather-permitted time and placed work.'
      ),
      p(
        'Your first session should prove the path, not fill a semester of exposure time. A well-known bright target with a modest filter plan teaches you how placement and rejection reasons look. Save ambitious mosaics for after you trust the site’s weather gates and your own access rights.'
      ),
      h2('Recommended first path'),
      ol([
        'Select your observatory and confirm status and tonight weather headlines look sane',
        'Start with a DSO session and a well-known bright target from catalog search',
        'Keep the filter plan modest for a first test',
        'Submit and watch the schedule strip for a placement in clear time',
        'If nothing places, read the reason—altitude, weather, moon, windows, or ESTOP—before changing the target wildly',
        'Return later; if the run starts, open Progress to see live state',
      ]),
      p(
        'Variable-star sessions follow a parallel form with star lookup and duration estimates. Exoplanet sessions use catalog lookup and a locked transit window.'
      ),
      note(
        'If submit is rejected, read the error: imaging access, weather, altitude, or ESTOP are the usual causes—not a silent failure.'
      ),
      shot(
        '006',
        'Remote — New Imaging Session',
        'Remote page left column titled New Imaging Session, with session type controls visible. Blur any personal target names if needed. Include part of Tonight’s Schedule if on screen.'
      ),
      shot(
        '007',
        'Remote — Tonight’s Schedule strip',
        'Remote page schedule strip for the selected site night, showing hour blocks and any scheduled items. Use a non-sensitive night.'
      ),
    ],
  },
]
