-- StockPilot Transactional Backend Functions (PostgreSQL RPCs)
-- All stock mutations use atomic transactions, deterministic row-level locking,
-- strict role/store validation, and immutable movement logging.

-- Helper: log activity
create or replace function public.log_activity(
  p_store_id uuid,
  p_actor_id uuid,
  p_action text,
  p_entity_type text,
  p_entity_id uuid,
  p_metadata jsonb default '{}'::jsonb
)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  insert into public.activity_logs (store_id, actor_id, action, entity_type, entity_id, metadata)
  values (p_store_id, p_actor_id, p_action, p_entity_type, p_entity_id, coalesce(p_metadata, '{}'::jsonb));
end;
$$;

-- 1. Resolve & Sync Inventory Alerts for a Product
create or replace function public.resolve_inventory_alerts(
  p_store_id uuid,
  p_product_id uuid
)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_product record;
  v_store record;
  v_today date;
  v_available integer;
  v_batch record;
begin
  select * into v_store from public.stores where id = p_store_id;
  if not found then
    return;
  end if;

  v_today := (now() at time zone v_store.timezone)::date;

  select * into v_product from public.products where id = p_product_id and store_id = p_store_id;
  if not found then
    return;
  end if;

  -- Mark any active batch whose expiry_date <= today as expired
  update public.inventory_batches
  set status = 'expired'
  where store_id = p_store_id
    and product_id = p_product_id
    and status = 'active'
    and expiry_date is not null
    and expiry_date <= v_today;

  -- Compute eligible available stock (active, non-expired, non-quarantined)
  select coalesce(sum(quantity_on_hand - quantity_reserved), 0)
  into v_available
  from public.inventory_batches
  where store_id = p_store_id
    and product_id = p_product_id
    and status = 'active'
    and quantity_on_hand > 0
    and (expiry_date is null or expiry_date > v_today);

  -- Out of stock alert
  if v_product.active and v_available <= 0 then
    -- Resolve low_stock if out_of_stock takes over
    update public.alerts
    set status = 'resolved', resolved_at = now()
    where store_id = p_store_id and product_id = p_product_id and alert_type = 'low_stock' and status = 'open';

    insert into public.alerts (store_id, product_id, alert_type, severity, status, message)
    values (p_store_id, p_product_id, 'out_of_stock', 'critical', 'open', v_product.name || ' is out of stock (0 available).')
    on conflict do nothing;
  else
    update public.alerts
    set status = 'resolved', resolved_at = now()
    where store_id = p_store_id and product_id = p_product_id and alert_type = 'out_of_stock' and status = 'open';

    if v_product.active and v_available <= v_product.reorder_threshold then
      insert into public.alerts (store_id, product_id, alert_type, severity, status, message)
      values (
        p_store_id,
        p_product_id,
        'low_stock',
        'warning',
        'open',
        v_product.name || ' is low on stock (' || v_available || ' available, threshold ' || v_product.reorder_threshold || ').'
      )
      on conflict do nothing;
    else
      update public.alerts
      set status = 'resolved', resolved_at = now()
      where store_id = p_store_id and product_id = p_product_id and alert_type = 'low_stock' and status = 'open';
    end if;
  end if;

  -- Sync batch-level expiry alerts
  for v_batch in
    select * from public.inventory_batches
    where store_id = p_store_id and product_id = p_product_id and expiry_date is not null
  loop
    if v_batch.quantity_on_hand <= 0 then
      update public.alerts
      set status = 'resolved', resolved_at = now()
      where batch_id = v_batch.id and alert_type in ('near_expiry', 'expired') and status = 'open';
    elsif v_batch.expiry_date <= v_today then
      update public.alerts
      set status = 'resolved', resolved_at = now()
      where batch_id = v_batch.id and alert_type = 'near_expiry' and status = 'open';

      insert into public.alerts (store_id, product_id, batch_id, alert_type, severity, status, message)
      values (p_store_id, p_product_id, v_batch.id, 'expired', 'critical', 'open',
        'Batch ' || v_batch.batch_code || ' of ' || v_product.name || ' has expired (' || v_batch.quantity_on_hand || ' units).')
      on conflict do nothing;
    elsif v_batch.expiry_date <= (v_today + v_store.expiry_warning_days_near) then
      insert into public.alerts (store_id, product_id, batch_id, alert_type, severity, status, message)
      values (p_store_id, p_product_id, v_batch.id, 'near_expiry', 'warning', 'open',
        'Batch ' || v_batch.batch_code || ' of ' || v_product.name || ' expires on ' || v_batch.expiry_date::text || '.')
      on conflict do nothing;
    else
      update public.alerts
      set status = 'resolved', resolved_at = now()
      where batch_id = v_batch.id and alert_type in ('near_expiry', 'expired') and status = 'open';
    end if;
  end loop;
end;
$$;

-- 2. Create Order & Reserve Stock (FEFO / FIFO)
create or replace function public.create_order(
  p_store_id uuid,
  p_customer_name text,
  p_delivery_address text,
  p_items jsonb,
  p_idempotency_key text default null,
  p_allow_stock_issue boolean default false
)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_actor_id uuid := auth.uid();
  v_existing_order_id uuid;
  v_store record;
  v_today date;
  v_order_id uuid;
  v_order_number text;
  v_total numeric(12, 2) := 0;
  v_item jsonb;
  v_product record;
  v_req_qty integer;
  v_avail_total integer;
  v_has_issue boolean := false;
  v_issue_notes text := '';
  v_order_item_id uuid;
  v_remaining integer;
  v_batch record;
  v_alloc_qty integer;
  v_item_ids uuid[];
begin
  if v_actor_id is null or not public.has_store_role(p_store_id, array['store_manager', 'warehouse_staff']) then
    raise exception 'Unauthorized: only store managers or warehouse staff can create orders.';
  end if;

  if p_items is null or jsonb_array_length(p_items) = 0 then
    raise exception 'Order must contain at least one product.';
  end if;

  if p_idempotency_key is not null and length(trim(p_idempotency_key)) > 0 then
    select id into v_existing_order_id
    from public.orders
    where store_id = p_store_id and idempotency_key = p_idempotency_key;
    if found then
      return v_existing_order_id;
    end if;
  end if;

  select * into v_store from public.stores where id = p_store_id;
  if not found then
    raise exception 'Store not found.';
  end if;
  v_today := (now() at time zone v_store.timezone)::date;

  -- First pass: validate products & lock batches deterministically to prevent deadlocks
  for v_item in select * from jsonb_array_elements(p_items)
  loop
    v_req_qty := (v_item->>'quantity')::integer;
    if v_req_qty is null or v_req_qty <= 0 then
      raise exception 'Invalid quantity for product %', v_item->>'product_id';
    end if;

    select * into v_product
    from public.products
    where id = (v_item->>'product_id')::uuid and store_id = p_store_id and active = true;
    if not found then
      raise exception 'Product % not found or inactive in this store.', v_item->>'product_id';
    end if;

    v_item_ids := array_append(v_item_ids, v_product.id);
  end loop;

  -- Lock all candidate batches for involved products in deterministic order (product_id, id)
  perform 1
  from public.inventory_batches
  where store_id = p_store_id
    and product_id = any(v_item_ids)
    and status = 'active'
  order by product_id asc, id asc
  for update;

  -- Check availability per product
  for v_item in select * from jsonb_array_elements(p_items)
  loop
    v_req_qty := (v_item->>'quantity')::integer;
    select * into v_product from public.products where id = (v_item->>'product_id')::uuid;

    select coalesce(sum(quantity_on_hand - quantity_reserved), 0)
    into v_avail_total
    from public.inventory_batches
    where store_id = p_store_id
      and product_id = v_product.id
      and status = 'active'
      and quantity_on_hand > quantity_reserved
      and (expiry_date is null or expiry_date > v_today);

    if v_avail_total < v_req_qty then
      v_has_issue := true;
      v_issue_notes := v_issue_notes || format('%s: requested %s, available %s. ', v_product.name, v_req_qty, v_avail_total);
    end if;
  end loop;

  if v_has_issue and not p_allow_stock_issue then
    raise exception 'Insufficient eligible stock: %', trim(v_issue_notes);
  end if;

  v_order_number := 'ORD-' || to_char(now() at time zone v_store.timezone, 'YYMMDD') || '-' || upper(substring(gen_random_uuid()::text, 1, 5));

  insert into public.orders (
    store_id, order_number, idempotency_key, customer_name, delivery_address,
    status, total_amount, issue_notes
  )
  values (
    p_store_id, v_order_number, nullif(trim(p_idempotency_key), ''), trim(p_customer_name), trim(p_delivery_address),
    case when v_has_issue then 'stock_issue' else 'incoming' end,
    0,
    nullif(trim(v_issue_notes), '')
  )
  returning id into v_order_id;

  -- Insert order items and allocate batches (FEFO if tracks_expiry, else FIFO)
  for v_item in select * from jsonb_array_elements(p_items)
  loop
    v_req_qty := (v_item->>'quantity')::integer;
    select * into v_product from public.products where id = (v_item->>'product_id')::uuid;

    v_total := v_total + (v_product.selling_price * v_req_qty);

    insert into public.order_items (order_id, product_id, quantity, unit_price, line_total)
    values (v_order_id, v_product.id, v_req_qty, v_product.selling_price, v_product.selling_price * v_req_qty)
    returning id into v_order_item_id;

    if not v_has_issue then
      v_remaining := v_req_qty;

      for v_batch in
        select *
        from public.inventory_batches
        where store_id = p_store_id
          and product_id = v_product.id
          and status = 'active'
          and (quantity_on_hand - quantity_reserved) > 0
          and (expiry_date is null or expiry_date > v_today)
        order by
          case when v_product.tracks_expiry then expiry_date else null end asc nulls last,
          received_at asc,
          id asc
      loop
        exit when v_remaining <= 0;

        v_alloc_qty := least(v_remaining, v_batch.quantity_on_hand - v_batch.quantity_reserved);
        if v_alloc_qty > 0 then
          update public.inventory_batches
          set quantity_reserved = quantity_reserved + v_alloc_qty
          where id = v_batch.id;

          insert into public.order_allocations (order_item_id, batch_id, quantity, allocation_status, picked_quantity)
          values (v_order_item_id, v_batch.id, v_alloc_qty, 'reserved', 0);

          insert into public.inventory_movements (
            store_id, product_id, batch_id, movement_type,
            quantity_delta, reservation_delta, reference_type, reference_id, notes, actor_id
          )
          values (
            p_store_id, v_product.id, v_batch.id, 'reservation',
            0, v_alloc_qty, 'order', v_order_id,
            'Reserved for ' || v_order_number || ' (Batch ' || v_batch.batch_code || ')', v_actor_id
          );

          v_remaining := v_remaining - v_alloc_qty;
        end if;
      end loop;

      if v_remaining > 0 then
        raise exception 'Unexpected allocation shortfall for %', v_product.name;
      end if;

      perform public.resolve_inventory_alerts(p_store_id, v_product.id);
    end if;
  end loop;

  update public.orders set total_amount = v_total where id = v_order_id;

  insert into public.order_status_history (order_id, previous_status, new_status, changed_by, notes)
  values (
    v_order_id, null,
    case when v_has_issue then 'stock_issue' else 'incoming' end,
    v_actor_id,
    case when v_has_issue then 'Created with stock issue: ' || v_issue_notes else 'Order received and stock reserved via FEFO/FIFO' end
  );

  perform public.log_activity(
    p_store_id, v_actor_id, 'order_received', 'order', v_order_id,
    jsonb_build_object('order_number', v_order_number, 'total_amount', v_total, 'stock_issue', v_has_issue)
  );

  return v_order_id;
end;
$$;

-- 3. Start Packing
create or replace function public.start_packing(p_order_id uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_actor_id uuid := auth.uid();
  v_order record;
begin
  select * into v_order from public.orders where id = p_order_id for update;
  if not found then
    raise exception 'Order not found.';
  end if;

  if v_actor_id is null or not public.has_store_role(v_order.store_id, array['store_manager', 'warehouse_staff']) then
    raise exception 'Unauthorized: only store managers or warehouse staff can pack orders.';
  end if;

  if v_order.status <> 'incoming' then
    raise exception 'Order % cannot start packing from status %.', v_order.order_number, v_order.status;
  end if;

  update public.orders
  set status = 'packing', assigned_packer_id = v_actor_id
  where id = p_order_id;

  insert into public.order_status_history (order_id, previous_status, new_status, changed_by, notes)
  values (p_order_id, 'incoming', 'packing', v_actor_id, 'Packing started');

  perform public.log_activity(
    v_order.store_id, v_actor_id, 'packing_started', 'order', p_order_id,
    jsonb_build_object('order_number', v_order.order_number)
  );
end;
$$;

-- 4. Confirm Picked Items
create or replace function public.confirm_picked_items(
  p_order_id uuid,
  p_picks jsonb
)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_actor_id uuid := auth.uid();
  v_order record;
  v_pick jsonb;
  v_alloc record;
  v_picked_qty integer;
begin
  select * into v_order from public.orders where id = p_order_id for update;
  if not found then
    raise exception 'Order not found.';
  end if;

  if v_actor_id is null or not public.has_store_role(v_order.store_id, array['store_manager', 'warehouse_staff']) then
    raise exception 'Unauthorized: only managers or warehouse staff can confirm picked items.';
  end if;

  if v_order.status <> 'packing' then
    raise exception 'Order must be in packing status to confirm picked quantities.';
  end if;

  for v_pick in select * from jsonb_array_elements(p_picks)
  loop
    v_picked_qty := (v_pick->>'picked_quantity')::integer;
    select oa.* into v_alloc
    from public.order_allocations oa
    join public.order_items oi on oi.id = oa.order_item_id
    where oa.id = (v_pick->>'allocation_id')::uuid
      and oi.order_id = p_order_id
    for update;

    if not found then
      raise exception 'Allocation % not found for this order.', v_pick->>'allocation_id';
    end if;

    if v_picked_qty < 0 or v_picked_qty > v_alloc.quantity then
      raise exception 'Invalid picked quantity % for allocation %.', v_picked_qty, v_alloc.id;
    end if;

    update public.order_allocations
    set picked_quantity = v_picked_qty,
        allocation_status = case when v_picked_qty = quantity then 'picked' else 'reserved' end
    where id = v_alloc.id;
  end loop;
end;
$$;

-- 5. Complete Packing
create or replace function public.complete_packing(p_order_id uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_actor_id uuid := auth.uid();
  v_order record;
  v_store record;
  v_today date;
  v_unpicked integer;
  v_expired_allocs integer;
begin
  select * into v_order from public.orders where id = p_order_id for update;
  if not found then
    raise exception 'Order not found.';
  end if;

  if v_actor_id is null or not public.has_store_role(v_order.store_id, array['store_manager', 'warehouse_staff']) then
    raise exception 'Unauthorized.';
  end if;

  if v_order.status <> 'packing' then
    raise exception 'Order % is not in packing status.', v_order.order_number;
  end if;

  select * into v_store from public.stores where id = v_order.store_id;
  v_today := (now() at time zone v_store.timezone)::date;

  -- Check all allocations are picked
  select count(*) into v_unpicked
  from public.order_allocations oa
  join public.order_items oi on oi.id = oa.order_item_id
  where oi.order_id = p_order_id
    and oa.allocation_status in ('reserved', 'issue')
    and oa.picked_quantity < oa.quantity;

  if v_unpicked > 0 then
    raise exception 'Cannot mark order packed: % allocation(s) still unconfirmed.', v_unpicked;
  end if;

  -- Check no allocated batch has expired or been quarantined
  select count(*) into v_expired_allocs
  from public.order_allocations oa
  join public.order_items oi on oi.id = oa.order_item_id
  join public.inventory_batches ib on ib.id = oa.batch_id
  where oi.order_id = p_order_id
    and oa.allocation_status in ('reserved', 'picked')
    and (ib.status <> 'active' or (ib.expiry_date is not null and ib.expiry_date <= v_today));

  if v_expired_allocs > 0 then
    raise exception 'Cannot mark order packed: one or more allocated batches are expired or quarantined. Reallocate stock first.';
  end if;

  update public.orders
  set status = 'packed', packed_at = now()
  where id = p_order_id;

  insert into public.order_status_history (order_id, previous_status, new_status, changed_by, notes)
  values (p_order_id, 'packing', 'packed', v_actor_id, 'All items picked and order packed');

  perform public.log_activity(
    v_order.store_id, v_actor_id, 'packing_completed', 'order', p_order_id,
    jsonb_build_object('order_number', v_order.order_number)
  );
end;
$$;

-- 6. Reallocate Order Stock (e.g. if a batch expired/damaged before dispatch)
create or replace function public.reallocate_order_stock(
  p_order_id uuid,
  p_order_item_id uuid
)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_actor_id uuid := auth.uid();
  v_order record;
  v_item record;
  v_product record;
  v_store record;
  v_today date;
  v_alloc record;
  v_remaining integer := 0;
  v_batch record;
  v_alloc_qty integer;
begin
  select * into v_order from public.orders where id = p_order_id for update;
  if not found then
    raise exception 'Order not found.';
  end if;

  if v_actor_id is null or not public.has_store_role(v_order.store_id, array['store_manager', 'warehouse_staff']) then
    raise exception 'Unauthorized.';
  end if;

  if v_order.status not in ('incoming', 'packing', 'packed', 'stock_issue') then
    raise exception 'Cannot reallocate order in status %.', v_order.status;
  end if;

  select * into v_item from public.order_items where id = p_order_item_id and order_id = p_order_id;
  if not found then
    raise exception 'Order item not found.';
  end if;

  select * into v_product from public.products where id = v_item.product_id;
  select * into v_store from public.stores where id = v_order.store_id;
  v_today := (now() at time zone v_store.timezone)::date;

  -- Lock all batches for this product
  perform 1 from public.inventory_batches
  where store_id = v_order.store_id and product_id = v_product.id
  order by id asc for update;

  -- Release existing allocations for this item
  for v_alloc in
    select * from public.order_allocations
    where order_item_id = p_order_item_id and allocation_status in ('reserved', 'picked', 'issue')
  loop
    update public.inventory_batches
    set quantity_reserved = greatest(0, quantity_reserved - v_alloc.quantity)
    where id = v_alloc.batch_id;

    insert into public.inventory_movements (
      store_id, product_id, batch_id, movement_type, quantity_delta, reservation_delta,
      reference_type, reference_id, notes, actor_id
    ) values (
      v_order.store_id, v_product.id, v_alloc.batch_id, 'release', 0, -v_alloc.quantity,
      'order', p_order_id, 'Released for reallocation on ' || v_order.order_number, v_actor_id
    );

    delete from public.order_allocations where id = v_alloc.id;
  end loop;

  -- Allocate fresh eligible batches
  v_remaining := v_item.quantity;
  for v_batch in
    select * from public.inventory_batches
    where store_id = v_order.store_id
      and product_id = v_product.id
      and status = 'active'
      and (quantity_on_hand - quantity_reserved) > 0
      and (expiry_date is null or expiry_date > v_today)
    order by
      case when v_product.tracks_expiry then expiry_date else null end asc nulls last,
      received_at asc,
      id asc
  loop
    exit when v_remaining <= 0;
    v_alloc_qty := least(v_remaining, v_batch.quantity_on_hand - v_batch.quantity_reserved);
    if v_alloc_qty > 0 then
      update public.inventory_batches
      set quantity_reserved = quantity_reserved + v_alloc_qty
      where id = v_batch.id;

      insert into public.order_allocations (order_item_id, batch_id, quantity, allocation_status, picked_quantity)
      values (p_order_item_id, v_batch.id, v_alloc_qty, 'reserved', 0);

      insert into public.inventory_movements (
        store_id, product_id, batch_id, movement_type, quantity_delta, reservation_delta,
        reference_type, reference_id, notes, actor_id
      ) values (
        v_order.store_id, v_product.id, v_batch.id, 'reservation', 0, v_alloc_qty,
        'order', p_order_id, 'Reallocated for ' || v_order.order_number, v_actor_id
      );

      v_remaining := v_remaining - v_alloc_qty;
    end if;
  end loop;

  if v_remaining > 0 then
    raise exception 'Insufficient eligible replacement stock for % (short by %).', v_product.name, v_remaining;
  end if;

  if v_order.status = 'stock_issue' then
    update public.orders set status = 'incoming', issue_notes = null where id = p_order_id;
  end if;

  perform public.resolve_inventory_alerts(v_order.store_id, v_product.id);
end;
$$;

-- 7. Dispatch Order (deducts physical inventory & releases reservations ONCE)
create or replace function public.dispatch_order(
  p_order_id uuid,
  p_delivery_person_name text
)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_actor_id uuid := auth.uid();
  v_order record;
  v_store record;
  v_today date;
  v_alloc record;
begin
  select * into v_order from public.orders where id = p_order_id for update;
  if not found then
    raise exception 'Order not found.';
  end if;

  if v_actor_id is null or not public.has_store_role(v_order.store_id, array['store_manager', 'dispatch_staff']) then
    raise exception 'Unauthorized: only store managers or dispatch staff can dispatch orders.';
  end if;

  if v_order.status <> 'packed' then
    raise exception 'Order % cannot be dispatched from status %.', v_order.order_number, v_order.status;
  end if;

  if p_delivery_person_name is null or length(trim(p_delivery_person_name)) = 0 then
    raise exception 'Delivery person name is required for dispatch.';
  end if;

  select * into v_store from public.stores where id = v_order.store_id;
  v_today := (now() at time zone v_store.timezone)::date;

  -- Lock all involved batches in deterministic order
  perform 1
  from public.inventory_batches ib
  join public.order_allocations oa on oa.batch_id = ib.id
  join public.order_items oi on oi.id = oa.order_item_id
  where oi.order_id = p_order_id and oa.allocation_status in ('reserved', 'picked')
  order by ib.id asc
  for update;

  for v_alloc in
    select oa.*, oi.product_id, ib.status as batch_status, ib.expiry_date, ib.batch_code,
           ib.quantity_on_hand, ib.quantity_reserved
    from public.order_allocations oa
    join public.order_items oi on oi.id = oa.order_item_id
    join public.inventory_batches ib on ib.id = oa.batch_id
    where oi.order_id = p_order_id
      and oa.allocation_status in ('reserved', 'picked')
  loop
    if v_alloc.batch_status <> 'active' or (v_alloc.expiry_date is not null and v_alloc.expiry_date <= v_today) then
      raise exception 'Dispatch blocked: Batch % is expired or quarantined.', v_alloc.batch_code;
    end if;

    if v_alloc.quantity_on_hand < v_alloc.quantity or v_alloc.quantity_reserved < v_alloc.quantity then
      raise exception 'Dispatch blocked: Insufficient physical or reserved stock on Batch %.', v_alloc.batch_code;
    end if;

    update public.inventory_batches
    set quantity_on_hand = quantity_on_hand - v_alloc.quantity,
        quantity_reserved = quantity_reserved - v_alloc.quantity,
        status = case when (quantity_on_hand - v_alloc.quantity) = 0 then 'depleted' else status end
    where id = v_alloc.batch_id;

    update public.order_allocations
    set allocation_status = 'dispatched'
    where id = v_alloc.id;

    insert into public.inventory_movements (
      store_id, product_id, batch_id, movement_type,
      quantity_delta, reservation_delta, reference_type, reference_id, notes, actor_id
    ) values (
      v_order.store_id, v_alloc.product_id, v_alloc.batch_id, 'dispatch',
      -v_alloc.quantity, -v_alloc.quantity, 'order', p_order_id,
      'Dispatched ' || v_order.order_number || ' via ' || trim(p_delivery_person_name), v_actor_id
    );

    perform public.resolve_inventory_alerts(v_order.store_id, v_alloc.product_id);
  end loop;

  update public.orders
  set status = 'out_for_delivery',
      assigned_dispatcher_id = v_actor_id,
      delivery_person_name = trim(p_delivery_person_name),
      dispatched_at = now()
  where id = p_order_id;

  insert into public.order_status_history (order_id, previous_status, new_status, changed_by, notes)
  values (p_order_id, 'packed', 'out_for_delivery', v_actor_id, 'Dispatched with ' || trim(p_delivery_person_name));

  perform public.log_activity(
    v_order.store_id, v_actor_id, 'order_dispatched', 'order', p_order_id,
    jsonb_build_object('order_number', v_order.order_number, 'delivery_person', trim(p_delivery_person_name))
  );
end;
$$;

-- 8. Complete Delivery (does NOT deduct stock again)
create or replace function public.complete_delivery(p_order_id uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_actor_id uuid := auth.uid();
  v_order record;
begin
  select * into v_order from public.orders where id = p_order_id for update;
  if not found then
    raise exception 'Order not found.';
  end if;

  if v_actor_id is null or not public.has_store_role(v_order.store_id, array['store_manager', 'dispatch_staff']) then
    raise exception 'Unauthorized.';
  end if;

  if v_order.status <> 'out_for_delivery' then
    raise exception 'Order % must be out for delivery to confirm delivery.', v_order.order_number;
  end if;

  update public.orders
  set status = 'delivered', delivered_at = now()
  where id = p_order_id;

  insert into public.order_status_history (order_id, previous_status, new_status, changed_by, notes)
  values (p_order_id, 'out_for_delivery', 'delivered', v_actor_id, 'Delivery confirmed');

  perform public.log_activity(
    v_order.store_id, v_actor_id, 'order_delivered', 'order', p_order_id,
    jsonb_build_object('order_number', v_order.order_number, 'total_amount', v_order.total_amount)
  );
end;
$$;

-- 9. Cancel Order (pre-dispatch only; releases reservations)
create or replace function public.cancel_order(
  p_order_id uuid,
  p_notes text default null
)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_actor_id uuid := auth.uid();
  v_order record;
  v_alloc record;
begin
  select * into v_order from public.orders where id = p_order_id for update;
  if not found then
    raise exception 'Order not found.';
  end if;

  if v_actor_id is null or not public.has_store_role(v_order.store_id, array['store_manager', 'warehouse_staff']) then
    raise exception 'Unauthorized.';
  end if;

  if v_order.status in ('out_for_delivery', 'delivered', 'cancelled') then
    raise exception 'Order % cannot be cancelled in status %.', v_order.order_number, v_order.status;
  end if;

  perform 1
  from public.inventory_batches ib
  join public.order_allocations oa on oa.batch_id = ib.id
  join public.order_items oi on oi.id = oa.order_item_id
  where oi.order_id = p_order_id and oa.allocation_status in ('reserved', 'picked')
  order by ib.id asc
  for update;

  for v_alloc in
    select oa.*, oi.product_id
    from public.order_allocations oa
    join public.order_items oi on oi.id = oa.order_item_id
    where oi.order_id = p_order_id and oa.allocation_status in ('reserved', 'picked')
  loop
    update public.inventory_batches
    set quantity_reserved = greatest(0, quantity_reserved - v_alloc.quantity)
    where id = v_alloc.batch_id;

    update public.order_allocations
    set allocation_status = 'released'
    where id = v_alloc.id;

    insert into public.inventory_movements (
      store_id, product_id, batch_id, movement_type,
      quantity_delta, reservation_delta, reference_type, reference_id, notes, actor_id
    ) values (
      v_order.store_id, v_alloc.product_id, v_alloc.batch_id, 'release',
      0, -v_alloc.quantity, 'order', p_order_id,
      'Released due to cancellation of ' || v_order.order_number, v_actor_id
    );

    perform public.resolve_inventory_alerts(v_order.store_id, v_alloc.product_id);
  end loop;

  update public.orders
  set status = 'cancelled', cancelled_at = now()
  where id = p_order_id;

  insert into public.order_status_history (order_id, previous_status, new_status, changed_by, notes)
  values (p_order_id, v_order.status, 'cancelled', v_actor_id, coalesce(p_notes, 'Order cancelled'));

  perform public.log_activity(
    v_order.store_id, v_actor_id, 'order_cancelled', 'order', p_order_id,
    jsonb_build_object('order_number', v_order.order_number, 'notes', p_notes)
  );
end;
$$;

-- 10. Create Purchase Order (Restock Request)
create or replace function public.create_purchase_order(
  p_store_id uuid,
  p_supplier_id uuid,
  p_expected_delivery_date date,
  p_notes text,
  p_items jsonb
)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_actor_id uuid := auth.uid();
  v_po_id uuid;
  v_po_number text;
  v_item jsonb;
  v_qty integer;
  v_cost numeric(12, 2);
begin
  if v_actor_id is null or not public.has_store_role(p_store_id, array['store_manager']) then
    raise exception 'Unauthorized: only store managers can create restock orders.';
  end if;

  if p_items is null or jsonb_array_length(p_items) = 0 then
    raise exception 'Purchase order must include at least one item.';
  end if;

  v_po_number := 'PO-' || to_char(now(), 'YYMMDD') || '-' || upper(substring(gen_random_uuid()::text, 1, 5));

  insert into public.purchase_orders (store_id, po_number, supplier_id, status, expected_delivery_date, notes, created_by)
  values (p_store_id, v_po_number, p_supplier_id, 'requested', p_expected_delivery_date, p_notes, v_actor_id)
  returning id into v_po_id;

  for v_item in select * from jsonb_array_elements(p_items)
  loop
    v_qty := (v_item->>'requested_quantity')::integer;
    v_cost := (v_item->>'unit_cost')::numeric;
    if v_qty <= 0 or v_cost < 0 then
      raise exception 'Invalid purchase item quantity or unit cost.';
    end if;

    insert into public.purchase_order_items (purchase_order_id, product_id, requested_quantity, received_quantity, unit_cost)
    values (v_po_id, (v_item->>'product_id')::uuid, v_qty, 0, v_cost);
  end loop;

  perform public.log_activity(
    p_store_id, v_actor_id, 'restock_requested', 'purchase_order', v_po_id,
    jsonb_build_object('po_number', v_po_number)
  );

  return v_po_id;
end;
$$;

-- 11. Update Purchase Order Status
create or replace function public.update_purchase_order_status(
  p_po_id uuid,
  p_status text
)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_actor_id uuid := auth.uid();
  v_po record;
begin
  select * into v_po from public.purchase_orders where id = p_po_id for update;
  if not found then
    raise exception 'Purchase order not found.';
  end if;

  if v_actor_id is null or not public.has_store_role(v_po.store_id, array['store_manager']) then
    raise exception 'Unauthorized.';
  end if;

  if p_status not in ('ordered', 'cancelled') then
    raise exception 'Invalid status transition.';
  end if;

  update public.purchase_orders set status = p_status where id = p_po_id;
end;
$$;

-- 12. Receive Purchase Stock (creates batch, records receipt, updates PO status, resolves alerts)
create or replace function public.receive_purchase_stock(
  p_purchase_order_item_id uuid,
  p_received_quantity integer,
  p_batch_code text,
  p_expiry_date date,
  p_unit_cost numeric,
  p_idempotency_key text default null
)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_actor_id uuid := auth.uid();
  v_poi record;
  v_po record;
  v_product record;
  v_existing_receipt uuid;
  v_batch_id uuid;
  v_all_received boolean;
  v_any_received boolean;
begin
  if p_received_quantity is null or p_received_quantity <= 0 then
    raise exception 'Received quantity must be greater than zero.';
  end if;

  if p_idempotency_key is not null and length(trim(p_idempotency_key)) > 0 then
    select inventory_batch_id into v_existing_receipt
    from public.goods_receipts where idempotency_key = p_idempotency_key;
    if found then
      return v_existing_receipt;
    end if;
  end if;

  select * into v_poi from public.purchase_order_items where id = p_purchase_order_item_id for update;
  if not found then
    raise exception 'Purchase order item not found.';
  end if;

  select * into v_po from public.purchase_orders where id = v_poi.purchase_order_id for update;
  if v_actor_id is null or not public.has_store_role(v_po.store_id, array['store_manager']) then
    raise exception 'Unauthorized: only store managers can receive stock.';
  end if;

  if v_po.status in ('received', 'cancelled') then
    raise exception 'Purchase order % is already %.', v_po.po_number, v_po.status;
  end if;

  if (v_poi.received_quantity + p_received_quantity) > v_poi.requested_quantity then
    raise exception 'Cannot receive more than requested quantity (% remaining).', (v_poi.requested_quantity - v_poi.received_quantity);
  end if;

  select * into v_product from public.products where id = v_poi.product_id;
  if v_product.tracks_expiry and p_expiry_date is null then
    raise exception 'Expiry date is required for perishable product %.', v_product.name;
  end if;

  -- Create or update batch
  insert into public.inventory_batches (
    store_id, product_id, supplier_id, batch_code, received_quantity,
    quantity_on_hand, quantity_reserved, unit_cost, expiry_date, status
  )
  values (
    v_po.store_id, v_poi.product_id, v_po.supplier_id, trim(p_batch_code), p_received_quantity,
    p_received_quantity, 0, coalesce(p_unit_cost, v_poi.unit_cost), p_expiry_date, 'active'
  )
  returning id into v_batch_id;

  insert into public.goods_receipts (purchase_order_item_id, inventory_batch_id, received_quantity, idempotency_key, created_by)
  values (p_purchase_order_item_id, v_batch_id, p_received_quantity, nullif(trim(p_idempotency_key), ''), v_actor_id);

  update public.purchase_order_items
  set received_quantity = received_quantity + p_received_quantity
  where id = p_purchase_order_item_id;

  select
    bool_and(received_quantity >= requested_quantity),
    bool_or(received_quantity > 0)
  into v_all_received, v_any_received
  from public.purchase_order_items
  where purchase_order_id = v_po.id;

  update public.purchase_orders
  set status = case
    when v_all_received then 'received'
    when v_any_received then 'partially_received'
    else status
  end
  where id = v_po.id;

  insert into public.inventory_movements (
    store_id, product_id, batch_id, movement_type, quantity_delta, reservation_delta,
    reference_type, reference_id, notes, actor_id
  ) values (
    v_po.store_id, v_poi.product_id, v_batch_id, 'receipt', p_received_quantity, 0,
    'purchase_order', v_po.id, 'Received ' || p_received_quantity || ' units under ' || v_po.po_number, v_actor_id
  );

  perform public.resolve_inventory_alerts(v_po.store_id, v_poi.product_id);

  perform public.log_activity(
    v_po.store_id, v_actor_id, 'stock_received', 'inventory_batch', v_batch_id,
    jsonb_build_object('po_number', v_po.po_number, 'batch_code', p_batch_code, 'quantity', p_received_quantity)
  );

  return v_batch_id;
end;
$$;

-- 13. Record Waste (validates unreserved quantity, deducts physical stock, logs waste)
create or replace function public.record_waste(
  p_batch_id uuid,
  p_quantity integer,
  p_reason text,
  p_notes text default null
)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_actor_id uuid := auth.uid();
  v_batch record;
  v_unreserved integer;
  v_waste_id uuid;
begin
  if p_quantity is null or p_quantity <= 0 then
    raise exception 'Waste quantity must be positive.';
  end if;

  select * into v_batch from public.inventory_batches where id = p_batch_id for update;
  if not found then
    raise exception 'Batch not found.';
  end if;

  if v_actor_id is null or not public.has_store_role(v_batch.store_id, array['store_manager', 'warehouse_staff']) then
    raise exception 'Unauthorized.';
  end if;

  v_unreserved := v_batch.quantity_on_hand - v_batch.quantity_reserved;
  if p_quantity > v_unreserved then
    raise exception 'Cannot dispose % units: only % unreserved units available on batch %.', p_quantity, v_unreserved, v_batch.batch_code;
  end if;

  update public.inventory_batches
  set quantity_on_hand = quantity_on_hand - p_quantity,
      status = case when (quantity_on_hand - p_quantity) = 0 then 'depleted' else status end
  where id = p_batch_id;

  insert into public.waste_records (store_id, product_id, batch_id, quantity, reason, notes, unit_cost, recorded_by)
  values (v_batch.store_id, v_batch.product_id, p_batch_id, p_quantity, p_reason, p_notes, v_batch.unit_cost, v_actor_id)
  returning id into v_waste_id;

  insert into public.inventory_movements (
    store_id, product_id, batch_id, movement_type, quantity_delta, reservation_delta,
    reference_type, reference_id, notes, actor_id
  ) values (
    v_batch.store_id, v_batch.product_id, p_batch_id, 'waste', -p_quantity, 0,
    'waste_record', v_waste_id, 'Waste recorded (' || p_reason || ')', v_actor_id
  );

  perform public.resolve_inventory_alerts(v_batch.store_id, v_batch.product_id);

  perform public.log_activity(
    v_batch.store_id, v_actor_id, 'waste_recorded', 'waste_record', v_waste_id,
    jsonb_build_object('batch_code', v_batch.batch_code, 'quantity', p_quantity, 'reason', p_reason)
  );

  return v_waste_id;
end;
$$;

-- 14. Authorized Stock Adjustment (Manager only)
create or replace function public.adjust_inventory(
  p_batch_id uuid,
  p_quantity_delta integer,
  p_notes text
)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_actor_id uuid := auth.uid();
  v_batch record;
  v_new_qty integer;
begin
  select * into v_batch from public.inventory_batches where id = p_batch_id for update;
  if not found then
    raise exception 'Batch not found.';
  end if;

  if v_actor_id is null or not public.has_store_role(v_batch.store_id, array['store_manager']) then
    raise exception 'Unauthorized: only store managers can adjust inventory.';
  end if;

  v_new_qty := v_batch.quantity_on_hand + p_quantity_delta;
  if v_new_qty < v_batch.quantity_reserved then
    raise exception 'Adjustment would reduce physical stock below reserved quantity (%).', v_batch.quantity_reserved;
  end if;

  update public.inventory_batches
  set quantity_on_hand = v_new_qty,
      status = case when v_new_qty = 0 then 'depleted' when status = 'depleted' and v_new_qty > 0 then 'active' else status end
  where id = p_batch_id;

  insert into public.inventory_movements (
    store_id, product_id, batch_id, movement_type, quantity_delta, reservation_delta,
    reference_type, reference_id, notes, actor_id
  ) values (
    v_batch.store_id, v_batch.product_id, p_batch_id, 'adjustment', p_quantity_delta, 0,
    'manual_adjustment', p_batch_id, coalesce(p_notes, 'Manual stock adjustment'), v_actor_id
  );

  perform public.resolve_inventory_alerts(v_batch.store_id, v_batch.product_id);

  perform public.log_activity(
    v_batch.store_id, v_actor_id, 'stock_adjusted', 'inventory_batch', p_batch_id,
    jsonb_build_object('batch_code', v_batch.batch_code, 'delta', p_quantity_delta, 'notes', p_notes)
  );
end;
$$;

-- 15. Quarantine / Unquarantine Batch (Manager only)
create or replace function public.quarantine_batch(
  p_batch_id uuid,
  p_quarantine boolean,
  p_notes text default null
)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_actor_id uuid := auth.uid();
  v_batch record;
begin
  select * into v_batch from public.inventory_batches where id = p_batch_id for update;
  if not found then
    raise exception 'Batch not found.';
  end if;

  if v_actor_id is null or not public.has_store_role(v_batch.store_id, array['store_manager']) then
    raise exception 'Unauthorized.';
  end if;

  update public.inventory_batches
  set status = case when p_quarantine then 'quarantined' else 'active' end
  where id = p_batch_id;

  insert into public.inventory_movements (
    store_id, product_id, batch_id, movement_type, quantity_delta, reservation_delta,
    reference_type, reference_id, notes, actor_id
  ) values (
    v_batch.store_id, v_batch.product_id, p_batch_id,
    case when p_quarantine then 'quarantine' else 'unquarantine' end,
    0, 0, 'inventory_batch', p_batch_id, p_notes, v_actor_id
  );

  perform public.resolve_inventory_alerts(v_batch.store_id, v_batch.product_id);
end;
$$;

-- 16. Explainable Reorder Recommendations
create or replace function public.calculate_reorder_recommendations(
  p_store_id uuid,
  p_days integer default 14
)
returns table (
  product_id uuid,
  sku text,
  product_name text,
  available_stock integer,
  incoming_stock integer,
  reorder_threshold integer,
  safety_stock integer,
  target_stock integer,
  lead_time_days integer,
  sold_in_period integer,
  avg_daily_demand numeric,
  calculated_reorder_point numeric,
  suggested_order_qty integer,
  using_fallback_threshold boolean
)
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_store record;
  v_today date;
begin
  if not public.is_store_member(p_store_id) then
    raise exception 'Unauthorized.';
  end if;

  select * into v_store from public.stores where id = p_store_id;
  v_today := (now() at time zone v_store.timezone)::date;

  return query
  with avail as (
    select
      ib.product_id,
      coalesce(sum(ib.quantity_on_hand - ib.quantity_reserved), 0)::integer as avail_qty
    from public.inventory_batches ib
    where ib.store_id = p_store_id
      and ib.status = 'active'
      and (ib.expiry_date is null or ib.expiry_date > v_today)
    group by ib.product_id
  ),
  incoming as (
    select
      poi.product_id,
      coalesce(sum(poi.requested_quantity - poi.received_quantity), 0)::integer as incoming_qty
    from public.purchase_order_items poi
    join public.purchase_orders po on po.id = poi.purchase_order_id
    where po.store_id = p_store_id
      and po.status in ('requested', 'ordered', 'partially_received')
    group by poi.product_id
  ),
  sales as (
    select
      oi.product_id,
      coalesce(sum(oi.quantity), 0)::integer as sold_qty
    from public.order_items oi
    join public.orders o on o.id = oi.order_id
    where o.store_id = p_store_id
      and o.status = 'delivered'
      and o.delivered_at >= (now() - (p_days || ' days')::interval)
    group by oi.product_id
  ),
  lead_times as (
    select
      ps.product_id,
      min(ps.lead_time_days)::integer as min_lead
    from public.product_suppliers ps
    group by ps.product_id
  )
  select
    p.id as product_id,
    p.sku,
    p.name as product_name,
    coalesce(a.avail_qty, 0) as available_stock,
    coalesce(inc.incoming_qty, 0) as incoming_stock,
    p.reorder_threshold,
    p.safety_stock,
    p.target_stock,
    coalesce(lt.min_lead, 2) as lead_time_days,
    coalesce(s.sold_qty, 0) as sold_in_period,
    round(coalesce(s.sold_qty, 0)::numeric / greatest(p_days, 1), 2) as avg_daily_demand,
    round((coalesce(s.sold_qty, 0)::numeric / greatest(p_days, 1)) * coalesce(lt.min_lead, 2) + p.safety_stock, 2) as calculated_reorder_point,
    greatest(0, p.target_stock - coalesce(a.avail_qty, 0) - coalesce(inc.incoming_qty, 0))::integer as suggested_order_qty,
    (coalesce(s.sold_qty, 0) = 0) as using_fallback_threshold
  from public.products p
  left join avail a on a.product_id = p.id
  left join incoming inc on inc.product_id = p.id
  left join sales s on s.product_id = p.id
  left join lead_times lt on lt.product_id = p.id
  where p.store_id = p_store_id and p.active = true;
end;
$$;

-- 17. Generate Daily Report (Sales on delivered_at, Waste on waste_records.created_at)
create or replace function public.generate_daily_report(
  p_store_id uuid,
  p_start_date date,
  p_end_date date
)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_store record;
  v_tz text;
  v_sold_units integer;
  v_sales_revenue numeric(12, 2);
  v_wasted_units integer;
  v_waste_cost numeric(12, 2);
  v_orders_delivered integer;
  v_orders_cancelled integer;
  v_product_breakdown jsonb;
  v_daily_series jsonb;
begin
  if not public.has_store_role(p_store_id, array['store_manager', 'warehouse_staff']) then
    raise exception 'Unauthorized: dispatch staff cannot access financial/waste reports.';
  end if;

  select * into v_store from public.stores where id = p_store_id;
  v_tz := v_store.timezone;

  select
    coalesce(sum(oi.quantity), 0),
    coalesce(sum(oi.line_total), 0),
    count(distinct o.id)
  into v_sold_units, v_sales_revenue, v_orders_delivered
  from public.orders o
  join public.order_items oi on oi.order_id = o.id
  where o.store_id = p_store_id
    and o.status = 'delivered'
    and (o.delivered_at at time zone v_tz)::date between p_start_date and p_end_date;

  select count(*)
  into v_orders_cancelled
  from public.orders o
  where o.store_id = p_store_id
    and o.status = 'cancelled'
    and (o.cancelled_at at time zone v_tz)::date between p_start_date and p_end_date;

  select
    coalesce(sum(wr.quantity), 0),
    coalesce(sum(wr.total_cost), 0)
  into v_wasted_units, v_waste_cost
  from public.waste_records wr
  where wr.store_id = p_store_id
    and (wr.created_at at time zone v_tz)::date between p_start_date and p_end_date;

  select coalesce(jsonb_agg(row_to_json(t)), '[]'::jsonb)
  into v_product_breakdown
  from (
    select
      p.id as product_id,
      p.sku,
      p.name as product_name,
      c.name as category_name,
      coalesce(s.sold_qty, 0) as sold_units,
      coalesce(s.revenue, 0) as sales_revenue,
      coalesce(w.wasted_qty, 0) as wasted_units,
      coalesce(w.waste_cost, 0) as waste_cost
    from public.products p
    join public.categories c on c.id = p.category_id
    left join (
      select oi.product_id, sum(oi.quantity)::integer as sold_qty, sum(oi.line_total) as revenue
      from public.order_items oi
      join public.orders o on o.id = oi.order_id
      where o.store_id = p_store_id
        and o.status = 'delivered'
        and (o.delivered_at at time zone v_tz)::date between p_start_date and p_end_date
      group by oi.product_id
    ) s on s.product_id = p.id
    left join (
      select wr.product_id, sum(wr.quantity)::integer as wasted_qty, sum(wr.total_cost) as waste_cost
      from public.waste_records wr
      where wr.store_id = p_store_id
        and (wr.created_at at time zone v_tz)::date between p_start_date and p_end_date
      group by wr.product_id
    ) w on w.product_id = p.id
    where p.store_id = p_store_id
      and (coalesce(s.sold_qty, 0) > 0 or coalesce(w.wasted_qty, 0) > 0)
    order by coalesce(s.sold_qty, 0) desc, coalesce(w.wasted_qty, 0) desc
  ) t;

  select coalesce(jsonb_agg(row_to_json(d) order by d.report_date), '[]'::jsonb)
  into v_daily_series
  from (
    select
      gs::date as report_date,
      coalesce(s.sold_qty, 0) as sold_units,
      coalesce(s.revenue, 0) as sales_revenue,
      coalesce(w.wasted_qty, 0) as wasted_units,
      coalesce(w.waste_cost, 0) as waste_cost
    from generate_series(p_start_date, p_end_date, interval '1 day') gs
    left join (
      select (o.delivered_at at time zone v_tz)::date as dt,
             sum(oi.quantity)::integer as sold_qty,
             sum(oi.line_total) as revenue
      from public.orders o
      join public.order_items oi on oi.order_id = o.id
      where o.store_id = p_store_id and o.status = 'delivered'
      group by dt
    ) s on s.dt = gs::date
    left join (
      select (wr.created_at at time zone v_tz)::date as dt,
             sum(wr.quantity)::integer as wasted_qty,
             sum(wr.total_cost) as waste_cost
      from public.waste_records wr
      where wr.store_id = p_store_id
      group by dt
    ) w on w.dt = gs::date
  ) d;

  return jsonb_build_object(
    'store_name', v_store.name,
    'timezone', v_tz,
    'start_date', p_start_date,
    'end_date', p_end_date,
    'summary', jsonb_build_object(
      'sold_units', v_sold_units,
      'sales_revenue', v_sales_revenue,
      'wasted_units', v_wasted_units,
      'waste_cost', v_waste_cost,
      'orders_delivered', v_orders_delivered,
      'orders_cancelled', v_orders_cancelled
    ),
    'product_breakdown', v_product_breakdown,
    'daily_series', v_daily_series
  );
end;
$$;
