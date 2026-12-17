import { useEffect, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { AlertTriangle, Box, CheckCircle2, Info, Plus, RefreshCw, Truck } from 'lucide-react'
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
import { formatDate } from '@/lib/utils'
import { fetchInventorySummaries, fetchSuppliers } from '@/services/inventoryService'
import {
  createPurchaseOrder,
  fetchOpenAlerts,
  fetchPurchaseOrders,
  fetchReorderRecommendations,
  receivePurchaseStock,
  updatePurchaseOrderStatus,
} from '@/services/restockService'
import type { PurchaseOrderItem, ReorderRecommendation } from '@/types/database'

export function RestockingPage() {
  const { activeStore, canManageRestocking } = useAuth()
  const queryClient = useQueryClient()
  const [searchParams] = useSearchParams()

  const [restockOpen, setRestockOpen] = useState(false)
  const [selectedProductId, setSelectedProductId] = useState('')
  const [selectedSupplierId, setSelectedSupplierId] = useState('')
  const [requestedQty, setRequestedQty] = useState('30')
  const [unitCost, setUnitCost] = useState('40')
  const [expectedDate, setExpectedDate] = useState(() =>
    new Date(Date.now() + 86400000).toISOString().slice(0, 10)
  )
  const [poNotes, setPoNotes] = useState('')

  const [receiveItem, setReceiveItem] = useState<PurchaseOrderItem | null>(null)
  const [recvQty, setRecvQty] = useState('0')
  const [recvBatchCode, setRecvBatchCode] = useState('')
  const [recvExpiry, setRecvExpiry] = useState('')
  const [recvCost, setRecvCost] = useState('0')
  const [recvIdempotencyKey, setRecvIdempotencyKey] = useState(() => crypto.randomUUID())

  const { data: alerts = [], isLoading: alertsLoading } = useQuery({
    queryKey: ['alerts', activeStore?.id],
    enabled: Boolean(activeStore?.id),
    queryFn: () => fetchOpenAlerts(activeStore!.id),
  })

  const { data: recommendations = [] } = useQuery({
    queryKey: ['reorder-recs', activeStore?.id],
    enabled: Boolean(activeStore?.id),
    queryFn: () => fetchReorderRecommendations(activeStore!.id, 14),
  })

  const { data: purchaseOrders = [], isLoading: posLoading } = useQuery({
    queryKey: ['purchase_orders', activeStore?.id],
    enabled: Boolean(activeStore?.id),
    queryFn: () => fetchPurchaseOrders(activeStore!.id),
  })

  const { data: inventory = [] } = useQuery({
    queryKey: ['inventory', activeStore?.id],
    enabled: Boolean(activeStore?.id),
    queryFn: () => fetchInventorySummaries(activeStore!.id),
  })

  const { data: suppliers = [] } = useQuery({
    queryKey: ['suppliers', activeStore?.id],
    enabled: Boolean(activeStore?.id),
    queryFn: () => fetchSuppliers(activeStore!.id),
  })

  const openRestockModal = (productId?: string, suggestedQty?: number) => {
    const pid = productId || inventory[0]?.product.id || ''
    const summary = inventory.find((s) => s.product.id === pid)
    setSelectedProductId(pid)
    setSelectedSupplierId(suppliers[0]?.id ?? '')
    setRequestedQty(
      String(suggestedQty && suggestedQty > 0 ? suggestedQty : summary?.product.target_stock ?? 30)
    )
    setUnitCost(String(summary?.product.default_cost_price ?? 40))
    setPoNotes('')
    setRestockOpen(true)
  }

  useEffect(() => {
    const qProd = searchParams.get('productId')
    if (qProd && inventory.length > 0 && suppliers.length > 0) {
      const rec = recommendations.find((r) => r.product_id === qProd)
      openRestockModal(qProd, rec?.suggested_order_qty)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [searchParams, inventory.length, suppliers.length])

  const invalidateAll = () => {
    queryClient.invalidateQueries({ queryKey: ['alerts', activeStore?.id] })
    queryClient.invalidateQueries({ queryKey: ['purchase_orders', activeStore?.id] })
    queryClient.invalidateQueries({ queryKey: ['reorder-recs', activeStore?.id] })
    queryClient.invalidateQueries({ queryKey: ['inventory', activeStore?.id] })
    queryClient.invalidateQueries({ queryKey: ['dashboard', activeStore?.id] })
  }

  const createPoMutation = useMutation({
    mutationFn: async () => {
      if (!activeStore) throw new Error('No active store')
      return createPurchaseOrder({
        storeId: activeStore.id,
        supplierId: selectedSupplierId,
        expectedDeliveryDate: expectedDate,
        notes: poNotes,
        items: [
          {
            product_id: selectedProductId,
            requested_quantity: Number(requestedQty),
            unit_cost: Number(unitCost),
          },
        ],
      })
    },
    onSuccess: () => {
      toast.success('Restock purchase order created')
      invalidateAll()
      setRestockOpen(false)
    },
    onError: (err) => toast.error(err instanceof Error ? err.message : 'Failed to create PO'),
  })

  const markOrderedMutation = useMutation({
    mutationFn: (poId: string) => updatePurchaseOrderStatus(poId, 'ordered'),
    onSuccess: () => {
      toast.success('Purchase order marked as Ordered')
      invalidateAll()
    },
    onError: (err) => toast.error(err instanceof Error ? err.message : 'Update failed'),
  })

  const receiveMutation = useMutation({
    mutationFn: async () => {
      if (!receiveItem) throw new Error('No item selected')
      return receivePurchaseStock({
        purchaseOrderItemId: receiveItem.id,
        receivedQuantity: Number(recvQty),
        batchCode: recvBatchCode.trim(),
        expiryDate: recvExpiry || null,
        unitCost: Number(recvCost),
        idempotencyKey: recvIdempotencyKey,
      })
    },
    onSuccess: () => {
      toast.success('Stock received, batch created, and alerts updated')
      invalidateAll()
      setReceiveItem(null)
    },
    onError: (err) => toast.error(err instanceof Error ? err.message : 'Goods receipt failed'),
  })

  const lowStockAlerts = alerts.filter(
    (a) => a.alert_type === 'low_stock' || a.alert_type === 'out_of_stock'
  )

  const selectedSummary = inventory.find((s) => s.product.id === selectedProductId)
  const selectedRec = recommendations.find((r) => r.product_id === selectedProductId)

  const poStatusBadge = (status: string) => {
    switch (status) {
      case 'requested':
        return <Badge variant="info">Requested</Badge>
      case 'ordered':
        return <Badge variant="warning">Ordered</Badge>
      case 'partially_received':
        return <Badge variant="purple">Partially Received</Badge>
      case 'received':
        return <Badge variant="success">Received</Badge>
      default:
        return <Badge variant="danger">Cancelled</Badge>
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-xl font-semibold tracking-tight text-[#24332C]">
            Restocking & Goods Receiving
          </h1>
          <p className="text-xs text-[#69776F]">
            Resolve low-stock alerts, review demand-driven reorder math, and receive incoming
            supplier batches.
          </p>
        </div>
        {canManageRestocking && (
          <Button size="sm" onClick={() => openRestockModal()}>
            <Plus className="h-3.5 w-3.5" /> New Restock Request
          </Button>
        )}
      </div>

      {/* Low Stock Alerts */}
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center justify-between">
            <span>Active Low-Stock & Out-of-Stock Alerts</span>
            <Badge variant={lowStockAlerts.length > 0 ? 'warning' : 'success'}>
              {lowStockAlerts.length} open
            </Badge>
          </CardTitle>
          <CardDescription>
            Automatically synced on order reservations, dispatches, waste, and goods receipts.
          </CardDescription>
        </CardHeader>
        <CardContent>
          {alertsLoading ? (
            <Skeleton className="h-24 w-full" />
          ) : lowStockAlerts.length === 0 ? (
            <EmptyState
              icon={<CheckCircle2 className="h-5 w-5 text-[#218C5B]" />}
              title="All stock levels healthy"
              description="No products are currently below their reorder threshold."
            />
          ) : (
            <div className="space-y-2.5">
              {lowStockAlerts.map((alert) => {
                const rec = recommendations.find((r) => r.product_id === alert.product_id)
                return (
                  <div
                    key={alert.id}
                    className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between rounded-[10px] border border-[#E2E8E4] bg-[#F7F9F7] px-4 py-3"
                  >
                    <div className="flex items-start gap-3">
                      <AlertTriangle
                        className={`mt-0.5 h-4 w-4 shrink-0 ${
                          alert.severity === 'critical' ? 'text-[#DC5656]' : 'text-[#B7791F]'
                        }`}
                      />
                      <div>
                        <div className="flex items-center gap-2">
                          <span className="text-sm font-semibold text-[#24332C]">
                            {alert.product?.name ?? 'Product'}
                          </span>
                          <Badge variant={alert.severity === 'critical' ? 'danger' : 'warning'}>
                            {alert.alert_type === 'out_of_stock' ? 'Critical: Out of Stock' : 'Low Stock'}
                          </Badge>
                        </div>
                        <div className="mt-0.5 text-xs text-[#69776F] tabular-nums">
                          Available: <strong>{rec?.available_stock ?? 0}</strong> • Threshold:{' '}
                          <strong>{rec?.reorder_threshold ?? alert.product?.reorder_threshold}</strong> •
                          Incoming PO: <strong>{rec?.incoming_stock ?? 0}</strong> • Suggested:{' '}
                          <strong>{rec?.suggested_order_qty ?? 0}</strong>
                        </div>
                      </div>
                    </div>
                    {canManageRestocking && (
                      <Button
                        size="sm"
                        onClick={() =>
                          openRestockModal(alert.product_id, rec?.suggested_order_qty)
                        }
                      >
                        <RefreshCw className="h-3.5 w-3.5" /> Restock
                      </Button>
                    )}
                  </div>
                )
              })}
            </div>
          )}
        </CardContent>
      </Card>

      {/* Purchase Orders & Goods Receiving */}
      <Card>
        <CardHeader>
          <CardTitle>Purchase Orders & Goods Receiving</CardTitle>
          <CardDescription>
            Inventory increases only when physical batches are received and verified.
          </CardDescription>
        </CardHeader>
        {posLoading ? (
          <CardContent>
            <Skeleton className="h-36 w-full" />
          </CardContent>
        ) : purchaseOrders.length === 0 ? (
          <CardContent>
            <EmptyState
              icon={<Truck className="h-5 w-5" />}
              title="No purchase orders yet"
              description="Click Restock on any low-stock alert to create a purchase request."
            />
          </CardContent>
        ) : (
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>PO #</TableHead>
                <TableHead>Supplier</TableHead>
                <TableHead>Items & Outstanding</TableHead>
                <TableHead>Expected</TableHead>
                <TableHead>Status</TableHead>
                <TableHead className="text-right">Actions</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {purchaseOrders.map((po) => (
                <TableRow key={po.id}>
                  <TableCell className="font-mono text-xs font-semibold">{po.po_number}</TableCell>
                  <TableCell className="text-xs font-medium">{po.supplier?.name ?? '—'}</TableCell>
                  <TableCell>
                    <div className="space-y-1.5">
                      {(po.items ?? []).map((item) => {
                        const outstanding = item.requested_quantity - item.received_quantity
                        return (
                          <div
                            key={item.id}
                            className="flex items-center justify-between gap-3 text-xs"
                          >
                            <span>
                              {item.product?.name} —{' '}
                              <span className="tabular-nums text-[#69776F]">
                                {item.received_quantity}/{item.requested_quantity} received
                              </span>
                            </span>
                            {outstanding > 0 &&
                              po.status !== 'cancelled' &&
                              canManageRestocking && (
                                <Button
                                  size="sm"
                                  variant="soft"
                                  className="h-7 text-xs"
                                  onClick={() => {
                                    setReceiveItem(item)
                                    setRecvQty(String(outstanding))
                                    setRecvBatchCode(
                                      `B-${new Date().toISOString().slice(2, 10).replace(/-/g, '')}-${Math.floor(100 + Math.random() * 900)}`
                                    )
                                    setRecvExpiry(
                                      item.product?.tracks_expiry
                                        ? new Date(Date.now() + 7 * 86400000)
                                            .toISOString()
                                            .slice(0, 10)
                                        : ''
                                    )
                                    setRecvCost(String(item.unit_cost))
                                    setRecvIdempotencyKey(crypto.randomUUID())
                                  }}
                                >
                                  <Box className="h-3 w-3" /> Receive ({outstanding})
                                </Button>
                              )}
                          </div>
                        )
                      })}
                    </div>
                  </TableCell>
                  <TableCell className="text-xs tabular-nums text-[#69776F]">
                    {formatDate(po.expected_delivery_date)}
                  </TableCell>
                  <TableCell>{poStatusBadge(po.status)}</TableCell>
                  <TableCell className="text-right">
                    {po.status === 'requested' && canManageRestocking && (
                      <Button
                        size="sm"
                        variant="outline"
                        onClick={() => markOrderedMutation.mutate(po.id)}
                      >
                        Mark Ordered
                      </Button>
                    )}
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        )}
      </Card>

      {/* Explainable Reorder Recommendations */}
      <Card>
        <CardHeader>
          <CardTitle>Smart Reorder Recommendations (14-Day Sales Window)</CardTitle>
          <CardDescription>
            Formula: Reorder Point = (Avg Daily Demand × Lead Time) + Safety Stock. Suggested Qty =
            max(0, Target − Available − Incoming).
          </CardDescription>
        </CardHeader>
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Product</TableHead>
              <TableHead className="text-right">Avail / Incoming</TableHead>
              <TableHead className="text-right">Avg Demand/Day</TableHead>
              <TableHead className="text-right">Reorder Point</TableHead>
              <TableHead className="text-right">Suggested Order</TableHead>
              <TableHead>Basis</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {recommendations
              .filter((r: ReorderRecommendation) => r.suggested_order_qty > 0 || r.sold_in_period > 0)
              .slice(0, 12)
              .map((r) => (
                <TableRow key={r.product_id}>
                  <TableCell>
                    <div className="text-sm font-medium">{r.product_name}</div>
                    <div className="font-mono text-xs text-[#69776F]">{r.sku}</div>
                  </TableCell>
                  <TableCell className="text-right tabular-nums text-xs">
                    {r.available_stock} / {r.incoming_stock}
                  </TableCell>
                  <TableCell className="text-right tabular-nums text-xs">
                    {r.avg_daily_demand}
                  </TableCell>
                  <TableCell className="text-right tabular-nums text-xs">
                    {r.using_fallback_threshold ? r.reorder_threshold : r.calculated_reorder_point}
                  </TableCell>
                  <TableCell className="text-right tabular-nums font-semibold text-[#278765]">
                    {r.suggested_order_qty}
                  </TableCell>
                  <TableCell>
                    {r.using_fallback_threshold ? (
                      <span className="inline-flex items-center gap-1 text-xs text-[#69776F]">
                        <Info className="h-3 w-3" /> Threshold fallback (no 14d sales)
                      </span>
                    ) : (
                      <span className="text-xs text-[#218C5B]">
                        {r.sold_in_period} sold / 14d • {r.lead_time_days}d lead
                      </span>
                    )}
                  </TableCell>
                </TableRow>
              ))}
          </TableBody>
        </Table>
      </Card>

      {/* Create Restock PO Modal */}
      <Dialog open={restockOpen} onOpenChange={setRestockOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Create Restock Purchase Request</DialogTitle>
            <DialogDescription>
              Creates a purchase order without prematurely increasing physical inventory.
            </DialogDescription>
          </DialogHeader>
          <form
            onSubmit={(e) => {
              e.preventDefault()
              createPoMutation.mutate()
            }}
            className="space-y-3"
          >
            <div className="space-y-1">
              <Label htmlFor="po-prod">Product</Label>
              <NativeSelect
                id="po-prod"
                value={selectedProductId}
                onChange={(e) => {
                  const pid = e.target.value
                  setSelectedProductId(pid)
                  const s = inventory.find((x) => x.product.id === pid)
                  if (s) setUnitCost(String(s.product.default_cost_price))
                }}
              >
                {inventory.map((s) => (
                  <option key={s.product.id} value={s.product.id}>
                    {s.product.name} (Avail: {s.availableStock}, Threshold:{' '}
                    {s.product.reorder_threshold})
                  </option>
                ))}
              </NativeSelect>
            </div>

            {selectedSummary && (
              <div className="rounded-[8px] bg-[#F7F9F7] px-3 py-2 text-xs text-[#69776F] flex justify-between">
                <span>
                  Physical: <strong className="text-[#24332C]">{selectedSummary.physicalStock}</strong>{' '}
                  • Available:{' '}
                  <strong className="text-[#24332C]">{selectedSummary.availableStock}</strong>
                </span>
                <span>
                  Suggested:{' '}
                  <strong className="text-[#278765]">
                    {selectedRec?.suggested_order_qty ?? selectedSummary.product.target_stock}
                  </strong>
                </span>
              </div>
            )}

            <div className="space-y-1">
              <Label htmlFor="po-sup">Supplier</Label>
              <NativeSelect
                id="po-sup"
                value={selectedSupplierId}
                onChange={(e) => setSelectedSupplierId(e.target.value)}
              >
                {suppliers.map((sup) => (
                  <option key={sup.id} value={sup.id}>
                    {sup.name} ({sup.lead_time_days}d lead)
                  </option>
                ))}
              </NativeSelect>
            </div>

            <div className="grid grid-cols-3 gap-3">
              <div className="space-y-1">
                <Label htmlFor="po-qty">Quantity</Label>
                <Input
                  id="po-qty"
                  type="number"
                  min={1}
                  required
                  value={requestedQty}
                  onChange={(e) => setRequestedQty(e.target.value)}
                />
              </div>
              <div className="space-y-1">
                <Label htmlFor="po-cost">Unit Cost (INR)</Label>
                <Input
                  id="po-cost"
                  type="number"
                  step="0.01"
                  min={0}
                  required
                  value={unitCost}
                  onChange={(e) => setUnitCost(e.target.value)}
                />
              </div>
              <div className="space-y-1">
                <Label htmlFor="po-date">Expected Date</Label>
                <Input
                  id="po-date"
                  type="date"
                  value={expectedDate}
                  onChange={(e) => setExpectedDate(e.target.value)}
                />
              </div>
            </div>

            <div className="space-y-1">
              <Label htmlFor="po-notes">Purchase Notes</Label>
              <Textarea
                id="po-notes"
                placeholder="Urgent dark-store replenishment..."
                value={poNotes}
                onChange={(e) => setPoNotes(e.target.value)}
              />
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <Button type="button" variant="outline" onClick={() => setRestockOpen(false)}>
                Cancel
              </Button>
              <Button type="submit" disabled={createPoMutation.isPending}>
                {createPoMutation.isPending ? 'Creating...' : 'Create Restock Request'}
              </Button>
            </div>
          </form>
        </DialogContent>
      </Dialog>

      {/* Goods Receiving Modal */}
      <Dialog open={Boolean(receiveItem)} onOpenChange={(o) => !o && setReceiveItem(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Receive Goods into Batch Inventory</DialogTitle>
            <DialogDescription>
              {receiveItem?.product?.name} — creates a new tracked inventory batch and updates the
              PO status.
            </DialogDescription>
          </DialogHeader>
          <form
            onSubmit={(e) => {
              e.preventDefault()
              receiveMutation.mutate()
            }}
            className="space-y-3"
          >
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1">
                <Label htmlFor="recv-qty">Received Quantity</Label>
                <Input
                  id="recv-qty"
                  type="number"
                  min={1}
                  max={
                    receiveItem
                      ? receiveItem.requested_quantity - receiveItem.received_quantity
                      : undefined
                  }
                  required
                  value={recvQty}
                  onChange={(e) => setRecvQty(e.target.value)}
                />
              </div>
              <div className="space-y-1">
                <Label htmlFor="recv-cost">Unit Cost (INR)</Label>
                <Input
                  id="recv-cost"
                  type="number"
                  step="0.01"
                  min={0}
                  required
                  value={recvCost}
                  onChange={(e) => setRecvCost(e.target.value)}
                />
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1">
                <Label htmlFor="recv-batch">Batch Identifier</Label>
                <Input
                  id="recv-batch"
                  required
                  value={recvBatchCode}
                  onChange={(e) => setRecvBatchCode(e.target.value)}
                />
              </div>
              <div className="space-y-1">
                <Label htmlFor="recv-exp">
                  Expiry Date {receiveItem?.product?.tracks_expiry ? '(Required)' : '(Optional)'}
                </Label>
                <Input
                  id="recv-exp"
                  type="date"
                  required={Boolean(receiveItem?.product?.tracks_expiry)}
                  value={recvExpiry}
                  onChange={(e) => setRecvExpiry(e.target.value)}
                />
              </div>
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <Button type="button" variant="outline" onClick={() => setReceiveItem(null)}>
                Cancel
              </Button>
              <Button type="submit" disabled={receiveMutation.isPending}>
                {receiveMutation.isPending ? 'Receiving...' : 'Confirm Goods Receipt'}
              </Button>
            </div>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  )
}
