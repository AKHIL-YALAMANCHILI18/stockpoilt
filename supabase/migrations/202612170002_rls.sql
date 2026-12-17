-- StockPilot Row Level Security (RLS) & Non-Recursive Authorization Helpers

create or replace function public.is_store_member(p_store_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1
    from public.store_memberships sm
    where sm.store_id = p_store_id
      and sm.user_id = auth.uid()
      and sm.active = true
  );
$$;

create or replace function public.has_store_role(p_store_id uuid, p_roles text[])
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1
    from public.store_memberships sm
    where sm.store_id = p_store_id
      and sm.user_id = auth.uid()
      and sm.active = true
      and sm.role = any(p_roles)
  );
$$;

-- Enable RLS on all tables
alter table public.stores enable row level security;
alter table public.profiles enable row level security;
alter table public.store_memberships enable row level security;
alter table public.categories enable row level security;
alter table public.products enable row level security;
alter table public.suppliers enable row level security;
alter table public.product_suppliers enable row level security;
alter table public.inventory_batches enable row level security;
alter table public.inventory_movements enable row level security;
alter table public.orders enable row level security;
alter table public.order_items enable row level security;
alter table public.order_allocations enable row level security;
alter table public.order_status_history enable row level security;
alter table public.purchase_orders enable row level security;
alter table public.purchase_order_items enable row level security;
alter table public.goods_receipts enable row level security;
alter table public.waste_records enable row level security;
alter table public.alerts enable row level security;
alter table public.activity_logs enable row level security;
alter table public.notifications enable row level security;

-- Stores
create policy "Members can view their assigned stores"
  on public.stores for select
  using (public.is_store_member(id));

create policy "Store managers can update store settings"
  on public.stores for update
  using (public.has_store_role(id, array['store_manager']))
  with check (public.has_store_role(id, array['store_manager']));

-- Profiles
create policy "Users can view profiles in their stores or self"
  on public.profiles for select
  using (
    id = auth.uid()
    or exists (
      select 1
      from public.store_memberships sm1
      join public.store_memberships sm2 on sm1.store_id = sm2.store_id
      where sm1.user_id = auth.uid()
        and sm1.active = true
        and sm2.user_id = profiles.id
        and sm2.active = true
    )
  );

create policy "Users can update their own profile"
  on public.profiles for update
  using (id = auth.uid())
  with check (id = auth.uid());

-- Store Memberships (no self-escalation)
create policy "Users can view memberships in their stores"
  on public.store_memberships for select
  using (user_id = auth.uid() or public.has_store_role(store_id, array['store_manager']));

create policy "Only store managers can manage memberships"
  on public.store_memberships for all
  using (public.has_store_role(store_id, array['store_manager']))
  with check (public.has_store_role(store_id, array['store_manager']));

-- Categories
create policy "Members can view categories"
  on public.categories for select
  using (public.is_store_member(store_id));

create policy "Managers can manage categories"
  on public.categories for all
  using (public.has_store_role(store_id, array['store_manager']))
  with check (public.has_store_role(store_id, array['store_manager']));

-- Products
create policy "Members can view products"
  on public.products for select
  using (public.is_store_member(store_id));

create policy "Managers can insert/update products"
  on public.products for insert
  with check (public.has_store_role(store_id, array['store_manager']));

create policy "Managers can update products"
  on public.products for update
  using (public.has_store_role(store_id, array['store_manager']))
  with check (public.has_store_role(store_id, array['store_manager']));

-- Suppliers
create policy "Members can view suppliers"
  on public.suppliers for select
  using (public.is_store_member(store_id));

create policy "Managers can manage suppliers"
  on public.suppliers for all
  using (public.has_store_role(store_id, array['store_manager']))
  with check (public.has_store_role(store_id, array['store_manager']));

-- Product Suppliers
create policy "Members can view product_suppliers"
  on public.product_suppliers for select
  using (
    exists (
      select 1 from public.products p
      where p.id = product_suppliers.product_id
        and public.is_store_member(p.store_id)
    )
  );

create policy "Managers can manage product_suppliers"
  on public.product_suppliers for all
  using (
    exists (
      select 1 from public.products p
      where p.id = product_suppliers.product_id
        and public.has_store_role(p.store_id, array['store_manager'])
    )
  )
  with check (
    exists (
      select 1 from public.products p
      where p.id = product_suppliers.product_id
        and public.has_store_role(p.store_id, array['store_manager'])
    )
  );

-- Inventory Batches (read-only to members; mutations ONLY via transactional RPCs)
create policy "Members can view inventory batches"
  on public.inventory_batches for select
  using (public.is_store_member(store_id));

-- Inventory Movements (immutable ledger; read-only to members)
create policy "Members can view inventory movements"
  on public.inventory_movements for select
  using (public.is_store_member(store_id));

-- Orders (read-only to members; mutations via transactional RPCs)
create policy "Members can view store orders"
  on public.orders for select
  using (public.is_store_member(store_id));

-- Order Items
create policy "Members can view order items"
  on public.order_items for select
  using (
    exists (
      select 1 from public.orders o
      where o.id = order_items.order_id
        and public.is_store_member(o.store_id)
    )
  );

-- Order Allocations
create policy "Members can view order allocations"
  on public.order_allocations for select
  using (
    exists (
      select 1
      from public.order_items oi
      join public.orders o on o.id = oi.order_id
      where oi.id = order_allocations.order_item_id
        and public.is_store_member(o.store_id)
    )
  );

-- Order Status History
create policy "Members can view order status history"
  on public.order_status_history for select
  using (
    exists (
      select 1 from public.orders o
      where o.id = order_status_history.order_id
        and public.is_store_member(o.store_id)
    )
  );

-- Purchase Orders & Items & Receipts
create policy "Members can view purchase orders"
  on public.purchase_orders for select
  using (public.is_store_member(store_id));

create policy "Members can view purchase order items"
  on public.purchase_order_items for select
  using (
    exists (
      select 1 from public.purchase_orders po
      where po.id = purchase_order_items.purchase_order_id
        and public.is_store_member(po.store_id)
    )
  );

create policy "Members can view goods receipts"
  on public.goods_receipts for select
  using (
    exists (
      select 1
      from public.purchase_order_items poi
      join public.purchase_orders po on po.id = poi.purchase_order_id
      where poi.id = goods_receipts.purchase_order_item_id
        and public.is_store_member(po.store_id)
    )
  );

-- Waste Records (read-only for managers & warehouse staff; dispatch cannot view reports/waste)
create policy "Managers and warehouse staff can view waste records"
  on public.waste_records for select
  using (public.has_store_role(store_id, array['store_manager', 'warehouse_staff']));

-- Alerts
create policy "Members can view alerts"
  on public.alerts for select
  using (public.is_store_member(store_id));

-- Activity Logs
create policy "Members can view activity logs"
  on public.activity_logs for select
  using (public.is_store_member(store_id));

-- Notifications
create policy "Users can view their own notifications"
  on public.notifications for select
  using (user_id = auth.uid() and public.is_store_member(store_id));

create policy "Users can mark their own notifications read"
  on public.notifications for update
  using (user_id = auth.uid())
  with check (user_id = auth.uid());
