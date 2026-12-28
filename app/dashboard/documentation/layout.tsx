import type { ReactNode } from 'react'
import { DocsShell } from '@/components/documentation/docs-shell'
import { noindexMetadata } from '@/lib/noindex-metadata'

export const metadata = noindexMetadata

export default function DocumentationLayout({ children }: { children: ReactNode }) {
  return <DocsShell>{children}</DocsShell>
}
