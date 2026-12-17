import { useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Edit2, Mail, Package, Phone, Plus } from 'lucide-react'
import { toast } from 'sonner'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardContent } from '@/components/ui/card'
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { EmptyState } from '@/components/ui/empty-state'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Skeleton } from '@/components/ui/skeleton'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table'
import { useAuth } from '@/contexts/AuthContext'
import { createSupplier, fetchSuppliers, updateSupplier } from '@/services/inventoryService'
import { fetchPurchaseOrders } from '@/services/restockService'
import type { Supplier } from '@/types/database'

export function SuppliersPage() {
  const { activeStore, canManageCatalog } = useAuth()
  const queryClient = useQueryClient()
  const [dialogOpen, setDialogOpen] = useState(false)
  const [editing, setEditing] = useState<Supplier | null>(null)
  const [form, setForm] = useState({
    name: '',
    contact_name: '',
    phone: '',
    email: '',
    address: '',
    lead_time_days: '2',
  })

  const { data: suppliers = [], isLoading } = useQuery({
    queryKey: ['suppliers', activeStore?.id],
    enabled: Boolean(activeStore?.id),
    queryFn: () => fetchSuppliers(activeStore!.id),
  })

  const { data: purchaseOrders = [] } = useQuery({
    queryKey: ['purchase_orders', activeStore?.id],
    enabled: Boolean(activeStore?.id),
    queryFn: () => fetchPurchaseOrders(activeStore!.id),
  })

  const saveMutation = useMutation({
    mutationFn: async () => {
      if (!activeStore) throw new Error('No active store')
      const payload = {
        name: form.name.trim(),
        contact_name: form.contact_name.trim(),
        phone: form.phone.trim(),
        email: form.email.trim(),
        address: form.address.trim(),
        lead_time_days: Number(form.lead_time_days) || 1,
      }
      if (editing) {
        return updateSupplier(editing.id, payload)
      }
      return createSupplier({ ...payload, store_id: activeStore.id, active: true })
    },
    onSuccess: () => {
      toast.success(editing ? 'Supplier updated' : 'Supplier added')
      queryClient.invalidateQueries({ queryKey: ['suppliers', activeStore?.id] })
      setDialogOpen(false)
      setEditing(null)
    },
    onError: (err) => toast.error(err instanceof Error ? err.message : 'Failed to save supplier'),
  })

  const openCreate = () => {
    setEditing(null)
    setForm({ name: '', contact_name: '', phone: '', email: '', address: '', lead_time_days: '2' })
    setDialogOpen(true)
  }

  const openEdit = (s: Supplier) => {
    setEditing(s)
    setForm({
      name: s.name,
      contact_name: s.contact_name,
      phone: s.phone,
      email: s.email,
      address: s.address,
      lead_time_days: String(s.lead_time_days),
    })
    setDialogOpen(true)
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-xl font-semibold tracking-tight text-[#24332C]">Suppliers</h1>
          <p className="text-xs text-[#69776F]">
            Manage vendor contacts, delivery lead times, and active restock pipelines.
          </p>
        </div>
        {canManageCatalog && (
          <Button size="sm" onClick={openCreate}>
            <Plus className="h-3.5 w-3.5" /> Add Supplier
          </Button>
        )}
      </div>

      <Card>
        {isLoading ? (
          <CardContent className="p-6 space-y-3">
            {Array.from({ length: 4 }).map((_, i) => (
              <Skeleton key={i} className="h-12 w-full" />
            ))}
          </CardContent>
        ) : suppliers.length === 0 ? (
          <EmptyState
            icon={<Package className="h-5 w-5" />}
            title="No suppliers configured"
            description="Add suppliers to link products and create restock purchase orders."
          />
        ) : (
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Company</TableHead>
                <TableHead>Contact Person</TableHead>
                <TableHead>Contact Details</TableHead>
                <TableHead className="text-right">Lead Time</TableHead>
                <TableHead className="text-right">Open POs</TableHead>
                <TableHead>Status</TableHead>
                {canManageCatalog && <TableHead className="text-right">Actions</TableHead>}
              </TableRow>
            </TableHeader>
            <TableBody>
              {suppliers.map((s) => {
                const openPoCount = purchaseOrders.filter(
                  (po) =>
                    po.supplier_id === s.id &&
                    ['requested', 'ordered', 'partially_received'].includes(po.status)
                ).length
                return (
                  <TableRow key={s.id}>
                    <TableCell>
                      <div className="font-medium text-[#24332C]">{s.name}</div>
                      <div className="text-xs text-[#69776F]">{s.address}</div>
                    </TableCell>
                    <TableCell className="text-sm">{s.contact_name}</TableCell>
                    <TableCell>
                      <div className="flex flex-col gap-0.5 text-xs text-[#69776F]">
                        <span className="inline-flex items-center gap-1">
                          <Phone className="h-3 w-3" /> {s.phone}
                        </span>
                        <span className="inline-flex items-center gap-1">
                          <Mail className="h-3 w-3" /> {s.email}
                        </span>
                      </div>
                    </TableCell>
                    <TableCell className="text-right tabular-nums text-xs">
                      {s.lead_time_days} day(s)
                    </TableCell>
                    <TableCell className="text-right tabular-nums text-xs font-medium">
                      {openPoCount}
                    </TableCell>
                    <TableCell>
                      <Badge variant={s.active ? 'success' : 'neutral'}>
                        {s.active ? 'Active' : 'Inactive'}
                      </Badge>
                    </TableCell>
                    {canManageCatalog && (
                      <TableCell className="text-right">
                        <Button
                          variant="ghost"
                          size="icon"
                          aria-label={`Edit ${s.name}`}
                          onClick={() => openEdit(s)}
                        >
                          <Edit2 className="h-3.5 w-3.5" />
                        </Button>
                      </TableCell>
                    )}
                  </TableRow>
                )
              })}
            </TableBody>
          </Table>
        )}
      </Card>

      <Dialog open={dialogOpen} onOpenChange={setDialogOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{editing ? 'Edit Supplier' : 'Add Supplier'}</DialogTitle>
            <DialogDescription>
              Fictional or verified vendor details used for restocking and lead-time calculations.
            </DialogDescription>
          </DialogHeader>
          <form
            onSubmit={(e) => {
              e.preventDefault()
              saveMutation.mutate()
            }}
            className="space-y-3"
          >
            <div className="space-y-1">
              <Label htmlFor="sup-name">Company Name</Label>
              <Input
                id="sup-name"
                required
                value={form.name}
                onChange={(e) => setForm({ ...form, name: e.target.value })}
              />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1">
                <Label htmlFor="sup-contact">Contact Person</Label>
                <Input
                  id="sup-contact"
                  required
                  value={form.contact_name}
                  onChange={(e) => setForm({ ...form, contact_name: e.target.value })}
                />
              </div>
              <div className="space-y-1">
                <Label htmlFor="sup-lead">Lead Time (days)</Label>
                <Input
                  id="sup-lead"
                  type="number"
                  min="0"
                  required
                  value={form.lead_time_days}
                  onChange={(e) => setForm({ ...form, lead_time_days: e.target.value })}
                />
              </div>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1">
                <Label htmlFor="sup-phone">Phone</Label>
                <Input
                  id="sup-phone"
                  required
                  value={form.phone}
                  onChange={(e) => setForm({ ...form, phone: e.target.value })}
                />
              </div>
              <div className="space-y-1">
                <Label htmlFor="sup-email">Email</Label>
                <Input
                  id="sup-email"
                  type="email"
                  required
                  value={form.email}
                  onChange={(e) => setForm({ ...form, email: e.target.value })}
                />
              </div>
            </div>
            <div className="space-y-1">
              <Label htmlFor="sup-addr">Address</Label>
              <Input
                id="sup-addr"
                value={form.address}
                onChange={(e) => setForm({ ...form, address: e.target.value })}
              />
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <Button type="button" variant="outline" onClick={() => setDialogOpen(false)}>
                Cancel
              </Button>
              <Button type="submit" disabled={saveMutation.isPending}>
                {saveMutation.isPending ? 'Saving...' : 'Save Supplier'}
              </Button>
            </div>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  )
}
