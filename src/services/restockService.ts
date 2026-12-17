import { requireSupabase } from '@/lib/supabase'
import type { Alert, PurchaseOrder, ReorderRecommendation } from '@/types/database'

export async function fetchOpenAlerts(storeId: string): Promise<Alert[]> {
  const client = requireSupabase()
  const { data, error } = await client
    .from('alerts')
    .select('*, product:products(*), batch:inventory_batches(*)')
    .eq('store_id', storeId)
    .eq('status', 'open')
    .order('created_at', { ascending: false })
  if (error) throw error
  return (data as Alert[]) ?? []
}

export async function fetchPurchaseOrders(storeId: string): Promise<PurchaseOrder[]> {
  const client = requireSupabase()
  const { data, error } = await client
    .from('purchase_orders')
    .select('*, supplier:suppliers(*), items:purchase_order_items(*, product:products(*))')
    .eq('store_id', storeId)
    .order('created_at', { ascending: false })
    .limit(60)
  if (error) throw error
  return (data as PurchaseOrder[]) ?? []
}

export async function fetchReorderRecommendations(
  storeId: string,
  days = 14
): Promise<ReorderRecommendation[]> {
  const client = requireSupabase()
  const { data, error } = await client.rpc('calculate_reorder_recommendations', {
    p_store_id: storeId,
    p_days: days,
  })
  if (error) throw error
  return (data as ReorderRecommendation[]) ?? []
}

export async function createPurchaseOrder(params: {
  storeId: string
  supplierId: string
  expectedDeliveryDate: string
  notes: string
  items: Array<{ product_id: string; requested_quantity: number; unit_cost: number }>
}): Promise<string> {
  const client = requireSupabase()
  const { data, error } = await client.rpc('create_purchase_order', {
    p_store_id: params.storeId,
    p_supplier_id: params.supplierId,
    p_expected_delivery_date: params.expectedDeliveryDate || null,
    p_notes: params.notes || null,
    p_items: params.items,
  })
  if (error) throw error
  return data as string
}

export async function updatePurchaseOrderStatus(poId: string, status: 'ordered' | 'cancelled') {
  const client = requireSupabase()
  const { error } = await client.rpc('update_purchase_order_status', {
    p_po_id: poId,
    p_status: status,
  })
  if (error) throw error
}

export async function receivePurchaseStock(params: {
  purchaseOrderItemId: string
  receivedQuantity: number
  batchCode: string
  expiryDate: string | null
  unitCost: number
  idempotencyKey?: string
}): Promise<string> {
  const client = requireSupabase()
  const { data, error } = await client.rpc('receive_purchase_stock', {
    p_purchase_order_item_id: params.purchaseOrderItemId,
    p_received_quantity: params.receivedQuantity,
    p_batch_code: params.batchCode,
    p_expiry_date: params.expiryDate,
    p_unit_cost: params.unitCost,
    p_idempotency_key: params.idempotencyKey ?? crypto.randomUUID(),
  })
  if (error) throw error
  return data as string
}
