import React, { useMemo, useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Archive, Download, Edit2, Plus, RotateCcw, Search, ShoppingBag, Upload } from 'lucide-react'
import { toast } from 'sonner'
import { z } from 'zod'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardContent } from '@/components/ui/card'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { EmptyState } from '@/components/ui/empty-state'
import { Input, Textarea } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { NativeSelect } from '@/components/ui/select'
import { Skeleton } from '@/components/ui/skeleton'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table'
import { useAuth } from '@/contexts/AuthContext'
import { downloadCsv, formatCurrency } from '@/lib/utils'
import {
  createProduct,
  fetchCategories,
  fetchInventorySummaries,
  updateProduct,
} from '@/services/inventoryService'
import type { Product } from '@/types/database'

const productSchema = z.object({
  name: z.string().min(2, 'Product name is required'),
  sku: z.string().min(2, 'SKU is required'),
  barcode: z.string().optional(),
  category_id: z.string().uuid('Select a valid category'),
  brand: z.string().default(''),
  description: z.string().default(''),
  image_url: z.string().default('/products/groceries.svg'),
  unit: z.string().min(1, 'Unit is required'),
  selling_price: z.coerce.number().min(0),
  default_cost_price: z.coerce.number().min(0),
  storage_location: z.string().min(1, 'Storage location is required'),
  reorder_threshold: z.coerce.number().int().min(0),
  safety_stock: z.coerce.number().int().min(0),
  target_stock: z.coerce.number().int().min(0),
  tracks_expiry: z.boolean(),
})

export function ProductsPage() {
  const { activeStore, canManageCatalog } = useAuth()
  const queryClient = useQueryClient()
  const [search, setSearch] = useState('')
  const [categoryFilter, setCategoryFilter] = useState('all')
  const [showArchived, setShowArchived] = useState(false)
  const [dialogOpen, setDialogOpen] = useState(false)
  const [editing, setEditing] = useState<Product | null>(null)

  const [form, setForm] = useState({
    name: '',
    sku: '',
    barcode: '',
    category_id: '',
    brand: '',
    description: '',
    image_url: '/products/groceries.svg',
    unit: 'pcs',
    selling_price: '0',
    default_cost_price: '0',
    storage_location: 'Aisle A1',
    reorder_threshold: '15',
    safety_stock: '10',
    target_stock: '50',
    tracks_expiry: true,
  })

  const { data: summaries = [], isLoading } = useQuery({
    queryKey: ['inventory', activeStore?.id],
    enabled: Boolean(activeStore?.id),
    queryFn: () => fetchInventorySummaries(activeStore!.id, activeStore?.expiry_warning_days_near ?? 3),
  })

  const { data: categories = [] } = useQuery({
    queryKey: ['categories', activeStore?.id],
    enabled: Boolean(activeStore?.id),
    queryFn: () => fetchCategories(activeStore!.id),
  })

  const products = useMemo(() => summaries.map((s) => s.product), [summaries])

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase()
    return products.filter((p) => {
      if (!showArchived && !p.active) return false
      if (categoryFilter !== 'all' && p.category_id !== categoryFilter) return false
      if (q) {
        return (
          p.name.toLowerCase().includes(q) ||
          p.sku.toLowerCase().includes(q) ||
          (p.brand ?? '').toLowerCase().includes(q)
        )
      }
      return true
    })
  }, [products, search, categoryFilter, showArchived])

  const saveMutation = useMutation({
    mutationFn: async () => {
      if (!activeStore) throw new Error('No active store')
      const parsed = productSchema.parse({
        ...form,
        category_id: form.category_id || categories[0]?.id,
      })
      if (editing) {
        return updateProduct(editing.id, {
          ...parsed,
          barcode: parsed.barcode || null,
        })
      }
      return createProduct({
        ...parsed,
        store_id: activeStore.id,
        barcode: parsed.barcode || null,
        active: true,
      })
    },
    onSuccess: () => {
      toast.success(editing ? 'Product updated' : 'Product created')
      queryClient.invalidateQueries({ queryKey: ['inventory', activeStore?.id] })
      setDialogOpen(false)
      setEditing(null)
    },
    onError: (err) => {
      toast.error(err instanceof Error ? err.message : 'Failed to save product')
    },
  })

  const toggleActiveMutation = useMutation({
    mutationFn: ({ id, active }: { id: string; active: boolean }) => updateProduct(id, { active }),
    onSuccess: (_, vars) => {
      toast.success(vars.active ? 'Product restored' : 'Product archived')
      queryClient.invalidateQueries({ queryKey: ['inventory', activeStore?.id] })
    },
    onError: (err) => toast.error(err instanceof Error ? err.message : 'Action failed'),
  })

  const openCreate = () => {
    setEditing(null)
    setForm({
      name: '',
      sku: '',
      barcode: '',
      category_id: categories[0]?.id ?? '',
      brand: '',
      description: '',
      image_url: '/products/groceries.svg',
      unit: 'pack',
      selling_price: '50',
      default_cost_price: '35',
      storage_location: 'Aisle A1',
      reorder_threshold: String(activeStore?.default_reorder_threshold ?? 15),
      safety_stock: String(activeStore?.default_safety_stock ?? 10),
      target_stock: String(activeStore?.default_target_stock ?? 50),
      tracks_expiry: true,
    })
    setDialogOpen(true)
  }

  const openEdit = (p: Product) => {
    setEditing(p)
    setForm({
      name: p.name,
      sku: p.sku,
      barcode: p.barcode ?? '',
      category_id: p.category_id,
      brand: p.brand ?? '',
      description: p.description ?? '',
      image_url: p.image_url ?? '/products/groceries.svg',
      unit: p.unit,
      selling_price: String(p.selling_price),
      default_cost_price: String(p.default_cost_price),
      storage_location: p.storage_location,
      reorder_threshold: String(p.reorder_threshold),
      safety_stock: String(p.safety_stock),
      target_stock: String(p.target_stock),
      tracks_expiry: p.tracks_expiry,
    })
    setDialogOpen(true)
  }

  const handleExportCsv = () => {
    downloadCsv(
      `stockpilot-products-${new Date().toISOString().slice(0, 10)}.csv`,
      ['SKU', 'Name', 'Brand', 'Category', 'Unit', 'Cost Price', 'Selling Price', 'Threshold', 'Target', 'Location', 'Tracks Expiry', 'Status'],
      filtered.map((p) => [
        p.sku,
        p.name,
        p.brand,
        p.category?.name ?? '',
        p.unit,
        p.default_cost_price,
        p.selling_price,
        p.reorder_threshold,
        p.target_stock,
        p.storage_location,
        p.tracks_expiry ? 'Yes' : 'No',
        p.active ? 'Active' : 'Archived',
      ]),
      [`Store: ${activeStore?.name ?? ''}`, `Generated: ${new Date().toISOString()}`]
    )
    toast.success('Product catalog exported')
  }

  const handleCsvImport = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    e.target.value = ''
    if (!file || !activeStore) return
    try {
      const text = await file.text()
      const lines = text.split(/\r?\n/).filter((l) => l.trim().length > 0)
      if (lines.length < 2) throw new Error('CSV must include a header row and at least one product row.')
      let imported = 0
      for (let i = 1; i < lines.length; i++) {
        const cols = lines[i].split(',').map((c) => c.replace(/^"|"$/g, '').trim())
        if (cols.length < 5 || !cols[0] || !cols[1]) continue
        const cat = categories.find((c) => c.name.toLowerCase() === (cols[3] ?? '').toLowerCase()) ?? categories[0]
        if (!cat) continue
        await createProduct({
          store_id: activeStore.id,
          sku: cols[0],
          name: cols[1],
          brand: cols[2] || '',
          category_id: cat.id,
          unit: cols[4] || 'pcs',
          default_cost_price: Number(cols[5]) || 0,
          selling_price: Number(cols[6]) || 0,
          reorder_threshold: Number(cols[7]) || 15,
          safety_stock: 10,
          target_stock: Number(cols[8]) || 50,
          storage_location: cols[9] || 'Aisle A1',
          tracks_expiry: (cols[10] ?? 'yes').toLowerCase() !== 'no',
          barcode: null,
          description: '',
          image_url: '/products/groceries.svg',
          active: true,
        })
        imported += 1
      }
      queryClient.invalidateQueries({ queryKey: ['inventory', activeStore.id] })
      toast.success(`Imported ${imported} product(s) from CSV`)
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Failed to import CSV')
    }
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-xl font-semibold tracking-tight text-[#24332C]">Product Catalog</h1>
          <p className="text-xs text-[#69776F]">
            Manage SKUs, pricing, storage bins, and expiry tracking rules.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Button variant="outline" size="sm" onClick={handleExportCsv}>
            <Download className="h-3.5 w-3.5" /> Export CSV
          </Button>
          {canManageCatalog && (
            <>
              <label className="inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-[8px] border border-[#E2E8E4] bg-white px-3 text-xs font-medium text-[#24332C] hover:bg-[#F0F4F1]">
                <Upload className="h-3.5 w-3.5" />
                Import CSV
                <input type="file" accept=".csv" className="hidden" onChange={handleCsvImport} />
              </label>
              <Button size="sm" onClick={openCreate}>
                <Plus className="h-3.5 w-3.5" /> Add Product
              </Button>
            </>
          )}
        </div>
      </div>

      {/* Filters */}
      <Card>
        <CardContent className="p-4">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
            <div className="relative flex-1">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#69776F]" />
              <Input
                placeholder="Search by product name, SKU, or brand..."
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                className="pl-9"
              />
            </div>
            <NativeSelect
              aria-label="Filter by category"
              value={categoryFilter}
              onChange={(e) => setCategoryFilter(e.target.value)}
              className="sm:w-52"
            >
              <option value="all">All categories</option>
              {categories.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </NativeSelect>
            <label className="flex items-center gap-2 text-xs text-[#69776F] whitespace-nowrap cursor-pointer">
              <input
                type="checkbox"
                checked={showArchived}
                onChange={(e) => setShowArchived(e.target.checked)}
                className="rounded border-[#E2E8E4] accent-[#278765]"
              />
              Show archived
            </label>
          </div>
        </CardContent>
      </Card>

      {/* Product Table */}
      <Card>
        {isLoading ? (
          <div className="p-6 space-y-3">
            {Array.from({ length: 6 }).map((_, i) => (
              <Skeleton key={i} className="h-12 w-full" />
            ))}
          </div>
        ) : filtered.length === 0 ? (
          <EmptyState
            icon={<ShoppingBag className="h-5 w-5" />}
            title="No products match your filter"
            description="Adjust your search or category filter, or add a new SKU to the catalog."
          />
        ) : (
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Product</TableHead>
                <TableHead>SKU</TableHead>
                <TableHead>Category</TableHead>
                <TableHead>Location</TableHead>
                <TableHead className="text-right">Cost</TableHead>
                <TableHead className="text-right">Price</TableHead>
                <TableHead className="text-right">Threshold</TableHead>
                <TableHead>Expiry Tracked</TableHead>
                <TableHead>Status</TableHead>
                {canManageCatalog && <TableHead className="text-right">Actions</TableHead>}
              </TableRow>
            </TableHeader>
            <TableBody>
              {filtered.map((p) => (
                <TableRow key={p.id}>
                  <TableCell>
                    <div className="flex items-center gap-3">
                      <img
                        src={p.image_url || '/products/groceries.svg'}
                        alt={p.name}
                        className="h-9 w-9 rounded-[8px] border border-[#E2E8E4] object-cover shrink-0"
                      />
                      <div className="min-w-0">
                        <div className="font-medium text-[#24332C] truncate max-w-[220px]">
                          {p.name}
                        </div>
                        <div className="text-xs text-[#69776F]">
                          {p.brand || 'House Brand'} • {p.unit}
                        </div>
                      </div>
                    </div>
                  </TableCell>
                  <TableCell className="font-mono text-xs text-[#69776F]">{p.sku}</TableCell>
                  <TableCell className="text-xs">{p.category?.name ?? '—'}</TableCell>
                  <TableCell className="text-xs text-[#69776F]">{p.storage_location}</TableCell>
                  <TableCell className="text-right tabular-nums text-xs">
                    {formatCurrency(p.default_cost_price, activeStore?.currency)}
                  </TableCell>
                  <TableCell className="text-right tabular-nums font-medium">
                    {formatCurrency(p.selling_price, activeStore?.currency)}
                  </TableCell>
                  <TableCell className="text-right tabular-nums text-xs">
                    {p.reorder_threshold} / {p.target_stock}
                  </TableCell>
                  <TableCell>
                    <Badge variant={p.tracks_expiry ? 'info' : 'neutral'}>
                      {p.tracks_expiry ? 'FEFO' : 'FIFO'}
                    </Badge>
                  </TableCell>
                  <TableCell>
                    <Badge variant={p.active ? 'success' : 'neutral'}>
                      {p.active ? 'Active' : 'Archived'}
                    </Badge>
                  </TableCell>
                  {canManageCatalog && (
                    <TableCell className="text-right">
                      <div className="flex items-center justify-end gap-1">
                        <Button
                          variant="ghost"
                          size="icon"
                          aria-label={`Edit ${p.name}`}
                          onClick={() => openEdit(p)}
                        >
                          <Edit2 className="h-3.5 w-3.5" />
                        </Button>
                        <Button
                          variant="ghost"
                          size="icon"
                          aria-label={p.active ? `Archive ${p.name}` : `Restore ${p.name}`}
                          onClick={() => toggleActiveMutation.mutate({ id: p.id, active: !p.active })}
                        >
                          {p.active ? (
                            <Archive className="h-3.5 w-3.5 text-[#69776F]" />
                          ) : (
                            <RotateCcw className="h-3.5 w-3.5 text-[#278765]" />
                          )}
                        </Button>
                      </div>
                    </TableCell>
                  )}
                </TableRow>
              ))}
            </TableBody>
          </Table>
        )}
      </Card>

      {/* Add / Edit Dialog */}
      <Dialog open={dialogOpen} onOpenChange={setDialogOpen}>
        <DialogContent className="max-w-xl">
          <DialogHeader>
            <DialogTitle>{editing ? 'Edit Product' : 'Add New Product'}</DialogTitle>
            <DialogDescription>
              Configure SKU details, pricing, and automated reorder thresholds.
            </DialogDescription>
          </DialogHeader>
          <form
            onSubmit={(e) => {
              e.preventDefault()
              saveMutation.mutate()
            }}
            className="space-y-4"
          >
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div className="space-y-1">
                <Label htmlFor="prod-name">Product Name</Label>
                <Input
                  id="prod-name"
                  required
                  value={form.name}
                  onChange={(e) => setForm({ ...form, name: e.target.value })}
                />
              </div>
              <div className="space-y-1">
                <Label htmlFor="prod-sku">SKU</Label>
                <Input
                  id="prod-sku"
                  required
                  value={form.sku}
                  onChange={(e) => setForm({ ...form, sku: e.target.value })}
                />
              </div>
              <div className="space-y-1">
                <Label htmlFor="prod-cat">Category</Label>
                <NativeSelect
                  id="prod-cat"
                  value={form.category_id}
                  onChange={(e) => setForm({ ...form, category_id: e.target.value })}
                >
                  {categories.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name}
                    </option>
                  ))}
                </NativeSelect>
              </div>
              <div className="space-y-1">
                <Label htmlFor="prod-brand">Brand</Label>
                <Input
                  id="prod-brand"
                  value={form.brand}
                  onChange={(e) => setForm({ ...form, brand: e.target.value })}
                />
              </div>
              <div className="space-y-1">
                <Label htmlFor="prod-cost">Cost Price (INR)</Label>
                <Input
                  id="prod-cost"
                  type="number"
                  step="0.01"
                  required
                  value={form.default_cost_price}
                  onChange={(e) => setForm({ ...form, default_cost_price: e.target.value })}
                />
              </div>
              <div className="space-y-1">
                <Label htmlFor="prod-price">Selling Price (INR)</Label>
                <Input
                  id="prod-price"
                  type="number"
                  step="0.01"
                  required
                  value={form.selling_price}
                  onChange={(e) => setForm({ ...form, selling_price: e.target.value })}
                />
              </div>
              <div className="space-y-1">
                <Label htmlFor="prod-unit">Unit Type</Label>
                <Input
                  id="prod-unit"
                  required
                  value={form.unit}
                  onChange={(e) => setForm({ ...form, unit: e.target.value })}
                />
              </div>
              <div className="space-y-1">
                <Label htmlFor="prod-loc">Storage Location</Label>
                <Input
                  id="prod-loc"
                  required
                  value={form.storage_location}
                  onChange={(e) => setForm({ ...form, storage_location: e.target.value })}
                />
              </div>
              <div className="space-y-1">
                <Label htmlFor="prod-thresh">Reorder Threshold</Label>
                <Input
                  id="prod-thresh"
                  type="number"
                  required
                  value={form.reorder_threshold}
                  onChange={(e) => setForm({ ...form, reorder_threshold: e.target.value })}
                />
              </div>
              <div className="space-y-1">
                <Label htmlFor="prod-target">Target Stock</Label>
                <Input
                  id="prod-target"
                  type="number"
                  required
                  value={form.target_stock}
                  onChange={(e) => setForm({ ...form, target_stock: e.target.value })}
                />
              </div>
            </div>

            <div className="space-y-1">
              <Label htmlFor="prod-desc">Description</Label>
              <Textarea
                id="prod-desc"
                value={form.description}
                onChange={(e) => setForm({ ...form, description: e.target.value })}
              />
            </div>

            <label className="flex items-center gap-2 text-xs font-medium text-[#24332C] cursor-pointer">
              <input
                type="checkbox"
                checked={form.tracks_expiry}
                onChange={(e) => setForm({ ...form, tracks_expiry: e.target.checked })}
                className="rounded border-[#E2E8E4] accent-[#278765]"
              />
              Requires expiry date tracking (FEFO allocation)
            </label>

            <div className="flex justify-end gap-2 pt-2">
              <Button type="button" variant="outline" onClick={() => setDialogOpen(false)}>
                Cancel
              </Button>
              <Button type="submit" disabled={saveMutation.isPending}>
                {saveMutation.isPending ? 'Saving...' : editing ? 'Save Changes' : 'Create Product'}
              </Button>
            </div>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  )
}
