import { requireSupabase } from '@/lib/supabase'
import type { ActivityLog, DailyReportData, WasteRecord } from '@/types/database'

export async function fetchDailyReport(
  storeId: string,
  startDate: string,
  endDate: string
): Promise<DailyReportData> {
  const client = requireSupabase()
  const { data, error } = await client.rpc('generate_daily_report', {
    p_store_id: storeId,
    p_start_date: startDate,
    p_end_date: endDate,
  })
  if (error) throw error
  return data as DailyReportData
}

export async function fetchWasteRecords(storeId: string): Promise<WasteRecord[]> {
  const client = requireSupabase()
  const { data, error } = await client
    .from('waste_records')
    .select('*, product:products(name, sku, unit), batch:inventory_batches(batch_code), recorder:profiles(full_name)')
    .eq('store_id', storeId)
    .order('created_at', { ascending: false })
    .limit(100)
  if (error) throw error
  return (data as WasteRecord[]) ?? []
}

export async function fetchActivityLogs(storeId: string): Promise<ActivityLog[]> {
  const client = requireSupabase()
  const { data, error } = await client
    .from('activity_logs')
    .select('*, actor:profiles(full_name, email)')
    .eq('store_id', storeId)
    .order('created_at', { ascending: false })
    .limit(80)
  if (error) throw error
  return (data as ActivityLog[]) ?? []
}
