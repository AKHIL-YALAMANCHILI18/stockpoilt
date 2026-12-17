import { useQuery } from '@tanstack/react-query'
import { Activity } from 'lucide-react'
import { Badge } from '@/components/ui/badge'
import { Card, CardContent } from '@/components/ui/card'
import { EmptyState } from '@/components/ui/empty-state'
import { Skeleton } from '@/components/ui/skeleton'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table'
import { useAuth } from '@/contexts/AuthContext'
import { formatDateTime } from '@/lib/utils'
import { fetchActivityLogs } from '@/services/reportService'

export function ActivityPage() {
  const { activeStore } = useAuth()

  const { data: logs = [], isLoading } = useQuery({
    queryKey: ['activity', activeStore?.id],
    enabled: Boolean(activeStore?.id),
    queryFn: () => fetchActivityLogs(activeStore!.id),
  })

  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-xl font-semibold tracking-tight text-[#24332C]">Activity History</h1>
        <p className="text-xs text-[#69776F]">
          Immutable operational audit trail for orders, stock receipts, adjustments, and waste.
        </p>
      </div>

      <Card>
        {isLoading ? (
          <CardContent className="p-6 space-y-3">
            {Array.from({ length: 6 }).map((_, i) => (
              <Skeleton key={i} className="h-10 w-full" />
            ))}
          </CardContent>
        ) : logs.length === 0 ? (
          <EmptyState
            icon={<Activity className="h-5 w-5" />}
            title="No activity recorded yet"
            description="Operational events will appear here as your team processes orders and stock."
          />
        ) : (
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Action</TableHead>
                <TableHead>Employee</TableHead>
                <TableHead>Entity</TableHead>
                <TableHead>Details</TableHead>
                <TableHead>Timestamp</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {logs.map((log) => (
                <TableRow key={log.id}>
                  <TableCell>
                    <Badge variant="neutral" className="capitalize">
                      {log.action.replace(/_/g, ' ')}
                    </Badge>
                  </TableCell>
                  <TableCell className="text-sm">{log.actor?.full_name ?? 'System'}</TableCell>
                  <TableCell className="text-xs capitalize text-[#69776F]">
                    {log.entity_type.replace(/_/g, ' ')}
                  </TableCell>
                  <TableCell className="font-mono text-xs text-[#69776F] max-w-xs truncate">
                    {JSON.stringify(log.metadata)}
                  </TableCell>
                  <TableCell className="text-xs text-[#69776F] whitespace-nowrap">
                    {formatDateTime(log.created_at, activeStore?.timezone)}
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        )}
      </Card>
    </div>
  )
}
