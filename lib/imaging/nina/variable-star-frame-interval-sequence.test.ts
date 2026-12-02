import assert from 'node:assert/strict'
import test from 'node:test'
import { buildNinaSequenceJson } from '@/lib/imaging/nina/sequence-json'

function findWaitTime(root: unknown): number | null {
  const stack: unknown[] = [root]
  while (stack.length) {
    const node = stack.pop()
    if (!node || typeof node !== 'object') continue
    if (Array.isArray(node)) {
      stack.push(...node)
      continue
    }
    const rec = node as Record<string, unknown>
    const t = typeof rec.$type === 'string' ? rec.$type : ''
    if (t.includes('WaitForTimeSpan') && typeof rec.Time === 'number') return rec.Time
    stack.push(...Object.values(rec))
  }
  return null
}

test('variable star sequence fills WaitForTimeSpan from frame interval minutes', () => {
  const json = JSON.parse(
    buildNinaSequenceJson({
      raHoursDecimal: 14.2,
      decDegDecimal: 20.1,
      filterName: 'G',
      exposureSeconds: 30,
      exposureCount: 1,
      templateKind: 'variable_star',
      variableStarFrameIntervalMinutes: 4,
      variableStarTargetAdu: 0.4,
    })
  )
  assert.equal(findWaitTime(json), 240)
})

test('variable star sequence defaults WaitForTimeSpan to 5 minutes', () => {
  const json = JSON.parse(
    buildNinaSequenceJson({
      raHoursDecimal: 14.2,
      decDegDecimal: 20.1,
      filterName: 'G',
      exposureSeconds: 30,
      exposureCount: 1,
      templateKind: 'variable_star',
    })
  )
  assert.equal(findWaitTime(json), 300)
})
