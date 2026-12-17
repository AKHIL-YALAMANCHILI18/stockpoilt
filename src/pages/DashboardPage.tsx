import { useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { useQuery } from '@tanstack/react-query'
import {
  AlertTriangle,
  ArrowRight,
  Boxes,
  ClipboardList,
  Clock,
  PackageCheck,
  RefreshCw,
  ShoppingBag,
  Trash2,
  TrendingUp,
} from 'lucide-react'
import {
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { NativeSelect } from '@/components/ui/select'
import { Skeleton } from '@/components/ui/skeleton'
import { useAuth } from '@/contexts/AuthContext'
import { daysUntil, formatDateTime } from '@/lib/utils'
import { fetchInventorySummaries } from '@/services/inventoryService'
import { fetchOrders } from '@/services/orderService'
import { fetchActivityLogs, fetchDailyReport } from '@/services/reportService'

function isoDateDaysAgo(days: number): string {
  const d = new Date(Date.now() - days * 86400000)
  return d.toISOString().slice(0, 10)
}

export function DashboardPage() {
  const { activeStore, canViewReports, canManageRestocking } = useAuth()
  const [trendDays, setTrendDays] = useState<number>(7)
  const todayStr = new Date().toISOString().slice(0, 10)

  const { data: inventory = [], isLoading: invLoading } = useQuery({
    queryKey: ['inventory', activeStore?.id],
    enabled: Boolean(activeStore?.id),
    queryFn: () =>
      fetchInventorySummaries(activeStore!.id, activeStore?.expiry_warning_days_near ?? 3),
  })

  const { data: orders = [], isLoading: ordLoading } = useQuery({
    queryKey: ['orders', activeStore?.id],
    enabled: Boolean(activeStore?.id),
    queryFn: () => fetchOrders(activeStore!.id),
  })

  const { data: todayReport } = useQuery({
    queryKey: ['daily-report', activeStore?.id, todayStr, todayStr],
    enabled: Boolean(activeStore?.id && canViewReports),
    queryFn: () => fetchDailyReport(activeStore!.id, todayStr, todayStr),
  })

  const { data: trendReport } = useQuery({
    queryKey: ['daily-report', activeStore?.id, isoDateDaysAgo(trendDays - 1), todayStr],
    enabled: Boolean(activeStore?.id && canViewReports),
    queryFn: () =>
      fetchDailyReport(activeStore!.id, isoDateDaysAgo(trendDays - 1), todayStr),
  })

  const { data: activity = [] } = useQuery({
    queryKey: ['activity', activeStore?.id],
    enabled: Boolean(activeStore?.id),
    queryFn: () => fetchActivityLogs(activeStore!.id),
  })

  const stats = useMemo(() => {
    const active = inventory.filter((s) => s.product.active)
    const availableUnits = active.reduce((sum, s) => sum + s.availableStock, 0)
    const lowStock = active.filter((s) => s.status === 'Low Stock')
    const outOfStock = active.filter((s) => s.status === 'Out of Stock' || s.status === 'Expired')
    const expiringSoon = active.filter((s) => {
      const d = daysUntil(s.nearestExpiry)
      return d !== null && d > 0 && d <= (activeStore?.expiry_warning_days_near ?? 3)
    })
    const healthy = active.filter((s) => s.status === 'In Stock')

    const incomingCount = orders.filter((o) => o.status === 'incoming').length
    const packingCount = orders.filter((o) => o.status === 'packing').length
    const packedCount = orders.filter((o) => o.status === 'packed').length
    const outDeliveryCount = orders.filter((o) => o.status === 'out_for_delivery').length
    const deliveredCount = orders.filter((o) => o.status === 'delivered').length

    return {
      activeCount: active.length,
      availableUnits,
      lowStock,
      outOfStock,
      expiringSoon,
      healthyCount: healthy.length,
      incomingCount,
      packingCount,
      packedCount,
      outDeliveryCount,
      deliveredCount,
      awaitingPacking: incomingCount + packingCount,
    }
  }, [inventory, orders, activeStore?.expiry_warning_days_near])

  const attentionItems = useMemo(() => {
    return inventory
      .filter(
        (s) =>
          s.product.active &&
          (s.status === 'Out of Stock' ||
            s.status === 'Low Stock' ||
            s.status === 'Expiring Soon' ||
            s.status === 'Expired')
      )
      .slice(0, 7)
  }, [inventory])

  const loading = !activeStore || invLoading || ordLoading

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-xl font-semibold tracking-tight text-[#24332C]">
            Operations Dashboard
          </h1>
          <p className="text-xs text-[#69776F]">
            Live dark-store inventory health, FEFO expiry risk, and fulfillment throughput.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button asChild variant="outline" size="sm">
            <Link to="/orders">
              <ClipboardList className="h-3.5 w-3.5" /> Incoming Orders
            </Link>
          </Button>
          {canManageRestocking && (
            <Button asChild size="sm">
              <Link to="/restocking">
                <RefreshCw className="h-3.5 w-3.5" /> Restock Queue
              </Link>
            </Button>
          )}
        </div>
      </div>

      {/* Key Operational Indicators */}
      {loading ? (
        <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
          {Array.from({ length: 8 }).map((_, i) => (
            <Skeleton key={i} className="h-24 w-full" />
          ))}
        </div>
      ) : (
        <div className="grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-4">
          <KpiCard
            label="Active Products"
            value={stats.activeCount}
            icon={<ShoppingBag className="h-4 w-4 text-[#278765]" />}
          />
          <KpiCard
            label="Available Stock"
            value={stats.availableUnits}
            sub="Eligible FEFO units"
            icon={<Boxes className="h-4 w-4 text-[#218C5B]" />}
          />
          <KpiCard
            label="Incoming Orders"
            value={stats.incomingCount}
            sub={`${stats.awaitingPacking} awaiting packing`}
            icon={<ClipboardList className="h-4 w-4 text-[#5286C1]" />}
          />
          <KpiCard
            label="Orders Awaiting Packing"
            value={stats.awaitingPacking}
            icon={<PackageCheck className="h-4 w-4 text-[#B7791F]" />}
          />
          <KpiCard
            label="Low-Stock Products"
            value={stats.lowStock.length + stats.outOfStock.length}
            tone={stats.lowStock.length + stats.outOfStock.length > 0 ? 'warning' : 'neutral'}
            icon={<AlertTriangle className="h-4 w-4 text-[#B7791F]" />}
          />
          <KpiCard
            label="Nearing Expiry"
            value={stats.expiringSoon.length}
            sub={`Within ${activeStore?.expiry_warning_days_near ?? 3} days`}
            tone={stats.expiringSoon.length > 0 ? 'warning' : 'neutral'}
            icon={<Clock className="h-4 w-4 text-[#B7791F]" />}
          />
          <KpiCard
            label="Today's Sold Units"
            value={canViewReports ? todayReport?.summary.sold_units ?? 0 : '—'}
            sub="Delivered orders"
            icon={<TrendingUp className="h-4 w-4 text-[#218C5B]" />}
          />
          <KpiCard
            label="Today's Wasted Units"
            value={canViewReports ? todayReport?.summary.wasted_units ?? 0 : '—'}
            tone={
              canViewReports && (todayReport?.summary.wasted_units ?? 0) > 0 ? 'danger' : 'neutral'
            }
            icon={<Trash2 className="h-4 w-4 text-[#DC5656]" />}
          />
        </div>
      )}

      {/* Section A & B: Order Fulfillment + Inventory Health */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle>Order Fulfillment Overview</CardTitle>
            <CardDescription>Live stage counts across the dark-store pipeline</CardDescription>
          </CardHeader>
          <CardContent className="grid grid-cols-2 gap-2.5 sm:grid-cols-5">
            {[
              { label: 'Incoming', count: stats.incomingCount, bg: 'bg-[#EEF4FB] text-[#5286C1]' },
              { label: 'Packing', count: stats.packingCount, bg: 'bg-[#FEF6E7] text-[#B7791F]' },
              { label: 'Packed', count: stats.packedCount, bg: 'bg-[#E9F5EC] text-[#218C5B]' },
              { label: 'Dispatch', count: stats.outDeliveryCount, bg: 'bg-[#F4F1FA] text-[#6E59A5]' },
              { label: 'Delivered', count: stats.deliveredCount, bg: 'bg-[#F0F4F1] text-[#24332C]' },
            ].map((stage) => (
              <div key={stage.label} className={`rounded-[10px] p-3 text-center ${stage.bg}`}>
                <div className="text-lg font-semibold tabular-nums">{stage.count}</div>
                <div className="text-[11px] font-medium">{stage.label}</div>
              </div>
            ))}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Inventory Health</CardTitle>
            <CardDescription>SKU distribution by availability & expiry risk</CardDescription>
          </CardHeader>
          <CardContent className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
            <div className="rounded-[10px] bg-[#E9F5EC] p-3 text-center text-[#218C5B]">
              <div className="text-lg font-semibold tabular-nums">{stats.healthyCount}</div>
              <div className="text-[11px] font-medium">Healthy Stock</div>
            </div>
            <div className="rounded-[10px] bg-[#FEF6E7] p-3 text-center text-[#B7791F]">
              <div className="text-lg font-semibold tabular-nums">{stats.lowStock.length}</div>
              <div className="text-[11px] font-medium">Low Stock</div>
            </div>
            <div className="rounded-[10px] bg-[#FDF0F0] p-3 text-center text-[#DC5656]">
              <div className="text-lg font-semibold tabular-nums">{stats.outOfStock.length}</div>
              <div className="text-[11px] font-medium">Out of Stock</div>
            </div>
            <div className="rounded-[10px] bg-[#FEF6E7] p-3 text-center text-[#B7791F]">
              <div className="text-lg font-semibold tabular-nums">{stats.expiringSoon.length}</div>
              <div className="text-[11px] font-medium">Expiring Soon</div>
            </div>
          </CardContent>
        </Card>
      </div>

      {/* Section C: Sales & Wastage Trends */}
      {canViewReports && (
        <Card>
          <CardHeader className="flex flex-row items-center justify-between space-y-0">
            <div>
              <CardTitle>Sales & Wastage Trends</CardTitle>
              <CardDescription>
                Actual daily sold units (delivered) vs. recorded wasted units
              </CardDescription>
            </div>
            <NativeSelect
              aria-label="Select trend date range"
              value={String(trendDays)}
              onChange={(e) => setTrendDays(Number(e.target.value))}
              className="w-36"
            >
              <option value="7">Last 7 days</option>
              <option value="14">Last 14 days</option>
              <option value="30">Last 30 days</option>
            </NativeSelect>
          </CardHeader>
          <CardContent className="h-64">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={trendReport?.daily_series ?? []}>
                <CartesianGrid strokeDasharray="3 3" stroke="#E2E8E4" vertical={false} />
                <XAxis
                  dataKey="report_date"
                  tick={{ fontSize: 11, fill: '#69776F' }}
                  tickFormatter={(v: string) => v.slice(5)}
                />
                <YAxis tick={{ fontSize: 11, fill: '#69776F' }} allowDecimals={false} />
                <Tooltip
                  contentStyle={{
                    borderRadius: '10px',
                    border: '1px solid #E2E8E4',
                    fontSize: '12px',
                  }}
                />
                <Legend wrapperStyle={{ fontSize: '12px' }} />
                <Bar dataKey="sold_units" name="Sold Units" fill="#278765" radius={[4, 4, 0, 0]} />
                <Bar
                  dataKey="wasted_units"
                  name="Wasted Units"
                  fill="#DC5656"
                  radius={[4, 4, 0, 0]}
                />
              </BarChart>
            </ResponsiveContainer>
          </CardContent>
        </Card>
      )}

      {/* Section D & E: Immediate Attention + Recent Activity */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <Card>
          <CardHeader className="flex flex-row items-center justify-between space-y-0">
            <div>
              <CardTitle>Products Requiring Immediate Attention</CardTitle>
              <CardDescription>Low stock, out of stock, or near-expiry SKUs</CardDescription>
            </div>
            <Link
              to="/inventory"
              className="inline-flex items-center gap-1 text-xs font-medium text-[#278765] hover:underline"
            >
              View all <ArrowRight className="h-3 w-3" />
            </Link>
          </CardHeader>
          <CardContent>
            {attentionItems.length === 0 ? (
              <p className="py-6 text-center text-xs text-[#69776F]">
                No SKUs currently require immediate action.
              </p>
            ) : (
              <ul className="divide-y divide-[#E2E8E4]">
                {attentionItems.map((s) => (
                  <li key={s.product.id} className="flex items-center justify-between py-2.5">
                    <div className="min-w-0">
                      <div className="truncate text-sm font-medium text-[#24332C]">
                        {s.product.name}
                      </div>
                      <div className="text-xs text-[#69776F] tabular-nums">
                        Avail: {s.availableStock} / Threshold: {s.product.reorder_threshold}
                      </div>
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      <Badge
                        variant={
                          s.status === 'Out of Stock' || s.status === 'Expired'
                            ? 'danger'
                            : 'warning'
                        }
                      >
                        {s.status}
                      </Badge>
                      {canManageRestocking && (
                        <Button asChild size="sm" variant="soft" className="h-7 text-xs">
                          <Link to={`/restocking?productId=${s.product.id}`}>Restock</Link>
                        </Button>
                      )}
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="flex flex-row items-center justify-between space-y-0">
            <div>
              <CardTitle>Recent Operational Activity</CardTitle>
              <CardDescription>Audited events across orders, stock, and waste</CardDescription>
            </div>
            <Link
              to="/activity"
              className="inline-flex items-center gap-1 text-xs font-medium text-[#278765] hover:underline"
            >
              Full log <ArrowRight className="h-3 w-3" />
            </Link>
          </CardHeader>
          <CardContent>
            {activity.length === 0 ? (
              <p className="py-6 text-center text-xs text-[#69776F]">No activity logged yet.</p>
            ) : (
              <ul className="divide-y divide-[#E2E8E4]">
                {activity.slice(0, 7).map((a) => (
                  <li key={a.id} className="flex items-center justify-between py-2.5 text-xs">
                    <div className="min-w-0">
                      <span className="font-medium capitalize text-[#24332C]">
                        {a.action.replace(/_/g, ' ')}
                      </span>{' '}
                      <span className="text-[#69776F]">
                        by {a.actor?.full_name ?? 'System'}
                      </span>
                    </div>
                    <span className="shrink-0 text-[#69776F] tabular-nums">
                      {formatDateTime(a.created_at, activeStore?.timezone)}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </CardContent>
        </Card>
      </div>
    </div>
  )
}

function KpiCard({
  label,
  value,
  sub,
  icon,
  tone = 'neutral',
}: {
  label: string
  value: number | string
  sub?: string
  icon: React.ReactNode
  tone?: 'neutral' | 'warning' | 'danger'
}) {
  const borderClass =
    tone === 'danger'
      ? 'border-[#F5C6C6]'
      : tone === 'warning'
        ? 'border-[#F6DFB0]'
        : 'border-[#E2E8E4]'

  return (
    <Card className={borderClass}>
      <CardContent className="p-4">
        <div className="flex items-center justify-between">
          <span className="text-xs font-medium text-[#69776F]">{label}</span>
          <span className="flex h-7 w-7 items-center justify-center rounded-[8px] bg-[#F7F9F7]">
            {icon}
          </span>
        </div>
        <div className="mt-2 text-2xl font-semibold tracking-tight tabular-nums text-[#24332C]">
          {value}
        </div>
        {sub && <div className="mt-0.5 text-[11px] text-[#69776F]">{sub}</div>}
      </CardContent>
    </Card>
  )
}
