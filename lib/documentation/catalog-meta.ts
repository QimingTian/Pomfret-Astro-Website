export type DocsDiataxisKind = 'tutorial' | 'how-to' | 'reference' | 'explanation'

export type DocsPageStatus = 'available' | 'planned'

export type DocsSectionId =
  | 'overview'
  | 'network'
  | 'scheduling'
  | 'how-to-use'
  | 'all-sky-camera'
  | 'administration'
  | 'integration'
  | 'developer'

export const DOCS_BASE_PATH = '/dashboard/documentation'

export const DOCS_HOME = {
  title: 'Pomfret Astro Network Documentation',
  subtitle: 'The technical and operational documentation for the Pomfret Astro Network.',
  tagline: 'Connect observatories. Explore the universe.',
  platformUrl: 'https://www.pomfretastro.org',
  githubUrl: 'https://github.com/QimingTian/Pomfret-Astro-Website',
} as const

/** Screenshots live here as `{id}.png` (e.g. `001.png`). */
export const DOCS_SCREENSHOT_DIR = '/documentation/screenshots'
