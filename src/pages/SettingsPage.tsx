import React, { useEffect, useState } from 'react'
import { useMutation } from '@tanstack/react-query'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { NativeSelect } from '@/components/ui/select'
import { useAuth } from '@/contexts/AuthContext'
import { requireSupabase } from '@/lib/supabase'

export function SettingsPage() {
  const { activeStore, isManager, refreshAuthData } = useAuth()
  const [form, setForm] = useState({
    name: '',
    location: '',
    timezone: 'Asia/Kolkata',
    currency: 'INR',
    expiry_warning_days_near: '3',
    expiry_warning_days_medium: '7',
    expiry_warning_days_far: '30',
    default_reorder_threshold: '15',
    default_safety_stock: '10',
    default_target_stock: '50',
  })

  useEffect(() => {
    if (!activeStore) return
    setForm({
      name: activeStore.name,
      location: activeStore.location,
      timezone: activeStore.timezone,
      currency: activeStore.currency,
      expiry_warning_days_near: String(activeStore.expiry_warning_days_near),
      expiry_warning_days_medium: String(activeStore.expiry_warning_days_medium),
      expiry_warning_days_far: String(activeStore.expiry_warning_days_far),
      default_reorder_threshold: String(activeStore.default_reorder_threshold),
      default_safety_stock: String(activeStore.default_safety_stock),
      default_target_stock: String(activeStore.default_target_stock),
    })
  }, [activeStore])

  const saveMutation = useMutation({
    mutationFn: async () => {
      if (!activeStore) throw new Error('No active store')
      const client = requireSupabase()
      const { error } = await client
        .from('stores')
        .update({
          name: form.name.trim(),
          location: form.location.trim(),
          timezone: form.timezone,
          currency: form.currency,
          expiry_warning_days_near: Number(form.expiry_warning_days_near),
          expiry_warning_days_medium: Number(form.expiry_warning_days_medium),
          expiry_warning_days_far: Number(form.expiry_warning_days_far),
          default_reorder_threshold: Number(form.default_reorder_threshold),
          default_safety_stock: Number(form.default_safety_stock),
          default_target_stock: Number(form.default_target_stock),
        })
        .eq('id', activeStore.id)
      if (error) throw error
      await refreshAuthData()
    },
    onSuccess: () => toast.success('Store & inventory settings saved'),
    onError: (err) => toast.error(err instanceof Error ? err.message : 'Failed to update settings'),
  })

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault()
    saveMutation.mutate()
  }

  return (
    <div className="space-y-6 max-w-3xl">
      <div>
        <h1 className="text-xl font-semibold tracking-tight text-[#24332C]">Store Settings</h1>
        <p className="text-xs text-[#69776F]">
          Configure dark-store identity, reporting timezone, and inventory alert thresholds.
        </p>
      </div>

      <form onSubmit={handleSubmit} className="space-y-5">
        <Card>
          <CardHeader>
            <CardTitle>Store Profile</CardTitle>
            <CardDescription>General dark-store configuration and regional defaults</CardDescription>
          </CardHeader>
          <CardContent className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div className="space-y-1">
              <Label htmlFor="st-name">Store Name</Label>
              <Input
                id="st-name"
                disabled={!isManager}
                value={form.name}
                onChange={(e) => setForm({ ...form, name: e.target.value })}
              />
            </div>
            <div className="space-y-1">
              <Label htmlFor="st-loc">Location</Label>
              <Input
                id="st-loc"
                disabled={!isManager}
                value={form.location}
                onChange={(e) => setForm({ ...form, location: e.target.value })}
              />
            </div>
            <div className="space-y-1">
              <Label htmlFor="st-tz">Reporting Timezone</Label>
              <NativeSelect
                id="st-tz"
                disabled={!isManager}
                value={form.timezone}
                onChange={(e) => setForm({ ...form, timezone: e.target.value })}
              >
                <option value="Asia/Kolkata">Asia/Kolkata (IST)</option>
                <option value="UTC">UTC</option>
              </NativeSelect>
            </div>
            <div className="space-y-1">
              <Label htmlFor="st-cur">Currency</Label>
              <NativeSelect
                id="st-cur"
                disabled={!isManager}
                value={form.currency}
                onChange={(e) => setForm({ ...form, currency: e.target.value })}
              >
                <option value="INR">INR (₹)</option>
                <option value="USD">USD ($)</option>
              </NativeSelect>
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Inventory & Expiry Policy</CardTitle>
            <CardDescription>
              Conservative demo policy blocks FEFO allocation on or after expiry date.
            </CardDescription>
          </CardHeader>
          <CardContent className="grid grid-cols-1 gap-4 sm:grid-cols-3">
            <div className="space-y-1">
              <Label htmlFor="exp-near">Near Expiry Window (days)</Label>
              <Input
                id="exp-near"
                type="number"
                min={1}
                disabled={!isManager}
                value={form.expiry_warning_days_near}
                onChange={(e) => setForm({ ...form, expiry_warning_days_near: e.target.value })}
              />
            </div>
            <div className="space-y-1">
              <Label htmlFor="exp-med">Medium Expiry Window (days)</Label>
              <Input
                id="exp-med"
                type="number"
                min={1}
                disabled={!isManager}
                value={form.expiry_warning_days_medium}
                onChange={(e) => setForm({ ...form, expiry_warning_days_medium: e.target.value })}
              />
            </div>
            <div className="space-y-1">
              <Label htmlFor="exp-far">Far Expiry Window (days)</Label>
              <Input
                id="exp-far"
                type="number"
                min={1}
                disabled={!isManager}
                value={form.expiry_warning_days_far}
                onChange={(e) => setForm({ ...form, expiry_warning_days_far: e.target.value })}
              />
            </div>
            <div className="space-y-1">
              <Label htmlFor="def-thresh">Default Reorder Threshold</Label>
              <Input
                id="def-thresh"
                type="number"
                min={0}
                disabled={!isManager}
                value={form.default_reorder_threshold}
                onChange={(e) => setForm({ ...form, default_reorder_threshold: e.target.value })}
              />
            </div>
            <div className="space-y-1">
              <Label htmlFor="def-safety">Default Safety Stock</Label>
              <Input
                id="def-safety"
                type="number"
                min={0}
                disabled={!isManager}
                value={form.default_safety_stock}
                onChange={(e) => setForm({ ...form, default_safety_stock: e.target.value })}
              />
            </div>
            <div className="space-y-1">
              <Label htmlFor="def-target">Default Target Stock</Label>
              <Input
                id="def-target"
                type="number"
                min={1}
                disabled={!isManager}
                value={form.default_target_stock}
                onChange={(e) => setForm({ ...form, default_target_stock: e.target.value })}
              />
            </div>
          </CardContent>
        </Card>

        {isManager ? (
          <div className="flex justify-end">
            <Button type="submit" disabled={saveMutation.isPending}>
              {saveMutation.isPending ? 'Saving...' : 'Save Settings'}
            </Button>
          </div>
        ) : (
          <p className="text-xs text-[#69776F]">
            Only Store Managers can modify store-level settings.
          </p>
        )}
      </form>
    </div>
  )
}
