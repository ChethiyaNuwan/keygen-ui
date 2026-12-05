/**
 * Lets only the most recent of overlapping async requests apply its result.
 * Call begin() before each request; when it resolves, apply the result only
 * if isLatest(ticket) still holds.
 */
export function latestRequestGate() {
  let current = 0
  return {
    begin: () => ++current,
    isLatest: (ticket: number) => ticket === current,
  }
}
