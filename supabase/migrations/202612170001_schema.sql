-- StockPilot Core Database Schema
-- Enables UUID generation and strict relational/inventory integrity constraints.

create extension if not exists "pgcrypto";

-- 1. Stores
create table if not exists public.stores (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  location text not null,
  timezone text not null default 'Asia/Kolkata',
  currency text not null default 'INR',
  expiry_warning_days_near integer not null default 3 check (expiry_warning_days_near >= 1),
  expiry_warning_days_medium integer not null default 7 check (expiry_warning_days_medium >= 1),
  expiry_warning_days_far integer not null default 30 check (expiry_warning_days_far >= 1),
  default_reorder_threshold integer not null default 15 check (default_reorder_threshold >= 0),
  default_safety_stock integer not null default 10 check (default_safety_stock >= 0),
  default_target_stock integer not null default 50 check (default_target_stock >= 1),
  created_at timestamptz not null default now()
);

-- 2. Profiles (synced with auth.users)
create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  full_name text not null,
  email text not null,
  avatar_url text,
  notification_preferences jsonb not null default '{"low_stock": true, "expiry": true, "orders": true}'::jsonb,
  created_at timestamptz not null default now()
);

-- 3. Store Memberships (role-based access per store)
create table if not exists public.store_memberships (
  id uuid primary key default gen_random_uuid(),
  store_id uuid not null references public.stores(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  role text not null check (role in ('store_manager', 'warehouse_staff', 'dispatch_staff')),
  active boolean not null default true,
  created_at timestamptz not null default now(),
  unique (store_id, user_id)
);

-- 4. Categories
create table if not exists public.categories (
  id uuid primary key default gen_random_uuid(),
  store_id uuid not null references public.stores(id) on delete cascade,
  name text not null,
  created_at timestamptz not null default now(),
  unique (store_id, name)
);

-- 5. Products
create table if not exists public.products (
  id uuid primary key default gen_random_uuid(),
  store_id uuid not null references public.stores(id) on delete cascade,
  category_id uuid not null references public.categories(id) on delete restrict,
  sku text not null,
  barcode text,
  name text not null,
  brand text not null default '',
  description text not null default '',
  image_url text,
  unit text not null default 'pcs',
  selling_price numeric(12, 2) not null check (selling_price >= 0),
  default_cost_price numeric(12, 2) not null check (default_cost_price >= 0),
  storage_location text not null default 'Aisle A1',
  reorder_threshold integer not null default 15 check (reorder_threshold >= 0),
  safety_stock integer not null default 10 check (safety_stock >= 0),
  target_stock integer not null default 50 check (target_stock >= 0),
  tracks_expiry boolean not null default true,
  active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (store_id, sku)
);

-- 6. Suppliers
create table if not exists public.suppliers (
  id uuid primary key default gen_random_uuid(),
  store_id uuid not null references public.stores(id) on delete cascade,
  name text not null,
  contact_name text not null,
  phone text not null,
  email text not null,
  address text not null default '',
  lead_time_days integer not null default 2 check (lead_time_days >= 0),
  active boolean not null default true,
  created_at timestamptz not null default now()
);

-- 7. Product Suppliers
create table if not exists public.product_suppliers (
  id uuid primary key default gen_random_uuid(),
  product_id uuid not null references public.products(id) on delete cascade,
  supplier_id uuid not null references public.suppliers(id) on delete cascade,
  lead_time_days integer not null default 2 check (lead_time_days >= 0),
  unique (product_id, supplier_id)
);

-- 8. Inventory Batches (FEFO / FIFO granular tracking)
create table if not exists public.inventory_batches (
  id uuid primary key default gen_random_uuid(),
  store_id uuid not null references public.stores(id) on delete cascade,
  product_id uuid not null references public.products(id) on delete restrict,
  supplier_id uuid references public.suppliers(id) on delete set null,
  batch_code text not null,
  received_quantity integer not null check (received_quantity > 0),
  quantity_on_hand integer not null check (quantity_on_hand >= 0),
  quantity_reserved integer not null default 0 check (quantity_reserved >= 0),
  unit_cost numeric(12, 2) not null check (unit_cost >= 0),
  received_at timestamptz not null default now(),
  expiry_date date,
  status text not null default 'active' check (status in ('active', 'quarantined', 'expired', 'depleted')),
  created_at timestamptz not null default now(),
  constraint chk_reserved_le_on_hand check (quantity_reserved <= quantity_on_hand),
  unique (store_id, product_id, batch_code)
);

-- 9. Inventory Movements (Immutable audit ledger)
create table if not exists public.inventory_movements (
  id uuid primary key default gen_random_uuid(),
  store_id uuid not null references public.stores(id) on delete cascade,
  product_id uuid not null references public.products(id) on delete restrict,
  batch_id uuid references public.inventory_batches(id) on delete restrict,
  movement_type text not null check (movement_type in (
    'receipt', 'reservation', 'release', 'dispatch', 'waste', 'adjustment', 'quarantine', 'unquarantine'
  )),
  quantity_delta integer not null default 0,
  reservation_delta integer not null default 0,
  reference_type text not null,
  reference_id uuid,
  notes text,
  actor_id uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now()
);

-- 10. Orders
create table if not exists public.orders (
  id uuid primary key default gen_random_uuid(),
  store_id uuid not null references public.stores(id) on delete cascade,
  order_number text not null,
  idempotency_key text,
  customer_name text not null,
  delivery_address text not null,
  status text not null default 'incoming' check (status in (
    'incoming', 'packing', 'packed', 'out_for_delivery', 'delivered', 'stock_issue', 'cancelled'
  )),
  total_amount numeric(12, 2) not null default 0 check (total_amount >= 0),
  assigned_packer_id uuid references public.profiles(id) on delete set null,
  assigned_dispatcher_id uuid references public.profiles(id) on delete set null,
  delivery_person_name text,
  issue_notes text,
  created_at timestamptz not null default now(),
  packed_at timestamptz,
  dispatched_at timestamptz,
  delivered_at timestamptz,
  cancelled_at timestamptz,
  unique (store_id, order_number),
  unique (store_id, idempotency_key)
);

-- 11. Order Items (Historical selling_price snapshot)
create table if not exists public.order_items (
  id uuid primary key default gen_random_uuid(),
  order_id uuid not null references public.orders(id) on delete cascade,
  product_id uuid not null references public.products(id) on delete restrict,
  quantity integer not null check (quantity > 0),
  unit_price numeric(12, 2) not null check (unit_price >= 0),
  line_total numeric(12, 2) not null check (line_total >= 0)
);

-- 12. Order Allocations (Exact order-item to batch mapping)
create table if not exists public.order_allocations (
  id uuid primary key default gen_random_uuid(),
  order_item_id uuid not null references public.order_items(id) on delete cascade,
  batch_id uuid not null references public.inventory_batches(id) on delete restrict,
  quantity integer not null check (quantity > 0),
  allocation_status text not null default 'reserved' check (allocation_status in (
    'reserved', 'picked', 'dispatched', 'released', 'issue'
  )),
  picked_quantity integer not null default 0 check (picked_quantity >= 0)
);

-- 13. Order Status History
create table if not exists public.order_status_history (
  id uuid primary key default gen_random_uuid(),
  order_id uuid not null references public.orders(id) on delete cascade,
  previous_status text,
  new_status text not null,
  changed_by uuid references public.profiles(id) on delete set null,
  notes text,
  created_at timestamptz not null default now()
);

-- 14. Purchase Orders (Restocking)
create table if not exists public.purchase_orders (
  id uuid primary key default gen_random_uuid(),
  store_id uuid not null references public.stores(id) on delete cascade,
  po_number text not null,
  supplier_id uuid not null references public.suppliers(id) on delete restrict,
  status text not null default 'requested' check (status in (
    'requested', 'ordered', 'partially_received', 'received', 'cancelled'
  )),
  expected_delivery_date date,
  notes text,
  created_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now(),
  unique (store_id, po_number)
);

-- 15. Purchase Order Items
create table if not exists public.purchase_order_items (
  id uuid primary key default gen_random_uuid(),
  purchase_order_id uuid not null references public.purchase_orders(id) on delete cascade,
  product_id uuid not null references public.products(id) on delete restrict,
  requested_quantity integer not null check (requested_quantity > 0),
  received_quantity integer not null default 0 check (received_quantity >= 0),
  unit_cost numeric(12, 2) not null check (unit_cost >= 0)
);

-- 16. Goods Receipts
create table if not exists public.goods_receipts (
  id uuid primary key default gen_random_uuid(),
  purchase_order_item_id uuid not null references public.purchase_order_items(id) on delete restrict,
  inventory_batch_id uuid not null references public.inventory_batches(id) on delete restrict,
  received_quantity integer not null check (received_quantity > 0),
  idempotency_key text unique,
  created_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now()
);

-- 17. Waste Records
create table if not exists public.waste_records (
  id uuid primary key default gen_random_uuid(),
  store_id uuid not null references public.stores(id) on delete cascade,
  product_id uuid not null references public.products(id) on delete restrict,
  batch_id uuid not null references public.inventory_batches(id) on delete restrict,
  quantity integer not null check (quantity > 0),
  reason text not null check (reason in (
    'expired', 'damaged', 'spoiled', 'packaging_damage', 'inventory_discrepancy', 'other'
  )),
  notes text,
  unit_cost numeric(12, 2) not null check (unit_cost >= 0),
  total_cost numeric(12, 2) generated always as (quantity * unit_cost) stored,
  recorded_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now()
);

-- 18. Alerts
create table if not exists public.alerts (
  id uuid primary key default gen_random_uuid(),
  store_id uuid not null references public.stores(id) on delete cascade,
  product_id uuid not null references public.products(id) on delete cascade,
  batch_id uuid references public.inventory_batches(id) on delete cascade,
  alert_type text not null check (alert_type in ('low_stock', 'out_of_stock', 'near_expiry', 'expired', 'stock_issue')),
  severity text not null check (severity in ('warning', 'critical', 'info')),
  status text not null default 'open' check (status in ('open', 'resolved')),
  message text not null,
  created_at timestamptz not null default now(),
  resolved_at timestamptz
);

-- Prevent duplicate unresolved alerts for the same product and alert type (or batch)
create unique index if not exists idx_unique_open_product_alert
  on public.alerts (store_id, product_id, alert_type)
  where status = 'open' and batch_id is null;

create unique index if not exists idx_unique_open_batch_alert
  on public.alerts (store_id, product_id, batch_id, alert_type)
  where status = 'open' and batch_id is not null;

-- 19. Activity Logs
create table if not exists public.activity_logs (
  id uuid primary key default gen_random_uuid(),
  store_id uuid not null references public.stores(id) on delete cascade,
  actor_id uuid references public.profiles(id) on delete set null,
  action text not null,
  entity_type text not null,
  entity_id uuid,
  metadata jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

-- 20. Notifications
create table if not exists public.notifications (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  store_id uuid not null references public.stores(id) on delete cascade,
  message text not null,
  type text not null default 'info',
  is_read boolean not null default false,
  link text,
  created_at timestamptz not null default now()
);

-- Performance Indexes
create index if not exists idx_memberships_user on public.store_memberships(user_id, store_id) where active = true;
create index if not exists idx_products_store_active on public.products(store_id, active);
create index if not exists idx_products_sku on public.products(store_id, sku);
create index if not exists idx_batches_fefo on public.inventory_batches(store_id, product_id, status, expiry_date, received_at, id);
create index if not exists idx_movements_store_created on public.inventory_movements(store_id, created_at desc);
create index if not exists idx_movements_product on public.inventory_movements(product_id, created_at desc);
create index if not exists idx_orders_store_status on public.orders(store_id, status, created_at desc);
create index if not exists idx_orders_delivered_at on public.orders(store_id, delivered_at) where status = 'delivered';
create index if not exists idx_order_items_order on public.order_items(order_id);
create index if not exists idx_order_allocations_item on public.order_allocations(order_item_id);
create index if not exists idx_order_allocations_batch on public.order_allocations(batch_id);
create index if not exists idx_po_store_status on public.purchase_orders(store_id, status, created_at desc);
create index if not exists idx_waste_store_created on public.waste_records(store_id, created_at desc);
create index if not exists idx_alerts_store_open on public.alerts(store_id, status, severity);
create index if not exists idx_activity_store_created on public.activity_logs(store_id, created_at desc);
create index if not exists idx_notifications_user_unread on public.notifications(user_id, is_read, created_at desc);

-- Trigger to auto-update updated_at on products
create or replace function public.set_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

drop trigger if exists trg_products_updated_at on public.products;
create trigger trg_products_updated_at
  before update on public.products
  for each row execute function public.set_updated_at();

-- Trigger to automatically create profile on auth.users signup
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  insert into public.profiles (id, full_name, email, avatar_url)
  values (
    new.id,
    coalesce(new.raw_user_meta_data->>'full_name', split_part(new.email, '@', 1)),
    new.email,
    new.raw_user_meta_data->>'avatar_url'
  )
  on conflict (id) do nothing;
  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();
