import type { License } from '@/lib/types/keygen'
import { licenseSeats } from './seats'

/** Quotes a CSV field when it holds a comma, quote or line break. */
export function csvField(value: unknown): string {
  const s = value === null || value === undefined ? '' : String(value)
  // A leading = + - @ makes spreadsheets run the cell as a formula.
  const safe = /^[=+\-@\t\r]/.test(s) ? `'${s}` : s
  return /[",\r\n]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe
}

const relId = (license: License, name: string) =>
  (license.relationships?.[name as keyof License['relationships']] as { data?: { id?: string } | null } | undefined)?.data?.id

export interface CsvLookups {
  /** user id -> email */
  owners?: Record<string, string>
  /** policy id -> name */
  policies?: Record<string, string>
}

/** One row per license, with a header, CRLF line endings (what Excel expects). */
export function licensesToCsv(licenses: License[], lookups: CsvLookups = {}): string {
  const header = ['Name', 'Key', 'Status', 'Suspended', 'Owner', 'Policy', 'Machines', 'Max machines', 'Expiry', 'Created', 'ID']
  const rows = licenses.map((l) => {
    const seats = licenseSeats(l)
    const owner = relId(l, 'owner')
    const policy = relId(l, 'policy')
    return [
      l.attributes.name,
      l.attributes.key,
      l.attributes.status,
      l.attributes.suspended ? 'yes' : 'no',
      owner ? lookups.owners?.[owner] ?? owner : '',
      policy ? lookups.policies?.[policy] ?? policy : '',
      seats.used,
      seats.max ?? '',
      l.attributes.expiry ?? '',
      l.attributes.created,
      l.id,
    ]
  })
  return [header, ...rows].map((r) => r.map(csvField).join(',')).join('\r\n') + '\r\n'
}
