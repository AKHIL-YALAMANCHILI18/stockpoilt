import React, { Suspense } from 'react'
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { Toaster } from 'sonner'
import { ProtectedRoute } from '@/components/auth/ProtectedRoute'
import { AppLayout } from '@/components/layout/AppLayout'
import { AuthProvider } from '@/contexts/AuthContext'
import { LoginPage } from '@/pages/LoginPage'

const DashboardPage = React.lazy(() =>
  import('@/pages/DashboardPage').then((m) => ({ default: m.DashboardPage }))
)
const InventoryPage = React.lazy(() =>
  import('@/pages/InventoryPage').then((m) => ({ default: m.InventoryPage }))
)
const OrdersPage = React.lazy(() =>
  import('@/pages/OrdersPage').then((m) => ({ default: m.OrdersPage }))
)
const OrderPackingPage = React.lazy(() =>
  import('@/pages/OrderPackingPage').then((m) => ({ default: m.OrderPackingPage }))
)
const DispatchPage = React.lazy(() =>
  import('@/pages/DispatchPage').then((m) => ({ default: m.DispatchPage }))
)
const RestockingPage = React.lazy(() =>
  import('@/pages/RestockingPage').then((m) => ({ default: m.RestockingPage }))
)
const ProductsPage = React.lazy(() =>
  import('@/pages/ProductsPage').then((m) => ({ default: m.ProductsPage }))
)
const ExpiryWastePage = React.lazy(() =>
  import('@/pages/ExpiryWastePage').then((m) => ({ default: m.ExpiryWastePage }))
)
const SuppliersPage = React.lazy(() =>
  import('@/pages/SuppliersPage').then((m) => ({ default: m.SuppliersPage }))
)
const ReportsPage = React.lazy(() =>
  import('@/pages/ReportsPage').then((m) => ({ default: m.ReportsPage }))
)
const ActivityPage = React.lazy(() =>
  import('@/pages/ActivityPage').then((m) => ({ default: m.ActivityPage }))
)
const SettingsPage = React.lazy(() =>
  import('@/pages/SettingsPage').then((m) => ({ default: m.SettingsPage }))
)
const ProfilePage = React.lazy(() =>
  import('@/pages/ProfilePage').then((m) => ({ default: m.ProfilePage }))
)

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: 15_000,
      retry: 1,
      refetchOnWindowFocus: false,
    },
  },
})

function PageFallback() {
  return (
    <div className="flex h-64 items-center justify-center">
      <div className="h-7 w-7 animate-spin rounded-full border-2 border-[#E2E8E4] border-t-[#278765]" />
    </div>
  )
}

export function App() {
  return (
    <QueryClientProvider client={queryClient}>
      <AuthProvider>
        <BrowserRouter>
          <Suspense fallback={<PageFallback />}>
            <Routes>
              <Route path="/login" element={<LoginPage />} />
              <Route
                path="/"
                element={
                  <ProtectedRoute>
                    <AppLayout />
                  </ProtectedRoute>
                }
              >
                <Route index element={<DashboardPage />} />
                <Route path="inventory" element={<InventoryPage />} />
                <Route path="orders" element={<OrdersPage />} />
                <Route path="orders/:orderId" element={<OrderPackingPage />} />
                <Route
                  path="dispatch"
                  element={
                    <ProtectedRoute allowedRoles={['store_manager', 'dispatch_staff']}>
                      <DispatchPage />
                    </ProtectedRoute>
                  }
                />
                <Route
                  path="restocking"
                  element={
                    <ProtectedRoute allowedRoles={['store_manager']}>
                      <RestockingPage />
                    </ProtectedRoute>
                  }
                />
                <Route
                  path="products"
                  element={
                    <ProtectedRoute allowedRoles={['store_manager', 'warehouse_staff']}>
                      <ProductsPage />
                    </ProtectedRoute>
                  }
                />
                <Route
                  path="expiry-waste"
                  element={
                    <ProtectedRoute allowedRoles={['store_manager', 'warehouse_staff']}>
                      <ExpiryWastePage />
                    </ProtectedRoute>
                  }
                />
                <Route
                  path="suppliers"
                  element={
                    <ProtectedRoute allowedRoles={['store_manager']}>
                      <SuppliersPage />
                    </ProtectedRoute>
                  }
                />
                <Route
                  path="reports"
                  element={
                    <ProtectedRoute allowedRoles={['store_manager', 'warehouse_staff']}>
                      <ReportsPage />
                    </ProtectedRoute>
                  }
                />
                <Route path="activity" element={<ActivityPage />} />
                <Route path="settings" element={<SettingsPage />} />
                <Route path="profile" element={<ProfilePage />} />
              </Route>
              <Route path="*" element={<Navigate to="/" replace />} />
            </Routes>
          </Suspense>
          <Toaster position="top-right" richColors closeButton />
        </BrowserRouter>
      </AuthProvider>
    </QueryClientProvider>
  )
}

export default App
