import type { License } from '@/lib/types/keygen'
import { licenseActions } from './actions'

export type BulkAction = 'suspend' | 'reinstate' | 'renew'

/** The selected licenses an action can apply to (e.g. only suspended ones reinstate). */
export function bulkTargets(licenses: License[], action: BulkAction): License[] {
  return licenses.filter((l) => licenseActions(l)[action])
}

export interface BulkResult<T> {
  succeeded: T[]
  failed: { item: T; error: unknown }[]
}

/**
 * Runs `fn` over every item, a few at a time so Keygen's rate limit isn't
 * hit, and collects failures instead of stopping at the first one.
 */
export async function runBulk<T>(items: T[], fn: (item: T) => Promise<unknown>, concurrency = 4): Promise<BulkResult<T>> {
  const result: BulkResult<T> = { succeeded: [], failed: [] }
  let next = 0
  const worker = async () => {
    while (next < items.length) {
      const item = items[next++]
      try {
        await fn(item)
        result.succeeded.push(item)
      } catch (error) {
        result.failed.push({ item, error })
      }
    }
  }
  await Promise.all(Array.from({ length: Math.min(concurrency, items.length) }, worker))
  return result
}
