import { useEffect, useState } from 'react'
import { useNavigate, useParams } from 'react-router-dom'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import {
  AlertTriangle,
  ArrowLeft,
  CheckCircle2,
  PackageCheck,
  RefreshCw,
  Truck,
} from 'lucide-react'
import { toast } from 'sonner'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { Skeleton } from '@/components/ui/skeleton'
import { useAuth } from '@/contexts/AuthContext'
import { daysUntil, formatCurrency, formatDate, formatDateTime } from '@/lib/utils'
import {
  completePacking,
  confirmPickedItems,
  fetchOrderById,
  reallocateOrderStock,
  startPacking,
} from '@/services/orderService'
import { orderStatusBadge } from './OrdersPage'

export function OrderPackingPage() {
  const { orderId } = useParams<{ orderId: string }>()
  const navigate = useNavigate()
  const queryClient = useQueryClient()
  const { activeStore, canPackOrders, canDispatchOrders } = useAuth()

  const [picks, setPicks] = useState<Record<string, number>>({})

  const { data: order, isLoading } = useQuery({
    queryKey: ['order', orderId],
    enabled: Boolean(orderId),
    queryFn: () => fetchOrderById(orderId!),
  })

  useEffect(() => {
    if (!order?.items) return
    const next: Record<string, number> = {}
    for (const item of order.items) {
      for (const alloc of item.allocations ?? []) {
        next[alloc.id] = alloc.picked_quantity
      }
    }
    setPicks(next)
  }, [order])

  const invalidateAll = () => {
    queryClient.invalidateQueries({ queryKey: ['order', orderId] })
    queryClient.invalidateQueries({ queryKey: ['orders', activeStore?.id] })
    queryClient.invalidateQueries({ queryKey: ['inventory', activeStore?.id] })
  }

  const startMutation = useMutation({
    mutationFn: () => startPacking(orderId!),
    onSuccess: () => {
      toast.success('Packing started')
      invalidateAll()
    },
    onError: (err) => toast.error(err instanceof Error ? err.message : 'Failed to start packing'),
  })

  const confirmPicksMutation = useMutation({
    mutationFn: async () => {
      const payload = Object.entries(picks).map(([allocation_id, picked_quantity]) => ({
        allocation_id,
        picked_quantity,
      }))
      await confirmPickedItems(orderId!, payload)
    },
    onSuccess: () => {
      toast.success('Picked quantities confirmed')
      invalidateAll()
    },
    onError: (err) => toast.error(err instanceof Error ? err.message : 'Failed to confirm picks'),
  })

  const completeMutation = useMutation({
    mutationFn: async () => {
      const payload = Object.entries(picks).map(([allocation_id, picked_quantity]) => ({
        allocation_id,
        picked_quantity,
      }))
      if (payload.length > 0) {
        await confirmPickedItems(orderId!, payload)
      }
      await completePacking(orderId!)
    },
    onSuccess: () => {
      toast.success('Order marked as Packed and ready for dispatch')
      invalidateAll()
    },
    onError: (err) => toast.error(err instanceof Error ? err.message : 'Cannot complete packing'),
  })

  const reallocateMutation = useMutation({
    mutationFn: (orderItemId: string) => reallocateOrderStock(orderId!, orderItemId),
    onSuccess: () => {
      toast.success('Stock reallocated to eligible batch')
      invalidateAll()
    },
    onError: (err) => toast.error(err instanceof Error ? err.message : 'Reallocation failed'),
  })

  if (isLoading) {
    return (
      <div className="space-y-4">
        <Skeleton className="h-10 w-64" />
        <Skeleton className="h-72 w-full" />
      </div>
    )
  }

  if (!order) {
    return (
      <div className="py-12 text-center text-sm text-[#69776F]">
        Order not found.{' '}
        <button type="button" onClick={() => navigate('/orders')} className="text-[#278765] underline">
          Return to Orders
        </button>
      </div>
    )
  }

  const allAllocations = (order.items ?? []).flatMap((i) => i.allocations ?? [])
  const totalUnits = allAllocations.reduce((s, a) => s + a.quantity, 0)
  const pickedUnits = allAllocations.reduce((s, a) => s + (picks[a.id] ?? a.picked_quantity), 0)
  const progressPct = totalUnits > 0 ? Math.round((pickedUnits / totalUnits) * 100) : 0

  return (
    <div className="space-y-5">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex items-center gap-3">
          <Button variant="outline" size="icon" onClick={() => navigate('/orders')}>
            <ArrowLeft className="h-4 w-4" />
          </Button>
          <div>
            <div className="flex items-center gap-2.5">
              <h1 className="text-xl font-semibold tracking-tight text-[#24332C] font-mono">
                {order.order_number}
              </h1>
              {orderStatusBadge(order.status)}
            </div>
            <p className="text-xs text-[#69776F]">
              {order.customer_name} • {order.delivery_address} •{' '}
              {formatCurrency(order.total_amount, activeStore?.currency)}
            </p>
          </div>
        </div>

        <div className="flex flex-wrap gap-2">
          {order.status === 'incoming' && canPackOrders && (
            <Button onClick={() => startMutation.mutate()} disabled={startMutation.isPending}>
              <PackageCheck className="h-4 w-4" /> Start Packing
            </Button>
          )}
          {order.status === 'packing' && canPackOrders && (
            <>
              <Button
                variant="outline"
                onClick={() => confirmPicksMutation.mutate()}
                disabled={confirmPicksMutation.isPending}
              >
                Save Progress
              </Button>
              <Button
                onClick={() => completeMutation.mutate()}
                disabled={completeMutation.isPending || pickedUnits < totalUnits}
              >
                <CheckCircle2 className="h-4 w-4" /> Mark as Packed
              </Button>
            </>
          )}
          {order.status === 'packed' && canDispatchOrders && (
            <Button onClick={() => navigate('/dispatch')}>
              <Truck className="h-4 w-4" /> Proceed to Dispatch
            </Button>
          )}
        </div>
      </div>

      {/* Packing Progress */}
      <Card>
        <CardContent className="p-4">
          <div className="flex items-center justify-between text-xs font-medium text-[#24332C] mb-2">
            <span>Picking Progress</span>
            <span className="tabular-nums">
              {pickedUnits} / {totalUnits} units confirmed ({progressPct}%)
            </span>
          </div>
          <div className="h-2 w-full overflow-hidden rounded-full bg-[#F0F4F1]">
            <div
              className="h-full rounded-full bg-[#278765] transition-all duration-200"
              style={{ width: `${progressPct}%` }}
            />
          </div>
        </CardContent>
      </Card>

      {/* Line Items & FEFO Batch Allocations */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
        <div className="lg:col-span-2 space-y-3">
          {(order.items ?? []).map((item) => {
            const allocs = item.allocations ?? []
            const hasExpiredBatch = allocs.some((a) => {
              const d = daysUntil(a.batch?.expiry_date)
              return a.batch?.status !== 'active' || (d !== null && d <= 0)
            })

            return (
              <Card key={item.id}>
                <CardContent className="p-4 space-y-3">
                  <div className="flex items-start justify-between gap-3">
                    <div className="flex items-center gap-3">
                      <img
                        src={item.product?.image_url || '/products/groceries.svg'}
                        alt={item.product?.name ?? 'Product'}
                        className="h-11 w-11 rounded-[10px] border border-[#E2E8E4] shrink-0"
                      />
                      <div>
                        <div className="text-sm font-semibold text-[#24332C]">
                          {item.product?.name}
                        </div>
                        <div className="text-xs text-[#69776F]">
                          SKU: {item.product?.sku} • Bin: {item.product?.storage_location} • Qty
                          required: <strong className="text-[#24332C]">{item.quantity}</strong>
                        </div>
                      </div>
                    </div>
                    <div className="text-right text-xs tabular-nums font-medium">
                      {formatCurrency(item.line_total, activeStore?.currency)}
                    </div>
                  </div>

                  {hasExpiredBatch && canPackOrders && (
                    <div className="flex items-center justify-between rounded-[8px] border border-[#F5C6C6] bg-[#FDF0F0] px-3 py-2 text-xs text-[#DC5656]">
                      <span className="flex items-center gap-1.5">
                        <AlertTriangle className="h-3.5 w-3.5" />
                        Allocated batch is expired or quarantined.
                      </span>
                      <Button
                        size="sm"
                        variant="outline"
                        onClick={() => reallocateMutation.mutate(item.id)}
                      >
                        <RefreshCw className="h-3 w-3" /> Reallocate
                      </Button>
                    </div>
                  )}

                  {allocs.length === 0 ? (
                    <div className="flex items-center justify-between rounded-[8px] bg-[#FEF6E7] px-3 py-2 text-xs text-[#B7791F]">
                      <span>No batch allocated (Stock Issue).</span>
                      {canPackOrders && (
                        <Button
                          size="sm"
                          variant="outline"
                          onClick={() => reallocateMutation.mutate(item.id)}
                        >
                          Allocate Now
                        </Button>
                      )}
                    </div>
                  ) : (
                    <div className="space-y-2">
                      {allocs.map((alloc) => {
                        const val = picks[alloc.id] ?? alloc.picked_quantity
                        const isPicked = val >= alloc.quantity
                        return (
                          <div
                            key={alloc.id}
                            className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between rounded-[10px] border border-[#E2E8E4] bg-[#F7F9F7] px-3 py-2.5"
                          >
                            <div className="space-y-0.5">
                              <div className="flex items-center gap-2">
                                <span className="font-mono text-xs font-semibold text-[#24332C]">
                                  Batch: {alloc.batch?.batch_code}
                                </span>
                                <Badge variant={isPicked ? 'success' : 'info'}>
                                  {isPicked ? 'Picked' : `Pick ${alloc.quantity}`}
                                </Badge>
                              </div>
                              <div className="text-[11px] text-[#69776F]">
                                Expiry:{' '}
                                {alloc.batch?.expiry_date
                                  ? formatDate(alloc.batch.expiry_date)
                                  : 'Non-perishable'}
                              </div>
                            </div>

                            {order.status === 'packing' && canPackOrders && (
                              <div className="flex items-center gap-2">
                                <Input
                                  type="number"
                                  min={0}
                                  max={alloc.quantity}
                                  aria-label={`Picked quantity for batch ${alloc.batch?.batch_code}`}
                                  value={val}
                                  onChange={(e) =>
                                    setPicks({
                                      ...picks,
                                      [alloc.id]: Math.min(
                                        alloc.quantity,
                                        Math.max(0, Number(e.target.value) || 0)
                                      ),
                                    })
                                  }
                                  className="h-8 w-20 text-center tabular-nums"
                                />
                                <Button
                                  type="button"
                                  size="sm"
                                  variant={isPicked ? 'soft' : 'outline'}
                                  onClick={() =>
                                    setPicks({
                                      ...picks,
                                      [alloc.id]: isPicked ? 0 : alloc.quantity,
                                    })
                                  }
                                >
                                  {isPicked ? 'Confirmed' : 'Confirm All'}
                                </Button>
                              </div>
                            )}
                          </div>
                        )
                      })}
                    </div>
                  )}
                </CardContent>
              </Card>
            )
          })}
        </div>

        {/* Status Timeline */}
        <Card className="h-fit">
          <CardHeader>
            <CardTitle>Order Timeline</CardTitle>
            <CardDescription>Audited fulfillment state transitions</CardDescription>
          </CardHeader>
          <CardContent>
            <ol className="space-y-3 border-l-2 border-[#E2E8E4] pl-4">
              {(order.history ?? []).map((h) => (
                <li key={h.id} className="relative">
                  <span className="absolute -left-[21px] top-1 h-2.5 w-2.5 rounded-full bg-[#278765]" />
                  <div className="text-xs font-semibold capitalize text-[#24332C]">
                    {h.new_status.replace(/_/g, ' ')}
                  </div>
                  {h.notes && <div className="text-xs text-[#69776F]">{h.notes}</div>}
                  <div className="text-[11px] text-[#69776F]">
                    {formatDateTime(h.created_at, activeStore?.timezone)}
                  </div>
                </li>
              ))}
            </ol>
          </CardContent>
        </Card>
      </div>
    </div>
  )
}
