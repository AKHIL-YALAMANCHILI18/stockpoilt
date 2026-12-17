import { useMemo, useState } from 'react'
import { useNavigate, useSearchParams } from 'react-router-dom'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import {
  AlertTriangle,
  ClipboardList,
  Kanban,
  List,
  PackageCheck,
  Plus,
  Search,
  Trash2,
  XCircle,
} from 'lucide-react'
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
import { cn, formatCurrency, formatDateTime } from '@/lib/utils'
import { fetchInventorySummaries } from '@/services/inventoryService'
import { cancelOrder, createOrder, fetchOrders, startPacking } from '@/services/orderService'
import type { Order, OrderStatus } from '@/types/database'

const BOARD_COLUMNS: Array<{ status: OrderStatus; label: string; bg: string; border: string }> = [
  { status: 'incoming', label: 'Incoming', bg: 'bg-[#EEF4FB]', border: 'border-[#C8DDF3]' },
  { status: 'packing', label: 'Packing', bg: 'bg-[#FEF6E7]', border: 'border-[#F6DFB0]' },
  { status: 'packed', label: 'Packed', bg: 'bg-[#E9F5EC]', border: 'border-[#C5E4CE]' },
  { status: 'out_for_delivery', label: 'Out for Delivery', bg: 'bg-[#F4F1FA]', border: 'border-[#DDD5EE]' },
  { status: 'delivered', label: 'Delivered', bg: 'bg-[#F0F4F1]', border: 'border-[#E2E8E4]' },
]

export function orderStatusBadge(status: OrderStatus) {
  switch (status) {
    case 'incoming':
      return <Badge variant="info">Incoming</Badge>
    case 'packing':
      return <Badge variant="warning">Packing</Badge>
    case 'packed':
      return <Badge variant="success">Packed</Badge>
    case 'out_for_delivery':
      return <Badge variant="purple">Out for Delivery</Badge>
    case 'delivered':
      return <Badge variant="neutral">Delivered</Badge>
    case 'stock_issue':
      return <Badge variant="danger">Stock Issue</Badge>
    case 'cancelled':
      return <Badge variant="danger">Cancelled</Badge>
  }
}

export function OrdersPage() {
  const { activeStore, canPackOrders } = useAuth()
  const navigate = useNavigate()
  const queryClient = useQueryClient()
  const [searchParams] = useSearchParams()

  const [viewMode, setViewMode] = useState<'kanban' | 'table'>('kanban')
  const [search, setSearch] = useState(() => searchParams.get('search') ?? '')
  const [statusFilter, setStatusFilter] = useState<string>('all')
  const [createOpen, setCreateOpen] = useState(false)
  const [draggedOrderId, setDraggedOrderId] = useState<string | null>(null)

  const [customerName, setCustomerName] = useState('')
  const [deliveryAddress, setDeliveryAddress] = useState('')
  const [orderItems, setOrderItems] = useState<Array<{ product_id: string; quantity: number }>>([])
  const [idempotencyKey, setIdempotencyKey] = useState(() => crypto.randomUUID())
  const [insufficientError, setInsufficientError] = useState<string | null>(null)

  const { data: orders = [], isLoading } = useQuery({
    queryKey: ['orders', activeStore?.id],
    enabled: Boolean(activeStore?.id),
    refetchInterval: 20_000,
    queryFn: () => fetchOrders(activeStore!.id),
  })

  const { data: inventory = [] } = useQuery({
    queryKey: ['inventory', activeStore?.id],
    enabled: Boolean(activeStore?.id),
    queryFn: () => fetchInventorySummaries(activeStore!.id),
  })

  const activeProducts = useMemo(() => inventory.filter((s) => s.product.active), [inventory])

  const filteredOrders = useMemo(() => {
    const q = search.trim().toLowerCase()
    return orders.filter((o) => {
      if (statusFilter !== 'all' && o.status !== statusFilter) return false
      if (q) {
        return (
          o.order_number.toLowerCase().includes(q) ||
          o.customer_name.toLowerCase().includes(q)
        )
      }
      return true
    })
  }, [orders, search, statusFilter])

  const createMutation = useMutation({
    mutationFn: async (allowStockIssue: boolean) => {
      if (!activeStore) throw new Error('No active store')
      if (orderItems.length === 0) throw new Error('Add at least one product.')
      return createOrder({
        storeId: activeStore.id,
        customerName,
        deliveryAddress,
        items: orderItems,
        idempotencyKey,
        allowStockIssue,
      })
    },
    onSuccess: (orderId) => {
      toast.success('Order created with FEFO/FIFO batch allocation')
      queryClient.invalidateQueries({ queryKey: ['orders', activeStore?.id] })
      queryClient.invalidateQueries({ queryKey: ['inventory', activeStore?.id] })
      queryClient.invalidateQueries({ queryKey: ['alerts', activeStore?.id] })
      queryClient.invalidateQueries({ queryKey: ['dashboard', activeStore?.id] })
      setCreateOpen(false)
      setCustomerName('')
      setDeliveryAddress('')
      setOrderItems([])
      setInsufficientError(null)
      setIdempotencyKey(crypto.randomUUID())
      navigate(`/orders/${orderId}`)
    },
    onError: (err) => {
      const msg = err instanceof Error ? err.message : 'Failed to create order'
      if (msg.toLowerCase().includes('insufficient')) {
        setInsufficientError(msg)
      } else {
        toast.error(msg)
      }
    },
  })

  const startPackingMutation = useMutation({
    mutationFn: (orderId: string) => startPacking(orderId),
    onSuccess: (_, orderId) => {
      toast.success('Packing started')
      queryClient.invalidateQueries({ queryKey: ['orders', activeStore?.id] })
      navigate(`/orders/${orderId}`)
    },
    onError: (err) => toast.error(err instanceof Error ? err.message : 'Cannot start packing'),
  })

  const cancelMutation = useMutation({
    mutationFn: (orderId: string) => cancelOrder(orderId, 'Cancelled from orders queue'),
    onSuccess: () => {
      toast.success('Order cancelled and reservations released')
      queryClient.invalidateQueries({ queryKey: ['orders', activeStore?.id] })
      queryClient.invalidateQueries({ queryKey: ['inventory', activeStore?.id] })
      queryClient.invalidateQueries({ queryKey: ['alerts', activeStore?.id] })
    },
    onError: (err) => toast.error(err instanceof Error ? err.message : 'Cancellation failed'),
  })

  const handleOpenCreate = () => {
    setCustomerName('')
    setDeliveryAddress('')
    setInsufficientError(null)
    setIdempotencyKey(crypto.randomUUID())
    if (activeProducts.length > 0) {
      setOrderItems([{ product_id: activeProducts[0].product.id, quantity: 1 }])
    } else {
      setOrderItems([])
    }
    setCreateOpen(true)
  }

  const handleDropOnColumn = (targetStatus: OrderStatus) => {
    if (!draggedOrderId) return
    const order = orders.find((o) => o.id === draggedOrderId)
    setDraggedOrderId(null)
    if (!order || order.status === targetStatus) return

    // Validated backend transitions only — no stage skipping!
    if (order.status === 'incoming' && targetStatus === 'packing') {
      startPackingMutation.mutate(order.id)
    } else if (order.status === 'packing' && targetStatus === 'packed') {
      toast.info('Open the packing checklist to confirm picked items before marking packed.')
      navigate(`/orders/${order.id}`)
    } else if (order.status === 'packed' && targetStatus === 'out_for_delivery') {
      toast.info('Assign a delivery employee on the Dispatch page.')
      navigate('/dispatch')
    } else {
      toast.error(`Invalid stage transition from "${order.status}" to "${targetStatus}".`)
    }
  }

  const stockIssuesCount = orders.filter((o) => o.status === 'stock_issue').length

  return (
    <div className="space-y-5">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-xl font-semibold tracking-tight text-[#24332C]">Incoming Orders</h1>
          <p className="text-xs text-[#69776F]">
            FEFO-allocated dark-store fulfillment queue from intake to delivery.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex rounded-[10px] border border-[#E2E8E4] bg-white p-0.5">
            <button
              type="button"
              onClick={() => setViewMode('kanban')}
              className={cn(
                'inline-flex items-center gap-1.5 rounded-[8px] px-3 py-1.5 text-xs font-medium cursor-pointer',
                viewMode === 'kanban' ? 'bg-[#E9F5EC] text-[#216C51]' : 'text-[#69776F]'
              )}
            >
              <Kanban className="h-3.5 w-3.5" /> Board
            </button>
            <button
              type="button"
              onClick={() => setViewMode('table')}
              className={cn(
                'inline-flex items-center gap-1.5 rounded-[8px] px-3 py-1.5 text-xs font-medium cursor-pointer',
                viewMode === 'table' ? 'bg-[#E9F5EC] text-[#216C51]' : 'text-[#69776F]'
              )}
            >
              <List className="h-3.5 w-3.5" /> Table
            </button>
          </div>

          {canPackOrders && (
            <Button size="sm" onClick={handleOpenCreate}>
              <Plus className="h-3.5 w-3.5" /> New Order
            </Button>
          )}
        </div>
      </div>

      {stockIssuesCount > 0 && (
        <div className="flex items-center justify-between rounded-[12px] border border-[#F5C6C6] bg-[#FDF0F0] px-4 py-3 text-xs text-[#DC5656]">
          <div className="flex items-center gap-2">
            <AlertTriangle className="h-4 w-4 shrink-0" />
            <span>
              <strong>{stockIssuesCount}</strong> order(s) flagged with a Stock Issue requiring
              restock or reallocation.
            </span>
          </div>
          <Button
            size="sm"
            variant="outline"
            onClick={() => {
              setStatusFilter('stock_issue')
              setViewMode('table')
            }}
          >
            View Issues
          </Button>
        </div>
      )}

      {/* Search & Filter */}
      <Card>
        <CardContent className="p-4">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
            <div className="relative flex-1">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#69776F]" />
              <Input
                placeholder="Search order number or customer name..."
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                className="pl-9"
              />
            </div>
            <NativeSelect
              aria-label="Filter by order status"
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
              className="sm:w-52"
            >
              <option value="all">All active & recent</option>
              <option value="incoming">Incoming</option>
              <option value="packing">Packing</option>
              <option value="packed">Packed</option>
              <option value="out_for_delivery">Out for Delivery</option>
              <option value="delivered">Delivered</option>
              <option value="stock_issue">Stock Issue</option>
              <option value="cancelled">Cancelled</option>
            </NativeSelect>
          </div>
        </CardContent>
      </Card>

      {isLoading ? (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-3 lg:grid-cols-5">
          {Array.from({ length: 5 }).map((_, i) => (
            <Skeleton key={i} className="h-64 w-full" />
          ))}
        </div>
      ) : viewMode === 'kanban' ? (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-5">
          {BOARD_COLUMNS.map((col) => {
            const colOrders = filteredOrders.filter((o) => o.status === col.status)
            return (
              <div
                key={col.status}
                onDragOver={(e) => e.preventDefault()}
                onDrop={() => handleDropOnColumn(col.status)}
                className={cn(
                  'flex flex-col rounded-[12px] border p-3 min-h-[340px]',
                  col.bg,
                  col.border
                )}
              >
                <div className="mb-3 flex items-center justify-between px-1">
                  <span className="text-xs font-semibold text-[#24332C]">{col.label}</span>
                  <span className="rounded-full bg-white/80 px-2 py-0.5 text-xs font-semibold tabular-nums text-[#24332C]">
                    {colOrders.length}
                  </span>
                </div>

                <div className="space-y-2.5 flex-1">
                  {colOrders.length === 0 ? (
                    <div className="rounded-[10px] border border-dashed border-[#E2E8E4] bg-white/50 p-4 text-center text-xs text-[#69776F]">
                      No orders
                    </div>
                  ) : (
                    colOrders.map((order: Order) => (
                      <div
                        key={order.id}
                        draggable={canPackOrders}
                        onDragStart={() => setDraggedOrderId(order.id)}
                        className="rounded-[10px] border border-[#E2E8E4] bg-white p-3 shadow-xs transition-shadow hover:shadow-sm"
                      >
                        <div className="flex items-start justify-between gap-2">
                          <button
                            type="button"
                            onClick={() => navigate(`/orders/${order.id}`)}
                            className="font-mono text-xs font-semibold text-[#278765] hover:underline text-left cursor-pointer"
                          >
                            {order.order_number}
                          </button>
                          <span className="text-xs font-semibold tabular-nums text-[#24332C]">
                            {formatCurrency(order.total_amount, activeStore?.currency)}
                          </span>
                        </div>

                        <div className="mt-1 text-xs font-medium text-[#24332C] truncate">
                          {order.customer_name}
                        </div>
                        <div className="text-[11px] text-[#69776F] truncate">
                          {order.items?.length ?? 0} item(s) •{' '}
                          {formatDateTime(order.created_at, activeStore?.timezone)}
                        </div>

                        <div className="mt-3 flex flex-wrap gap-1.5">
                          {order.status === 'incoming' && canPackOrders && (
                            <Button
                              size="sm"
                              variant="soft"
                              className="h-7 flex-1 text-xs"
                              onClick={() => startPackingMutation.mutate(order.id)}
                            >
                              <PackageCheck className="h-3 w-3" /> Start Packing
                            </Button>
                          )}
                          {order.status === 'packing' && canPackOrders && (
                            <Button
                              size="sm"
                              className="h-7 flex-1 text-xs"
                              onClick={() => navigate(`/orders/${order.id}`)}
                            >
                              Open Checklist
                            </Button>
                          )}
                          {order.status === 'packed' && (
                            <Button
                              size="sm"
                              variant="outline"
                              className="h-7 flex-1 text-xs"
                              onClick={() => navigate('/dispatch')}
                            >
                              Go to Dispatch
                            </Button>
                          )}
                          {['incoming', 'packing', 'packed'].includes(order.status) &&
                            canPackOrders && (
                              <Button
                                size="icon"
                                variant="ghost"
                                className="h-7 w-7 text-[#DC5656]"
                                title="Cancel order"
                                aria-label={`Cancel ${order.order_number}`}
                                onClick={() => cancelMutation.mutate(order.id)}
                              >
                                <XCircle className="h-3.5 w-3.5" />
                              </Button>
                            )}
                        </div>
                      </div>
                    ))
                  )}
                </div>
              </div>
            )
          })}
        </div>
      ) : (
        <Card>
          {filteredOrders.length === 0 ? (
            <EmptyState
              icon={<ClipboardList className="h-5 w-5" />}
              title="No orders found"
              description="Create a new order or clear your status filter."
            />
          ) : (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Order #</TableHead>
                  <TableHead>Customer</TableHead>
                  <TableHead>Items</TableHead>
                  <TableHead className="text-right">Total</TableHead>
                  <TableHead>Status</TableHead>
                  <TableHead>Created</TableHead>
                  <TableHead className="text-right">Actions</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {filteredOrders.map((o) => (
                  <TableRow key={o.id}>
                    <TableCell className="font-mono text-xs font-semibold">
                      <button
                        type="button"
                        onClick={() => navigate(`/orders/${o.id}`)}
                        className="text-[#278765] hover:underline cursor-pointer"
                      >
                        {o.order_number}
                      </button>
                    </TableCell>
                    <TableCell>
                      <div className="text-sm font-medium">{o.customer_name}</div>
                      <div className="text-xs text-[#69776F] truncate max-w-[220px]">
                        {o.delivery_address}
                      </div>
                    </TableCell>
                    <TableCell className="text-xs tabular-nums">
                      {o.items?.reduce((acc, i) => acc + i.quantity, 0) ?? 0} units
                    </TableCell>
                    <TableCell className="text-right tabular-nums font-medium">
                      {formatCurrency(o.total_amount, activeStore?.currency)}
                    </TableCell>
                    <TableCell>{orderStatusBadge(o.status)}</TableCell>
                    <TableCell className="text-xs text-[#69776F]">
                      {formatDateTime(o.created_at, activeStore?.timezone)}
                    </TableCell>
                    <TableCell className="text-right">
                      <div className="flex justify-end gap-1.5">
                        <Button
                          size="sm"
                          variant="outline"
                          onClick={() => navigate(`/orders/${o.id}`)}
                        >
                          Details
                        </Button>
                        {['incoming', 'packing', 'packed', 'stock_issue'].includes(o.status) &&
                          canPackOrders && (
                            <Button
                              size="sm"
                              variant="ghost"
                              className="text-[#DC5656]"
                              onClick={() => cancelMutation.mutate(o.id)}
                            >
                              Cancel
                            </Button>
                          )}
                      </div>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          )}
        </Card>
      )}

      {/* Create Order Dialog */}
      <Dialog open={createOpen} onOpenChange={setCreateOpen}>
        <DialogContent className="max-w-xl">
          <DialogHeader>
            <DialogTitle>Create Customer Order</DialogTitle>
            <DialogDescription>
              Server-side FEFO/FIFO allocation reserves earliest-expiring eligible batches atomically.
            </DialogDescription>
          </DialogHeader>

          <form
            onSubmit={(e) => {
              e.preventDefault()
              setInsufficientError(null)
              createMutation.mutate(false)
            }}
            className="space-y-4"
          >
            {insufficientError && (
              <div className="rounded-[10px] border border-[#F5C6C6] bg-[#FDF0F0] p-3 text-xs text-[#DC5656] space-y-2">
                <p className="font-medium">{insufficientError}</p>
                <div className="flex flex-wrap gap-2">
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    onClick={() => createMutation.mutate(true)}
                  >
                    Create as Stock Issue Order (No Reservation)
                  </Button>
                </div>
              </div>
            )}

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div className="space-y-1">
                <Label htmlFor="ord-cust">Customer Name</Label>
                <Input
                  id="ord-cust"
                  required
                  placeholder="e.g. Meera Krishnan"
                  value={customerName}
                  onChange={(e) => setCustomerName(e.target.value)}
                />
              </div>
              <div className="space-y-1">
                <Label htmlFor="ord-addr">Delivery Address</Label>
                <Input
                  id="ord-addr"
                  required
                  placeholder="e.g. 12th Main, Indiranagar"
                  value={deliveryAddress}
                  onChange={(e) => setDeliveryAddress(e.target.value)}
                />
              </div>
            </div>

            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <Label>Order Items</Label>
                <Button
                  type="button"
                  size="sm"
                  variant="soft"
                  onClick={() => {
                    if (activeProducts[0]) {
                      setOrderItems([
                        ...orderItems,
                        { product_id: activeProducts[0].product.id, quantity: 1 },
                      ])
                    }
                  }}
                >
                  <Plus className="h-3.5 w-3.5" /> Add Line
                </Button>
              </div>

              <div className="space-y-2 max-h-60 overflow-y-auto pr-1">
                {orderItems.map((line, idx) => {
                  const summary = activeProducts.find((s) => s.product.id === line.product_id)
                  return (
                    <div key={idx} className="flex items-center gap-2">
                      <NativeSelect
                        aria-label={`Product ${idx + 1}`}
                        value={line.product_id}
                        onChange={(e) => {
                          const next = [...orderItems]
                          next[idx].product_id = e.target.value
                          setOrderItems(next)
                        }}
                        className="flex-1"
                      >
                        {activeProducts.map((s) => (
                          <option key={s.product.id} value={s.product.id}>
                            {s.product.name} ({s.availableStock} avail •{' '}
                            {formatCurrency(s.product.selling_price, activeStore?.currency)})
                          </option>
                        ))}
                      </NativeSelect>
                      <Input
                        type="number"
                        min={1}
                        required
                        aria-label={`Quantity ${idx + 1}`}
                        value={line.quantity}
                        onChange={(e) => {
                          const next = [...orderItems]
                          next[idx].quantity = Math.max(1, Number(e.target.value) || 1)
                          setOrderItems(next)
                        }}
                        className="w-20 tabular-nums"
                      />
                      <span className="w-16 text-right text-xs text-[#69776F] tabular-nums">
                        {summary
                          ? formatCurrency(
                              summary.product.selling_price * line.quantity,
                              activeStore?.currency
                            )
                          : '—'}
                      </span>
                      {orderItems.length > 1 && (
                        <Button
                          type="button"
                          size="icon"
                          variant="ghost"
                          onClick={() => setOrderItems(orderItems.filter((_, i) => i !== idx))}
                        >
                          <Trash2 className="h-3.5 w-3.5 text-[#DC5656]" />
                        </Button>
                      )}
                    </div>
                  )
                })}
              </div>
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <Button type="button" variant="outline" onClick={() => setCreateOpen(false)}>
                Cancel
              </Button>
              <Button type="submit" disabled={createMutation.isPending}>
                {createMutation.isPending ? 'Reserving Stock...' : 'Create & Reserve Order'}
              </Button>
            </div>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  )
}
