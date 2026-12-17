export type EmployeeRole = 'store_manager' | 'warehouse_staff' | 'dispatch_staff'

export type OrderStatus =
  | 'incoming'
  | 'packing'
  | 'packed'
  | 'out_for_delivery'
  | 'delivered'
  | 'stock_issue'
  | 'cancelled'

export type PurchaseOrderStatus =
  | 'requested'
  | 'ordered'
  | 'partially_received'
  | 'received'
  | 'cancelled'

export type BatchStatus = 'active' | 'quarantined' | 'expired' | 'depleted'

export type WasteReason =
  | 'expired'
  | 'damaged'
  | 'spoiled'
  | 'packaging_damage'
  | 'inventory_discrepancy'
  | 'other'

export type AlertType =
  | 'low_stock'
  | 'out_of_stock'
  | 'near_expiry'
  | 'expired'
  | 'stock_issue'

export type AlertSeverity = 'warning' | 'critical' | 'info'

export interface Store {
  id: string
  name: string
  location: string
  timezone: string
  currency: string
  expiry_warning_days_near: number
  expiry_warning_days_medium: number
  expiry_warning_days_far: number
  default_reorder_threshold: number
  default_safety_stock: number
  default_target_stock: number
  created_at: string
}

export interface Profile {
  id: string
  full_name: string
  email: string
  avatar_url: string | null
  notification_preferences: {
    low_stock: boolean
    expiry: boolean
    orders: boolean
  }
  created_at: string
}

export interface StoreMembership {
  id: string
  store_id: string
  user_id: string
  role: EmployeeRole
  active: boolean
  created_at: string
  store?: Store
}

export interface Category {
  id: string
  store_id: string
  name: string
}

export interface Product {
  id: string
  store_id: string
  category_id: string
  sku: string
  barcode: string | null
  name: string
  brand: string
  description: string
  image_url: string | null
  unit: string
  selling_price: number
  default_cost_price: number
  storage_location: string
  reorder_threshold: number
  safety_stock: number
  target_stock: number
  tracks_expiry: boolean
  active: boolean
  created_at: string
  updated_at: string
  category?: Category
}

export interface Supplier {
  id: string
  store_id: string
  name: string
  contact_name: string
  phone: string
  email: string
  address: string
  lead_time_days: number
  active: boolean
  created_at: string
}

export interface InventoryBatch {
  id: string
  store_id: string
  product_id: string
  supplier_id: string | null
  batch_code: string
  received_quantity: number
  quantity_on_hand: number
  quantity_reserved: number
  unit_cost: number
  received_at: string
  expiry_date: string | null
  status: BatchStatus
  created_at: string
  product?: Product
  supplier?: Supplier | null
}

export interface InventoryMovement {
  id: string
  store_id: string
  product_id: string
  batch_id: string | null
  movement_type:
    | 'receipt'
    | 'reservation'
    | 'release'
    | 'dispatch'
    | 'waste'
    | 'adjustment'
    | 'quarantine'
    | 'unquarantine'
  quantity_delta: number
  reservation_delta: number
  reference_type: string
  reference_id: string | null
  notes: string | null
  actor_id: string | null
  created_at: string
  actor?: Pick<Profile, 'full_name' | 'email'> | null
  product?: Pick<Product, 'name' | 'sku'> | null
  batch?: Pick<InventoryBatch, 'batch_code'> | null
}

export interface OrderAllocation {
  id: string
  order_item_id: string
  batch_id: string
  quantity: number
  allocation_status: 'reserved' | 'picked' | 'dispatched' | 'released' | 'issue'
  picked_quantity: number
  batch?: InventoryBatch
}

export interface OrderItem {
  id: string
  order_id: string
  product_id: string
  quantity: number
  unit_price: number
  line_total: number
  product?: Product
  allocations?: OrderAllocation[]
}

export interface OrderStatusHistory {
  id: string
  order_id: string
  previous_status: string | null
  new_status: string
  changed_by: string | null
  notes: string | null
  created_at: string
  changer?: Pick<Profile, 'full_name'> | null
}

export interface Order {
  id: string
  store_id: string
  order_number: string
  idempotency_key: string | null
  customer_name: string
  delivery_address: string
  status: OrderStatus
  total_amount: number
  assigned_packer_id: string | null
  assigned_dispatcher_id: string | null
  delivery_person_name: string | null
  issue_notes: string | null
  created_at: string
  packed_at: string | null
  dispatched_at: string | null
  delivered_at: string | null
  cancelled_at: string | null
  items?: OrderItem[]
  history?: OrderStatusHistory[]
}

export interface PurchaseOrderItem {
  id: string
  purchase_order_id: string
  product_id: string
  requested_quantity: number
  received_quantity: number
  unit_cost: number
  product?: Product
}

export interface PurchaseOrder {
  id: string
  store_id: string
  po_number: string
  supplier_id: string
  status: PurchaseOrderStatus
  expected_delivery_date: string | null
  notes: string | null
  created_by: string | null
  created_at: string
  supplier?: Supplier
  items?: PurchaseOrderItem[]
}

export interface WasteRecord {
  id: string
  store_id: string
  product_id: string
  batch_id: string
  quantity: number
  reason: WasteReason
  notes: string | null
  unit_cost: number
  total_cost: number
  recorded_by: string | null
  created_at: string
  product?: Pick<Product, 'name' | 'sku' | 'unit'>
  batch?: Pick<InventoryBatch, 'batch_code'>
  recorder?: Pick<Profile, 'full_name'> | null
}

export interface Alert {
  id: string
  store_id: string
  product_id: string
  batch_id: string | null
  alert_type: AlertType
  severity: AlertSeverity
  status: 'open' | 'resolved'
  message: string
  created_at: string
  resolved_at: string | null
  product?: Product
  batch?: InventoryBatch | null
}

export interface ActivityLog {
  id: string
  store_id: string
  actor_id: string | null
  action: string
  entity_type: string
  entity_id: string | null
  metadata: Record<string, unknown>
  created_at: string
  actor?: Pick<Profile, 'full_name' | 'email'> | null
}

export interface NotificationItem {
  id: string
  user_id: string
  store_id: string
  message: string
  type: string
  is_read: boolean
  link: string | null
  created_at: string
}

export interface ReorderRecommendation {
  product_id: string
  sku: string
  product_name: string
  available_stock: number
  incoming_stock: number
  reorder_threshold: number
  safety_stock: number
  target_stock: number
  lead_time_days: number
  sold_in_period: number
  avg_daily_demand: number
  calculated_reorder_point: number
  suggested_order_qty: number
  using_fallback_threshold: boolean
}

export interface DailyReportData {
  store_name: string
  timezone: string
  start_date: string
  end_date: string
  summary: {
    sold_units: number
    sales_revenue: number
    wasted_units: number
    waste_cost: number
    orders_delivered: number
    orders_cancelled: number
  }
  product_breakdown: Array<{
    product_id: string
    sku: string
    product_name: string
    category_name: string
    sold_units: number
    sales_revenue: number
    wasted_units: number
    waste_cost: number
  }>
  daily_series: Array<{
    report_date: string
    sold_units: number
    sales_revenue: number
    wasted_units: number
    waste_cost: number
  }>
}
