import { requireSupabase } from '@/lib/supabase'
import { daysUntil } from '@/lib/utils'
import type {
  Category,
  InventoryBatch,
  InventoryMovement,
  Product,
  Supplier,
  WasteReason,
} from '@/types/database'

export type InventoryStatus =
  | 'In Stock'
  | 'Low Stock'
  | 'Out of Stock'
  | 'Expiring Soon'
  | 'Expired'

export interface ProductInventorySummary {
  product: Product
  batches: InventoryBatch[]
  physicalStock: number
  reservedStock: number
  availableStock: number
  expiredOrQuarantinedStock: number
  nearestExpiry: string | null
  status: InventoryStatus
}

export function computeProductInventorySummary(
  product: Product,
  batches: InventoryBatch[],
  nearExpiryDays = 3
): ProductInventorySummary {
  let physicalStock = 0
  let reservedStock = 0
  let availableStock = 0
  let expiredOrQuarantinedStock = 0
  let nearestExpiry: string | null = null
  let hasExpiredOnHand = false
  let hasExpiringSoon = false

  for (const b of batches) {
    physicalStock += b.quantity_on_hand
    reservedStock += b.quantity_reserved

    const d = daysUntil(b.expiry_date)
    const isExpiredByDate = d !== null && d <= 0
    const isEligible = b.status === 'active' && !isExpiredByDate

    if (isEligible && b.quantity_on_hand > 0) {
      availableStock += Math.max(0, b.quantity_on_hand - b.quantity_reserved)
      if (b.expiry_date) {
        if (!nearestExpiry || b.expiry_date < nearestExpiry) {
          nearestExpiry = b.expiry_date
        }
        if (d !== null && d <= nearExpiryDays) {
          hasExpiringSoon = true
        }
      }
    } else if (b.quantity_on_hand > 0) {
      expiredOrQuarantinedStock += b.quantity_on_hand
      if (b.status === 'expired' || isExpiredByDate) {
        hasExpiredOnHand = true
      }
    }
  }

  let status: InventoryStatus = 'In Stock'
  if (availableStock <= 0 && hasExpiredOnHand) {
    status = 'Expired'
  } else if (availableStock <= 0) {
    status = 'Out of Stock'
  } else if (availableStock <= product.reorder_threshold) {
    status = 'Low Stock'
  } else if (hasExpiringSoon) {
    status = 'Expiring Soon'
  }

  return {
    product,
    batches: [...batches].sort((a, b) => {
      if (a.expiry_date && b.expiry_date) return a.expiry_date.localeCompare(b.expiry_date)
      if (a.expiry_date) return -1
      if (b.expiry_date) return 1
      return a.received_at.localeCompare(b.received_at)
    }),
    physicalStock,
    reservedStock,
    availableStock,
    expiredOrQuarantinedStock,
    nearestExpiry,
    status,
  }
}

export async function fetchInventorySummaries(
  storeId: string,
  nearExpiryDays = 3
): Promise<ProductInventorySummary[]> {
  const client = requireSupabase()
  const [{ data: products, error: pErr }, { data: batches, error: bErr }] = await Promise.all([
    client
      .from('products')
      .select('*, category:categories(*)')
      .eq('store_id', storeId)
      .order('name'),
    client
      .from('inventory_batches')
      .select('*, supplier:suppliers(id, name)')
      .eq('store_id', storeId)
      .order('expiry_date', { ascending: true, nullsFirst: false }),
  ])

  if (pErr) throw pErr
  if (bErr) throw bErr

  const batchMap = new Map<string, InventoryBatch[]>()
  for (const batch of (batches as InventoryBatch[] | null) ?? []) {
    const arr = batchMap.get(batch.product_id) ?? []
    arr.push(batch)
    batchMap.set(batch.product_id, arr)
  }

  return ((products as Product[] | null) ?? []).map((p) =>
    computeProductInventorySummary(p, batchMap.get(p.id) ?? [], nearExpiryDays)
  )
}

export async function fetchCategories(storeId: string): Promise<Category[]> {
  const client = requireSupabase()
  const { data, error } = await client
    .from('categories')
    .select('*')
    .eq('store_id', storeId)
    .order('name')
  if (error) throw error
  return (data as Category[]) ?? []
}

export async function fetchSuppliers(storeId: string): Promise<Supplier[]> {
  const client = requireSupabase()
  const { data, error } = await client
    .from('suppliers')
    .select('*')
    .eq('store_id', storeId)
    .order('name')
  if (error) throw error
  return (data as Supplier[]) ?? []
}

export async function createProduct(payload: Omit<Product, 'id' | 'created_at' | 'updated_at' | 'category'>) {
  const client = requireSupabase()
  const { data, error } = await client.from('products').insert(payload).select().single()
  if (error) throw error
  return data as Product
}

export async function updateProduct(
  id: string,
  payload: Partial<Omit<Product, 'id' | 'store_id' | 'created_at' | 'updated_at' | 'category'>>
) {
  const client = requireSupabase()
  const { data, error } = await client.from('products').update(payload).eq('id', id).select().single()
  if (error) throw error
  return data as Product
}

export async function fetchInventoryMovements(
  storeId: string,
  productId?: string
): Promise<InventoryMovement[]> {
  const client = requireSupabase()
  let q = client
    .from('inventory_movements')
    .select('*, actor:profiles(full_name, email), product:products(name, sku), batch:inventory_batches(batch_code)')
    .eq('store_id', storeId)
    .order('created_at', { ascending: false })
    .limit(60)
  if (productId) {
    q = q.eq('product_id', productId)
  }
  const { data, error } = await q
  if (error) throw error
  return (data as InventoryMovement[]) ?? []
}

export async function adjustInventoryBatch(batchId: string, quantityDelta: number, notes: string) {
  const client = requireSupabase()
  const { error } = await client.rpc('adjust_inventory', {
    p_batch_id: batchId,
    p_quantity_delta: quantityDelta,
    p_notes: notes,
  })
  if (error) throw error
}

export async function toggleQuarantineBatch(batchId: string, quarantine: boolean, notes?: string) {
  const client = requireSupabase()
  const { error } = await client.rpc('quarantine_batch', {
    p_batch_id: batchId,
    p_quarantine: quarantine,
    p_notes: notes ?? null,
  })
  if (error) throw error
}

export async function recordBatchWaste(
  batchId: string,
  quantity: number,
  reason: WasteReason,
  notes?: string
) {
  const client = requireSupabase()
  const { data, error } = await client.rpc('record_waste', {
    p_batch_id: batchId,
    p_quantity: quantity,
    p_reason: reason,
    p_notes: notes ?? null,
  })
  if (error) throw error
  return data as string
}

export async function createSupplier(payload: Omit<Supplier, 'id' | 'created_at'>) {
  const client = requireSupabase()
  const { data, error } = await client.from('suppliers').insert(payload).select().single()
  if (error) throw error
  return data as Supplier
}

export async function updateSupplier(id: string, payload: Partial<Omit<Supplier, 'id' | 'store_id' | 'created_at'>>) {
  const client = requireSupabase()
  const { data, error } = await client.from('suppliers').update(payload).eq('id', id).select().single()
  if (error) throw error
  return data as Supplier
}
