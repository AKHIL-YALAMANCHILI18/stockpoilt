import { useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { CheckCircle2, Truck, UserCheck } from 'lucide-react'
import { toast } from 'sonner'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { EmptyState } from '@/components/ui/empty-state'
import { Input } from '@/components/ui/input'
import { Skeleton } from '@/components/ui/skeleton'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table'
import { useAuth } from '@/contexts/AuthContext'
import { formatCurrency, formatDateTime } from '@/lib/utils'
import { completeDelivery, dispatchOrder, fetchOrders } from '@/services/orderService'

export function DispatchPage() {
  const { activeStore, canDispatchOrders } = useAuth()
  const queryClient = useQueryClient()
  const [driverInputs, setDriverInputs] = useState<Record<string, string>>({})

  const { data: orders = [], isLoading } = useQuery({
    queryKey: ['orders', activeStore?.id],
    enabled: Boolean(activeStore?.id),
    refetchInterval: 20_000,
    queryFn: () => fetchOrders(activeStore!.id),
  })

  const invalidateAll = () => {
    queryClient.invalidateQueries({ queryKey: ['orders', activeStore?.id] })
    queryClient.invalidateQueries({ queryKey: ['inventory', activeStore?.id] })
    queryClient.invalidateQueries({ queryKey: ['alerts', activeStore?.id] })
    queryClient.invalidateQueries({ queryKey: ['dashboard', activeStore?.id] })
  }

  const dispatchMutation = useMutation({
    mutationFn: ({ orderId, driver }: { orderId: string; driver: string }) =>
      dispatchOrder(orderId, driver),
    onSuccess: () => {
      toast.success('Order dispatched — physical inventory deducted once')
      invalidateAll()
    },
    onError: (err) => toast.error(err instanceof Error ? err.message : 'Dispatch failed'),
  })

  const deliverMutation = useMutation({
    mutationFn: (orderId: string) => completeDelivery(orderId),
    onSuccess: () => {
      toast.success('Delivery confirmed — sale recorded in daily report')
      invalidateAll()
    },
    onError: (err) => toast.error(err instanceof Error ? err.message : 'Delivery confirmation failed'),
  })

  const packedOrders = orders.filter((o) => o.status === 'packed')
  const outForDelivery = orders.filter((o) => o.status === 'out_for_delivery')
  const deliveredOrders = orders.filter((o) => o.status === 'delivered').slice(0, 10)

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-xl font-semibold tracking-tight text-[#24332C]">Dispatch Management</h1>
        <p className="text-xs text-[#69776F]">
          Assign delivery riders, dispatch packed orders (atomic physical stock deduction), and
          confirm deliveries.
        </p>
      </div>

      {isLoading ? (
        <Skeleton className="h-64 w-full" />
      ) : (
        <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
          {/* Packed Orders Awaiting Dispatch */}
          <Card>
            <CardHeader>
              <CardTitle className="flex items-center justify-between">
                <span>Packed — Awaiting Dispatch</span>
                <Badge variant="success">{packedOrders.length}</Badge>
              </CardTitle>
              <CardDescription>
                Assign a delivery employee to deduct reserved stock and hand over the parcel.
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-3">
              {packedOrders.length === 0 ? (
                <EmptyState
                  icon={<Truck className="h-5 w-5" />}
                  title="No packed orders waiting"
                  description="Orders marked as Packed by warehouse staff appear here."
                />
              ) : (
                packedOrders.map((o) => (
                  <div
                    key={o.id}
                    className="rounded-[10px] border border-[#E2E8E4] bg-[#F7F9F7] p-4 space-y-3"
                  >
                    <div className="flex items-start justify-between">
                      <div>
                        <div className="font-mono text-xs font-semibold text-[#278765]">
                          {o.order_number}
                        </div>
                        <div className="text-sm font-medium text-[#24332C]">{o.customer_name}</div>
                        <div className="text-xs text-[#69776F]">{o.delivery_address}</div>
                      </div>
                      <div className="text-right">
                        <div className="text-sm font-semibold tabular-nums">
                          {formatCurrency(o.total_amount, activeStore?.currency)}
                        </div>
                        <div className="text-[11px] text-[#69776F]">
                          Packed {formatDateTime(o.packed_at, activeStore?.timezone)}
                        </div>
                      </div>
                    </div>

                    {canDispatchOrders && (
                      <form
                        onSubmit={(e) => {
                          e.preventDefault()
                          const driver = (driverInputs[o.id] ?? '').trim()
                          if (!driver) {
                            toast.error('Enter delivery personnel name')
                            return
                          }
                          dispatchMutation.mutate({ orderId: o.id, driver })
                        }}
                        className="flex items-center gap-2"
                      >
                        <Input
                          placeholder="Delivery rider name (e.g. Vikram S.)"
                          value={driverInputs[o.id] ?? ''}
                          onChange={(e) =>
                            setDriverInputs({ ...driverInputs, [o.id]: e.target.value })
                          }
                          className="h-8 bg-white"
                        />
                        <Button
                          type="submit"
                          size="sm"
                          disabled={dispatchMutation.isPending}
                        >
                          <Truck className="h-3.5 w-3.5" /> Dispatch
                        </Button>
                      </form>
                    )}
                  </div>
                ))
              )}
            </CardContent>
          </Card>

          {/* Out for Delivery */}
          <Card>
            <CardHeader>
              <CardTitle className="flex items-center justify-between">
                <span>Out for Delivery</span>
                <Badge variant="purple">{outForDelivery.length}</Badge>
              </CardTitle>
              <CardDescription>
                Confirm handover to customer to record the completed sale.
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-3">
              {outForDelivery.length === 0 ? (
                <EmptyState
                  icon={<UserCheck className="h-5 w-5" />}
                  title="No orders in transit"
                  description="Dispatched orders appear here until delivery is confirmed."
                />
              ) : (
                outForDelivery.map((o) => (
                  <div
                    key={o.id}
                    className="rounded-[10px] border border-[#E2E8E4] bg-white p-4 space-y-3"
                  >
                    <div className="flex items-start justify-between">
                      <div>
                        <div className="font-mono text-xs font-semibold text-[#6E59A5]">
                          {o.order_number}
                        </div>
                        <div className="text-sm font-medium text-[#24332C]">{o.customer_name}</div>
                        <div className="text-xs text-[#69776F]">{o.delivery_address}</div>
                        <div className="mt-1 text-xs text-[#24332C]">
                          Rider: <strong>{o.delivery_person_name}</strong>
                        </div>
                      </div>
                      <div className="text-right">
                        <div className="text-sm font-semibold tabular-nums">
                          {formatCurrency(o.total_amount, activeStore?.currency)}
                        </div>
                        <div className="text-[11px] text-[#69776F]">
                          Dispatched {formatDateTime(o.dispatched_at, activeStore?.timezone)}
                        </div>
                      </div>
                    </div>

                    {canDispatchOrders && (
                      <div className="flex justify-end">
                        <Button
                          size="sm"
                          variant="soft"
                          disabled={deliverMutation.isPending}
                          onClick={() => deliverMutation.mutate(o.id)}
                        >
                          <CheckCircle2 className="h-3.5 w-3.5" /> Confirm Delivery
                        </Button>
                      </div>
                    )}
                  </div>
                ))
              )}
            </CardContent>
          </Card>
        </div>
      )}

      {/* Recently Delivered */}
      <Card>
        <CardHeader>
          <CardTitle>Recent Completed Deliveries</CardTitle>
        </CardHeader>
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Order #</TableHead>
              <TableHead>Customer</TableHead>
              <TableHead>Delivery Rider</TableHead>
              <TableHead>Dispatched</TableHead>
              <TableHead>Delivered</TableHead>
              <TableHead className="text-right">Amount</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {deliveredOrders.length === 0 ? (
              <TableRow>
                <TableCell colSpan={6} className="text-center text-xs text-[#69776F]">
                  No completed deliveries yet.
                </TableCell>
              </TableRow>
            ) : (
              deliveredOrders.map((o) => (
                <TableRow key={o.id}>
                  <TableCell className="font-mono text-xs font-medium">{o.order_number}</TableCell>
                  <TableCell className="text-sm">{o.customer_name}</TableCell>
                  <TableCell className="text-xs text-[#69776F]">
                    {o.delivery_person_name ?? '—'}
                  </TableCell>
                  <TableCell className="text-xs text-[#69776F]">
                    {formatDateTime(o.dispatched_at, activeStore?.timezone)}
                  </TableCell>
                  <TableCell className="text-xs text-[#218C5B] font-medium">
                    {formatDateTime(o.delivered_at, activeStore?.timezone)}
                  </TableCell>
                  <TableCell className="text-right tabular-nums font-medium">
                    {formatCurrency(o.total_amount, activeStore?.currency)}
                  </TableCell>
                </TableRow>
              ))
            )}
          </TableBody>
        </Table>
      </Card>
    </div>
  )
}
