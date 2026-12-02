export type ExoplanetRow = {
  name: string
  raHours: number
  decDeg: number
  vMag: number | null
  depthPct: number | null
  periodDays: number | null
  transitMidJd: number | null
  transitDurationHours: number | null
  categories?: string[]
}
