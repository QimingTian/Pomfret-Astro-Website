import type { ReactNode } from 'react'
import { DocsShell } from '@/components/documentation/docs-shell'

export default function DocumentationLayout({ children }: { children: ReactNode }) {
  return <DocsShell>{children}</DocsShell>
}
