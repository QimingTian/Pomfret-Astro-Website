import { DocsScreenshot } from '@/components/documentation/docs-screenshot'
import type { DocsContentBlock } from '@/lib/documentation/content-types'

export function DocsBlocks({ blocks }: { blocks: DocsContentBlock[] }) {
  return (
    <div className="mt-8 space-y-5 text-[15px] leading-7 text-black/80 dark:text-white/80">
      {blocks.map((block, i) => {
        switch (block.type) {
          case 'p':
            return (
              <p key={i} className="text-black/80 dark:text-white/80">
                {block.text}
              </p>
            )
          case 'h2':
            return (
              <h2 key={i} className="pt-4 text-xl font-semibold text-black dark:text-white">
                {block.text}
              </h2>
            )
          case 'h3':
            return (
              <h3 key={i} className="pt-2 text-lg font-semibold text-black dark:text-white">
                {block.text}
              </h3>
            )
          case 'ul':
            return (
              <ul key={i} className="list-disc space-y-1.5 pl-5 text-black/80 dark:text-white/80">
                {block.items.map((item) => (
                  <li key={item}>{item}</li>
                ))}
              </ul>
            )
          case 'ol':
            return (
              <ol key={i} className="list-decimal space-y-1.5 pl-5 text-black/80 dark:text-white/80">
                {block.items.map((item) => (
                  <li key={item}>{item}</li>
                ))}
              </ol>
            )
          case 'note':
            return (
              <p
                key={i}
                className="rounded-lg border border-black/10 px-4 py-3 text-sm text-black/70 dark:border-white/15 dark:text-white/70"
              >
                {block.text}
              </p>
            )
          case 'screenshot':
            return (
              <DocsScreenshot key={i} id={block.id} title={block.title} capture={block.capture} />
            )
          default:
            return null
        }
      })}
    </div>
  )
}
