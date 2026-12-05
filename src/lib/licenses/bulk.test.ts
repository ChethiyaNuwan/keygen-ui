import { describe, expect, it } from 'vitest'
import type { License } from '@/lib/types/keygen'
import { bulkTargets, runBulk } from './bulk'
import { csvField, licensesToCsv } from './csv'

const lic = (id: string, attrs: Partial<License['attributes']> = {}, relationships: object = {}) =>
  ({ id, type: 'licenses', attributes: { status: 'ACTIVE', suspended: false, expiry: null, key: `KEY-${id}`, created: '2026-12-05T00:00:00Z', ...attrs }, relationships }) as unknown as License

describe('bulkTargets', () => {
  const all = [lic('a'), lic('b', { suspended: true, status: 'SUSPENDED' }), lic('c', { expiry: '2027-01-01T00:00:00Z' })]
  it('picks only the licenses each action applies to', () => {
    expect(bulkTargets(all, 'suspend').map((l) => l.id)).toEqual(['a', 'c'])
    expect(bulkTargets(all, 'reinstate').map((l) => l.id)).toEqual(['b'])
    expect(bulkTargets(all, 'renew').map((l) => l.id)).toEqual(['c'])
  })
})

describe('runBulk', () => {
  it('keeps going past failures and reports both', async () => {
    const r = await runBulk([1, 2, 3, 4, 5], async (n) => { if (n % 2 === 0) throw new Error(`no ${n}`) }, 2)
    expect(r.succeeded.sort()).toEqual([1, 3, 5])
    expect(r.failed.map((f) => f.item).sort()).toEqual([2, 4])
  })

  it('never runs more than the concurrency limit at once', async () => {
    let running = 0, peak = 0
    await runBulk(Array.from({ length: 10 }, (_, i) => i), async () => {
      running++; peak = Math.max(peak, running)
      await new Promise((r) => setTimeout(r, 5))
      running--
    }, 3)
    expect(peak).toBe(3)
  })

  it('handles an empty selection', async () => {
    expect(await runBulk([], async () => {})).toEqual({ succeeded: [], failed: [] })
  })
})

describe('csv', () => {
  it('quotes commas, quotes and line breaks', () => {
    expect(csvField('a,b')).toBe('"a,b"')
    expect(csvField('say "hi"')).toBe('"say ""hi"""')
    expect(csvField('two\nlines')).toBe('"two\nlines"')
    expect(csvField(null)).toBe('')
  })

  it('stops spreadsheet formulas in names', () => {
    expect(csvField('=HYPERLINK("x")')).toBe(`"'=HYPERLINK(""x"")"`)
    expect(csvField('-1')).toBe("'-1")
  })

  it('writes a header and one row per license, with owner email and policy name', () => {
    const csv = licensesToCsv(
      [lic('1', { name: 'Shop, Kandy' }, { owner: { data: { id: 'u1' } }, policy: { data: { id: 'p1' } }, machines: { meta: { count: 1 } } })],
      { owners: { u1: 'kandy@example.com' }, policies: { p1: 'Yearly' } },
    )
    const [header, row, end] = csv.split('\r\n')
    expect(header).toBe('Name,Key,Status,Suspended,Owner,Policy,Machines,Max machines,Expiry,Created,ID')
    expect(row).toBe('"Shop, Kandy",KEY-1,ACTIVE,no,kandy@example.com,Yearly,1,,,2026-12-05T00:00:00Z,1')
    expect(end).toBe('')
  })
})
