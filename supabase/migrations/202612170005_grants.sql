-- Explicit PostgreSQL role grants for authenticated users.
-- Row Level Security (RLS) policies in 202612170002_rls.sql enforce row-level & role-level access.

grant usage on schema public to authenticated;

-- Read access (RLS restricts to assigned store & authorized roles)
grant select on
  public.stores,
  public.profiles,
  public.store_memberships,
  public.categories,
  public.products,
  public.suppliers,
  public.product_suppliers,
  public.inventory_batches,
  public.inventory_movements,
  public.orders,
  public.order_items,
  public.order_allocations,
  public.order_status_history,
  public.purchase_orders,
  public.purchase_order_items,
  public.goods_receipts,
  public.waste_records,
  public.alerts,
  public.activity_logs,
  public.notifications
to authenticated;

-- Controlled write access for catalog/settings/profile tables (RLS enforces manager/self checks)
grant update on public.stores to authenticated;
grant update on public.profiles to authenticated;
grant insert, update, delete on
  public.store_memberships,
  public.categories,
  public.products,
  public.suppliers,
  public.product_suppliers
to authenticated;
grant update on public.notifications to authenticated;

-- Restrict SECURITY DEFINER helper & RPC execution to authenticated users
revoke all on function
  public.is_store_member(uuid),
  public.has_store_role(uuid, text[]),
  public.log_activity(uuid, uuid, text, text, uuid, jsonb),
  public.resolve_inventory_alerts(uuid, uuid),
  public.create_order(uuid, text, text, jsonb, text, boolean),
  public.start_packing(uuid),
  public.confirm_picked_items(uuid, jsonb),
  public.complete_packing(uuid),
  public.reallocate_order_stock(uuid, uuid),
  public.dispatch_order(uuid, text),
  public.complete_delivery(uuid),
  public.cancel_order(uuid, text),
  public.create_purchase_order(uuid, uuid, date, text, jsonb),
  public.update_purchase_order_status(uuid, text),
  public.receive_purchase_stock(uuid, integer, text, date, numeric, text),
  public.record_waste(uuid, integer, text, text),
  public.adjust_inventory(uuid, integer, text),
  public.quarantine_batch(uuid, boolean, text),
  public.calculate_reorder_recommendations(uuid, integer),
  public.generate_daily_report(uuid, date, date)
from public;

grant execute on function
  public.is_store_member(uuid),
  public.has_store_role(uuid, text[]),
  public.resolve_inventory_alerts(uuid, uuid),
  public.create_order(uuid, text, text, jsonb, text, boolean),
  public.start_packing(uuid),
  public.confirm_picked_items(uuid, jsonb),
  public.complete_packing(uuid),
  public.reallocate_order_stock(uuid, uuid),
  public.dispatch_order(uuid, text),
  public.complete_delivery(uuid),
  public.cancel_order(uuid, text),
  public.create_purchase_order(uuid, uuid, date, text, jsonb),
  public.update_purchase_order_status(uuid, text),
  public.receive_purchase_stock(uuid, integer, text, date, numeric, text),
  public.record_waste(uuid, integer, text, text),
  public.adjust_inventory(uuid, integer, text),
  public.quarantine_batch(uuid, boolean, text),
  public.calculate_reorder_recommendations(uuid, integer),
  public.generate_daily_report(uuid, date, date)
to authenticated;
