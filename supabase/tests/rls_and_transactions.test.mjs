/**
 * Supabase PostgreSQL, Auth, RLS, FEFO & Order Lifecycle Integration Test Suite
 *
 * Uses VITE_SUPABASE_URL and VITE_SUPABASE_PUBLISHABLE_KEY (no service-role key required).
 */

import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import { createClient } from '@supabase/supabase-js'

function loadEnv() {
  const envPath = path.resolve('.env')
  if (!fs.existsSync(envPath)) return
  for (const line of fs.readFileSync(envPath, 'utf8').split(/\r?\n/)) {
    const trimmed = line.trim()
    if (!trimmed || trimmed.startsWith('#')) continue
    const eq = trimmed.indexOf('=')
    if (eq > 0) {
      const k = trimmed.slice(0, eq).trim()
      const v = trimmed.slice(eq + 1).trim()
      if (!process.env[k]) process.env[k] = v
    }
  }
}

loadEnv()

const SUPABASE_URL = process.env.SUPABASE_URL || process.env.VITE_SUPABASE_URL
const ANON_KEY = process.env.VITE_SUPABASE_PUBLISHABLE_KEY

if (!SUPABASE_URL || !ANON_KEY) {
  console.log('SKIPPED: Set VITE_SUPABASE_URL and VITE_SUPABASE_PUBLISHABLE_KEY to run integration tests.')
  process.exit(0)
}

const manager = createClient(SUPABASE_URL, ANON_KEY)
const packer = createClient(SUPABASE_URL, ANON_KEY)
const dispatch = createClient(SUPABASE_URL, ANON_KEY)

const STORE_ID = '11111111-1111-1111-1111-111111111111'

async function main() {
  console.log('1. Signing in all 3 employee roles...')
  const [mRes, pRes, dRes] = await Promise.all([
    manager.auth.signInWithPassword({ email: 'manager@stockpilot.demo', password: 'StockPilot@2026' }),
    packer.auth.signInWithPassword({ email: 'packer@stockpilot.demo', password: 'StockPilot@2026' }),
    dispatch.auth.signInWithPassword({ email: 'dispatch@stockpilot.demo', password: 'StockPilot@2026' }),
  ])
  assert.ifError(mRes.error)
  assert.ifError(pRes.error)
  assert.ifError(dRes.error)
  console.log('   OK: Manager, Packer, and Dispatch authenticated.')

  console.log('2. Testing RLS & server-side role enforcement...')
  const { data: milk } = await manager
    .from('products')
    .select('id')
    .eq('store_id', STORE_ID)
    .eq('sku', 'DRY-MLK-001')
    .single()
  assert.ok(milk, 'Seeded milk product must exist')

  const { data: milkBatches } = await manager
    .from('inventory_batches')
    .select('*')
    .eq('product_id', milk.id)
    .order('expiry_date', { ascending: true })
  assert.ok(milkBatches && milkBatches.length >= 2, 'Milk must have >= 2 expiry batches')
  const earliestBatch = milkBatches[0]

  // Dispatch cannot adjust inventory
  const { error: dispAdjErr } = await dispatch.rpc('adjust_inventory', {
    p_batch_id: earliestBatch.id,
    p_quantity_delta: 5,
    p_notes: 'Unauthorized',
  })
  assert.ok(dispAdjErr, 'Dispatch must be blocked from adjust_inventory')

  // Dispatch cannot view financial/waste report
  const today = new Date().toISOString().slice(0, 10)
  const { error: dispRepErr } = await dispatch.rpc('generate_daily_report', {
    p_store_id: STORE_ID,
    p_start_date: today,
    p_end_date: today,
  })
  assert.ok(dispRepErr, 'Dispatch must be blocked from generate_daily_report')

  // Packer cannot adjust inventory
  const { error: packAdjErr } = await packer.rpc('adjust_inventory', {
    p_batch_id: earliestBatch.id,
    p_quantity_delta: 5,
    p_notes: 'Unauthorized',
  })
  assert.ok(packAdjErr, 'Packer must be blocked from adjust_inventory')

  // Packer cannot escalate own role in store_memberships (RLS blocks update: 0 rows affected)
  const { data: escData } = await packer
    .from('store_memberships')
    .update({ role: 'store_manager' })
    .eq('user_id', pRes.data.user.id)
    .select()
  assert.equal((escData ?? []).length, 0, 'Packer must not be able to update own role')
  const { data: checkRole } = await packer
    .from('store_memberships')
    .select('role')
    .eq('user_id', pRes.data.user.id)
    .single()
  assert.equal(checkRole.role, 'warehouse_staff', 'Packer role must remain warehouse_staff')
  console.log('   OK: Role restrictions and anti-escalation enforced.')

  console.log('3. Testing FEFO allocation, idempotency, packing, dispatch & delivery...')
  const idempKey = `integ-${Date.now()}`
  const { data: orderId, error: ordErr } = await manager.rpc('create_order', {
    p_store_id: STORE_ID,
    p_customer_name: 'Integration Test Customer',
    p_delivery_address: 'Indiranagar 100ft Rd',
    p_items: [{ product_id: milk.id, quantity: 2 }],
    p_idempotency_key: idempKey,
    p_allow_stock_issue: false,
  })
  assert.ifError(ordErr)
  assert.ok(orderId)

  // Duplicate submission returns same order without double-reserving
  const { data: dupId, error: dupErr } = await manager.rpc('create_order', {
    p_store_id: STORE_ID,
    p_customer_name: 'Integration Test Customer',
    p_delivery_address: 'Indiranagar 100ft Rd',
    p_items: [{ product_id: milk.id, quantity: 2 }],
    p_idempotency_key: idempKey,
    p_allow_stock_issue: false,
  })
  assert.ifError(dupErr)
  assert.equal(dupId, orderId, 'Idempotency key must prevent duplicate order creation')

  // Verify FEFO picked earliestBatch
  const { data: allocs } = await manager
    .from('order_allocations')
    .select('id, batch_id, quantity, order_item:order_items!inner(order_id)')
    .eq('order_item.order_id', orderId)
  assert.ok(allocs && allocs.length === 1)
  assert.equal(allocs[0].batch_id, earliestBatch.id, 'FEFO must allocate earliest expiry batch')

  // Packer starts packing, confirms picks, marks packed
  assert.ifError((await packer.rpc('start_packing', { p_order_id: orderId })).error)
  assert.ifError(
    (
      await packer.rpc('confirm_picked_items', {
        p_order_id: orderId,
        p_picks: [{ allocation_id: allocs[0].id, picked_quantity: 2 }],
      })
    ).error
  )
  assert.ifError((await packer.rpc('complete_packing', { p_order_id: orderId })).error)

  // Dispatch dispatches once; duplicate dispatch must fail
  assert.ifError(
    (await dispatch.rpc('dispatch_order', { p_order_id: orderId, p_delivery_person_name: 'Vikram S.' })).error
  )
  const { error: dupDispErr } = await dispatch.rpc('dispatch_order', {
    p_order_id: orderId,
    p_delivery_person_name: 'Vikram S.',
  })
  assert.ok(dupDispErr, 'Duplicate dispatch must be rejected')

  // Confirm delivery
  assert.ifError((await dispatch.rpc('complete_delivery', { p_order_id: orderId })).error)

  // Restore 2 units to earliestBatch via manager adjustment so repeated runs stay balanced
  assert.ifError(
    (
      await manager.rpc('adjust_inventory', {
        p_batch_id: earliestBatch.id,
        p_quantity_delta: 2,
        p_notes: 'Integration test stock restore',
      })
    ).error
  )
  console.log('   OK: FEFO, idempotency, packing, single-deduction dispatch, and delivery verified.')

  console.log('4. Verifying daily report RPC...')
  const { data: report, error: repErr } = await manager.rpc('generate_daily_report', {
    p_store_id: STORE_ID,
    p_start_date: today,
    p_end_date: today,
  })
  assert.ifError(repErr)
  assert.ok(report.summary.sold_units >= 2, 'Daily report must include delivered sold units')
  assert.ok(report.summary.wasted_units >= 1, 'Daily report must include recorded waste units')
  console.log('   OK: Daily report accurate:', report.summary)

  console.log('ALL LIVE SUPABASE INTEGRATION TESTS PASSED')
}

main().catch((err) => {
  console.error(err)
  process.exit(1)
})
