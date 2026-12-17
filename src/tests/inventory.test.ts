import { describe, expect, it } from 'vitest'
import { formatCurrency, sanitizeCsvCell } from '@/lib/utils'
import { computeProductInventorySummary } from '@/services/inventoryService'
import type { InventoryBatch, Product } from '@/types/database'

const baseProduct: Product = {
  id: 'prod-1',
  store_id: 'store-1',
  category_id: 'cat-1',
  sku: 'DRY-MLK-001',
  barcode: null,
  name: 'Fresh Toned Milk (1L)',
  brand: 'Kaveri Fresh',
  description: '',
  image_url: null,
  unit: 'pack',
  selling_price: 58,
  default_cost_price: 46,
  storage_location: 'Chiller C1',
  reorder_threshold: 20,
  safety_stock: 12,
  target_stock: 70,
  tracks_expiry: true,
  active: true,
  created_at: '2026-01-01T00:00:00Z',
  updated_at: '2026-01-01T00:00:00Z',
}

function makeBatch(overrides: Partial<InventoryBatch>): InventoryBatch {
  return {
    id: 'b-1',
    store_id: 'store-1',
    product_id: 'prod-1',
    supplier_id: null,
    batch_code: 'MLK-B101',
    received_quantity: 20,
    quantity_on_hand: 20,
    quantity_reserved: 0,
    unit_cost: 46,
    received_at: '2026-01-01T00:00:00Z',
    expiry_date: '2099-01-10',
    status: 'active',
    created_at: '2026-01-01T00:00:00Z',
    ...overrides,
  }
}

describe('computeProductInventorySummary', () => {
  it('sums physical, reserved, and available across multiple active batches', () => {
    const batches = [
      makeBatch({ id: 'b1', batch_code: 'B1', quantity_on_hand: 20, quantity_reserved: 5, expiry_date: '2099-01-05' }),
      makeBatch({ id: 'b2', batch_code: 'B2', quantity_on_hand: 35, quantity_reserved: 0, expiry_date: '2099-01-15' }),
    ]
    const summary = computeProductInventorySummary(baseProduct, batches, 3)
    expect(summary.physicalStock).toBe(55)
    expect(summary.reservedStock).toBe(5)
    expect(summary.availableStock).toBe(50)
    expect(summary.nearestExpiry).toBe('2099-01-05')
    expect(summary.status).toBe('In Stock')
  })

  it('excludes expired and quarantined batches from available stock while keeping physical stock', () => {
    const batches = [
      makeBatch({ id: 'b1', batch_code: 'EXP', quantity_on_hand: 12, quantity_reserved: 0, expiry_date: '2020-01-01', status: 'expired' }),
      makeBatch({ id: 'b2', batch_code: 'QUAR', quantity_on_hand: 8, quantity_reserved: 0, expiry_date: '2099-01-15', status: 'quarantined' }),
      makeBatch({ id: 'b3', batch_code: 'OK', quantity_on_hand: 10, quantity_reserved: 2, expiry_date: '2099-01-20', status: 'active' }),
    ]
    const summary = computeProductInventorySummary(baseProduct, batches, 3)
    expect(summary.physicalStock).toBe(30)
    expect(summary.reservedStock).toBe(2)
    expect(summary.availableStock).toBe(8)
    expect(summary.expiredOrQuarantinedStock).toBe(20)
    expect(summary.status).toBe('Low Stock')
  })

  it('marks product as Expired when only expired stock remains on hand', () => {
    const batches = [
      makeBatch({ id: 'b1', quantity_on_hand: 10, quantity_reserved: 0, expiry_date: '2020-01-01', status: 'expired' }),
    ]
    const summary = computeProductInventorySummary(baseProduct, batches, 3)
    expect(summary.availableStock).toBe(0)
    expect(summary.physicalStock).toBe(10)
    expect(summary.status).toBe('Expired')
  })
})

describe('CSV formula injection protection & currency formatting', () => {
  it('neutralizes spreadsheet formula prefixes', () => {
    expect(sanitizeCsvCell('=CMD|calc')).toBe('"\'=CMD|calc"')
    expect(sanitizeCsvCell('+1+1')).toBe('"\'+1+1"')
    expect(sanitizeCsvCell('-2+3')).toBe('"\'-2+3"')
    expect(sanitizeCsvCell('@SUM(A1)')).toBe('"\'@SUM(A1)"')
    expect(sanitizeCsvCell('Fresh "Milk"')).toBe('"Fresh ""Milk"""')
  })

  it('formats INR currency cleanly', () => {
    const formatted = formatCurrency(1250.5, 'INR')
    expect(formatted).toContain('1,250.50')
  })
})
