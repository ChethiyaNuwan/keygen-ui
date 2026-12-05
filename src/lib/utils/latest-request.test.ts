import { describe, expect, it } from 'vitest'
import { latestRequestGate } from './latest-request'

describe('latestRequestGate', () => {
  it('lets only the newest request apply, whatever order they finish in', async () => {
    const gate = latestRequestGate()
    const applied: string[] = []
    const run = async (name: string, ms: number) => {
      const ticket = gate.begin()
      await new Promise((r) => setTimeout(r, ms))
      if (gate.isLatest(ticket)) applied.push(name)
    }
    // The unfiltered list is slow; the filtered one, started after it, is fast.
    await Promise.all([run('unfiltered', 30), run('filtered', 5)])
    expect(applied).toEqual(['filtered'])
  })

  it('a lone request applies', () => {
    const gate = latestRequestGate()
    expect(gate.isLatest(gate.begin())).toBe(true)
  })
})
