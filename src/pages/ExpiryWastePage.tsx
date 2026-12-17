import { useMemo, useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { AlertTriangle, Clock, ShieldAlert, Trash2 } from 'lucide-react'
import { toast } from 'sonner'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { EmptyState } from '@/components/ui/empty-state'
import { Input, Textarea } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { NativeSelect } from '@/components/ui/select'
import { Skeleton } from '@/components/ui/skeleton'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table'
import { useAuth } from '@/contexts/AuthContext'
import { daysUntil, formatCurrency, formatDate, formatDateTime } from '@/lib/utils'
import {
  fetchInventorySummaries,
  recordBatchWaste,
  toggleQuarantineBatch,
} from '@/services/inventoryService'
import { fetchWasteRecords } from '@/services/reportService'
import type { InventoryBatch, WasteReason } from '@/types/database'

type ExpirySection = 'today' | '3d' | '7d' | '30d' | 'expired' | 'quarantined'

export function ExpiryWastePage() {
  const { activeStore, canAdjustStock, canPackOrders } = useAuth()
  const queryClient = useQueryClient()

  const [section, setSection] = useState<ExpirySection>('expired')
  const [wasteBatch, setWasteBatch] = useState<InventoryBatch | null>(null)
  const [wasteQty, setWasteQty] = useState('1')
  const [wasteReason, setWasteReason] = useState<WasteReason>('expired')
  const [wasteNotes, setWasteNotes] = useState('')

  const { data: summaries = [], isLoading } = useQuery({
    queryKey: ['inventory', activeStore?.id],
    enabled: Boolean(activeStore?.id),
    queryFn: () =>
      fetchInventorySummaries(activeStore!.id, activeStore?.expiry_warning_days_near ?? 3),
  })

  const { data: wasteRecords = [] } = useQuery({
    queryKey: ['waste-records', activeStore?.id],
    enabled: Boolean(activeStore?.id),
    queryFn: () => fetchWasteRecords(activeStore!.id),
  })

  const nearDays = activeStore?.expiry_warning_days_near ?? 3
  const medDays = activeStore?.expiry_warning_days_medium ?? 7
  const farDays = activeStore?.expiry_warning_days_far ?? 30

  const allBatches = useMemo(
    () =>
      summaries.flatMap((s) =>
        s.batches
          .filter((b) => b.quantity_on_hand > 0)
          .map((b) => ({ ...b, product: s.product }))
      ),
    [summaries]
  )

  const buckets = useMemo(() => {
    const today: typeof allBatches = []
    const d3: typeof allBatches = []
    const d7: typeof allBatches = []
    const d30: typeof allBatches = []
    const expired: typeof allBatches = []
    const quarantined: typeof allBatches = []

    for (const b of allBatches) {
      if (b.status === 'quarantined') {
        quarantined.push(b)
        continue
      }
      const d = daysUntil(b.expiry_date)
      if (b.status === 'expired' || (d !== null && d <= 0)) {
        expired.push(b)
      } else if (d !== null) {
        if (d === 1) today.push(b)
        if (d <= nearDays) d3.push(b)
        if (d <= medDays) d7.push(b)
        if (d <= farDays) d30.push(b)
      }
    }
    return { today, d3, d7, d30, expired, quarantined }
  }, [allBatches, nearDays, medDays, farDays])

  const activeList =
    section === 'today'
      ? buckets.today
      : section === '3d'
        ? buckets.d3
        : section === '7d'
          ? buckets.d7
          : section === '30d'
            ? buckets.d30
            : section === 'expired'
              ? buckets.expired
              : buckets.quarantined

  const invalidateAll = () => {
    queryClient.invalidateQueries({ queryKey: ['inventory', activeStore?.id] })
    queryClient.invalidateQueries({ queryKey: ['waste-records', activeStore?.id] })
    queryClient.invalidateQueries({ queryKey: ['alerts', activeStore?.id] })
    queryClient.invalidateQueries({ queryKey: ['dashboard', activeStore?.id] })
  }

  const wasteMutation = useMutation({
    mutationFn: async () => {
      if (!wasteBatch) throw new Error('No batch selected')
      await recordBatchWaste(wasteBatch.id, Number(wasteQty), wasteReason, wasteNotes)
    },
    onSuccess: () => {
      toast.success('Wastage recorded and physical inventory updated')
      invalidateAll()
      setWasteBatch(null)
    },
    onError: (err) => toast.error(err instanceof Error ? err.message : 'Failed to record waste'),
  })

  const quarantineMutation = useMutation({
    mutationFn: ({ batchId, quarantine }: { batchId: string; quarantine: boolean }) =>
      toggleQuarantineBatch(batchId, quarantine, quarantine ? 'Quarantined from Expiry view' : 'Released from quarantine'),
    onSuccess: (_, vars) => {
      toast.success(vars.quarantine ? 'Batch quarantined' : 'Batch restored to active')
      invalidateAll()
    },
    onError: (err) => toast.error(err instanceof Error ? err.message : 'Action failed'),
  })

  const tabs: Array<{ key: ExpirySection; label: string; count: number }> = [
    { key: 'expired', label: 'Expired', count: buckets.expired.length },
    { key: 'today', label: 'Expiring Next Day', count: buckets.today.length },
    { key: '3d', label: `Within ${nearDays}d`, count: buckets.d3.length },
    { key: '7d', label: `Within ${medDays}d`, count: buckets.d7.length },
    { key: '30d', label: `Within ${farDays}d`, count: buckets.d30.length },
    { key: 'quarantined', label: 'Quarantined', count: buckets.quarantined.length },
  ]

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-xl font-semibold tracking-tight text-[#24332C]">
          Expiry & Wastage Management
        </h1>
        <p className="text-xs text-[#69776F]">
          Conservative demo policy blocks FEFO allocation on or after expiry date. Expired stock
          remains in physical inventory until formally recorded as waste.
        </p>
      </div>

      {/* Section Tabs */}
      <div className="flex flex-wrap gap-2">
        {tabs.map((t) => (
          <button
            key={t.key}
            type="button"
            onClick={() => setSection(t.key)}
            className={`inline-flex items-center gap-2 rounded-[10px] border px-3.5 py-2 text-xs font-medium transition-colors cursor-pointer ${
              section === t.key
                ? 'border-[#278765] bg-[#E9F5EC] text-[#216C51]'
                : 'border-[#E2E8E4] bg-white text-[#69776F] hover:bg-[#F0F4F1]'
            }`}
          >
            <span>{t.label}</span>
            <span className="rounded-full bg-white px-2 py-0.5 text-[11px] font-semibold tabular-nums text-[#24332C]">
              {t.count}
            </span>
          </button>
        ))}
      </div>

      {/* Batches Table */}
      <Card>
        {isLoading ? (
          <CardContent className="p-6">
            <Skeleton className="h-44 w-full" />
          </CardContent>
        ) : activeList.length === 0 ? (
          <EmptyState
            icon={<Clock className="h-5 w-5" />}
            title="No batches in this expiry window"
            description="Select another expiry window above to inspect perishable batches."
          />
        ) : (
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Product</TableHead>
                <TableHead>Batch ID</TableHead>
                <TableHead className="text-right">Physical</TableHead>
                <TableHead className="text-right">Reserved</TableHead>
                <TableHead>Expiry Date</TableHead>
                <TableHead className="text-right">Days Left</TableHead>
                <TableHead className="text-right">Cost at Risk</TableHead>
                <TableHead className="text-right">Actions</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {activeList.map((b) => {
                const d = daysUntil(b.expiry_date)
                const costAtRisk = b.quantity_on_hand * b.unit_cost
                const disposable = b.quantity_on_hand - b.quantity_reserved
                return (
                  <TableRow key={b.id}>
                    <TableCell>
                      <div className="font-medium text-[#24332C]">{b.product?.name}</div>
                      <div className="font-mono text-xs text-[#69776F]">{b.product?.sku}</div>
                    </TableCell>
                    <TableCell className="font-mono text-xs font-medium">{b.batch_code}</TableCell>
                    <TableCell className="text-right tabular-nums">{b.quantity_on_hand}</TableCell>
                    <TableCell className="text-right tabular-nums text-[#5286C1]">
                      {b.quantity_reserved}
                    </TableCell>
                    <TableCell className="text-xs tabular-nums">
                      {formatDate(b.expiry_date)}
                    </TableCell>
                    <TableCell className="text-right tabular-nums">
                      {d !== null ? (
                        <Badge variant={d <= 0 ? 'danger' : d <= 3 ? 'warning' : 'neutral'}>
                          {d <= 0 ? `Expired (${d}d)` : `${d}d`}
                        </Badge>
                      ) : (
                        '—'
                      )}
                    </TableCell>
                    <TableCell className="text-right tabular-nums font-medium">
                      {formatCurrency(costAtRisk, activeStore?.currency)}
                    </TableCell>
                    <TableCell className="text-right">
                      <div className="flex justify-end gap-1.5">
                        {canAdjustStock && (
                          <Button
                            size="sm"
                            variant="outline"
                            onClick={() =>
                              quarantineMutation.mutate({
                                batchId: b.id,
                                quarantine: b.status !== 'quarantined',
                              })
                            }
                          >
                            <ShieldAlert className="h-3.5 w-3.5" />
                            {b.status === 'quarantined' ? 'Release' : 'Quarantine'}
                          </Button>
                        )}
                        {canPackOrders && disposable > 0 && (
                          <Button
                            size="sm"
                            variant="destructive"
                            onClick={() => {
                              setWasteBatch(b)
                              setWasteQty(String(disposable))
                              setWasteReason(d !== null && d <= 0 ? 'expired' : 'damaged')
                              setWasteNotes('')
                            }}
                          >
                            <Trash2 className="h-3.5 w-3.5" /> Record Waste
                          </Button>
                        )}
                      </div>
                    </TableCell>
                  </TableRow>
                )
              })}
            </TableBody>
          </Table>
        )}
      </Card>

      {/* Wastage History */}
      <Card>
        <CardHeader>
          <CardTitle>Recorded Wastage Ledger</CardTitle>
          <CardDescription>
            Every waste disposal updates physical batch stock and daily waste cost atomically.
          </CardDescription>
        </CardHeader>
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Product</TableHead>
              <TableHead>Batch</TableHead>
              <TableHead className="text-right">Qty Wasted</TableHead>
              <TableHead>Reason</TableHead>
              <TableHead className="text-right">Total Cost</TableHead>
              <TableHead>Recorded By</TableHead>
              <TableHead>Timestamp</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {wasteRecords.length === 0 ? (
              <TableRow>
                <TableCell colSpan={7} className="text-center text-xs text-[#69776F]">
                  No wastage recorded yet.
                </TableCell>
              </TableRow>
            ) : (
              wasteRecords.map((w) => (
                <TableRow key={w.id}>
                  <TableCell className="text-sm font-medium">{w.product?.name ?? '—'}</TableCell>
                  <TableCell className="font-mono text-xs">{w.batch?.batch_code ?? '—'}</TableCell>
                  <TableCell className="text-right tabular-nums font-medium">{w.quantity}</TableCell>
                  <TableCell>
                    <Badge variant="danger">{w.reason.replace(/_/g, ' ')}</Badge>
                  </TableCell>
                  <TableCell className="text-right tabular-nums font-medium text-[#DC5656]">
                    {formatCurrency(w.total_cost, activeStore?.currency)}
                  </TableCell>
                  <TableCell className="text-xs text-[#69776F]">
                    {w.recorder?.full_name ?? 'Staff'}
                  </TableCell>
                  <TableCell className="text-xs text-[#69776F]">
                    {formatDateTime(w.created_at, activeStore?.timezone)}
                  </TableCell>
                </TableRow>
              ))
            )}
          </TableBody>
        </Table>
      </Card>

      {/* Record Waste Confirmation Modal */}
      <Dialog open={Boolean(wasteBatch)} onOpenChange={(o) => !o && setWasteBatch(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2 text-[#DC5656]">
              <AlertTriangle className="h-4 w-4" /> Confirm Wastage Disposal
            </DialogTitle>
            <DialogDescription>
              Batch {wasteBatch?.batch_code} • Unreserved disposable stock:{' '}
              {wasteBatch ? wasteBatch.quantity_on_hand - wasteBatch.quantity_reserved : 0} units.
            </DialogDescription>
          </DialogHeader>
          <form
            onSubmit={(e) => {
              e.preventDefault()
              wasteMutation.mutate()
            }}
            className="space-y-3"
          >
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1">
                <Label htmlFor="waste-qty">Wasted Quantity</Label>
                <Input
                  id="waste-qty"
                  type="number"
                  min={1}
                  max={
                    wasteBatch ? wasteBatch.quantity_on_hand - wasteBatch.quantity_reserved : undefined
                  }
                  required
                  value={wasteQty}
                  onChange={(e) => setWasteQty(e.target.value)}
                />
              </div>
              <div className="space-y-1">
                <Label htmlFor="waste-reason">Reason</Label>
                <NativeSelect
                  id="waste-reason"
                  value={wasteReason}
                  onChange={(e) => setWasteReason(e.target.value as WasteReason)}
                >
                  <option value="expired">Expired</option>
                  <option value="damaged">Damaged</option>
                  <option value="spoiled">Spoiled</option>
                  <option value="packaging_damage">Packaging damage</option>
                  <option value="inventory_discrepancy">Inventory discrepancy</option>
                  <option value="other">Other</option>
                </NativeSelect>
              </div>
            </div>

            <div className="space-y-1">
              <Label htmlFor="waste-notes">Notes</Label>
              <Textarea
                id="waste-notes"
                placeholder="Optional disposal details..."
                value={wasteNotes}
                onChange={(e) => setWasteNotes(e.target.value)}
              />
            </div>

            {wasteBatch && (
              <div className="rounded-[8px] bg-[#FDF0F0] px-3 py-2 text-xs text-[#DC5656] flex justify-between">
                <span>Calculated Waste Cost</span>
                <strong className="tabular-nums">
                  {formatCurrency(
                    (Number(wasteQty) || 0) * wasteBatch.unit_cost,
                    activeStore?.currency
                  )}
                </strong>
              </div>
            )}

            <div className="flex justify-end gap-2 pt-2">
              <Button type="button" variant="outline" onClick={() => setWasteBatch(null)}>
                Cancel
              </Button>
              <Button type="submit" variant="destructive" disabled={wasteMutation.isPending}>
                {wasteMutation.isPending ? 'Recording...' : 'Confirm & Dispose'}
              </Button>
            </div>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  )
}
