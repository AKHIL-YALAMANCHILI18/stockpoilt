import React, { useMemo, useState } from 'react'
import { Link, NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom'
import { useQuery } from '@tanstack/react-query'
import {
  Activity,
  AlertTriangle,
  BarChart3,
  Bell,
  Boxes,
  ChevronLeft,
  ChevronRight,
  ClipboardList,
  Clock,
  LayoutDashboard,
  LogOut,
  Menu,
  Package,
  RefreshCw,
  Settings,
  ShoppingBag,
  Store as StoreIcon,
  Truck,
  User,
  X,
} from 'lucide-react'
import { toast } from 'sonner'
import { useAuth } from '@/contexts/AuthContext'
import { useRealtimeSync } from '@/hooks/useRealtimeSync'
import { supabase } from '@/lib/supabase'
import { cn, formatDate } from '@/lib/utils'
import { GlobalSearch } from './GlobalSearch'

interface NavItem {
  label: string
  to: string
  icon: React.ComponentType<{ className?: string }>
  visible: boolean
}

interface NavGroup {
  title: string
  items: NavItem[]
}

const ROUTE_TITLES: Record<string, string> = {
  '/': 'Dashboard',
  '/inventory': 'Inventory',
  '/orders': 'Incoming Orders',
  '/dispatch': 'Dispatch',
  '/restocking': 'Restocking & Receiving',
  '/products': 'Products',
  '/expiry-waste': 'Expiry & Waste',
  '/suppliers': 'Suppliers',
  '/reports': 'Reports',
  '/activity': 'Activity',
  '/settings': 'Settings',
  '/profile': 'User Profile',
}

export function AppLayout() {
  const {
    profile,
    activeStore,
    memberships,
    setActiveStoreId,
    role,
    signOut,
    canManageCatalog,
    canPackOrders,
    canDispatchOrders,
    canViewReports,
  } = useAuth()

  useRealtimeSync(activeStore?.id)

  const [collapsed, setCollapsed] = useState(false)
  const [mobileOpen, setMobileOpen] = useState(false)
  const [notifOpen, setNotifOpen] = useState(false)
  const location = useLocation()
  const navigate = useNavigate()

  const { data: openAlerts = [] } = useQuery({
    queryKey: ['alerts', activeStore?.id, 'open-summary'],
    enabled: Boolean(activeStore?.id && supabase),
    refetchInterval: 30_000,
    queryFn: async () => {
      if (!supabase || !activeStore) return []
      const { data } = await supabase
        .from('alerts')
        .select('id, alert_type, severity, message, created_at')
        .eq('store_id', activeStore.id)
        .eq('status', 'open')
        .order('created_at', { ascending: false })
        .limit(8)
      return data ?? []
    },
  })

  const navGroups: NavGroup[] = useMemo(
    () => [
      {
        title: 'Overview',
        items: [{ label: 'Dashboard', to: '/', icon: LayoutDashboard, visible: true }],
      },
      {
        title: 'Operations',
        items: [
          { label: 'Inventory', to: '/inventory', icon: Boxes, visible: true },
          { label: 'Incoming Orders', to: '/orders', icon: ClipboardList, visible: canPackOrders || canDispatchOrders },
          { label: 'Dispatch', to: '/dispatch', icon: Truck, visible: canDispatchOrders },
          { label: 'Restocking', to: '/restocking', icon: RefreshCw, visible: canManageCatalog },
        ],
      },
      {
        title: 'Management',
        items: [
          { label: 'Products', to: '/products', icon: ShoppingBag, visible: canManageCatalog || canPackOrders },
          { label: 'Expiry & Waste', to: '/expiry-waste', icon: Clock, visible: canViewReports },
          { label: 'Suppliers', to: '/suppliers', icon: Package, visible: canManageCatalog },
          { label: 'Reports', to: '/reports', icon: BarChart3, visible: canViewReports },
          { label: 'Activity', to: '/activity', icon: Activity, visible: true },
        ],
      },
      {
        title: 'Administration',
        items: [
          { label: 'Settings', to: '/settings', icon: Settings, visible: true },
          { label: 'User profile', to: '/profile', icon: User, visible: true },
        ],
      },
    ],
    [canManageCatalog, canPackOrders, canDispatchOrders, canViewReports]
  )

  const handleLogout = async () => {
    try {
      await signOut()
      toast.success('Signed out of StockPilot')
      navigate('/login')
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Failed to sign out')
    }
  }

  const currentTitle =
    ROUTE_TITLES[location.pathname] ??
    (location.pathname.startsWith('/orders/') ? 'Order Packing' : 'Operations')

  const roleLabel =
    role === 'store_manager'
      ? 'Store Manager'
      : role === 'warehouse_staff'
        ? 'Warehouse Staff'
        : role === 'dispatch_staff'
          ? 'Dispatch Staff'
          : 'Staff'

  const renderNavContent = (isMobile = false) => (
    <div className="flex h-full flex-col">
      {/* Brand */}
      <div className="flex h-16 items-center justify-between border-b border-[#E2E8E4] px-4">
        <Link to="/" className="flex items-center gap-2.5 min-w-0" onClick={() => setMobileOpen(false)}>
          <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-[10px] bg-[#278765] text-white font-semibold text-sm shadow-xs">
            SP
          </div>
          {(!collapsed || isMobile) && (
            <div className="min-w-0">
              <div className="truncate text-sm font-semibold tracking-tight text-[#24332C]">
                StockPilot
              </div>
              <div className="truncate text-[11px] text-[#69776F]">Dark Store Ops</div>
            </div>
          )}
        </Link>
        {!isMobile && (
          <button
            type="button"
            onClick={() => setCollapsed((c) => !c)}
            aria-label={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
            className="hidden lg:flex h-7 w-7 items-center justify-center rounded-[8px] text-[#69776F] hover:bg-[#F0F4F1] hover:text-[#24332C]"
          >
            {collapsed ? <ChevronRight className="h-4 w-4" /> : <ChevronLeft className="h-4 w-4" />}
          </button>
        )}
        {isMobile && (
          <button
            type="button"
            onClick={() => setMobileOpen(false)}
            aria-label="Close navigation menu"
            className="flex h-8 w-8 items-center justify-center rounded-[8px] text-[#69776F] hover:bg-[#F0F4F1]"
          >
            <X className="h-4 w-4" />
          </button>
        )}
      </div>

      {/* Navigation Groups */}
      <nav aria-label="Sidebar navigation" className="flex-1 overflow-y-auto px-3 py-4 space-y-5">
        {navGroups.map((group) => {
          const visibleItems = group.items.filter((i) => i.visible)
          if (visibleItems.length === 0) return null
          return (
            <div key={group.title}>
              {(!collapsed || isMobile) && (
                <div className="mb-1.5 px-2.5 text-[11px] font-medium uppercase tracking-wider text-[#69776F]">
                  {group.title}
                </div>
              )}
              <ul className="space-y-1">
                {visibleItems.map((item) => {
                  const Icon = item.icon
                  return (
                    <li key={item.to}>
                      <NavLink
                        to={item.to}
                        end={item.to === '/'}
                        onClick={() => setMobileOpen(false)}
                        title={collapsed && !isMobile ? item.label : undefined}
                        className={({ isActive }) =>
                          cn(
                            'flex items-center gap-3 rounded-[10px] px-2.5 py-2 text-sm font-medium transition-colors duration-150',
                            isActive
                              ? 'bg-[#E9F5EC] text-[#216C51]'
                              : 'text-[#69776F] hover:bg-[#F0F4F1] hover:text-[#24332C]',
                            collapsed && !isMobile && 'justify-center px-2'
                          )
                        }
                      >
                        <Icon className="h-4 w-4 shrink-0" />
                        {(!collapsed || isMobile) && <span className="truncate">{item.label}</span>}
                      </NavLink>
                    </li>
                  )
                })}
              </ul>
            </div>
          )
        })}
      </nav>

      {/* Logout */}
      <div className="border-t border-[#E2E8E4] p-3">
        <button
          type="button"
          onClick={handleLogout}
          className={cn(
            'flex w-full items-center gap-3 rounded-[10px] px-2.5 py-2 text-sm font-medium text-[#69776F] hover:bg-[#FDF0F0] hover:text-[#DC5656] transition-colors cursor-pointer',
            collapsed && !isMobile && 'justify-center px-2'
          )}
        >
          <LogOut className="h-4 w-4 shrink-0" />
          {(!collapsed || isMobile) && <span>Logout</span>}
        </button>
      </div>
    </div>
  )

  return (
    <div className="flex min-h-screen bg-[#F7F9F7] text-[#24332C]">
      {/* Desktop Sidebar */}
      <aside
        className={cn(
          'no-print hidden lg:flex shrink-0 flex-col border-r border-[#E2E8E4] bg-white transition-all duration-200',
          collapsed ? 'w-[72px]' : 'w-64'
        )}
      >
        {renderNavContent(false)}
      </aside>

      {/* Mobile Drawer */}
      {mobileOpen && (
        <div className="fixed inset-0 z-50 flex lg:hidden">
          <div
            className="fixed inset-0 bg-[#24332C]/25 backdrop-blur-[1px]"
            onClick={() => setMobileOpen(false)}
          />
          <aside className="relative z-10 flex w-72 max-w-[85vw] flex-col border-r border-[#E2E8E4] bg-white shadow-xl">
            {renderNavContent(true)}
          </aside>
        </div>
      )}

      {/* Main Column */}
      <div className="flex min-w-0 flex-1 flex-col">
        {/* Top Header */}
        <header className="no-print sticky top-0 z-30 flex h-16 items-center justify-between gap-3 border-b border-[#E2E8E4] bg-white/95 px-4 sm:px-6 backdrop-blur-xs">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileOpen(true)}
              aria-label="Open navigation menu"
              className="flex lg:hidden h-9 w-9 shrink-0 items-center justify-center rounded-[10px] border border-[#E2E8E4] text-[#24332C] hover:bg-[#F0F4F1]"
            >
              <Menu className="h-4 w-4" />
            </button>

            {/* Breadcrumbs */}
            <nav aria-label="Breadcrumb" className="hidden sm:flex items-center gap-1.5 text-xs text-[#69776F]">
              <Link to="/" className="hover:text-[#24332C]">
                StockPilot
              </Link>
              <span>/</span>
              <span className="font-medium text-[#24332C] truncate">{currentTitle}</span>
            </nav>

            {/* Store Pill / Switcher */}
            {activeStore && (
              <div className="hidden xl:flex items-center gap-1.5 rounded-full border border-[#E2E8E4] bg-[#F7F9F7] px-3 py-1 text-xs font-medium text-[#24332C]">
                <StoreIcon className="h-3.5 w-3.5 text-[#278765]" />
                {memberships.length > 1 ? (
                  <select
                    aria-label="Switch active store"
                    value={activeStore.id}
                    onChange={(e) => setActiveStoreId(e.target.value)}
                    className="bg-transparent focus:outline-none"
                  >
                    {memberships.map((m) => (
                      <option key={m.store_id} value={m.store_id}>
                        {m.store?.name ?? m.store_id}
                      </option>
                    ))}
                  </select>
                ) : (
                  <span className="truncate max-w-[200px]">{activeStore.name}</span>
                )}
              </div>
            )}
          </div>

          <div className="flex flex-1 items-center justify-end gap-3">
            <GlobalSearch />

            {/* Current Date */}
            <div className="hidden md:block text-xs text-[#69776F] whitespace-nowrap tabular-nums">
              {formatDate(new Date().toISOString(), activeStore?.timezone ?? 'Asia/Kolkata')}
            </div>

            {/* Notifications */}
            <div className="relative">
              <button
                type="button"
                aria-label="Notifications"
                onClick={() => setNotifOpen((o) => !o)}
                className="relative flex h-9 w-9 items-center justify-center rounded-[10px] border border-[#E2E8E4] bg-white text-[#24332C] hover:bg-[#F0F4F1] cursor-pointer"
              >
                <Bell className="h-4 w-4" />
                {openAlerts.length > 0 && (
                  <span className="absolute -right-1 -top-1 flex h-4 min-w-[16px] items-center justify-center rounded-full bg-[#DC5656] px-1 text-[10px] font-semibold text-white">
                    {openAlerts.length}
                  </span>
                )}
              </button>

              {notifOpen && (
                <div className="absolute right-0 top-11 z-50 w-80 rounded-[12px] border border-[#E2E8E4] bg-white p-3 shadow-lg">
                  <div className="mb-2 flex items-center justify-between">
                    <span className="text-xs font-semibold text-[#24332C]">
                      Active Store Alerts ({openAlerts.length})
                    </span>
                    <button
                      type="button"
                      onClick={() => setNotifOpen(false)}
                      className="text-xs text-[#69776F] hover:text-[#24332C]"
                    >
                      Close
                    </button>
                  </div>
                  {openAlerts.length === 0 ? (
                    <p className="py-4 text-center text-xs text-[#69776F]">
                      All inventory alerts are resolved.
                    </p>
                  ) : (
                    <ul className="max-h-64 space-y-2 overflow-y-auto">
                      {openAlerts.map((a) => (
                        <li
                          key={a.id}
                          className="flex items-start gap-2 rounded-[8px] bg-[#F7F9F7] p-2 text-xs"
                        >
                          <AlertTriangle
                            className={cn(
                              'mt-0.5 h-3.5 w-3.5 shrink-0',
                              a.severity === 'critical' ? 'text-[#DC5656]' : 'text-[#B7791F]'
                            )}
                          />
                          <span className="text-[#24332C]">{a.message}</span>
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
              )}
            </div>

            {/* User Profile */}
            <Link
              to="/profile"
              className="flex items-center gap-2.5 rounded-[10px] border border-[#E2E8E4] bg-white px-2.5 py-1.5 hover:bg-[#F0F4F1]"
            >
              <div className="flex h-6 w-6 items-center justify-center rounded-full bg-[#E9F5EC] text-xs font-semibold text-[#216C51]">
                {(profile?.full_name?.[0] ?? 'U').toUpperCase()}
              </div>
              <div className="hidden sm:block text-left leading-tight">
                <div className="text-xs font-medium text-[#24332C] max-w-[120px] truncate">
                  {profile?.full_name ?? 'Employee'}
                </div>
                <div className="text-[10px] text-[#69776F]">{roleLabel}</div>
              </div>
            </Link>
          </div>
        </header>

        {/* Page Content */}
        <main className="flex-1 p-4 sm:p-6">
          <div className="mx-auto max-w-[1440px]">
            <Outlet />
          </div>
        </main>
      </div>
    </div>
  )
}
