import type { TonightAltitudePreview } from '@/lib/tonight-altitude-preview'

function formatTonightXAxisHour(ms: number): string {
  const d = new Date(ms)
  const h24 = d.getHours()
  const h12 = h24 % 12 || 12
  const ampm = h24 < 12 ? 'AM' : 'PM'
  return `${h12}${ampm}`
}

type Props = {
  preview: TonightAltitudePreview
  /** Wrapper around the SVG (border / padding). */
  className?: string
  /** SVG text/axis color via currentColor. */
  svgClassName?: string
}

export function TonightAltitudeChart({
  preview,
  className = 'rounded-lg border border-black/10 p-2 dark:border-white/10',
  svgClassName = 'block w-full -translate-x-1 -translate-y-1 text-gray-600',
}: Props) {
  const VB_W = 420
  const VB_H = 168
  const PAD_L = 30
  const PAD_R = 26
  const PAD_T = 24
  const PAD_B = 22
  const plotW = VB_W - PAD_L - PAD_R
  const plotH = VB_H - PAD_T - PAD_B
  const xTickY0 = PAD_T + plotH
  const spanMs = Math.max(1, preview.dawnMs - preview.duskMs)
  const x = (ms: number) => PAD_L + ((ms - preview.duskMs) / spanMs) * plotW
  const yAlt = (alt: number) => PAD_T + ((90 - Math.max(0, Math.min(90, alt))) / 90) * plotH
  const points = preview.samples.map((p) => `${x(p.ms).toFixed(1)},${yAlt(p.alt).toFixed(1)}`).join(' ')

  return (
    <div className={className}>
      <svg className={svgClassName} viewBox={`0 0 ${VB_W} ${VB_H}`} aria-hidden>
        <rect x={PAD_L} y={PAD_T} width={plotW} height={plotH} fill="none" stroke="currentColor" strokeOpacity={0.2} />
        <line x1={PAD_L} y1={xTickY0} x2={PAD_L + plotW} y2={xTickY0} stroke="currentColor" strokeOpacity={0.35} />
        {[0, 30, 60, 90].map((deg) => {
          const y = PAD_T + ((90 - deg) / 90) * plotH
          return (
            <g key={deg}>
              <line x1={PAD_L} y1={y} x2={PAD_L + plotW} y2={y} stroke="currentColor" strokeOpacity={0.08} />
              <text x={PAD_L + plotW + 6} y={y + 3} fill="currentColor" fillOpacity={0.55} fontSize={8} textAnchor="start">
                {`${deg}°`}
              </text>
            </g>
          )
        })}
        <polyline fill="none" stroke="rgb(251 191 36)" strokeWidth="1.4" points={points} />
        {preview.xTickMs.map((ms) => {
          const xi = x(ms)
          return (
            <g key={ms}>
              <line x1={xi} y1={xTickY0} x2={xi} y2={xTickY0 + 4} stroke="currentColor" strokeOpacity={0.4} />
              <text
                x={xi}
                y={xTickY0 + 10}
                fill="currentColor"
                fillOpacity={0.55}
                fontSize={8}
                textAnchor="middle"
                dominantBaseline="hanging"
              >
                {formatTonightXAxisHour(ms)}
              </text>
            </g>
          )
        })}
      </svg>
    </div>
  )
}
