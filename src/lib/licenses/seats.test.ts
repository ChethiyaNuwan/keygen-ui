import { describe, expect, it } from 'vitest'
import type { License } from '@/lib/types/keygen'
import { formatSeats, licenseSeats } from './seats'

const license = (count: number | undefined, maxMachines?: number | null) =>
  ({
    id: 'l', type: 'licenses',
    attributes: { status: 'ACTIVE', suspended: false, maxMachines },
    relationships: count === undefined ? {} : { machines: { meta: { count } } },
  }) as unknown as License

describe('licenseSeats', () => {
  it('reads machines in use from the machines relationship', () => {
    expect(licenseSeats(license(1, 2))).toEqual({ used: 1, max: 2, full: false })
    expect(formatSeats(licenseSeats(license(1, 2)))).toBe('1 / 2')
  })

  it('is full once every seat is taken', () => {
    expect(licenseSeats(license(2, 2)).full).toBe(true)
  })

  it('has no limit when the license sets none', () => {
    expect(licenseSeats(license(3, null))).toEqual({ used: 3, max: null, full: false })
    expect(formatSeats(licenseSeats(license(3, null)))).toBe('3')
  })

  it('counts 0 when Keygen sent no machine count', () => {
    expect(licenseSeats(license(undefined, 1)).used).toBe(0)
  })
})
