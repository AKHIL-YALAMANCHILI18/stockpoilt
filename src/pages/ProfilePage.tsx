import React, { useEffect, useState } from 'react'
import { useMutation } from '@tanstack/react-query'
import { toast } from 'sonner'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { useAuth } from '@/contexts/AuthContext'
import { requireSupabase } from '@/lib/supabase'

export function ProfilePage() {
  const { profile, role, activeStore, sendPasswordReset, refreshAuthData } = useAuth()
  const [fullName, setFullName] = useState('')
  const [prefs, setPrefs] = useState({ low_stock: true, expiry: true, orders: true })

  useEffect(() => {
    if (!profile) return
    setFullName(profile.full_name)
    if (profile.notification_preferences) {
      setPrefs(profile.notification_preferences)
    }
  }, [profile])

  const saveMutation = useMutation({
    mutationFn: async () => {
      if (!profile) throw new Error('Profile not loaded')
      const client = requireSupabase()
      const { error } = await client
        .from('profiles')
        .update({
          full_name: fullName.trim(),
          notification_preferences: prefs,
        })
        .eq('id', profile.id)
      if (error) throw error
      await refreshAuthData()
    },
    onSuccess: () => toast.success('Profile updated'),
    onError: (err) => toast.error(err instanceof Error ? err.message : 'Update failed'),
  })

  const handlePasswordReset = async () => {
    if (!profile?.email) return
    try {
      await sendPasswordReset(profile.email)
      toast.success(`Password reset link sent to ${profile.email}`)
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Failed to send reset link')
    }
  }

  return (
    <div className="space-y-6 max-w-2xl">
      <div>
        <h1 className="text-xl font-semibold tracking-tight text-[#24332C]">User Profile</h1>
        <p className="text-xs text-[#69776F]">
          Manage your employee account details, role assignment, and alert preferences.
        </p>
      </div>

      <Card>
        <CardHeader>
          <CardTitle className="flex items-center justify-between">
            <span>Employee Account</span>
            <Badge variant="success" className="capitalize">
              {role?.replace(/_/g, ' ') ?? 'Staff'}
            </Badge>
          </CardTitle>
          <CardDescription>Assigned store: {activeStore?.name ?? '—'}</CardDescription>
        </CardHeader>
        <CardContent>
          <form
            onSubmit={(e: React.FormEvent) => {
              e.preventDefault()
              saveMutation.mutate()
            }}
            className="space-y-4"
          >
            <div className="space-y-1">
              <Label htmlFor="prof-name">Full Name</Label>
              <Input
                id="prof-name"
                required
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
              />
            </div>

            <div className="space-y-1">
              <Label htmlFor="prof-email">Work Email</Label>
              <Input id="prof-email" disabled value={profile?.email ?? ''} />
            </div>

            <div className="space-y-2 pt-2">
              <Label>Notification Preferences</Label>
              <div className="space-y-2 text-xs text-[#24332C]">
                <label className="flex items-center gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={prefs.low_stock}
                    onChange={(e) => setPrefs({ ...prefs, low_stock: e.target.checked })}
                    className="accent-[#278765]"
                  />
                  Low-stock & out-of-stock alerts
                </label>
                <label className="flex items-center gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={prefs.expiry}
                    onChange={(e) => setPrefs({ ...prefs, expiry: e.target.checked })}
                    className="accent-[#278765]"
                  />
                  Near-expiry batch warnings
                </label>
                <label className="flex items-center gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={prefs.orders}
                    onChange={(e) => setPrefs({ ...prefs, orders: e.target.checked })}
                    className="accent-[#278765]"
                  />
                  Incoming order & stock issue alerts
                </label>
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 pt-3 border-t border-[#E2E8E4]">
              <Button type="button" variant="outline" size="sm" onClick={handlePasswordReset}>
                Send Password Reset Email
              </Button>
              <Button type="submit" disabled={saveMutation.isPending}>
                {saveMutation.isPending ? 'Saving...' : 'Save Profile'}
              </Button>
            </div>
          </form>
        </CardContent>
      </Card>
    </div>
  )
}
