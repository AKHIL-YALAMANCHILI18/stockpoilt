import { requireSupabase } from '@/lib/supabase'
import type { Order } from '@/types/database'

export async function fetchOrders(storeId: string): Promise<Order[]> {
  const client = requireSupabase()
  const { data, error } = await client
    .from('orders')
    .select(
      `*,
      items:order_items(
        *,
        product:products(id, name, sku, image_url, storage_location, unit),
        allocations:order_allocations(
          *,
          batch:inventory_batches(id, batch_code, expiry_date, status, quantity_on_hand, quantity_reserved)
        )
      ),
      history:order_status_history(*, changer:profiles(full_name))`
    )
    .eq('store_id', storeId)
    .order('created_at', { ascending: false })
    .limit(100)

  if (error) throw error
  return (data as Order[]) ?? []
}

export async function fetchOrderById(orderId: string): Promise<Order> {
  const client = requireSupabase()
  const { data, error } = await client
    .from('orders')
    .select(
      `*,
      items:order_items(
        *,
        product:products(id, name, sku, image_url, storage_location, unit),
        allocations:order_allocations(
          *,
          batch:inventory_batches(id, batch_code, expiry_date, status, quantity_on_hand, quantity_reserved)
        )
      ),
      history:order_status_history(*, changer:profiles(full_name))`
    )
    .eq('id', orderId)
    .single()

  if (error) throw error
  return data as Order
}

export async function createOrder(params: {
  storeId: string
  customerName: string
  deliveryAddress: string
  items: Array<{ product_id: string; quantity: number }>
  idempotencyKey?: string
  allowStockIssue?: boolean
}): Promise<string> {
  const client = requireSupabase()
  const { data, error } = await client.rpc('create_order', {
    p_store_id: params.storeId,
    p_customer_name: params.customerName,
    p_delivery_address: params.deliveryAddress,
    p_items: params.items,
    p_idempotency_key: params.idempotencyKey ?? crypto.randomUUID(),
    p_allow_stock_issue: params.allowStockIssue ?? false,
  })
  if (error) throw error
  return data as string
}

export async function startPacking(orderId: string) {
  const client = requireSupabase()
  const { error } = await client.rpc('start_packing', { p_order_id: orderId })
  if (error) throw error
}

export async function confirmPickedItems(
  orderId: string,
  picks: Array<{ allocation_id: string; picked_quantity: number }>
) {
  const client = requireSupabase()
  const { error } = await client.rpc('confirm_picked_items', {
    p_order_id: orderId,
    p_picks: picks,
  })
  if (error) throw error
}

export async function completePacking(orderId: string) {
  const client = requireSupabase()
  const { error } = await client.rpc('complete_packing', { p_order_id: orderId })
  if (error) throw error
}

export async function reallocateOrderStock(orderId: string, orderItemId: string) {
  const client = requireSupabase()
  const { error } = await client.rpc('reallocate_order_stock', {
    p_order_id: orderId,
    p_order_item_id: orderItemId,
  })
  if (error) throw error
}

export async function dispatchOrder(orderId: string, deliveryPersonName: string) {
  const client = requireSupabase()
  const { error } = await client.rpc('dispatch_order', {
    p_order_id: orderId,
    p_delivery_person_name: deliveryPersonName,
  })
  if (error) throw error
}

export async function completeDelivery(orderId: string) {
  const client = requireSupabase()
  const { error } = await client.rpc('complete_delivery', { p_order_id: orderId })
  if (error) throw error
}

export async function cancelOrder(orderId: string, notes?: string) {
  const client = requireSupabase()
  const { error } = await client.rpc('cancel_order', {
    p_order_id: orderId,
    p_notes: notes ?? null,
  })
  if (error) throw error
}
