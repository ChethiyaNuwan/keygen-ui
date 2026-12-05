import { describe, expect, it } from 'vitest'
import type { License } from '@/lib/types/keygen'
import { formatDaysLeft, soonestExpiring } from './expiring'

// Local times, so the calendar-day counts hold in any time zone
const now = new Date(2026, 11, 5, 10, 0)
const at = (d: number, h: number) => new Date(2026, 11, d, h, 0).toISOString()
const lic = (id: string, expiry: string | null) =>
  ({ id, type: 'licenses', attributes: { expiry, status: 'ACTIVE', suspended: false } }) as unknown as License

describe('soonestExpiring', () => {
  it('sorts by expiry, soonest first, and skips expired and perpetual licenses', () => {
    const out = soonestExpiring([
      lic('later', at(25, 10)),
      lic('perpetual', null),
      lic('gone', at(1, 10)),
      lic('soon', at(6, 9)),
    ], now)
    expect(out.map((e) => e.license.id)).toEqual(['soon', 'later'])
  })

  it('counts calendar days: later today is 0, any time tomorrow is 1', () => {
    const days = soonestExpiring([
      lic('today', at(5, 23)),
      lic('early tomorrow', at(6, 1)),
      lic('late tomorrow', at(6, 22)),
      lic('week', at(12, 9)),
    ], now).map((e) => e.daysLeft)
    expect(days).toEqual([0, 1, 1, 7])
  })
})

describe('formatDaysLeft', () => {
  it.each([[0, 'today'], [1, 'tomorrow'], [5, 'in 5 days']])('%i -> %s', (d, s) => {
    expect(formatDaysLeft(d)).toBe(s)
  })
})
