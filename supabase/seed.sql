-- StockPilot Development Seed Data (Bengaluru Dark Store Demo)
-- All dates are relative to current_date so the demo stays fresh on any day.
-- Fictional names, addresses, and supplier details for demonstration only.

do $$
declare
  v_store_id uuid := '11111111-1111-1111-1111-111111111111';
  v_manager_id uuid := 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa';
  v_packer_id uuid := 'bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb';
  v_dispatch_id uuid := 'cccccccc-cccc-cccc-cccc-cccccccccccc';

  v_cat_fv uuid := gen_random_uuid();
  v_cat_dairy uuid := gen_random_uuid();
  v_cat_bakery uuid := gen_random_uuid();
  v_cat_bev uuid := gen_random_uuid();
  v_cat_snacks uuid := gen_random_uuid();
  v_cat_frozen uuid := gen_random_uuid();
  v_cat_personal uuid := gen_random_uuid();
  v_cat_household uuid := gen_random_uuid();
  v_cat_groceries uuid := gen_random_uuid();

  v_sup_dairy uuid := gen_random_uuid();
  v_sup_farm uuid := gen_random_uuid();
  v_sup_fmcg uuid := gen_random_uuid();
  v_sup_bakery uuid := gen_random_uuid();

  v_prod_milk uuid := gen_random_uuid();
  v_prod_bread uuid := gen_random_uuid();
  v_prod_eggs uuid := gen_random_uuid();
  v_prod_tomato uuid := gen_random_uuid();
  v_prod_banana uuid := gen_random_uuid();
  v_prod_apple uuid := gen_random_uuid();
  v_prod_curd uuid := gen_random_uuid();
  v_prod_paneer uuid := gen_random_uuid();
  v_prod_rice uuid := gen_random_uuid();
  v_prod_biscuits uuid := gen_random_uuid();
  v_prod_juice uuid := gen_random_uuid();
  v_prod_chips uuid := gen_random_uuid();
  v_prod_yogurt uuid := gen_random_uuid();
  v_prod_avocado uuid := gen_random_uuid();
  v_prod_spinach uuid := gen_random_uuid();
  v_prod_butter uuid := gen_random_uuid();
  v_prod_croissant uuid := gen_random_uuid();
  v_prod_coffee uuid := gen_random_uuid();
  v_prod_tea uuid := gen_random_uuid();
  v_prod_peas uuid := gen_random_uuid();
  v_prod_icecream uuid := gen_random_uuid();
  v_prod_soap uuid := gen_random_uuid();
  v_prod_shampoo uuid := gen_random_uuid();
  v_prod_detergent uuid := gen_random_uuid();
  v_prod_dishwash uuid := gen_random_uuid();
  v_prod_atta uuid := gen_random_uuid();
  v_prod_oil uuid := gen_random_uuid();
  v_prod_dal uuid := gen_random_uuid();
  v_prod_nuts uuid := gen_random_uuid();
  v_prod_cola uuid := gen_random_uuid();

  v_b_milk_a uuid := gen_random_uuid();
  v_b_milk_b uuid := gen_random_uuid();
  v_b_yogurt_exp uuid := gen_random_uuid();
  v_b_yogurt_ok uuid := gen_random_uuid();
  v_b_tomato_near uuid := gen_random_uuid();
  v_b_bread_low uuid := gen_random_uuid();
  v_b_eggs_low uuid := gen_random_uuid();

  v_ord_1 uuid := gen_random_uuid();
  v_ord_2 uuid := gen_random_uuid();
  v_ord_3 uuid := gen_random_uuid();
  v_ord_4 uuid := gen_random_uuid();
  v_oi_id uuid;
  v_po_1 uuid := gen_random_uuid();
  v_prod_rec record;
begin
  -- Guard: make seed idempotent and safe against accidental duplicate execution
  if exists (select 1 from public.stores where id = v_store_id) then
    raise notice 'Demo store % already seeded. Skipping duplicate seed.', v_store_id;
    return;
  end if;

  -- 1. Store
  insert into public.stores (id, name, location, timezone, currency)
  values (v_store_id, 'StockPilot Indiranagar Hub', '100 Feet Road, Indiranagar, Bengaluru 560038', 'Asia/Kolkata', 'INR')
  on conflict (id) do nothing;

  -- 2. Demo Auth Users (password: StockPilot@2026)
  -- Note: If seeding via Supabase Studio / psql, ensure pgcrypto is available.
  if not exists (select 1 from auth.users where id = v_manager_id) then
    insert into auth.users (
      id, instance_id, aud, role, email, encrypted_password, email_confirmed_at,
      confirmation_token, recovery_token, email_change_token_new, email_change,
      phone_change, phone_change_token, email_change_token_current, reauthentication_token,
      raw_app_meta_data, raw_user_meta_data, created_at, updated_at
    ) values
      (v_manager_id, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated',
       'manager@stockpilot.demo', crypt('StockPilot@2026', gen_salt('bf')), now(),
       '', '', '', '', '', '', '', '',
       '{"provider":"email","providers":["email"]}', '{"full_name":"Ananya Rao"}', now(), now()),
      (v_packer_id, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated',
       'packer@stockpilot.demo', crypt('StockPilot@2026', gen_salt('bf')), now(),
       '', '', '', '', '', '', '', '',
       '{"provider":"email","providers":["email"]}', '{"full_name":"Karthik Nair"}', now(), now()),
      (v_dispatch_id, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated',
       'dispatch@stockpilot.demo', crypt('StockPilot@2026', gen_salt('bf')), now(),
       '', '', '', '', '', '', '', '',
       '{"provider":"email","providers":["email"]}', '{"full_name":"Rohan Verma"}', now(), now())
    on conflict (id) do nothing;

    insert into auth.identities (id, user_id, provider_id, identity_data, provider, last_sign_in_at, created_at, updated_at)
    select gen_random_uuid(), u.id, u.id::text, jsonb_build_object('sub', u.id::text, 'email', u.email), 'email', now(), now(), now()
    from auth.users u
    where u.id in (v_manager_id, v_packer_id, v_dispatch_id)
      and not exists (select 1 from auth.identities i where i.user_id = u.id and i.provider = 'email');
  end if;

  insert into public.profiles (id, full_name, email) values
    (v_manager_id, 'Ananya Rao', 'manager@stockpilot.demo'),
    (v_packer_id, 'Karthik Nair', 'packer@stockpilot.demo'),
    (v_dispatch_id, 'Rohan Verma', 'dispatch@stockpilot.demo')
  on conflict (id) do nothing;

  insert into public.store_memberships (store_id, user_id, role, active) values
    (v_store_id, v_manager_id, 'store_manager', true),
    (v_store_id, v_packer_id, 'warehouse_staff', true),
    (v_store_id, v_dispatch_id, 'dispatch_staff', true)
  on conflict (store_id, user_id) do nothing;

  -- 3. Categories
  insert into public.categories (id, store_id, name) values
    (v_cat_fv, v_store_id, 'Fruits and vegetables'),
    (v_cat_dairy, v_store_id, 'Dairy'),
    (v_cat_bakery, v_store_id, 'Bakery'),
    (v_cat_bev, v_store_id, 'Beverages'),
    (v_cat_snacks, v_store_id, 'Snacks'),
    (v_cat_frozen, v_store_id, 'Frozen foods'),
    (v_cat_personal, v_store_id, 'Personal care'),
    (v_cat_household, v_store_id, 'Household essentials'),
    (v_cat_groceries, v_store_id, 'Groceries')
  on conflict (store_id, name) do nothing;

  -- 4. Suppliers
  insert into public.suppliers (id, store_id, name, contact_name, phone, email, address, lead_time_days) values
    (v_sup_dairy, v_store_id, 'Nandini & Kaveri Fresh Dairy', 'Suresh Gowda', '+91 98450 11223', 'orders@kaveridairy.demo', 'Whitefield Dairy Park, Bengaluru', 1),
    (v_sup_farm, v_store_id, 'Sahyadri Farm Produce', 'Meera Hegde', '+91 98450 33445', 'supply@sahyadrifarms.demo', 'Devanahalli Agro Hub, Bengaluru', 1),
    (v_sup_bakery, v_store_id, 'Artisan Hearth Bakehouse', 'Vikram Menon', '+91 98450 55667', 'b2b@artisanhearth.demo', 'Koramangala 4th Block, Bengaluru', 1),
    (v_sup_fmcg, v_store_id, 'Deccan FMCG Distributors', 'Priya Iyer', '+91 98450 77889', 'dispatch@deccanfmcg.demo', 'Peenya Industrial Area, Bengaluru', 2);

  -- 5. Products (30 realistic dark-store SKUs)
  insert into public.products (
    id, store_id, category_id, sku, barcode, name, brand, description, image_url, unit,
    selling_price, default_cost_price, storage_location, reorder_threshold, safety_stock, target_stock, tracks_expiry
  ) values
    (v_prod_milk, v_store_id, v_cat_dairy, 'DRY-MLK-001', '890123400101', 'Fresh Toned Milk (1L)', 'Kaveri Fresh', 'Pasteurized toned milk, chilled storage', '/products/dairy.svg', 'pack', 58.00, 46.00, 'Chiller C1', 20, 12, 70, true),
    (v_prod_curd, v_store_id, v_cat_dairy, 'DRY-CRD-002', '890123400102', 'Farm Fresh Curd (400g)', 'Kaveri Fresh', 'Thick probiotic set curd', '/products/dairy.svg', 'cup', 42.00, 31.00, 'Chiller C1', 15, 10, 50, true),
    (v_prod_paneer, v_store_id, v_cat_dairy, 'DRY-PNR-003', '890123400103', 'Malai Paneer (200g)', 'Kaveri Fresh', 'Soft cottage cheese block', '/products/dairy.svg', 'pack', 95.00, 74.00, 'Chiller C2', 12, 8, 40, true),
    (v_prod_yogurt, v_store_id, v_cat_dairy, 'DRY-YGT-004', '890123400104', 'Greek Yogurt Plain (150g)', 'MilkyMist Demo', 'High-protein strained yogurt', '/products/dairy.svg', 'cup', 65.00, 48.00, 'Chiller C2', 10, 6, 35, true),
    (v_prod_butter, v_store_id, v_cat_dairy, 'DRY-BTR-005', '890123400105', 'Salted Table Butter (100g)', 'Kaveri Fresh', 'Creamy pasteurized butter', '/products/dairy.svg', 'pack', 56.00, 44.00, 'Chiller C2', 15, 8, 45, true),
    (v_prod_eggs, v_store_id, v_cat_dairy, 'DRY-EGG-006', '890123400106', 'Free-Range Brown Eggs (6 pcs)', 'Sahyadri Farms', 'Farm fresh protein-rich eggs', '/products/eggs.svg', 'tray', 78.00, 58.00, 'Chiller C3', 15, 10, 50, true),

    (v_prod_bread, v_store_id, v_cat_bakery, 'BKR-BRD-001', '890123400201', 'Whole Wheat Bread (400g)', 'Artisan Hearth', '100% whole grain sandwich loaf', '/products/bakery.svg', 'loaf', 52.00, 38.00, 'Rack B1', 15, 8, 40, true),
    (v_prod_croissant, v_store_id, v_cat_bakery, 'BKR-CRS-002', '890123400202', 'Butter Croissant (2 pcs)', 'Artisan Hearth', 'Flaky French-style butter croissants', '/products/bakery.svg', 'pack', 110.00, 75.00, 'Rack B1', 8, 5, 25, true),

    (v_prod_tomato, v_store_id, v_cat_fv, 'FRV-TOM-001', '890123400301', 'Desi Tomatoes (500g)', 'Sahyadri Farms', 'Vine-ripened red tomatoes', '/products/produce.svg', 'pack', 34.00, 22.00, 'Produce P1', 20, 12, 60, true),
    (v_prod_banana, v_store_id, v_cat_fv, 'FRV-BAN-002', '890123400302', 'Yelakki Bananas (500g)', 'Sahyadri Farms', 'Sweet Bengaluru Yelakki bananas', '/products/produce.svg', 'bunch', 48.00, 32.00, 'Produce P1', 18, 10, 55, true),
    (v_prod_apple, v_store_id, v_cat_fv, 'FRV-APL-003', '890123400303', 'Royal Gala Apples (4 pcs)', 'Sahyadri Farms', 'Crisp imported Royal Gala apples', '/products/produce.svg', 'pack', 165.00, 128.00, 'Produce P2', 12, 8, 40, true),
    (v_prod_spinach, v_store_id, v_cat_fv, 'FRV-SPN-004', '890123400304', 'Organic Baby Spinach (200g)', 'Sahyadri Farms', 'Washed & ready-to-cook spinach', '/products/produce.svg', 'pack', 45.00, 28.00, 'Chiller P1', 10, 6, 30, true),
    (v_prod_avocado, v_store_id, v_cat_fv, 'FRV-AVO-005', '890123400305', 'Hass Avocado (1 pc)', 'Sahyadri Farms', 'Ripe ready-to-eat avocado', '/products/produce.svg', 'pcs', 149.00, 110.00, 'Produce P2', 10, 5, 25, true),

    (v_prod_juice, v_store_id, v_cat_bev, 'BEV-JCE-001', '890123400401', 'Cold-Pressed Valencia Orange Juice (250ml)', 'PurePress Demo', 'No added sugar cold-pressed juice', '/products/beverage.svg', 'bottle', 85.00, 60.00, 'Chiller B1', 15, 8, 45, true),
    (v_prod_coffee, v_store_id, v_cat_bev, 'BEV-COF-002', '890123400402', 'Filter Coffee Decoction (200ml)', 'Coorg Roast', 'Authentic South Indian filter coffee', '/products/beverage.svg', 'bottle', 120.00, 88.00, 'Aisle D2', 10, 6, 35, true),
    (v_prod_tea, v_store_id, v_cat_bev, 'BEV-TEA-003', '890123400403', 'Assam Gold Leaf Tea (250g)', 'Coorg Roast', 'Strong aromatic CTC tea', '/products/beverage.svg', 'box', 145.00, 110.00, 'Aisle D2', 12, 8, 40, false),
    (v_prod_cola, v_store_id, v_cat_bev, 'BEV-COL-004', '890123400404', 'Sparkling Lime Soda (330ml)', 'FizzCraft', 'Zero-sugar sparkling lime', '/products/beverage.svg', 'can', 40.00, 26.00, 'Aisle D1', 20, 12, 60, true),

    (v_prod_biscuits, v_store_id, v_cat_snacks, 'SNK-BSC-001', '890123400501', 'Oats & Almond Digestive Biscuits (200g)', 'BakeWell', 'High-fiber crunchy biscuits', '/products/snacks.svg', 'pack', 60.00, 42.00, 'Aisle S1', 15, 10, 50, true),
    (v_prod_chips, v_store_id, v_cat_snacks, 'SNK-CHP-002', '890123400502', 'Kettle Cooked Sea Salt Chips (90g)', 'CrunchCo', 'Thick-cut potato crisps', '/products/snacks.svg', 'pack', 50.00, 34.00, 'Aisle S1', 18, 10, 55, true),
    (v_prod_nuts, v_store_id, v_cat_snacks, 'SNK-NUT-003', '890123400503', 'Roasted California Almonds (200g)', 'NutriHarvest', 'Lightly salted roasted almonds', '/products/snacks.svg', 'pack', 240.00, 185.00, 'Aisle S2', 10, 6, 30, true),

    (v_prod_peas, v_store_id, v_cat_frozen, 'FRZ-PEA-001', '890123400601', 'Frozen Green Peas (500g)', 'FrostFresh', 'Individually quick frozen sweet peas', '/products/frozen.svg', 'pack', 95.00, 68.00, 'Freezer F1', 12, 8, 40, true),
    (v_prod_icecream, v_store_id, v_cat_frozen, 'FRZ-ICE-002', '890123400602', 'Belgian Dark Chocolate Tub (500ml)', 'CreameryCo', 'Rich dark chocolate ice cream', '/products/frozen.svg', 'tub', 260.00, 185.00, 'Freezer F2', 8, 5, 25, true),

    (v_prod_soap, v_store_id, v_cat_personal, 'PER-SOP-001', '890123400701', 'Sandalwood & Turmeric Soap (3x100g)', 'VedaCare', 'Gentle herbal bathing bars', '/products/personal.svg', 'pack', 135.00, 95.00, 'Aisle P1', 10, 6, 35, false),
    (v_prod_shampoo, v_store_id, v_cat_personal, 'PER-SHM-002', '890123400702', 'Mild Daily Care Shampoo (340ml)', 'VedaCare', 'Sulfate-free daily shampoo', '/products/personal.svg', 'bottle', 245.00, 175.00, 'Aisle P1', 8, 5, 25, false),

    (v_prod_detergent, v_store_id, v_cat_household, 'HHD-DET-001', '890123400801', 'Liquid Laundry Detergent (1L)', 'CleanHome', 'Front-load enzymatic detergent', '/products/household.svg', 'bottle', 220.00, 160.00, 'Aisle H1', 10, 6, 35, false),
    (v_prod_dishwash, v_store_id, v_cat_household, 'HHD-DSH-002', '890123400802', 'Lemon Dishwash Gel (500ml)', 'CleanHome', 'Concentrated grease-cutting gel', '/products/household.svg', 'bottle', 115.00, 82.00, 'Aisle H1', 12, 8, 40, false),

    (v_prod_rice, v_store_id, v_cat_groceries, 'GRC-RIC-001', '890123400901', 'Sona Masoori Steam Rice (5kg)', 'Deccan Grains', 'Aged aromatic South Indian rice', '/products/groceries.svg', 'bag', 385.00, 310.00, 'Aisle G1', 10, 6, 35, false),
    (v_prod_atta, v_store_id, v_cat_groceries, 'GRC-ATA-002', '890123400902', 'Chakki Fresh Whole Wheat Atta (5kg)', 'Deccan Grains', 'Stone-ground MP Sharbati wheat', '/products/groceries.svg', 'bag', 275.00, 220.00, 'Aisle G1', 12, 8, 40, true),
    (v_prod_oil, v_store_id, v_cat_groceries, 'GRC-OIL-003', '890123400903', 'Cold-Pressed Groundnut Oil (1L)', 'Deccan Grains', 'Unrefined wood-pressed cooking oil', '/products/groceries.svg', 'bottle', 290.00, 235.00, 'Aisle G2', 10, 6, 35, true),
    (v_prod_dal, v_store_id, v_cat_groceries, 'GRC-DAL-004', '890123400904', 'Unpolished Toor Dal (1kg)', 'Deccan Grains', 'Farm-sourced protein-rich toor dal', '/products/groceries.svg', 'pack', 175.00, 140.00, 'Aisle G2', 12, 8, 40, false);

  -- Product-Supplier mappings
  insert into public.product_suppliers (product_id, supplier_id, lead_time_days) values
    (v_prod_milk, v_sup_dairy, 1),
    (v_prod_curd, v_sup_dairy, 1),
    (v_prod_paneer, v_sup_dairy, 1),
    (v_prod_yogurt, v_sup_dairy, 1),
    (v_prod_butter, v_sup_dairy, 1),
    (v_prod_eggs, v_sup_farm, 1),
    (v_prod_bread, v_sup_bakery, 1),
    (v_prod_croissant, v_sup_bakery, 1),
    (v_prod_tomato, v_sup_farm, 1),
    (v_prod_banana, v_sup_farm, 1),
    (v_prod_apple, v_sup_farm, 2),
    (v_prod_spinach, v_sup_farm, 1),
    (v_prod_avocado, v_sup_farm, 2),
    (v_prod_rice, v_sup_fmcg, 2),
    (v_prod_biscuits, v_sup_fmcg, 2),
    (v_prod_juice, v_sup_fmcg, 2),
    (v_prod_chips, v_sup_fmcg, 2);

  -- 6. Inventory Batches (relative expiry dates!)
  -- Fresh Milk: Batch A (20 units, +2 days) and Batch B (35 units, +6 days) => 55 units total
  insert into public.inventory_batches (id, store_id, product_id, supplier_id, batch_code, received_quantity, quantity_on_hand, quantity_reserved, unit_cost, received_at, expiry_date, status) values
    (v_b_milk_a, v_store_id, v_prod_milk, v_sup_dairy, 'MLK-B101', 20, 20, 0, 46.00, now() - interval '3 days', current_date + 2, 'active'),
    (v_b_milk_b, v_store_id, v_prod_milk, v_sup_dairy, 'MLK-B102', 35, 35, 0, 46.00, now() - interval '1 day', current_date + 6, 'active'),

    -- Greek Yogurt: 1 expired batch (12 units) + 1 fresh batch (18 units)
    (v_b_yogurt_exp, v_store_id, v_prod_yogurt, v_sup_dairy, 'YGT-EXP01', 12, 12, 0, 48.00, now() - interval '10 days', current_date - 2, 'expired'),
    (v_b_yogurt_ok, v_store_id, v_prod_yogurt, v_sup_dairy, 'YGT-B202', 18, 18, 0, 48.00, now() - interval '1 day', current_date + 9, 'active'),

    -- Low stock items
    (v_b_bread_low, v_store_id, v_prod_bread, v_sup_bakery, 'BRD-B301', 25, 6, 0, 38.00, now() - interval '1 day', current_date + 3, 'active'),
    (v_b_eggs_low, v_store_id, v_prod_eggs, v_sup_farm, 'EGG-B401', 30, 8, 0, 58.00, now() - interval '2 days', current_date + 8, 'active'),

    -- Near-expiry tomatoes (expiring tomorrow!) + fresh batch
    (v_b_tomato_near, v_store_id, v_prod_tomato, v_sup_farm, 'TOM-B501', 15, 14, 0, 22.00, now() - interval '3 days', current_date + 1, 'active'),
    (gen_random_uuid(), v_store_id, v_prod_tomato, v_sup_farm, 'TOM-B502', 30, 30, 0, 22.00, now(), current_date + 5, 'active'),

    -- Avocado: 0 stock (Out of Stock)
    -- Remaining products: healthy stock
    (gen_random_uuid(), v_store_id, v_prod_curd, v_sup_dairy, 'CRD-B101', 40, 34, 0, 31.00, now() - interval '1 day', current_date + 5, 'active'),
    (gen_random_uuid(), v_store_id, v_prod_paneer, v_sup_dairy, 'PNR-B101', 30, 24, 0, 74.00, now() - interval '1 day', current_date + 7, 'active'),
    (gen_random_uuid(), v_store_id, v_prod_butter, v_sup_dairy, 'BTR-B101', 40, 38, 0, 44.00, now() - interval '5 days', current_date + 45, 'active'),
    (gen_random_uuid(), v_store_id, v_prod_croissant, v_sup_bakery, 'CRS-B101', 20, 16, 0, 75.00, now(), current_date + 2, 'active'),
    (gen_random_uuid(), v_store_id, v_prod_banana, v_sup_farm, 'BAN-B101', 45, 38, 0, 32.00, now() - interval '1 day', current_date + 4, 'active'),
    (gen_random_uuid(), v_store_id, v_prod_apple, v_sup_farm, 'APL-B101', 35, 29, 0, 128.00, now() - interval '2 days', current_date + 14, 'active'),
    (gen_random_uuid(), v_store_id, v_prod_spinach, v_sup_farm, 'SPN-B101', 25, 18, 0, 28.00, now() - interval '1 day', current_date + 2, 'active'),
    (gen_random_uuid(), v_store_id, v_prod_juice, v_sup_fmcg, 'JCE-B101', 40, 32, 0, 60.00, now() - interval '2 days', current_date + 12, 'active'),
    (gen_random_uuid(), v_store_id, v_prod_coffee, v_sup_fmcg, 'COF-B101', 30, 26, 0, 88.00, now() - interval '5 days', current_date + 60, 'active'),
    (gen_random_uuid(), v_store_id, v_prod_tea, v_sup_fmcg, 'TEA-B101', 35, 32, 0, 110.00, now() - interval '10 days', null, 'active'),
    (gen_random_uuid(), v_store_id, v_prod_cola, v_sup_fmcg, 'COL-B101', 50, 44, 0, 26.00, now() - interval '7 days', current_date + 90, 'active'),
    (gen_random_uuid(), v_store_id, v_prod_biscuits, v_sup_fmcg, 'BSC-B101', 45, 40, 0, 42.00, now() - interval '6 days', current_date + 75, 'active'),
    (gen_random_uuid(), v_store_id, v_prod_chips, v_sup_fmcg, 'CHP-B101', 50, 42, 0, 34.00, now() - interval '4 days', current_date + 50, 'active'),
    (gen_random_uuid(), v_store_id, v_prod_nuts, v_sup_fmcg, 'NUT-B101', 25, 22, 0, 185.00, now() - interval '8 days', current_date + 120, 'active'),
    (gen_random_uuid(), v_store_id, v_prod_peas, v_sup_fmcg, 'PEA-B101', 35, 30, 0, 68.00, now() - interval '12 days', current_date + 180, 'active'),
    (gen_random_uuid(), v_store_id, v_prod_icecream, v_sup_fmcg, 'ICE-B101', 20, 18, 0, 185.00, now() - interval '5 days', current_date + 150, 'active'),
    (gen_random_uuid(), v_store_id, v_prod_soap, v_sup_fmcg, 'SOP-B101', 30, 28, 0, 95.00, now() - interval '15 days', null, 'active'),
    (gen_random_uuid(), v_store_id, v_prod_shampoo, v_sup_fmcg, 'SHM-B101', 22, 19, 0, 175.00, now() - interval '10 days', null, 'active'),
    (gen_random_uuid(), v_store_id, v_prod_detergent, v_sup_fmcg, 'DET-B101', 30, 25, 0, 160.00, now() - interval '9 days', null, 'active'),
    (gen_random_uuid(), v_store_id, v_prod_dishwash, v_sup_fmcg, 'DSH-B101', 35, 31, 0, 82.00, now() - interval '6 days', null, 'active'),
    (gen_random_uuid(), v_store_id, v_prod_rice, v_sup_fmcg, 'RIC-B101', 30, 26, 0, 310.00, now() - interval '14 days', null, 'active'),
    (gen_random_uuid(), v_store_id, v_prod_atta, v_sup_fmcg, 'ATA-B101', 35, 29, 0, 220.00, now() - interval '5 days', current_date + 60, 'active'),
    (gen_random_uuid(), v_store_id, v_prod_oil, v_sup_fmcg, 'OIL-B101', 30, 27, 0, 235.00, now() - interval '8 days', current_date + 90, 'active'),
    (gen_random_uuid(), v_store_id, v_prod_dal, v_sup_fmcg, 'DAL-B101', 35, 31, 0, 140.00, now() - interval '12 days', null, 'active');

  -- 7. Historical Delivered Orders (today & past 3 days for realistic reports)
  insert into public.orders (id, store_id, order_number, customer_name, delivery_address, status, total_amount, assigned_packer_id, assigned_dispatcher_id, delivery_person_name, created_at, packed_at, dispatched_at, delivered_at) values
    (v_ord_1, v_store_id, 'ORD-SEED-1001', 'Aarav Sharma', '12th Main, HAL 2nd Stage, Indiranagar', 'delivered', 322.00, v_packer_id, v_dispatch_id, 'Vikram S.', now() - interval '4 hours', now() - interval '3 hours 40 minutes', now() - interval '3 hours 20 minutes', now() - interval '2 hours 50 minutes'),
    (v_ord_2, v_store_id, 'ORD-SEED-1002', 'Divya Krishnan', '80 Feet Road, CMH Layout, Indiranagar', 'delivered', 495.00, v_packer_id, v_dispatch_id, 'Manoj K.', now() - interval '1 day', now() - interval '23 hours', now() - interval '22 hours', now() - interval '21 hours'),
    (v_ord_3, v_store_id, 'ORD-SEED-1003', 'Siddharth Rao', 'Defence Colony, 6th Cross, Indiranagar', 'delivered', 284.00, v_packer_id, v_dispatch_id, 'Vikram S.', now() - interval '2 days', now() - interval '47 hours', now() - interval '46 hours', now() - interval '45 hours'),
    (v_ord_4, v_store_id, 'ORD-SEED-1004', 'Neha Kulkarni', '100 Feet Road, Near Metro Station, Indiranagar', 'packed', 215.00, v_packer_id, null, null, now() - interval '35 minutes', now() - interval '15 minutes', null, null);

  insert into public.order_items (order_id, product_id, quantity, unit_price, line_total) values
    (v_ord_1, v_prod_milk, 2, 58.00, 116.00),
    (v_ord_1, v_prod_bread, 2, 52.00, 104.00),
    (v_ord_1, v_prod_curd, 1, 42.00, 42.00),
    (v_ord_1, v_prod_biscuits, 1, 60.00, 60.00),
    (v_ord_2, v_prod_rice, 1, 385.00, 385.00),
    (v_ord_2, v_prod_croissant, 1, 110.00, 110.00),
    (v_ord_3, v_prod_paneer, 2, 95.00, 190.00),
    (v_ord_3, v_prod_banana, 2, 47.00, 94.00);

  insert into public.order_items (id, order_id, product_id, quantity, unit_price, line_total)
  values (gen_random_uuid(), v_ord_4, v_prod_chips, 2, 50.00, 100.00)
  returning id into v_oi_id;

  insert into public.order_items (order_id, product_id, quantity, unit_price, line_total)
  values (v_ord_4, v_prod_dishwash, 1, 115.00, 115.00);

  -- 8. Historical Waste Record (for today's waste report)
  insert into public.waste_records (store_id, product_id, batch_id, quantity, reason, notes, unit_cost, recorded_by, created_at)
  values
    (v_store_id, v_prod_tomato, v_b_tomato_near, 1, 'damaged', 'Crushed during crate unloading', 22.00, v_manager_id, now() - interval '2 hours');

  -- 9. Pending Purchase Order (for Goods Receiving demo)
  insert into public.purchase_orders (id, store_id, po_number, supplier_id, status, expected_delivery_date, notes, created_by)
  values (v_po_1, v_store_id, 'PO-SEED-2001', v_sup_bakery, 'ordered', current_date, 'Morning bakery & eggs replenishment', v_manager_id);

  insert into public.purchase_order_items (purchase_order_id, product_id, requested_quantity, received_quantity, unit_cost)
  values
    (v_po_1, v_prod_bread, 30, 0, 38.00),
    (v_po_1, v_prod_croissant, 15, 0, 75.00);

  -- 10. Sync Alerts for all products
  for v_prod_rec in select id from public.products where store_id = v_store_id loop
    perform public.resolve_inventory_alerts(v_store_id, v_prod_rec.id);
  end loop;

  -- 11. Initial Activity Logs
  perform public.log_activity(v_store_id, v_manager_id, 'product_created', 'store', v_store_id, '{"note":"Seeded Indiranagar Dark Store catalog (30 SKUs)"}'::jsonb);
end $$;
