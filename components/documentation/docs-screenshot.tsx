import fs from 'node:fs'
import path from 'node:path'
import { DOCS_SCREENSHOT_DIR } from '@/lib/documentation/catalog-meta'

type Props = {
  id: string
  title: string
  capture: string
}

export function DocsScreenshot({ id, title, capture }: Props) {
  const filePath = path.join(process.cwd(), 'public', 'documentation', 'screenshots', `${id}.png`)
  const exists = fs.existsSync(filePath)

  return (
    <figure className="my-8 overflow-hidden rounded-lg border border-black/10 dark:border-white/15">
      {exists ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img
          src={`${DOCS_SCREENSHOT_DIR}/${id}.png`}
          alt={title}
          className="block max-h-[28rem] w-full bg-black/30 object-contain object-top"
        />
      ) : (
        <div className="flex min-h-[12rem] flex-col justify-center gap-2 bg-[#151616] px-5 py-8 text-left">
          <p className="text-sm font-semibold text-white">Screenshot #{id}</p>
          <p className="text-sm text-white/85">{title}</p>
          <p className="text-xs leading-relaxed text-white/55">Capture: {capture}</p>
          <p className="text-xs text-white/40">
            Save as <code className="text-white/70">public/documentation/screenshots/{id}.png</code>
          </p>
        </div>
      )}
      <figcaption className="border-t border-black/10 px-4 py-2 text-xs text-black/50 dark:border-white/10 dark:text-white/45">
        #{id} · {title}
      </figcaption>
    </figure>
  )
}
