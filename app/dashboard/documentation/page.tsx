import { JsonLd } from '@/components/seo/json-ld'
import { DocsHome } from '@/components/documentation/docs-home'
import { docsHomeJsonLd, docsHomeMetadata } from '@/lib/documentation/seo'

export const metadata = docsHomeMetadata()

export default function DocumentationPage() {
  return (
    <>
      <JsonLd data={docsHomeJsonLd()} />
      <DocsHome />
    </>
  )
}
