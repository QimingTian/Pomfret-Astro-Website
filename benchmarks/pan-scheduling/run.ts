import assert from 'node:assert/strict'
import { mkdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { planTonightSubSessions } from '../../lib/imaging/project/planner'
import type { ImagingProject } from '../../lib/imaging/project/store'
import { getTonightSchedulingWindow } from '../../lib/sunrise-window'
import { altitudeSessionCoverageOk, currentAltitudeDeg } from '../../lib/target-altitude'
import { moonFilterSessionOk } from '../../lib/moon-avoidance'
import { weatherCoverageOk } from '../../lib/tonight-weather-gate'
import { dsoSessionOverheadSeconds } from '../../lib/imaging/session/overhead'

type Interval = { startMs: number; endMs: number }
type Job = { id: string; ra: number; dec: number; frames: number; filter: string; dueHours: number }
type Case = { name: string; now: string; jobs: Job[]; clear: Array<[number, number]>; reserved?: Array<[number, number]>; move?: string[] }
type Block = Interval & { id: string; frames: number; exposureMin: number }
const H = 3600000
const job = (id: string, ra: number, dec: number, frames: number, filter = 'H', dueHours = 12): Job =>
  ({ id, ra, dec, frames, filter, dueHours })
const cases: Case[] = [
  { name: 'Clear night', now: '2026-09-16T16:00:00Z', clear: [[0, 24]], jobs: [
    job('A', 1.5648, 30.66, 48), job('B', 5.4356, 42.95, 36), job('C', 8.2, 22, 24)] },
  { name: 'Cloud gap', now: '2026-09-16T16:00:00Z', clear: [[0, 3.5], [5.2, 24]], jobs: [
    job('A', 1.5648, 30.66, 100, 'O'), job('B', 5.4356, 42.95, 36)] },
  { name: 'Rising target', now: '2026-09-16T16:00:00Z', clear: [[0, 24]], jobs: [
    job('Late rise', 9.5, 15, 36), job('Early window', 19, 20, 30), job('Middle', 3, 40, 40)] },
  { name: 'Moon-sensitive filters', now: '2026-11-30T22:00:00Z', clear: [[0, 24]], jobs: [
    job('OIII', 5.4356, 42.95, 60, 'O'), job('Ha', 5.4356, 42.95, 60, 'H'),
    job('RGB', 2.5, 35, 36, 'R')] },
  { name: 'Move priority', now: '2026-09-16T16:00:00Z', clear: [[0, 24]],
    jobs: [job('Long project', 3, 40, 100), job('Urgent', 19, 20, 18, 'H', 3),
      job('Third', 5.4356, 42.95, 36)], move: ['Urgent', 'Long project', 'Third'] },
  { name: 'Closed window', now: '2026-09-16T16:00:00Z', clear: [[0, 24]], reserved: [[2, 3.5]], jobs: [
    job('A', 1.5648, 30.66, 60), job('B', 5.4356, 42.95, 50), job('C', 8.2, 22, 30)] },
]

function subtract(free: Interval[], used: Interval): Interval[] {
  return free.flatMap(f => used.endMs <= f.startMs || used.startMs >= f.endMs ? [f] : [
    ...(used.startMs > f.startMs ? [{ startMs: f.startMs, endMs: used.startMs }] : []),
    ...(used.endMs < f.endMs ? [{ startMs: used.endMs, endMs: f.endMs }] : []),
  ])
}
function project(j: Job, index: number, now: Date): ImagingProject {
  const stamp = new Date(now.getTime() + index * 1000).toISOString()
  return { id: j.id, projectMode: true, createdAt: stamp, updatedAt: stamp, status: 'pending',
    target: j.id, raHours: j.ra, decDeg: j.dec, outputMode: 'raw_zip', cameraCoolingTempC: -10,
    filterPlansTotal: [{ filterName: j.filter, exposureSeconds: 300, count: j.frames }],
    remainingByFilter: [{ filterName: j.filter, exposureSeconds: 300, countRemaining: j.frames }],
    nights: [], onBoard: false }
}
function orderedJobs(c: Case): Job[] {
  return c.move ? c.move.map(id => { const j = c.jobs.find(x => x.id === id); assert.ok(j); return j }) : c.jobs
}
// Comparison strategy: independent fixed-size dispatch, up to 12 five-minute frames per visit.
// Each candidate uses the same PAN astronomical gates and overhead function.
function fixedDispatch(jobs: Job[], free0: Interval[], weather: Interval[]): Block[] {
  let free = [...free0]
  const left = new Map(jobs.map(j => [j.id, j.frames]))
  const blocks: Block[] = []
  while (true) {
    let selected: Block | undefined
    for (const j of jobs) {
      const count = left.get(j.id) ?? 0
      if (!count) continue
      for (const f of free) {
        for (let startMs = f.startMs; startMs < f.endMs && !selected; startMs += 300000) {
          for (let n = Math.min(count, 12); n >= 1; n--) {
            const imagingSeconds = n * 300
            const overhead = dsoSessionOverheadSeconds({ filterPlans: [{ filterName: j.filter, exposureSeconds: 300, count: n }],
              cameraCoolingTempC: -10, raHours: j.ra, startMs, imagingSeconds })
            const endMs = startMs + (imagingSeconds + overhead) * 1000
            if (endMs > f.endMs || !weatherCoverageOk(weather, startMs, endMs) ||
              !altitudeSessionCoverageOk(j.ra, j.dec, startMs, endMs) ||
              !moonFilterSessionOk(j.filter, j.ra, j.dec, startMs, endMs)) continue
            selected = { id: j.id, startMs, endMs, frames: n, exposureMin: n * 5 }
            break
          }
        }
        if (selected) break
      }
      if (selected) break
    }
    if (!selected) break
    blocks.push(selected)
    left.set(selected.id, left.get(selected.id)! - selected.frames)
    free = subtract(free, selected)
  }
  return blocks
}
function run(c: Case) {
  const now = new Date(c.now)
  const w = getTonightSchedulingWindow(now)
  const start = Math.max(now.getTime(), w.nauticalDuskUtc.getTime())
  const end = w.nauticalDawnUtc.getTime()
  const intervals = (pairs: Array<[number, number]>) => pairs.map(([a,b]) => ({
    startMs: Math.max(start, start + a * H), endMs: Math.min(end, start + b * H)
  })).filter(x => x.endMs > x.startMs)
  const weather = intervals(c.clear)
  let free0: Interval[] = [{ startMs: start, endMs: end }]
  for (const r of intervals(c.reserved ?? [])) free0 = subtract(free0, r)
  const jobs = orderedJobs(c)
  const planPan = (order: Job[]): Block[] => {
    let free = [...free0]
    const blocks: Block[] = []
    for (const [i,j] of order.entries()) {
      const plans = planTonightSubSessions(project(j, i, now), free, weather, now)
      for (const p of plans) {
        const frames = p.filterPlansTonight.reduce((s,f) => s + f.count, 0)
        const block = { id: j.id, startMs: Date.parse(p.plannedStartIso), endMs: Date.parse(p.plannedEndIso), frames, exposureMin: frames * 5 }
        blocks.push(block)
        free = subtract(free, block)
      }
    }
    return blocks
  }
  const pan = planPan(jobs)
  const byDue = [...jobs].sort((a,b) => a.dueHours - b.dueHours)
  const byAltitude = [...jobs].sort((a,b) => currentAltitudeDeg(b.ra,b.dec,new Date(start)) - currentAltitudeDeg(a.ra,a.dec,new Date(start)))
  const results = [
    ['PAN planner + effective order', pan],
    ['Fixed-block FIFO', fixedDispatch(jobs, free0, weather)],
    ['Fixed-block earliest deadline', fixedDispatch(byDue, free0, weather)],
    ['Fixed-block dusk altitude', fixedDispatch(byAltitude, free0, weather)],
    ...(c.move ? [['PAN planner before Move', planPan(c.jobs)] as const] : []),
  ] as const
  return { name: c.name, nightHours: +((end-start)/H).toFixed(2), effectiveOrder: jobs.map(j => j.id),
    results: results.map(([strategy, blocks]) => {
      const sorted = [...blocks].sort((a,b) => a.startMs-b.startMs)
      let overlap = 0, gateFailures = 0
      for (const [i,b] of sorted.entries()) {
        if (i && b.startMs < sorted[i-1]!.endMs) overlap++
        const j = jobs.find(x => x.id === b.id)!
        if (b.startMs < start || b.endMs > end ||
          !free0.some(f => b.startMs >= f.startMs && b.endMs <= f.endMs) ||
          !weatherCoverageOk(weather,b.startMs,b.endMs) ||
          !altitudeSessionCoverageOk(j.ra,j.dec,b.startMs,b.endMs) ||
          !moonFilterSessionOk(j.filter,j.ra,j.dec,b.startMs,b.endMs)) gateFailures++
      }
      const completed = jobs.filter(j => blocks.filter(b => b.id === j.id).reduce((s,b) => s+b.frames,0) >= j.frames).length
      const onTime = jobs.filter(j => blocks.filter(b => b.id === j.id).reduce((s,b) => s+b.frames,0) >= j.frames &&
        blocks.filter(b => b.id === j.id).every(b => b.endMs <= start + j.dueHours*H)).length
      const exposureMin = blocks.reduce((s,b) => s+b.exposureMin,0)
      const occupiedMin = blocks.reduce((s,b) => s+(b.endMs-b.startMs)/60000,0)
      return { strategy, exposureMin, occupiedMin: +occupiedMin.toFixed(1), overheadMin: +(occupiedMin-exposureMin).toFixed(1),
        sessions: blocks.length, completed, onTime, firstTarget: sorted[0]?.id ?? null, overlap, gateFailures, blocks: sorted }
    }) }
}
const output = cases.map(run)
const dir = join(process.cwd(), 'benchmarks/pan-scheduling')
mkdirSync(dir, { recursive: true })
writeFileSync(join(dir, 'results.json'), JSON.stringify(output, null, 2) + '\n')
for (const c of output) {
  console.log('\n' + c.name, c.effectiveOrder.join(' → '))
  console.table(c.results.map(({ blocks: _blocks, ...r }) => r))
}
