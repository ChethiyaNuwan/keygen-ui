import type { License, LicenseFilters } from '@/lib/types/keygen'

export type ExpiryFilter = 'any' | '7d' | '30d' | '90d' | 'expired'
export type SortOrder = 'newest' | 'oldest'

export interface LicenseListState {
  status: 'all' | License['attributes']['status']
  product: string // 'all' or a product id
  owner: string // 'all' or a user id
  expiry: ExpiryFilter
  sort: SortOrder
}

export const DEFAULT_LIST_STATE: LicenseListState = {
  status: 'all',
  product: 'all',
  owner: 'all',
  expiry: 'any',
  sort: 'newest',
}

export const EXPIRY_OPTIONS: { value: ExpiryFilter; label: string }[] = [
  { value: 'any', label: 'Any expiry' },
  { value: '7d', label: 'Expires within 7 days' },
  { value: '30d', label: 'Expires within 30 days' },
  { value: '90d', label: 'Expires within 90 days' },
  { value: 'expired', label: 'Already expired' },
]

/** The dropdowns' state as Keygen list filters. */
export function toLicenseFilters(state: LicenseListState): LicenseFilters {
  const filters: LicenseFilters = {}
  if (state.status !== 'all') filters.status = state.status
  if (state.product !== 'all') filters.product = state.product
  if (state.owner !== 'all') filters.owner = state.owner
  if (state.expiry === 'expired') filters.expired = true
  else if (state.expiry !== 'any') filters.expiresWithin = state.expiry
  // Keygen sorts by creation date only, newest first unless told otherwise.
  if (state.sort === 'oldest') filters.order = 'asc'
  return filters
}

/** How many filters differ from the defaults (sort is not a filter). */
export function activeFilterCount(state: LicenseListState): number {
  return (['status', 'product', 'owner', 'expiry'] as const)
    .filter((k) => state[k] !== DEFAULT_LIST_STATE[k]).length
}
