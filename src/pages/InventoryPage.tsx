import { useMemo, useState } from 'react'
import { useNavigate, useSearchParams } from 'react-router-dom'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { ArrowUpDown, Boxes, Eye, RefreshCw, Search, SlidersHorizontal } from 'lucide-react'
import { toast } from 'sonner'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardContent } from '@/components/ui/card'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { EmptyState } from '@/components/ui/empty-state'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { NativeSelect } from '@/components/ui/select'
import { Skeleton } from '@/components/ui/skeleton'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table'
import { useAuth } from '@/contexts/AuthContext'
import { daysUntil, formatCurrency, formatDate, formatDateTime } from '@/lib/utils'
import {
  adjustInventoryBatch,
  fetchCategories,
  fetchInventoryMovements,
  fetchInventorySummaries,
  type InventoryStatus,
  type ProductInventorySummary,
} from '@/services/inventoryService'
import type { InventoryBatch } from '@/types/database'

const PAGE_SIZE = 12

export function InventoryPage() {
  const { activeStore, canAdjustStock, canManageRestocking } = useAuth()
  const navigate = useNavigate()
  const queryClient = useQueryClient()
  const [searchParams] = useSearchParams()

  const [search, setSearch] = useState(() => searchParams.get('search') ?? '')
  const [categoryFilter, setCategoryFilter] = useState('all')
  const [statusFilter, setStatusFilter] = useState<string>('all')
  const [expiryFilter, setExpiryFilter] = useState<string>('all')
  const [sortBy, setSortBy] = useState<'name' | 'available' | 'expiry'>('name')
  const [page, setPage] = useState(1)

  const [selectedSummary, setSelectedSummary] = useState<ProductInventorySummary | null>(null)
  const [adjustBatch, setAdjustBatch] = useState<InventoryBatch | null>(null)
  const [adjustDelta, setAdjustDelta] = useState('0')
  const [adjustNotes, setAdjustNotes] = useState('')

  const { data: summaries = [], isLoading } = useQuery({
    queryKey: ['inventory', activeStore?.id],
    enabled: Boolean(activeStore?.id),
    queryFn: () =>
      fetchInventorySummaries(activeStore!.id, activeStore?.expiry_warning_days_near ?? 3),
  })

  const { data: categories = [] } = useQuery({
    queryKey: ['categories', activeStore?.id],
    enabled: Boolean(activeStore?.id),
    queryFn: () => fetchCategories(activeStore!.id),
  })

  const { data: productMovements = [] } = useQuery({
    queryKey: ['inventory-movements', activeStore?.id, selectedSummary?.product.id],
    enabled: Boolean(activeStore?.id && selectedSummary?.product.id),
    queryFn: () => fetchInventoryMovements(activeStore!.id, selectedSummary!.product.id),
  })

  const adjustMutation = useMutation({
    mutationFn: async () => {
      if (!adjustBatch) throw new Error('Select a batch')
      const delta = Number(adjustDelta)
      if (!Number.isInteger(delta) || delta === 0) {
        throw new Error('Enter a non-zero integer adjustment.')
      }
      if (adjustNotes.trim().length < 3) {
        throw new Error('Provide a brief reason for the stock adjustment.')
      }
      await adjustInventoryBatch(adjustBatch.id, delta, adjustNotes.trim())
    },
    onSuccess: () => {
      toast.success('Batch stock adjusted and logged')
      queryClient.invalidateQueries({ queryKey: ['inventory', activeStore?.id] })
      queryClient.invalidateQueries({ queryKey: ['inventory-movements', activeStore?.id] })
      queryClient.invalidateQueries({ queryKey: ['alerts', activeStore?.id] })
      setAdjustBatch(null)
      setAdjustDelta('0')
      setAdjustNotes('')
      setSelectedSummary(null)
    },
    onError: (err) => toast.error(err instanceof Error ? err.message : 'Adjustment failed'),
  })

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase()
    const list = summaries.filter((s) => {
      if (!s.product.active) return false
      if (categoryFilter !== 'all' && s.product.category_id !== categoryFilter) return false
      if (statusFilter !== 'all' && s.status !== statusFilter) return false
      if (expiryFilter === '7d') {
        const d = daysUntil(s.nearestExpiry)
        if (d === null || d > 7) return false
      } else if (expiryFilter === '3d') {
        const d = daysUntil(s.nearestExpiry)
        if (d === null || d > 3) return false
      } else if (expiryFilter === 'expired') {
        if (s.expiredOrQuarantinedStock <= 0) return false
      }
      if (q) {
        const matchBatch = s.batches.some((b) => b.batch_code.toLowerCase().includes(q))
        return (
          s.product.name.toLowerCase().includes(q) ||
          s.product.sku.toLowerCase().includes(q) ||
          matchBatch
        )
      }
      return true
    })

    list.sort((a, b) => {
      if (sortBy === 'available') return a.availableStock - b.availableStock
      if (sortBy === 'expiry') {
        if (a.nearestExpiry && b.nearestExpiry) return a.nearestExpiry.localeCompare(b.nearestExpiry)
        if (a.nearestExpiry) return -1
        if (b.nearestExpiry) return 1
        return a.product.name.localeCompare(b.product.name)
      }
      return a.product.name.localeCompare(b.product.name)
    })

    return list
  }, [summaries, search, categoryFilter, statusFilter, expiryFilter, sortBy])

  const totalPages = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE))
  const paginated = filtered.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE)

  const statusBadgeVariant = (status: InventoryStatus) => {
    switch (status) {
      case 'In Stock':
        return 'success'
      case 'Low Stock':
      case 'Expiring Soon':
        return 'warning'
      case 'Out of Stock':
      case 'Expired':
        return 'danger'
    }
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-xl font-semibold tracking-tight text-[#24332C]">
            Store Stock & Batch Inventory
          </h1>
          <p className="text-xs text-[#69776F]">
            Batch-level quantities, FEFO expiry dates, reservations, and available stock.
          </p>
        </div>
        {canManageRestocking && (
          <Button size="sm" onClick={() => navigate('/restocking')}>
            <RefreshCw className="h-3.5 w-3.5" /> Restock & Receive
          </Button>
        )}
      </div>

      {/* Filters */}
      <Card>
        <CardContent className="p-4">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-5">
            <div className="relative lg:col-span-2">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#69776F]" />
              <Input
                placeholder="Search product, SKU, or batch code..."
                value={search}
                onChange={(e) => {
                  setSearch(e.target.value)
                  setPage(1)
                }}
                className="pl-9"
              />
            </div>

            <NativeSelect
              aria-label="Filter by category"
              value={categoryFilter}
              onChange={(e) => {
                setCategoryFilter(e.target.value)
                setPage(1)
              }}
            >
              <option value="all">All categories</option>
              {categories.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </NativeSelect>

            <NativeSelect
              aria-label="Filter by stock status"
              value={statusFilter}
              onChange={(e) => {
                setStatusFilter(e.target.value)
                setPage(1)
              }}
            >
              <option value="all">All stock statuses</option>
              <option value="In Stock">In Stock</option>
              <option value="Low Stock">Low Stock</option>
              <option value="Out of Stock">Out of Stock</option>
              <option value="Expiring Soon">Expiring Soon</option>
              <option value="Expired">Expired</option>
            </NativeSelect>

            <div className="flex gap-2">
              <NativeSelect
                aria-label="Filter by expiry"
                value={expiryFilter}
                onChange={(e) => {
                  setExpiryFilter(e.target.value)
                  setPage(1)
                }}
              >
                <option value="all">Any expiry</option>
                <option value="3d">Expiring ≤ 3d</option>
                <option value="7d">Expiring ≤ 7d</option>
                <option value="expired">Has expired/quarantined</option>
              </NativeSelect>
              <Button
                variant="outline"
                size="icon"
                title="Cycle sort"
                aria-label="Cycle sort order"
                onClick={() =>
                  setSortBy((s) => (s === 'name' ? 'available' : s === 'available' ? 'expiry' : 'name'))
                }
              >
                <ArrowUpDown className="h-4 w-4" />
              </Button>
            </div>
          </div>
        </CardContent>
      </Card>

      {/* Inventory Table */}
      <Card>
        {isLoading ? (
          <CardContent className="p-6 space-y-3">
            {Array.from({ length: 7 }).map((_, i) => (
              <Skeleton key={i} className="h-12 w-full" />
            ))}
          </CardContent>
        ) : paginated.length === 0 ? (
          <EmptyState
            icon={<Boxes className="h-5 w-5" />}
            title="No inventory items found"
            description="Try clearing your search or status filters."
          />
        ) : (
          <>
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Product</TableHead>
                  <TableHead>SKU</TableHead>
                  <TableHead>Category</TableHead>
                  <TableHead className="text-right">Physical</TableHead>
                  <TableHead className="text-right">Reserved</TableHead>
                  <TableHead className="text-right">Available</TableHead>
                  <TableHead>Nearest Expiry</TableHead>
                  <TableHead className="text-right">Threshold</TableHead>
                  <TableHead>Location</TableHead>
                  <TableHead>Status</TableHead>
                  <TableHead className="text-right">Actions</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {paginated.map((s) => {
                  const expDays = daysUntil(s.nearestExpiry)
                  return (
                    <TableRow
                      key={s.product.id}
                      className="cursor-pointer"
                      onClick={() => setSelectedSummary(s)}
                    >
                      <TableCell>
                        <div className="flex items-center gap-3">
                          <img
                            src={s.product.image_url || '/products/groceries.svg'}
                            alt={s.product.name}
                            className="h-9 w-9 rounded-[8px] border border-[#E2E8E4] object-cover shrink-0"
                          />
                          <div>
                            <div className="font-medium text-[#24332C]">{s.product.name}</div>
                            <div className="text-xs text-[#69776F]">
                              {s.batches.filter((b) => b.quantity_on_hand > 0).length} active batch(es)
                            </div>
                          </div>
                        </div>
                      </TableCell>
                      <TableCell className="font-mono text-xs text-[#69776F]">
                        {s.product.sku}
                      </TableCell>
                      <TableCell className="text-xs">{s.product.category?.name ?? '—'}</TableCell>
                      <TableCell className="text-right tabular-nums">{s.physicalStock}</TableCell>
                      <TableCell className="text-right tabular-nums text-[#5286C1]">
                        {s.reservedStock}
                      </TableCell>
                      <TableCell className="text-right tabular-nums font-semibold">
                        {s.availableStock}
                      </TableCell>
                      <TableCell className="text-xs tabular-nums">
                        {s.nearestExpiry ? (
                          <span
                            className={
                              expDays !== null && expDays <= 3
                                ? 'font-medium text-[#B7791F]'
                                : 'text-[#24332C]'
                            }
                          >
                            {formatDate(s.nearestExpiry, activeStore?.timezone)}
                            {expDays !== null && ` (${expDays}d)`}
                          </span>
                        ) : (
                          <span className="text-[#69776F]">Non-perishable</span>
                        )}
                      </TableCell>
                      <TableCell className="text-right tabular-nums text-xs text-[#69776F]">
                        {s.product.reorder_threshold}
                      </TableCell>
                      <TableCell className="text-xs text-[#69776F]">
                        {s.product.storage_location}
                      </TableCell>
                      <TableCell>
                        <Badge variant={statusBadgeVariant(s.status)}>{s.status}</Badge>
                      </TableCell>
                      <TableCell className="text-right" onClick={(e) => e.stopPropagation()}>
                        <Button
                          variant="ghost"
                          size="sm"
                          onClick={() => setSelectedSummary(s)}
                        >
                          <Eye className="h-3.5 w-3.5" /> Batches
                        </Button>
                      </TableCell>
                    </TableRow>
                  )
                })}
              </TableBody>
            </Table>

            {/* Pagination */}
            <div className="flex items-center justify-between border-t border-[#E2E8E4] px-4 py-3 text-xs text-[#69776F]">
              <span>
                Showing {(page - 1) * PAGE_SIZE + 1}–{Math.min(page * PAGE_SIZE, filtered.length)} of{' '}
                {filtered.length} products
              </span>
              <div className="flex items-center gap-2">
                <Button
                  variant="outline"
                  size="sm"
                  disabled={page <= 1}
                  onClick={() => setPage((p) => p - 1)}
                >
                  Previous
                </Button>
                <span className="tabular-nums">
                  Page {page} / {totalPages}
                </span>
                <Button
                  variant="outline"
                  size="sm"
                  disabled={page >= totalPages}
                  onClick={() => setPage((p) => p + 1)}
                >
                  Next
                </Button>
              </div>
            </div>
          </>
        )}
      </Card>

      {/* Product Batch Detail Modal */}
      <Dialog open={Boolean(selectedSummary)} onOpenChange={(o) => !o && setSelectedSummary(null)}>
        <DialogContent className="max-w-3xl">
          {selectedSummary && (
            <>
              <DialogHeader>
                <DialogTitle className="flex items-center gap-3">
                  <img
                    src={selectedSummary.product.image_url || '/products/groceries.svg'}
                    alt={selectedSummary.product.name}
                    className="h-10 w-10 rounded-[10px] border border-[#E2E8E4]"
                  />
                  <div>
                    <div>{selectedSummary.product.name}</div>
                    <div className="text-xs font-normal text-[#69776F]">
                      SKU: {selectedSummary.product.sku} • {selectedSummary.product.storage_location} •{' '}
                      {selectedSummary.product.tracks_expiry ? 'FEFO Perishable' : 'FIFO Standard'}
                    </div>
                  </div>
                </DialogTitle>
                <DialogDescription>
                  Physical: {selectedSummary.physicalStock} | Reserved:{' '}
                  {selectedSummary.reservedStock} | Eligible Available:{' '}
                  {selectedSummary.availableStock}
                </DialogDescription>
              </DialogHeader>

              <div className="space-y-5">
                {/* Batches Table */}
                <div>
                  <div className="mb-2 flex items-center justify-between">
                    <h4 className="text-xs font-semibold uppercase tracking-wider text-[#69776F]">
                      Inventory Batches
                    </h4>
                    {canManageRestocking && (
                      <Button
                        size="sm"
                        variant="soft"
                        onClick={() =>
                          navigate(`/restocking?productId=${selectedSummary.product.id}`)
                        }
                      >
                        <RefreshCw className="h-3.5 w-3.5" /> Restock Product
                      </Button>
                    )}
                  </div>
                  <div className="rounded-[10px] border border-[#E2E8E4] overflow-hidden">
                    <Table>
                      <TableHeader>
                        <TableRow>
                          <TableHead>Batch Code</TableHead>
                          <TableHead className="text-right">Physical</TableHead>
                          <TableHead className="text-right">Reserved</TableHead>
                          <TableHead className="text-right">Available</TableHead>
                          <TableHead>Expiry Date</TableHead>
                          <TableHead className="text-right">Unit Cost</TableHead>
                          <TableHead>Status</TableHead>
                          {canAdjustStock && <TableHead className="text-right">Adjust</TableHead>}
                        </TableRow>
                      </TableHeader>
                      <TableBody>
                        {selectedSummary.batches.length === 0 ? (
                          <TableRow>
                            <TableCell colSpan={8} className="text-center text-xs text-[#69776F]">
                              No batches recorded yet.
                            </TableCell>
                          </TableRow>
                        ) : (
                          selectedSummary.batches.map((b) => {
                            const avail = Math.max(0, b.quantity_on_hand - b.quantity_reserved)
                            const d = daysUntil(b.expiry_date)
                            const isExp = b.status === 'expired' || (d !== null && d <= 0)
                            return (
                              <TableRow key={b.id}>
                                <TableCell className="font-mono text-xs font-medium">
                                  {b.batch_code}
                                </TableCell>
                                <TableCell className="text-right tabular-nums">
                                  {b.quantity_on_hand}
                                </TableCell>
                                <TableCell className="text-right tabular-nums text-[#5286C1]">
                                  {b.quantity_reserved}
                                </TableCell>
                                <TableCell className="text-right tabular-nums font-semibold">
                                  {isExp || b.status === 'quarantined' ? 0 : avail}
                                </TableCell>
                                <TableCell className="text-xs tabular-nums">
                                  {b.expiry_date ? formatDate(b.expiry_date) : '—'}
                                </TableCell>
                                <TableCell className="text-right tabular-nums text-xs">
                                  {formatCurrency(b.unit_cost, activeStore?.currency)}
                                </TableCell>
                                <TableCell>
                                  <Badge
                                    variant={
                                      isExp
                                        ? 'danger'
                                        : b.status === 'quarantined'
                                          ? 'warning'
                                          : b.status === 'active'
                                            ? 'success'
                                            : 'neutral'
                                    }
                                  >
                                    {isExp ? 'expired' : b.status}
                                  </Badge>
                                </TableCell>
                                {canAdjustStock && (
                                  <TableCell className="text-right">
                                    <Button
                                      size="sm"
                                      variant="ghost"
                                      onClick={() => {
                                        setAdjustBatch(b)
                                        setAdjustDelta('0')
                                        setAdjustNotes('')
                                      }}
                                    >
                                      <SlidersHorizontal className="h-3.5 w-3.5" />
                                    </Button>
                                  </TableCell>
                                )}
                              </TableRow>
                            )
                          })
                        )}
                      </TableBody>
                    </Table>
                  </div>
                </div>

                {/* Inline Stock Adjustment Form */}
                {adjustBatch && canAdjustStock && (
                  <form
                    onSubmit={(e) => {
                      e.preventDefault()
                      adjustMutation.mutate()
                    }}
                    className="rounded-[10px] border border-[#E2E8E4] bg-[#F7F9F7] p-4 space-y-3"
                  >
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-semibold text-[#24332C]">
                        Adjust Batch: {adjustBatch.batch_code} (Current physical:{' '}
                        {adjustBatch.quantity_on_hand}, Reserved: {adjustBatch.quantity_reserved})
                      </span>
                      <button
                        type="button"
                        onClick={() => setAdjustBatch(null)}
                        className="text-xs text-[#69776F] hover:text-[#24332C]"
                      >
                        Cancel
                      </button>
                    </div>
                    <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                      <div className="space-y-1">
                        <Label htmlFor="adj-delta">Quantity Delta (+/-)</Label>
                        <Input
                          id="adj-delta"
                          type="number"
                          required
                          value={adjustDelta}
                          onChange={(e) => setAdjustDelta(e.target.value)}
                        />
                      </div>
                      <div className="space-y-1 sm:col-span-2">
                        <Label htmlFor="adj-notes">Adjustment Reason</Label>
                        <Input
                          id="adj-notes"
                          required
                          placeholder="e.g. Cycle count reconciliation"
                          value={adjustNotes}
                          onChange={(e) => setAdjustNotes(e.target.value)}
                        />
                      </div>
                    </div>
                    <div className="flex justify-end">
                      <Button type="submit" size="sm" disabled={adjustMutation.isPending}>
                        {adjustMutation.isPending ? 'Applying...' : 'Confirm Adjustment'}
                      </Button>
                    </div>
                  </form>
                )}

                {/* Recent Movements */}
                <div>
                  <h4 className="mb-2 text-xs font-semibold uppercase tracking-wider text-[#69776F]">
                    Recent Stock Movements
                  </h4>
                  {productMovements.length === 0 ? (
                    <p className="text-xs text-[#69776F]">No recent movements logged.</p>
                  ) : (
                    <div className="max-h-44 overflow-y-auto rounded-[10px] border border-[#E2E8E4]">
                      <Table>
                        <TableHeader>
                          <TableRow>
                            <TableHead>Type</TableHead>
                            <TableHead>Batch</TableHead>
                            <TableHead className="text-right">Qty Δ</TableHead>
                            <TableHead className="text-right">Res Δ</TableHead>
                            <TableHead>Notes</TableHead>
                            <TableHead>Time</TableHead>
                          </TableRow>
                        </TableHeader>
                        <TableBody>
                          {productMovements.slice(0, 10).map((m) => (
                            <TableRow key={m.id}>
                              <TableCell className="text-xs font-medium capitalize">
                                {m.movement_type}
                              </TableCell>
                              <TableCell className="font-mono text-xs">
                                {m.batch?.batch_code ?? '—'}
                              </TableCell>
                              <TableCell className="text-right tabular-nums text-xs">
                                {m.quantity_delta > 0 ? `+${m.quantity_delta}` : m.quantity_delta}
                              </TableCell>
                              <TableCell className="text-right tabular-nums text-xs">
                                {m.reservation_delta > 0
                                  ? `+${m.reservation_delta}`
                                  : m.reservation_delta}
                              </TableCell>
                              <TableCell className="text-xs text-[#69776F]">{m.notes}</TableCell>
                              <TableCell className="text-xs text-[#69776F] whitespace-nowrap">
                                {formatDateTime(m.created_at, activeStore?.timezone)}
                              </TableCell>
                            </TableRow>
                          ))}
                        </TableBody>
                      </Table>
                    </div>
                  )}
                </div>
              </div>
            </>
          )}
        </DialogContent>
      </Dialog>
    </div>
  )
}
