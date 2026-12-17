import { useMemo, useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { BarChart3, Download, Printer } from 'lucide-react'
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
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { EmptyState } from '@/components/ui/empty-state'
import { Input } from '@/components/ui/input'
import { NativeSelect } from '@/components/ui/select'
import { Skeleton } from '@/components/ui/skeleton'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table'
import { useAuth } from '@/contexts/AuthContext'
import { downloadCsv, formatCurrency } from '@/lib/utils'
import { fetchInventorySummaries } from '@/services/inventoryService'
import { fetchDailyReport } from '@/services/reportService'

type DatePreset = 'today' | 'yesterday' | '7d' | '30d' | 'custom'

function getKolkataDateStr(offsetDays = 0): string {
  const target = new Date(Date.now() + offsetDays * 86400000)
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Kolkata',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(target)
}

export function ReportsPage() {
  const { activeStore } = useAuth()
  const [preset, setPreset] = useState<DatePreset>('today')
  const [customStart, setCustomStart] = useState(() => getKolkataDateStr(-6))
  const [customEnd, setCustomEnd] = useState(() => getKolkataDateStr(0))

  const { startDate, endDate } = useMemo(() => {
    const today = getKolkataDateStr(0)
    if (preset === 'today') return { startDate: today, endDate: today }
    if (preset === 'yesterday') {
      const y = getKolkataDateStr(-1)
      return { startDate: y, endDate: y }
    }
    if (preset === '7d') return { startDate: getKolkataDateStr(-6), endDate: today }
    if (preset === '30d') return { startDate: getKolkataDateStr(-29), endDate: today }
    return { startDate: customStart, endDate: customEnd }
  }, [preset, customStart, customEnd])

  const { data: report, isLoading } = useQuery({
    queryKey: ['daily-report', activeStore?.id, startDate, endDate],
    enabled: Boolean(activeStore?.id && startDate && endDate),
    queryFn: () => fetchDailyReport(activeStore!.id, startDate, endDate),
  })

  const { data: inventory = [] } = useQuery({
    queryKey: ['inventory', activeStore?.id],
    enabled: Boolean(activeStore?.id),
    queryFn: () => fetchInventorySummaries(activeStore!.id),
  })

  const inventoryMetrics = useMemo(() => {
    let totalValue = 0
    let totalAvail = 0
    let totalReserved = 0
    for (const s of inventory) {
      totalAvail += s.availableStock
      totalReserved += s.reservedStock
      for (const b of s.batches) {
        totalValue += b.quantity_on_hand * b.unit_cost
      }
    }
    return { totalValue, totalAvail, totalReserved }
  }, [inventory])

  const exportSalesWasteCsv = () => {
    if (!report) return
    downloadCsv(
      `stockpilot-daily-report-${startDate}-to-${endDate}.csv`,
      ['SKU', 'Product', 'Category', 'Sold Units', 'Sales Revenue', 'Wasted Units', 'Waste Cost'],
      report.product_breakdown.map((r) => [
        r.sku,
        r.product_name,
        r.category_name,
        r.sold_units,
        r.sales_revenue,
        r.wasted_units,
        r.waste_cost,
      ]),
      [
        `Store: ${report.store_name}`,
        `Date Range: ${startDate} to ${endDate} (${report.timezone})`,
        `Generated: ${new Date().toISOString()}`,
        `Total Sold Units: ${report.summary.sold_units} | Total Wasted Units: ${report.summary.wasted_units}`,
      ]
    )
    toast.success('Daily sales & waste report exported')
  }

  const exportInventoryCsv = () => {
    downloadCsv(
      `stockpilot-inventory-report-${getKolkataDateStr(0)}.csv`,
      ['SKU', 'Product', 'Category', 'Physical', 'Reserved', 'Available', 'Nearest Expiry', 'Status'],
      inventory.map((s) => [
        s.product.sku,
        s.product.name,
        s.product.category?.name ?? '',
        s.physicalStock,
        s.reservedStock,
        s.availableStock,
        s.nearestExpiry ?? 'Non-perishable',
        s.status,
      ]),
      [`Store: ${activeStore?.name ?? ''}`, `Generated: ${new Date().toISOString()}`]
    )
    toast.success('Inventory report exported')
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-xl font-semibold tracking-tight text-[#24332C]">
            Daily Reports & Analytics
          </h1>
          <p className="text-xs text-[#69776F]">
            Sales counted on completed delivery; wastage counted on recorded disposal events (
            {activeStore?.timezone ?? 'Asia/Kolkata'}).
          </p>
        </div>
        <div className="no-print flex flex-wrap gap-2">
          <Button variant="outline" size="sm" onClick={exportInventoryCsv}>
            <Download className="h-3.5 w-3.5" /> Inventory CSV
          </Button>
          <Button variant="outline" size="sm" onClick={exportSalesWasteCsv} disabled={!report}>
            <Download className="h-3.5 w-3.5" /> Sales & Waste CSV
          </Button>
          <Button size="sm" onClick={() => window.print()}>
            <Printer className="h-3.5 w-3.5" /> Print Summary
          </Button>
        </div>
      </div>

      {/* Date Range Controls */}
      <Card className="no-print">
        <CardContent className="p-4 flex flex-col gap-3 sm:flex-row sm:items-center">
          <NativeSelect
            aria-label="Report date preset"
            value={preset}
            onChange={(e) => setPreset(e.target.value as DatePreset)}
            className="sm:w-48"
          >
            <option value="today">Today</option>
            <option value="yesterday">Yesterday</option>
            <option value="7d">Last 7 days</option>
            <option value="30d">Last 30 days</option>
            <option value="custom">Custom date range</option>
          </NativeSelect>
          {preset === 'custom' && (
            <div className="flex items-center gap-2">
              <Input
                type="date"
                aria-label="Start date"
                value={customStart}
                onChange={(e) => setCustomStart(e.target.value)}
                className="w-40"
              />
              <span className="text-xs text-[#69776F]">to</span>
              <Input
                type="date"
                aria-label="End date"
                value={customEnd}
                onChange={(e) => setCustomEnd(e.target.value)}
                className="w-40"
              />
            </div>
          )}
          <div className="text-xs text-[#69776F] sm:ml-auto tabular-nums">
            Showing: <strong>{startDate}</strong> to <strong>{endDate}</strong>
          </div>
        </CardContent>
      </Card>

      {isLoading ? (
        <Skeleton className="h-64 w-full" />
      ) : (
        <>
          {/* Summary KPIs */}
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
            <SummaryStat label="Units Sold" value={report?.summary.sold_units ?? 0} />
            <SummaryStat
              label="Sales Revenue"
              value={formatCurrency(report?.summary.sales_revenue ?? 0, activeStore?.currency)}
            />
            <SummaryStat
              label="Units Wasted"
              value={report?.summary.wasted_units ?? 0}
              danger={(report?.summary.wasted_units ?? 0) > 0}
            />
            <SummaryStat
              label="Waste Cost"
              value={formatCurrency(report?.summary.waste_cost ?? 0, activeStore?.currency)}
              danger={(report?.summary.waste_cost ?? 0) > 0}
            />
            <SummaryStat label="Orders Delivered" value={report?.summary.orders_delivered ?? 0} />
            <SummaryStat
              label="Stock Valuation"
              value={formatCurrency(inventoryMetrics.totalValue, activeStore?.currency)}
            />
          </div>

          {/* Trend Chart */}
          {report && report.daily_series.length > 1 && (
            <Card>
              <CardHeader>
                <CardTitle>Daily Sold vs. Wasted Units</CardTitle>
              </CardHeader>
              <CardContent className="h-64">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={report.daily_series}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#E2E8E4" vertical={false} />
                    <XAxis
                      dataKey="report_date"
                      tick={{ fontSize: 11, fill: '#69776F' }}
                      tickFormatter={(v: string) => v.slice(5)}
                    />
                    <YAxis tick={{ fontSize: 11, fill: '#69776F' }} allowDecimals={false} />
                    <Tooltip />
                    <Legend />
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

          {/* Product-wise Breakdown */}
          <Card>
            <CardHeader>
              <CardTitle>Product-Wise Sold & Wasted Breakdown</CardTitle>
              <CardDescription>
                Revenue is computed from historical order-item unit price snapshots.
              </CardDescription>
            </CardHeader>
            {!report || report.product_breakdown.length === 0 ? (
              <CardContent>
                <EmptyState
                  icon={<BarChart3 className="h-5 w-5" />}
                  title="No sales or waste events in this period"
                  description="Deliver an order or record wastage to see product-level metrics."
                />
              </CardContent>
            ) : (
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Product</TableHead>
                    <TableHead>SKU</TableHead>
                    <TableHead>Category</TableHead>
                    <TableHead className="text-right">Sold Units</TableHead>
                    <TableHead className="text-right">Revenue</TableHead>
                    <TableHead className="text-right">Wasted Units</TableHead>
                    <TableHead className="text-right">Waste Cost</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {report.product_breakdown.map((row) => (
                    <TableRow key={row.product_id}>
                      <TableCell className="font-medium">{row.product_name}</TableCell>
                      <TableCell className="font-mono text-xs text-[#69776F]">{row.sku}</TableCell>
                      <TableCell className="text-xs">{row.category_name}</TableCell>
                      <TableCell className="text-right tabular-nums font-medium text-[#218C5B]">
                        {row.sold_units}
                      </TableCell>
                      <TableCell className="text-right tabular-nums">
                        {formatCurrency(row.sales_revenue, activeStore?.currency)}
                      </TableCell>
                      <TableCell className="text-right tabular-nums font-medium text-[#DC5656]">
                        {row.wasted_units}
                      </TableCell>
                      <TableCell className="text-right tabular-nums text-[#DC5656]">
                        {formatCurrency(row.waste_cost, activeStore?.currency)}
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            )}
          </Card>
        </>
      )}
    </div>
  )
}

function SummaryStat({
  label,
  value,
  danger = false,
}: {
  label: string
  value: string | number
  danger?: boolean
}) {
  return (
    <Card className={danger ? 'border-[#F5C6C6]' : undefined}>
      <CardContent className="p-4">
        <div className="text-xs text-[#69776F]">{label}</div>
        <div
          className={`mt-1 text-lg font-semibold tabular-nums ${
            danger ? 'text-[#DC5656]' : 'text-[#24332C]'
          }`}
        >
          {value}
        </div>
      </CardContent>
    </Card>
  )
}
