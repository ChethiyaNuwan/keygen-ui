import { describe, expect, it } from 'vitest'
import { activeFilterCount, DEFAULT_LIST_STATE, toLicenseFilters } from './list-filters'

describe('toLicenseFilters', () => {
  it('sends nothing for the defaults', () => {
    expect(toLicenseFilters(DEFAULT_LIST_STATE)).toEqual({})
  })

  it('maps every dropdown to its Keygen filter', () => {
    expect(toLicenseFilters({ status: 'SUSPENDED', product: 'p1', owner: 'u1', expiry: '30d', sort: 'oldest' })).toEqual({
      status: 'SUSPENDED', product: 'p1', owner: 'u1', expiresWithin: '30d', order: 'asc',
    })
  })

  it('"Already expired" is the expired filter, not an expiry window', () => {
    expect(toLicenseFilters({ ...DEFAULT_LIST_STATE, expiry: 'expired' })).toEqual({ expired: true })
  })
})

describe('activeFilterCount', () => {
  it('counts filters but not the sort order', () => {
    expect(activeFilterCount(DEFAULT_LIST_STATE)).toBe(0)
    expect(activeFilterCount({ ...DEFAULT_LIST_STATE, sort: 'oldest' })).toBe(0)
    expect(activeFilterCount({ ...DEFAULT_LIST_STATE, product: 'p1', expiry: '7d' })).toBe(2)
  })
})
