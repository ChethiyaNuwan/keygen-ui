'use client'

import { useState, useEffect, useCallback, useRef } from 'react'
import { getKeygenApi } from '@/lib/api'
import { License, KeygenListResponse, Product, User } from '@/lib/types/keygen'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Badge } from '@/components/ui/badge'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import {
  Search,
  Filter,
  MoreVertical,
  Key,
  Calendar,
  CalendarClock,
  ArrowUpDown,
  Activity,
  Pause,
  Play,
  Trash2,
  Edit,
  Copy,
  Download,
  X,
  Loader2,
  BadgeCheck,
  Eye,
} from 'lucide-react'
import { toast } from 'sonner'
import { handleLoadError, handleCrudError } from '@/lib/utils/error-handling'
import { formatDate } from '@/lib/utils/format'
import { StatusBadge, StatusTone } from '@/components/shared/status-badge'
import { PaginationControls } from '@/components/shared/pagination-controls'
import { TableSkeleton } from '@/components/shared/table-skeleton'
import { EmptyState } from '@/components/shared/empty-state'
import { useDebounce } from '@/hooks/use-debounce'
import { usePaginatedList } from '@/hooks/use-paginated-list'
import { CreateLicenseDialog } from './create-license-dialog'
import { ConfirmDialog } from '@/components/shared/confirm-dialog'
import { EditLicenseDialog } from './edit-license-dialog'
import { LicenseDetailsDialog } from './license-details-dialog'
import { GenerateActivationTokenDialog } from './generate-activation-token-dialog'
import { licenseActions } from '@/lib/licenses/actions'
import { formatSeats, licenseSeats } from '@/lib/licenses/seats'
import { bulkTargets, runBulk, type BulkAction } from '@/lib/licenses/bulk'
import { licensesToCsv } from '@/lib/licenses/csv'
import { Checkbox } from '@/components/ui/checkbox'
import {
  activeFilterCount,
  DEFAULT_LIST_STATE,
  EXPIRY_OPTIONS,
  toLicenseFilters,
  type ExpiryFilter,
  type LicenseListState,
  type SortOrder,
} from '@/lib/licenses/list-filters'

const SEARCH_DEBOUNCE_MS = 300

export function LicenseManagement() {
  const [searchTerm, setSearchTerm] = useState('')
  const [listState, setListState] = useState<LicenseListState>(DEFAULT_LIST_STATE)
  const setFilter = <K extends keyof LicenseListState>(key: K, value: LicenseListState[K]) =>
    setListState(prev => ({ ...prev, [key]: value }))
  const filtersActive = activeFilterCount(listState)
  // Links such as /licenses?expires=30d (from the dashboard) open filtered.
  // Read after mount: the server render has no URL to read.
  useEffect(() => {
    const expires = new URLSearchParams(window.location.search).get('expires')
    const option = EXPIRY_OPTIONS.find((o) => o.value === expires && o.value !== 'any')
    if (option) setListState(prev => ({ ...prev, expiry: option.value }))
  }, [])
  // Choices for the Product and Owner filters
  const [productOptions, setProductOptions] = useState<Product[]>([])
  const [ownerOptions, setOwnerOptions] = useState<User[]>([])
  const [deleteDialogOpen, setDeleteDialogOpen] = useState(false)
  const [deleting, setDeleting] = useState(false)
  const [editDialogOpen, setEditDialogOpen] = useState(false)
  const [detailsDialogOpen, setDetailsDialogOpen] = useState(false)
  const [tokenDialogOpen, setTokenDialogOpen] = useState(false)
  const [selectedLicense, setSelectedLicense] = useState<License | null>(null)

  // Search state
  const [isSearchMode, setIsSearchMode] = useState(false)
  const searchInputRef = useRef<HTMLInputElement>(null)
  const debouncedSearch = useDebounce(searchTerm, SEARCH_DEBOUNCE_MS)

  // Account-wide counts for the stats cards (independent of the current page/search)
  const [accountStats, setAccountStats] = useState({ active: 0, expired: 0, expiringSoon: 0, loading: true })

  const api = getKeygenApi()

  // Keyboard shortcut: Cmd/Ctrl+K to focus search
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key === 'k') {
        e.preventDefault()
        searchInputRef.current?.focus()
      }
      // Escape to clear search
      if (e.key === 'Escape' && document.activeElement === searchInputRef.current) {
        setSearchTerm('')
        searchInputRef.current?.blur()
      }
    }
    document.addEventListener('keydown', handleKeyDown)
    return () => document.removeEventListener('keydown', handleKeyDown)
  }, [])

  // Build search query from the search term.
  // Uses OR logic so any matching field returns results.
  const buildSearchQuery = useCallback((term: string) => {
    const query: Record<string, string> = {}
    if (term.length < 3) return query

    // Always search by name (ILIKE substring match)
    query.name = term

    // If it looks like a UUID, search by id
    const uuidPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-/i
    if (uuidPattern.test(term)) {
      query.id = term
    }

    // If it contains hyphens and uppercase (license key pattern), search by key
    if (term.includes('-') && /[A-F0-9]{4,}/.test(term)) {
      query.key = term
    }

    // If it looks like an email, search by user
    if (term.includes('@')) {
      query.user = term
    }

    return query
  }, [])

  // Unified fetcher: handles both search and browse modes
  const fetchLicenses = useCallback(async (page: number, pageSize: number): Promise<KeygenListResponse<License>> => {
    try {
      const searchQuery = debouncedSearch ? buildSearchQuery(debouncedSearch) : null
      const hasValidSearch = searchQuery && Object.keys(searchQuery).length > 0

      if (hasValidSearch) {
        // Server-side search via POST /search with pagination
        setIsSearchMode(true)
        return await api.search.search<License>({
          type: 'licenses',
          query: searchQuery,
          op: 'OR',
          page: { size: pageSize, number: page },
        })
      }

      // Normal paginated browsing
      setIsSearchMode(false)
      return await api.licenses.list({
        page: { size: pageSize, number: page },
        ...toLicenseFilters(listState),
      })
    } catch (error: unknown) {
      handleLoadError(error, 'licenses')
      return { data: [], meta: { count: 0 } }
    }
  }, [api.licenses, api.search, listState, debouncedSearch, buildSearchQuery])

  const {
    data: licenses,
    loading,
    page: currentPage,
    setPage: setCurrentPage,
    pageSize,
    setPageSize,
    totalCount,
    totalPages,
    reload: loadData,
  } = usePaginatedList<License>({
    fetcher: fetchLicenses,
    resetOn: [listState, debouncedSearch],
  })

  // Account-wide active/expired counts for the stats cards. These are separate
  // queries (limit: 1, status filter) so the numbers reflect all licenses, not
  // just the currently loaded page.
  const loadAccountStats = useCallback(async () => {
    try {
      setAccountStats(prev => ({ ...prev, loading: true }))
      const [activeResponse, expiredResponse, expiringResponse] = await Promise.all([
        api.licenses.list({ limit: 1, status: 'ACTIVE' }),
        api.licenses.list({ limit: 1, status: 'EXPIRED' }),
        api.licenses.list({ limit: 1, expiresWithin: '30d' }),
      ])
      setAccountStats({
        active: activeResponse.meta?.count ?? 0,
        expired: expiredResponse.meta?.count ?? 0,
        expiringSoon: expiringResponse.meta?.count ?? 0,
        loading: false,
      })
    } catch {
      setAccountStats(prev => ({ ...prev, loading: false }))
    }
  }, [api.licenses])

  useEffect(() => {
    Promise.all([
      api.products.list({ limit: 100 }),
      api.users.list({ limit: 100 }),
    ])
      .then(([products, users]) => {
        setProductOptions(products.data || [])
        setOwnerOptions(users.data || [])
      })
      .catch(() => {}) // the filters just offer fewer choices
  }, [api.products, api.users])

  useEffect(() => {
    loadAccountStats()
  }, [loadAccountStats])

  // Refresh handler — used after CRUD operations
  const handleRefresh = useCallback(async () => {
    await Promise.all([loadData(), loadAccountStats()])
  }, [loadData, loadAccountStats])

  // Selection is per page: a new page, filter or search starts it over.
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set())
  useEffect(() => { setSelectedIds(new Set()) }, [licenses])
  const selected = licenses.filter((l) => selectedIds.has(l.id))
  const allOnPageSelected = licenses.length > 0 && selected.length === licenses.length
  const toggleSelected = (id: string, on: boolean) =>
    setSelectedIds((prev) => { const next = new Set(prev); if (on) next.add(id); else next.delete(id); return next })
  const toggleAll = (on: boolean) => setSelectedIds(on ? new Set(licenses.map((l) => l.id)) : new Set())

  const [bulkConfirm, setBulkConfirm] = useState<BulkAction | null>(null)
  const [bulkRunning, setBulkRunning] = useState(false)
  const BULK_VERB: Record<BulkAction, { label: string; past: string; run: (id: string) => Promise<unknown> }> = {
    suspend: { label: 'Suspend', past: 'suspended', run: (id) => api.licenses.suspend(id) },
    reinstate: { label: 'Reinstate', past: 'reinstated', run: (id) => api.licenses.reinstate(id) },
    renew: { label: 'Renew', past: 'renewed', run: (id) => api.licenses.renew(id) },
  }

  const runBulkAction = async (action: BulkAction) => {
    const targets = bulkTargets(selected, action)
    const verb = BULK_VERB[action]
    setBulkRunning(true)
    try {
      const { succeeded, failed } = await runBulk(targets, (l) => verb.run(l.id))
      if (failed.length === 0) {
        toast.success(`${succeeded.length} license${succeeded.length === 1 ? '' : 's'} ${verb.past}`)
      } else {
        toast.error(`${failed.length} of ${targets.length} could not be ${verb.past}`, {
          description: failed.slice(0, 3).map((f) => f.item.attributes.name || f.item.attributes.key.slice(0, 13)).join(', ') + (failed.length > 3 ? '…' : ''),
        })
      }
      await handleRefresh()
    } finally {
      setBulkRunning(false)
      setBulkConfirm(null)
    }
  }

  const [exporting, setExporting] = useState(false)
  const exportCsv = async () => {
    setExporting(true)
    try {
      let rows: License[]
      if (selected.length > 0) {
        rows = selected
      } else if (isSearchMode) {
        rows = licenses // search results are not filterable server-side
      } else {
        rows = []
        for (let page = 1; ; page++) {
          const res = await api.licenses.list({ ...toLicenseFilters(listState), page: { size: 100, number: page } })
          rows.push(...(res.data || []))
          if (!res.data || res.data.length < 100) break
        }
      }
      const policies = await api.policies.list({ limit: 100 }).then((r) => r.data || []).catch(() => [])
      const csv = licensesToCsv(rows, {
        owners: Object.fromEntries(ownerOptions.map((u) => [u.id, u.attributes.email])),
        policies: Object.fromEntries(policies.map((p) => [p.id, p.attributes.name])),
      })
      // The BOM makes Excel read the file as UTF-8.
      const url = URL.createObjectURL(new Blob(['\uFEFF' + csv], { type: 'text/csv;charset=utf-8' }))
      const a = document.createElement('a')
      a.href = url
      a.download = `licenses-${new Date().toISOString().slice(0, 10)}.csv`
      a.click()
      URL.revokeObjectURL(url)
      toast.success(`Exported ${rows.length} license${rows.length === 1 ? '' : 's'}`)
    } catch (error: unknown) {
      handleLoadError(error, 'licenses')
    } finally {
      setExporting(false)
    }
  }

  const getLicenseStatusTone = (status: string): StatusTone => {
    switch (status.toLowerCase()) {
      case 'active': return 'success'
      case 'suspended': return 'warning'
      case 'expiring': return 'warning'
      case 'expired': return 'danger'
      case 'banned': return 'danger'
      default: return 'neutral'
    }
  }

  /**
   * Asks the server whether the licence is usable right now, and shows why not
   * if it isn't (EXPIRED, SUSPENDED, TOO_MANY_MACHINES, …). The status column
   * alone does not explain, say, an active licence that has used up its seats.
   */
  const handleValidateLicense = async (license: License) => {
    try {
      const result = await api.licenses.validate(license.id)
      const meta = result.meta

      if (meta?.valid) {
        toast.success(`Valid — ${meta.detail}`)
      } else {
        toast.warning(`Not valid — ${meta?.detail ?? 'unknown reason'}`, {
          description: meta?.code,
        })
      }
    } catch (error: unknown) {
      handleCrudError(error, 'update', 'License', { customMessage: 'Failed to validate license' })
    }
  }

  const handleSuspendLicense = async (license: License) => {
    try {
      await api.licenses.suspend(license.id)
      await handleRefresh()
      toast.success('License suspended successfully')
    } catch (error: unknown) {
      handleCrudError(error, 'update', 'License', { customMessage: 'Failed to suspend license' })
    }
  }

  const handleReinstateLicense = async (license: License) => {
    try {
      await api.licenses.reinstate(license.id)
      await handleRefresh()
      toast.success('License reinstated successfully')
    } catch (error: unknown) {
      handleCrudError(error, 'update', 'License', { customMessage: 'Failed to reinstate license' })
    }
  }

  const handleRenewLicense = async (license: License) => {
    try {
      await api.licenses.renew(license.id)
      await handleRefresh()
      toast.success('License renewed successfully')
    } catch (error: unknown) {
      handleCrudError(error, 'update', 'License', { customMessage: 'Failed to renew license' })
    }
  }

  const copyLicenseKey = (key: string) => {
    navigator.clipboard.writeText(key)
    toast.success('License key copied to clipboard')
  }

  const handleDeleteLicense = (license: License) => {
    setSelectedLicense(license)
    setDeleteDialogOpen(true)
  }

  const confirmDeleteLicense = async () => {
    if (!selectedLicense) return
    try {
      setDeleting(true)
      await api.licenses.delete(selectedLicense.id)
      toast.success('License deleted successfully')
      setDeleteDialogOpen(false)
      await handleRefresh()
    } catch (error: unknown) {
      handleCrudError(error, 'delete', 'License', {
        onNotFound: () => { setDeleteDialogOpen(false); handleRefresh() },
        customMessage: 'Cannot delete license - it may be in use or have active machines',
      })
    } finally {
      setDeleting(false)
    }
  }

  const handleEditLicense = (license: License) => {
    setSelectedLicense(license)
    setEditDialogOpen(true)
  }

  const handleViewDetails = (license: License) => {
    setSelectedLicense(license)
    setDetailsDialogOpen(true)
  }

  const handleGenerateToken = (license: License) => {
    setSelectedLicense(license)
    setTokenDialogOpen(true)
  }

  const clearSearch = () => {
    setSearchTerm('')
    setCurrentPage(1)
    searchInputRef.current?.focus()
  }

  return (
    <div className="space-y-6 px-4 lg:px-6">
      {/* Header */}
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-3xl font-bold tracking-tight">Licenses</h1>
          <p className="text-muted-foreground">
            Manage and monitor your software licenses
          </p>
        </div>
        <CreateLicenseDialog onLicenseCreated={handleRefresh} />
      </div>

      {/* Stats Cards */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
        <Card>
          <CardHeader className="flex min-h-[3.25rem] flex-row items-start justify-between space-y-0 pb-2">
            <CardTitle className="text-sm font-medium">Total Licenses</CardTitle>
            <Key className="h-4 w-4 text-muted-foreground" />
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold">{totalCount}</div>
            <p className="text-xs text-muted-foreground">
              {isSearchMode ? `${totalCount} matching search` : filtersActive > 0 ? 'Matching filters' : 'All licenses'}
            </p>
          </CardContent>
        </Card>
        <Card>
          <CardHeader className="flex min-h-[3.25rem] flex-row items-start justify-between space-y-0 pb-2">
            <CardTitle className="text-sm font-medium">In use</CardTitle>
            <Activity className="h-4 w-4 text-muted-foreground" />
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold">{accountStats.loading ? '...' : accountStats.active}</div>
            {/* Keygen's ACTIVE filter: created, validated or checked out in the
                last 90 days. It is not the ACTIVE status, so it includes
                expired and suspended licenses that are still being used. */}
            <p className="text-xs text-muted-foreground">Created or used in the last 90 days</p>
          </CardContent>
        </Card>
        <Card>
          <CardHeader className="flex min-h-[3.25rem] flex-row items-start justify-between space-y-0 pb-2">
            <CardTitle className="text-sm font-medium">Expired</CardTitle>
            <Calendar className="h-4 w-4 text-muted-foreground" />
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold">{accountStats.loading ? '...' : accountStats.expired}</div>
            <p className="text-xs text-muted-foreground">Need renewal</p>
          </CardContent>
        </Card>
        <Card
          role="button"
          tabIndex={0}
          title="Show these licenses"
          className="cursor-pointer transition-colors hover:bg-muted/40"
          onClick={() => setFilter('expiry', '30d')}
          onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); setFilter('expiry', '30d') } }}
        >
          <CardHeader className="flex min-h-[3.25rem] flex-row items-start justify-between space-y-0 pb-2">
            <CardTitle className="text-sm font-medium">Expiring in 30 days</CardTitle>
            <CalendarClock className="h-4 w-4 text-muted-foreground" />
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold">{accountStats.loading ? '...' : accountStats.expiringSoon}</div>
            <p className="text-xs text-muted-foreground">Due for renewal soon</p>
          </CardContent>
        </Card>
      </div>

      {/* Search and Filters */}
      <div className="flex flex-wrap items-center gap-3">
        <div className="relative basis-full sm:basis-auto flex-1 sm:max-w-md">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
          <Input
            ref={searchInputRef}
            placeholder="Search by key, name, or ID..."
            value={searchTerm}
            onChange={(e) => {
              setSearchTerm(e.target.value)
              setCurrentPage(1)
            }}
            className="pl-9 pr-20"
          />
          {searchTerm ? (
            <Button
              variant="ghost"
              size="sm"
              onClick={clearSearch}
              className="absolute right-1 top-1/2 -translate-y-1/2 h-7 px-2 text-muted-foreground hover:text-foreground"
            >
              <X className="h-3.5 w-3.5" />
            </Button>
          ) : (
            <kbd className="pointer-events-none absolute right-2 top-1/2 -translate-y-1/2 hidden h-5 select-none items-center gap-1 rounded border bg-muted px-1.5 font-mono text-[10px] font-medium text-muted-foreground sm:flex">
              <span className="text-xs">⌘</span>K
            </kbd>
          )}
          {isSearchMode && loading && (
            <Loader2 className="absolute right-10 top-1/2 -translate-y-1/2 h-4 w-4 animate-spin text-muted-foreground" />
          )}
        </div>
        <Select value={listState.status} onValueChange={(v) => setFilter('status', v as LicenseListState['status'])}>
          <SelectTrigger className="min-w-0 flex-1 sm:w-[150px] sm:flex-none">
            <Filter className="mr-2 h-4 w-4" />
            <SelectValue placeholder="Filter by status" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">All Status</SelectItem>
            <SelectItem value="ACTIVE">Active</SelectItem>
            <SelectItem value="SUSPENDED">Suspended</SelectItem>
            <SelectItem value="EXPIRED">Expired</SelectItem>
            <SelectItem value="EXPIRING">Expiring</SelectItem>
            <SelectItem value="INACTIVE">Inactive</SelectItem>
            <SelectItem value="BANNED">Banned</SelectItem>
          </SelectContent>
        </Select>
        <Select value={listState.product} onValueChange={(v) => setFilter('product', v)}>
          <SelectTrigger className="min-w-0 flex-1 sm:w-[170px] sm:flex-none" aria-label="Filter by product">
            <SelectValue placeholder="All products" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">All products</SelectItem>
            {productOptions.map((p) => (
              <SelectItem key={p.id} value={p.id}>{p.attributes.name}</SelectItem>
            ))}
          </SelectContent>
        </Select>
        <Select value={listState.owner} onValueChange={(v) => setFilter('owner', v)}>
          <SelectTrigger className="min-w-0 flex-1 sm:w-[190px] sm:flex-none" aria-label="Filter by owner">
            <SelectValue placeholder="All owners" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">All owners</SelectItem>
            {ownerOptions.map((u) => (
              <SelectItem key={u.id} value={u.id}>{u.attributes.email}</SelectItem>
            ))}
          </SelectContent>
        </Select>
        <Select value={listState.expiry} onValueChange={(v) => setFilter('expiry', v as ExpiryFilter)}>
          <SelectTrigger className="min-w-0 flex-1 sm:w-[200px] sm:flex-none" aria-label="Filter by expiry">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {EXPIRY_OPTIONS.map((o) => (
              <SelectItem key={o.value} value={o.value}>{o.label}</SelectItem>
            ))}
          </SelectContent>
        </Select>
        <Select value={listState.sort} onValueChange={(v) => setFilter('sort', v as SortOrder)}>
          {/* Keygen can only sort by creation date */}
          <SelectTrigger className="min-w-0 flex-1 sm:w-[170px] sm:flex-none" aria-label="Sort">
            <ArrowUpDown className="mr-2 h-4 w-4" />
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="newest">Newest first</SelectItem>
            <SelectItem value="oldest">Oldest first</SelectItem>
          </SelectContent>
        </Select>
        {filtersActive > 0 && (
          <Button variant="ghost" size="sm" onClick={() => setListState(prev => ({ ...DEFAULT_LIST_STATE, sort: prev.sort }))}>
            <X className="mr-1 h-3.5 w-3.5" />
            Clear filters ({filtersActive})
          </Button>
        )}
      </div>
      {isSearchMode && filtersActive > 0 && (
        <p className="-mt-3 text-xs text-muted-foreground">Filters are not applied while searching.</p>
      )}

      {/* Licenses Table */}
      <Card>
        <CardHeader className="pb-3">
          <div className="flex items-center justify-between">
            <div>
              <CardTitle>License List</CardTitle>
              <CardDescription>
                {isSearchMode
                  ? `${totalCount} result${totalCount !== 1 ? 's' : ''} for "${debouncedSearch}"`
                  : `${totalCount} license${totalCount !== 1 ? 's' : ''} total`
                }
              </CardDescription>
            </div>
            <div className="flex items-center gap-2">
              {isSearchMode && (
                <Badge variant="secondary" className="text-xs">
                  Search results
                </Badge>
              )}
              <Button variant="outline" size="sm" onClick={exportCsv} disabled={exporting || totalCount === 0}>
                {exporting ? <Loader2 className="mr-1 h-3.5 w-3.5 animate-spin" /> : <Download className="mr-1 h-3.5 w-3.5" />}
                {selected.length > 0 ? `Export ${selected.length} selected` : 'Export CSV'}
              </Button>
            </div>
          </div>
          {selected.length > 0 && (
            <div className="mt-3 flex flex-wrap items-center gap-2 rounded-md border bg-muted/40 px-3 py-2 text-sm" role="toolbar" aria-label="Bulk actions">
              <span className="mr-1 font-medium">{selected.length} selected</span>
              {(['suspend', 'reinstate', 'renew'] as const).map((action) => {
                const n = bulkTargets(selected, action).length
                return (
                  <Button key={action} size="sm" variant="outline" disabled={n === 0 || bulkRunning} onClick={() => setBulkConfirm(action)}>
                    {BULK_VERB[action].label} ({n})
                  </Button>
                )
              })}
              <Button size="sm" variant="ghost" onClick={() => toggleAll(false)}>Clear</Button>
            </div>
          )}
        </CardHeader>
        <CardContent className="px-0">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead className="w-10 pl-6">
                  <Checkbox
                    aria-label="Select all on this page"
                    checked={allOnPageSelected ? true : selected.length > 0 ? 'indeterminate' : false}
                    onCheckedChange={(v) => toggleAll(v === true)}
                  />
                </TableHead>
                <TableHead>License Key</TableHead>
                <TableHead>Name</TableHead>
                <TableHead>Status</TableHead>
                <TableHead>Seats</TableHead>
                <TableHead>Expiry</TableHead>
                <TableHead>Created</TableHead>
                <TableHead className="w-[70px] pr-6">Actions</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {loading ? (
                <TableSkeleton rows={Math.min(pageSize, 10)} columns={8} />
              ) : licenses.length > 0 ? (
                licenses.map((license) => (
                  <TableRow key={license.id} className="group" data-state={selectedIds.has(license.id) ? 'selected' : undefined}>
                    <TableCell className="pl-6">
                      <Checkbox
                        aria-label={`Select ${license.attributes.name || license.attributes.key}`}
                        checked={selectedIds.has(license.id)}
                        onCheckedChange={(v) => toggleSelected(license.id, v === true)}
                      />
                    </TableCell>
                    <TableCell>
                      <div className="flex items-center gap-2">
                        <code className="text-sm bg-muted px-1.5 py-0.5 rounded font-mono">
                          {license.attributes.key.substring(0, 20)}...
                        </code>
                        <Button
                          variant="ghost"
                          size="sm"
                          className="h-6 w-6 p-0 opacity-0 group-hover:opacity-100 transition-opacity"
                          onClick={() => copyLicenseKey(license.attributes.key)}
                        >
                          <Copy className="h-3 w-3" />
                        </Button>
                      </div>
                    </TableCell>
                    <TableCell className="font-medium">
                      {license.attributes.name || (
                        <span className="text-muted-foreground italic">Unnamed</span>
                      )}
                    </TableCell>
                    <TableCell>
                      <StatusBadge tone={getLicenseStatusTone(license.attributes.status)}>
                        {license.attributes.status.toLowerCase()}
                      </StatusBadge>
                    </TableCell>
                    <TableCell>
                      {(() => {
                        const seats = licenseSeats(license)
                        return (
                          <span
                            className={`tabular-nums ${seats.full ? 'font-medium text-amber-600 dark:text-amber-400' : ''}`}
                            title={seats.max === null ? 'Machines in use (no limit)' : seats.full ? 'Every seat is in use' : 'Machines in use / seat limit'}
                          >
                            {formatSeats(seats)}
                          </span>
                        )
                      })()}
                    </TableCell>
                    <TableCell>
                      {license.attributes.expiry
                        ? formatDate(license.attributes.expiry)
                        : <span className="text-muted-foreground">Never</span>
                      }
                    </TableCell>
                    <TableCell className="text-muted-foreground">
                      {formatDate(license.attributes.created)}
                    </TableCell>
                    <TableCell className="pr-6">
                      <DropdownMenu>
                        <DropdownMenuTrigger asChild>
                          <Button variant="ghost" size="sm" className="h-7 w-7 p-0">
                            <MoreVertical className="h-4 w-4" />
                          </Button>
                        </DropdownMenuTrigger>
                        <DropdownMenuContent align="end">
                          <DropdownMenuLabel>Actions</DropdownMenuLabel>
                          <DropdownMenuSeparator />
                          <DropdownMenuItem onClick={() => handleViewDetails(license)}>
                            <Eye className="mr-2 h-4 w-4" />
                            View Details
                          </DropdownMenuItem>
                          <DropdownMenuItem onClick={() => handleEditLicense(license)}>
                            <Edit className="mr-2 h-4 w-4" />
                            Edit License
                          </DropdownMenuItem>
                          <DropdownMenuItem onClick={() => handleValidateLicense(license)}>
                            <BadgeCheck className="mr-2 h-4 w-4" />
                            Validate
                          </DropdownMenuItem>
                          <DropdownMenuItem onClick={() => handleGenerateToken(license)}>
                            <Download className="mr-2 h-4 w-4" />
                            Generate Token
                          </DropdownMenuItem>
                          {licenseActions(license).suspend && (
                            <DropdownMenuItem
                              onClick={() => handleSuspendLicense(license)}
                            >
                              <Pause className="mr-2 h-4 w-4" />
                              Suspend
                            </DropdownMenuItem>
                          )}
                          {licenseActions(license).reinstate && (
                            <DropdownMenuItem
                              onClick={() => handleReinstateLicense(license)}
                            >
                              <Play className="mr-2 h-4 w-4" />
                              Reinstate
                            </DropdownMenuItem>
                          )}
                          {licenseActions(license).renew && (
                            <DropdownMenuItem
                              onClick={() => handleRenewLicense(license)}
                            >
                              <Calendar className="mr-2 h-4 w-4" />
                              Renew
                            </DropdownMenuItem>
                          )}
                          <DropdownMenuSeparator />
                          <DropdownMenuItem
                            onClick={() => handleDeleteLicense(license)}
                            className="text-destructive"
                          >
                            <Trash2 className="mr-2 h-4 w-4" />
                            Delete
                          </DropdownMenuItem>
                        </DropdownMenuContent>
                      </DropdownMenu>
                    </TableCell>
                  </TableRow>
                ))
              ) : (
                <EmptyState
                  icon={Key}
                  colSpan={8}
                  title="No licenses found"
                  description={
                    searchTerm || filtersActive > 0
                      ? 'Try adjusting your search or filters'
                      : 'Get started by creating your first license'
                  }
                />
              )}
            </TableBody>
          </Table>

          {/* Pagination */}
          {!loading && (
            <PaginationControls
              currentPage={currentPage}
              pageSize={pageSize}
              totalCount={totalCount}
              totalPages={totalPages}
              onPageChange={setCurrentPage}
              onPageSizeChange={setPageSize}
            />
          )}
        </CardContent>
      </Card>

      {/* Delete Dialog */}
      {selectedLicense && (
        <ConfirmDialog
          open={deleteDialogOpen}
          onOpenChange={setDeleteDialogOpen}
          title="Delete License"
          description={
            <>
              This will permanently remove{' '}
              <code className="px-1 py-0.5 bg-muted rounded text-xs font-mono">
                {selectedLicense.attributes.name || selectedLicense.attributes.key.substring(0, 20) + '...'}
              </code>{' '}
              and automatically delete all associated machines. Users will lose access
              immediately and cannot reactivate using this license key.
            </>
          }
          confirmLabel="Delete License"
          destructive
          loading={deleting}
          onConfirm={confirmDeleteLicense}
        />
      )}

      {/* Edit Dialog */}
      {selectedLicense && (
        <EditLicenseDialog
          license={selectedLicense}
          open={editDialogOpen}
          onOpenChange={setEditDialogOpen}
          onLicenseUpdated={handleRefresh}
        />
      )}

      {/* Details Dialog */}
      {selectedLicense && (
        <LicenseDetailsDialog
          license={selectedLicense}
          open={detailsDialogOpen}
          onOpenChange={setDetailsDialogOpen}
          onLicenseUpdated={handleRefresh}
        />
      )}

      {/* Generate Activation Token Dialog */}
      {selectedLicense && (
        <GenerateActivationTokenDialog
          license={selectedLicense}
          open={tokenDialogOpen}
          onOpenChange={setTokenDialogOpen}
        />
      )}

      {/* Bulk action confirmation */}
      {bulkConfirm && (() => {
        const n = bulkTargets(selected, bulkConfirm).length
        const skipped = selected.length - n
        const why: Record<BulkAction, string> = {
          suspend: 'already suspended',
          reinstate: 'not suspended',
          renew: 'no expiry to extend',
        }
        return (
          <ConfirmDialog
            open
            onOpenChange={(open) => { if (!open && !bulkRunning) setBulkConfirm(null) }}
            title={`${BULK_VERB[bulkConfirm].label} ${n} license${n === 1 ? '' : 's'}?`}
            description={[
              bulkConfirm === 'suspend' && 'Suspended licenses fail validation until reinstated.',
              bulkConfirm === 'renew' && 'Each license is extended by its policy\'s duration.',
              skipped > 0 && `${skipped} selected license${skipped === 1 ? '' : 's'} will be skipped (${why[bulkConfirm]}).`,
            ].filter(Boolean).join(' ')}
            confirmLabel={BULK_VERB[bulkConfirm].label}
            destructive={bulkConfirm === 'suspend'}
            loading={bulkRunning}
            onConfirm={() => runBulkAction(bulkConfirm)}
          />
        )
      })()}
    </div>
  )
}
