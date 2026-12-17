import React, { createContext, useContext, useEffect, useMemo, useState } from 'react'
import type { Session, User } from '@supabase/supabase-js'
import { isSupabaseConfigured, requireSupabase, supabase } from '@/lib/supabase'
import type { EmployeeRole, Profile, Store, StoreMembership } from '@/types/database'

interface AuthContextValue {
  session: Session | null
  user: User | null
  profile: Profile | null
  memberships: StoreMembership[]
  activeMembership: StoreMembership | null
  activeStore: Store | null
  role: EmployeeRole | null
  loading: boolean
  isConfigured: boolean
  signIn: (email: string, password: string) => Promise<void>
  signOut: () => Promise<void>
  sendPasswordReset: (email: string) => Promise<void>
  setActiveStoreId: (storeId: string) => void
  refreshAuthData: () => Promise<void>
  // Role permissions
  isManager: boolean
  isWarehouse: boolean
  isDispatch: boolean
  canManageCatalog: boolean
  canManageRestocking: boolean
  canPackOrders: boolean
  canDispatchOrders: boolean
  canViewReports: boolean
  canAdjustStock: boolean
}

const AuthContext = createContext<AuthContextValue | undefined>(undefined)

const ACTIVE_STORE_KEY = 'stockpilot.active_store_id'

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [session, setSession] = useState<Session | null>(null)
  const [profile, setProfile] = useState<Profile | null>(null)
  const [memberships, setMemberships] = useState<StoreMembership[]>([])
  const [activeStoreId, setActiveStoreIdState] = useState<string | null>(() =>
    localStorage.getItem(ACTIVE_STORE_KEY)
  )
  const [loading, setLoading] = useState<boolean>(true)

  const loadUserData = async (currentSession: Session | null) => {
    if (!currentSession || !supabase || !isSupabaseConfigured) {
      setProfile(null)
      setMemberships([])
      setLoading(false)
      return
    }

    try {
      const userId = currentSession.user.id
      const [{ data: profileData }, { data: membershipData }] = await Promise.all([
        supabase.from('profiles').select('*').eq('id', userId).maybeSingle(),
        supabase
          .from('store_memberships')
          .select('*, store:stores(*)')
          .eq('user_id', userId)
          .eq('active', true),
      ])

      setProfile((profileData as Profile | null) ?? null)
      const list = (membershipData as StoreMembership[] | null) ?? []
      setMemberships(list)

      if (list.length > 0) {
        const storedId = localStorage.getItem(ACTIVE_STORE_KEY)
        const matched = list.find((m) => m.store_id === storedId) ?? list[0]
        setActiveStoreIdState(matched.store_id)
        localStorage.setItem(ACTIVE_STORE_KEY, matched.store_id)
      }
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    if (!supabase || !isSupabaseConfigured) {
      setLoading(false)
      return
    }

    let mounted = true
    supabase.auth.getSession().then(({ data }) => {
      if (!mounted) return
      setSession(data.session)
      void loadUserData(data.session)
    })

    const { data: listener } = supabase.auth.onAuthStateChange((_event, nextSession) => {
      setSession(nextSession)
      void loadUserData(nextSession)
    })

    return () => {
      mounted = false
      listener.subscription.unsubscribe()
    }
  }, [])

  const setActiveStoreId = (storeId: string) => {
    setActiveStoreIdState(storeId)
    localStorage.setItem(ACTIVE_STORE_KEY, storeId)
  }

  const signIn = async (email: string, password: string) => {
    const client = requireSupabase()
    const { error } = await client.auth.signInWithPassword({ email: email.trim(), password })
    if (error) throw error
  }

  const signOut = async () => {
    if (!supabase) return
    const { error } = await supabase.auth.signOut()
    if (error) throw error
    setSession(null)
    setProfile(null)
    setMemberships([])
  }

  const sendPasswordReset = async (email: string) => {
    const client = requireSupabase()
    const redirectTo = `${window.location.origin}/login`
    const { error } = await client.auth.resetPasswordForEmail(email.trim(), { redirectTo })
    if (error) throw error
  }

  const activeMembership = useMemo(() => {
    if (memberships.length === 0) return null
    return memberships.find((m) => m.store_id === activeStoreId) ?? memberships[0]
  }, [memberships, activeStoreId])

  const role = activeMembership?.role ?? null
  const isManager = role === 'store_manager'
  const isWarehouse = role === 'warehouse_staff'
  const isDispatch = role === 'dispatch_staff'

  const value: AuthContextValue = {
    session,
    user: session?.user ?? null,
    profile,
    memberships,
    activeMembership,
    activeStore: activeMembership?.store ?? null,
    role,
    loading,
    isConfigured: isSupabaseConfigured,
    signIn,
    signOut,
    sendPasswordReset,
    setActiveStoreId,
    refreshAuthData: () => loadUserData(session),
    isManager,
    isWarehouse,
    isDispatch,
    canManageCatalog: isManager,
    canManageRestocking: isManager,
    canPackOrders: isManager || isWarehouse,
    canDispatchOrders: isManager || isDispatch,
    canViewReports: isManager || isWarehouse,
    canAdjustStock: isManager,
  }

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext)
  if (!ctx) {
    throw new Error('useAuth must be used within an AuthProvider')
  }
  return ctx
}
