import { h2, h3, note, ol, p, ul, type DocsPageDef } from '@/lib/documentation/content-types'

export const DEVELOPER_PAGES: DocsPageDef[] = [
  {
    slug: 'developer',
    title: 'Developer',
    summary:
      'Technical architecture for engineers: where decisions run, how data is stored, and how the observatory software talks to the platform.',
    kind: 'explanation',
    status: 'available',
    keywords: ['developer', 'architecture'],
    blocks: [
      p(
        'Earlier chapters describe what PAN does for members and operators. This chapter describes how it is built. Product rules for scheduling live in Chapter 3; administration in Chapter 6; the all-sky stack in Chapter 5; onboarding a new dome in Chapter 7.'
      ),
      p(
        'Two runtimes cooperate. The hosted web application (Next.js on Vercel) owns site-scoped HTTP APIs, scheduling, weather gates, delivery decisions, and member state. The observatory Windows host runs NINA, the polling agent, optional frame evaluation, and uploads to object storage. A Vercel deploy never upgrades the agent—when the job contract or grading behavior changes, update observatory files before the next unattended night.'
      ),
      h2('Topics in this chapter'),
      ul([
        'Platform and data — stores, site scoping, what lives where',
        'Signed jobs and NINA sequences — job envelope version 7, HMAC, local templates',
        'NINA agent — poll loop, session lifecycle, uploads, failure sentinels',
        'Frame evaluation (Accepted Raw) — metrics, graders, agent integration',
        'Testing and deployment — what to run before you ship',
      ]),
    ],
  },
  {
    slug: 'platform-and-data',
    title: 'Platform and Data',
    summary: 'Next.js services, Redis hot state, Postgres policies, and R2 archives keyed by observatory.',
    kind: 'reference',
    status: 'available',
    keywords: ['next', 'redis', 'postgres', 'r2', 'site'],
    blocks: [
      p(
        'The public app is Next.js 14 with React and TypeScript. Dashboard routes cover Weather, Plan, Remote, Account, and administrator tools. Imaging logic under the application API layer reads and writes site-scoped keys so Pomfret and Cygnus cannot cross-contaminate queues or clocks.'
      ),
      h2('Site identity on every request'),
      p(
        'Browsers and the agent identify the observatory with the site query parameter, the X-Observatory-Site header, or a site cookie. Server helpers resolve that into coordinates, timezone, Redis namespaces, and R2 prefixes. Missing site context must not silently default to the wrong dome in new code—Pomfret still has legacy unprefixed Redis keys; other sites use site-prefixed keys.'
      ),
      h2('Two speeds of storage'),
      ul([
        'Redis (Upstash) — queue rows, project nights, session board, audit trail, NINA delivery state, and other night-hot imaging data',
        'Postgres (Neon) — accounts, memberships, site access policy, scheduling customization, and other durable policy',
        'Cloudflare R2 — session ZIPs, previews, gallery objects under a per-site prefix; the agent uploads with site-scoped credentials from the observatory host',
      ]),
      p(
        'Members authenticate with an HTTP-only session cookie. The agent authenticates with IMAGING_QUEUE_SECRET on imaging routes (same secret family the server uses to sign jobs). Those are separate trust domains from human login.'
      ),
      h2('Scheduling and delivery stay server-side'),
      p(
        'Reconcile, tonight weather prediction, moon and altitude gates, and the final delivery check before a job is offered all execute on the platform. The agent does not re-decide weather or roof policy for a job that has already been released; it builds, runs, grades, and uploads.'
      ),
    ],
  },
  {
    slug: 'signed-jobs-and-sequences',
    title: 'Signed Jobs and NINA Sequences',
    summary:
      'The server ships a PomfretAstroJob JSON envelope; the observatory verifies HMAC and materializes NINA sequence JSON from frozen templates.',
    kind: 'reference',
    status: 'available',
    keywords: ['signature', 'HMAC', 'nina', 'job', 'template'],
    blocks: [
      p(
        'PAN does not push a finished NINA sequence from the cloud. The poll endpoint returns JSON wrapping PomfretAstroJob: kind pomfret-nina-job, version 7, command (run, estop, or end_night), queueId, siteId, issuedAt, and command-specific fields. Run jobs carry params (target, filters, exposures, output mode, project metadata, and template-specific options). ESTOP and end-night carry Discord text and triggers for the template builders.'
      ),
      h2('Signing and verification'),
      p(
        'When IMAGING_QUEUE_SECRET is set on the server, the platform signs the job object with HMAC-SHA256 over a stable JSON serialization (sorted object keys, deterministic arrays). The signature field is excluded from the signed payload. The agent and nina_sequence_builder verify with the same secret before materialize_job runs; a mismatch aborts load so a tampered or stale envelope never reaches NINA.'
      ),
      note(
        'If the secret is unset in a dev environment, signing is skipped on both sides—production must always sign.'
      ),
      h2('Materialization'),
      p(
        'materialize_poll_payload parses the poll response. When it sees PomfretAstroJob, it verifies (if configured), then build_run_sequence, build_estop_sequence, or build_end_night_sequence fills frozen files under observatory/nina_templates/ (classic DSO including multi-filter, variable star, exoplanet, emergency stop, end night). HTTP basic credentials for NINA progress callbacks may be embedded from the job or from server env when serializing the job.'
      ),
      h2('Fingerprint and duplicate suppression'),
      p(
        'After materialization the agent hashes sequence bytes to avoid relaunching identical JSON on every poll. Job fingerprints also tie R2 folder names when the sequence JSON lacks an explicit session id. When the platform and agent job version diverge, upgrade both sides—version is part of the contract.'
      ),
    ],
  },
  {
    slug: 'nina-agent',
    title: 'NINA Agent',
    summary:
      'Windows polling service: reconcile hook, adaptive poll interval, NINA subprocess, post-session zip/R2 upload, and progress streaming.',
    kind: 'reference',
    status: 'available',
    keywords: ['nina', 'agent', 'poll', 'upload', 'R2'],
    blocks: [
      p(
        'observatory/nina_agent.py runs beside NINA on the observatory PC. It scopes every HTTPS call with OBSERVATORY_SITE_ID (query site= and X-Observatory-Site). Core URLs include the nina-sequence poll route and reconcile-queue-schedule so the platform can place work before the agent asks for it.'
      ),
      h2('Poll cadence and daylight idle'),
      p(
        'agent_poll_schedule shortens the interval during the observatory night and lengthens it in daylight so idle domes do not hammer the API. The agent may trigger reconcile when configured, then GET nina-sequence. ESTOP jobs preempt ordinary delivery; while NINA runs imaging, the main poll loop pauses and a tighter ESTOP poll can inject an interrupt sequence.'
      ),
      h2('Run lifecycle'),
      ol([
        'Receive bytes from poll; if PomfretAstroJob, verify signature and write materialized sequence JSON',
        'Launch NINA against that sequence (local paths in the agent CONFIG section)',
        'While NINA runs: optional live previews for variable-star output modes; pulse running state to the platform',
        'On exit: detect new FITS under the session output root, hand off to a background post-processing thread',
      ]),
      h2('Output modes after NINA'),
      ul([
        'none — no upload (variable star / exoplanet paths that only stream progress)',
        'raw — zip all new light FITS and upload to R2, then report keys to session-files API',
        'accepted_raw — run frame evaluation first; only accepted lights go into the ZIP (see Frame Evaluation)',
      ]),
      p(
        'Upload uses boto3 with R2_* environment variables. The agent reports uploaded object keys and, for Accepted Raw, acceptedFramesByFilter counts so project remaining frames decrement on the platform.'
      ),
      h2('Accepted Raw failure sentinels'),
      p(
        'If grading dependencies are missing or grading throws, the agent uploads pomfret-frame-evaluation-failed.json instead of falling back to a full raw zip. If every light is rejected or suspect, it uploads a zero-valid-frames sentinel. Remote surfaces these to the member; operators should treat them as observatory-side actions, not as scheduling bugs.'
      ),
      h2('Frame-evaluation bootstrap'),
      p(
        'On startup the agent probes imports for pan_frame_eval.session_grader. Missing numpy, astropy, scipy, or photutils triggers a one-time pip install (pinned specs in the agent). The pan_frame_eval package must sit in observatory/pan_frame_eval next to the agent. Accepted Raw sessions retry bootstrap if the first import failed earlier in the process.'
      ),
      h3('Related observatory software'),
      ul([
        'nina_sequence_builder.py — job verify + template merge',
        'nina_templates/ — frozen NINA JSON skeletons',
        'NINA plugin (MountTelemetry) — mount pointing and safety monitor samples to the platform',
        'camera_service.py on Raspberry Pi — all-sky stream and ASC inference (Chapter 5)',
      ]),
    ],
  },
  {
    slug: 'frame-evaluation',
    title: 'Frame Evaluation (Accepted Raw)',
    summary:
      'On-site FITS quality grading: per-frame metrics, session batch rules, and what the agent uploads when output mode is Accepted Raw.',
    kind: 'reference',
    status: 'available',
    keywords: ['frame evaluation', 'accepted raw', 'HFR', 'photutils', 'grading'],
    blocks: [
      p(
        'Accepted Raw is a DSO/project output mode (Chapter 4). After NINA finishes, the agent grades every new light-frame FITS before zipping. Only frames that pass session grading are archived and counted toward project progress. Variable-star and exoplanet modes do not use this path today.'
      ),
      h2('Package layout'),
      p(
        'observatory/pan_frame_eval is a small Python package copied with the agent. Production grading uses session_grader.grade_light_paths. A separate RollingGrader in grader.py implements sigma rules against recent accepted frames (Target Scheduler–style) and is exposed via CLI for experiments—not the path the agent calls after each session.'
      ),
      h2('Per-frame metrics'),
      p(
        'analyze_light_frame loads the 2-D FITS data, takes a central crop (default 65% of the field), optionally bins for speed, estimates background with sigma clipping, and runs DAOStarFinder-based detection (photutils). For up to 40 stars it computes half-flux radius (HFR) and eccentricity. FrameMetrics records star_count, median_hfr, median_eccentricity, background_median, background_std, and analysis_scale.'
      ),
      h2('Grouping and filename contract'),
      p(
        'grade_light_paths groups frames by filter name and exposure parsed from NINA-style filenames (pattern _Filter_+RA_Dec_300s_ in the basename). Each group is graded independently so mixed filter runs stay isolated.'
      ),
      h2('Short night versus long night'),
      p(
        'Groups with at most 14 frames use short_night rules: absolute eccentricity limits, HFR and star-count ratios against a reference pool, background ratios, and optional split when backgrounds form a bright tail (clouds) versus a darker cluster. Groups with more frames use long_night rules: session medians and MAD-based robust sigmas for HFR, stars, background, and eccentricity, with separate reject and suspect thresholds.'
      ),
      p(
        'A frame marked rejected or suspect is excluded from the upload ZIP. The agent logs counts and sends accepted counts per filter to the platform. Long-night suspect frames (below hard reject but above suspect ratio) are also withheld from the ZIP—members see fewer frames than NINA acquired by design.'
      ),
      h2('Operator-facing outcomes'),
      ul([
        'Some lights accepted — ZIP contains accepted subset; project counters use acceptedFramesByFilter',
        'All lights rejected — zero-valid sentinel; no ZIP of lights',
        'Grading could not run — frame-evaluation-failed sentinel; contact observatory (dependencies or corrupt FITS)',
      ]),
      note(
        'Tuning grader thresholds is observatory-side configuration in SessionGraderConfig and GraderConfig defaults; changing them requires redeploying pan_frame_eval on the Windows host and communicating behavior to members.'
      ),
    ],
  },
  {
    slug: 'testing-and-deployment',
    title: 'Testing and Deployment',
    summary: 'Automated regression on the web app and separate rollout for observatory binaries.',
    kind: 'how-to',
    status: 'available',
    keywords: ['test', 'deploy', 'ci', 'release'],
    blocks: [
      p(
        'Web changes: Node 20, npm ci, npm run test:types, npm test, npm run build. Tests cover weather gates, planner edge cases, FIFO yield, site catalog rules, and documentation catalog integrity (including README sync with handbook.ts). Avoid pointing local tests at production Redis unless a script explicitly scopes to fixtures.'
      ),
      h2('Handbook and README'),
      p(
        'Product documentation is authored in lib/documentation/content/handbook.ts (and the Developer pages in developer.ts, merged into the handbook). After prose changes, run npm run docs:readme so GitHub README stays identical to the rendered handbook.'
      ),
      h2('Shipping order when contracts change'),
      ol([
        'Bump NINA_AGENT_JOB_VERSION only when job shape or signing payload changes; update agent-job.ts and nina_sequence_builder.py together',
        'Deploy Vercel production (npm run deploy) after tests pass',
        'Copy updated observatory files (agent, pan_frame_eval, templates, plugin) to each dome and restart the agent service',
        'Smoke-test poll, signature verify, and one short Accepted Raw session before a long project night',
      ]),
      p(
        'Version tags and GitHub Releases are operator communications—shipping main to Vercel without a release is valid for small fixes when behavior is unchanged for the agent.'
      ),
    ],
  },
]