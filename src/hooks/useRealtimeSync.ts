import { useEffect } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { isSupabaseConfigured, supabase } from '@/lib/supabase'

export function useRealtimeSync(storeId: string | undefined) {
  const queryClient = useQueryClient()

  useEffect(() => {
    if (!storeId || !supabase || !isSupabaseConfigured) return

    const channel = supabase
      .channel(`store-ops-${storeId}`)
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'inventory_batches', filter: `store_id=eq.${storeId}` },
        () => {
          queryClient.invalidateQueries({ queryKey: ['inventory', storeId] })
          queryClient.invalidateQueries({ queryKey: ['dashboard', storeId] })
          queryClient.invalidateQueries({ queryKey: ['expiry', storeId] })
        }
      )
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'orders', filter: `store_id=eq.${storeId}` },
        () => {
          queryClient.invalidateQueries({ queryKey: ['orders', storeId] })
          queryClient.invalidateQueries({ queryKey: ['dashboard', storeId] })
        }
      )
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'alerts', filter: `store_id=eq.${storeId}` },
        () => {
          queryClient.invalidateQueries({ queryKey: ['alerts', storeId] })
          queryClient.invalidateQueries({ queryKey: ['dashboard', storeId] })
        }
      )
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'purchase_orders', filter: `store_id=eq.${storeId}` },
        () => {
          queryClient.invalidateQueries({ queryKey: ['purchase_orders', storeId] })
        }
      )
      .subscribe()

    return () => {
      supabase?.removeChannel(channel)
    }
  }, [storeId, queryClient])
}
