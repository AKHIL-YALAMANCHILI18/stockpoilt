import { useEffect, useRef, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { useQuery } from '@tanstack/react-query'
import { Box, ClipboardList, Layers, Package, Search, Truck } from 'lucide-react'
import { useAuth } from '@/contexts/AuthContext'
import { supabase } from '@/lib/supabase'

interface SearchResult {
  id: string
  category: 'Product' | 'Batch' | 'Order' | 'Supplier' | 'Purchase Order'
  title: string
  subtitle: string
  href: string
}

export function GlobalSearch() {
  const { activeStore } = useAuth()
  const navigate = useNavigate()
  const [query, setQuery] = useState('')
  const [debounced, setDebounced] = useState('')
  const [open, setOpen] = useState(false)
  const [selectedIdx, setSelectedIdx] = useState(0)
  const containerRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    const t = setTimeout(() => setDebounced(query.trim()), 220)
    return () => clearTimeout(t)
  }, [query])

  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setOpen(false)
      }
    }
    document.addEventListener('mousedown', handleClickOutside)
    return () => document.removeEventListener('mousedown', handleClickOutside)
  }, [])

  const { data: results = [] } = useQuery({
    queryKey: ['global-search', activeStore?.id, debounced],
    enabled: Boolean(activeStore?.id && debounced.length >= 2 && supabase),
    queryFn: async (): Promise<SearchResult[]> => {
      if (!supabase || !activeStore) return []
      const q = `%${debounced}%`
      const [prods, batches, orders, suppliers, pos] = await Promise.all([
        supabase
          .from('products')
          .select('id, name, sku')
          .eq('store_id', activeStore.id)
          .or(`name.ilike.${q},sku.ilike.${q}`)
          .limit(4),
        supabase
          .from('inventory_batches')
          .select('id, batch_code, product:products(name)')
          .eq('store_id', activeStore.id)
          .ilike('batch_code', q)
          .limit(4),
        supabase
          .from('orders')
          .select('id, order_number, customer_name, status')
          .eq('store_id', activeStore.id)
          .or(`order_number.ilike.${q},customer_name.ilike.${q}`)
          .limit(4),
        supabase
          .from('suppliers')
          .select('id, name, contact_name')
          .eq('store_id', activeStore.id)
          .ilike('name', q)
          .limit(3),
        supabase
          .from('purchase_orders')
          .select('id, po_number, status')
          .eq('store_id', activeStore.id)
          .ilike('po_number', q)
          .limit(3),
      ])

      const list: SearchResult[] = []
      prods.data?.forEach((p) =>
        list.push({
          id: `p-${p.id}`,
          category: 'Product',
          title: p.name,
          subtitle: `SKU: ${p.sku}`,
          href: `/inventory?search=${encodeURIComponent(p.sku)}`,
        })
      )
      batches.data?.forEach((b) => {
        const prod = Array.isArray(b.product) ? b.product[0] : b.product
        list.push({
          id: `b-${b.id}`,
          category: 'Batch',
          title: b.batch_code,
          subtitle: prod?.name ?? 'Inventory batch',
          href: `/inventory?search=${encodeURIComponent(b.batch_code)}`,
        })
      })
      orders.data?.forEach((o) =>
        list.push({
          id: `o-${o.id}`,
          category: 'Order',
          title: o.order_number,
          subtitle: `${o.customer_name} • ${o.status.replace(/_/g, ' ')}`,
          href: `/orders?search=${encodeURIComponent(o.order_number)}`,
        })
      )
      suppliers.data?.forEach((s) =>
        list.push({
          id: `s-${s.id}`,
          category: 'Supplier',
          title: s.name,
          subtitle: s.contact_name,
          href: '/suppliers',
        })
      )
      pos.data?.forEach((po) =>
        list.push({
          id: `po-${po.id}`,
          category: 'Purchase Order',
          title: po.po_number,
          subtitle: `Status: ${po.status.replace(/_/g, ' ')}`,
          href: '/restocking',
        })
      )
      return list
    },
  })

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (!open || results.length === 0) return
    if (e.key === 'ArrowDown') {
      e.preventDefault()
      setSelectedIdx((i) => (i + 1) % results.length)
    } else if (e.key === 'ArrowUp') {
      e.preventDefault()
      setSelectedIdx((i) => (i - 1 + results.length) % results.length)
    } else if (e.key === 'Enter') {
      e.preventDefault()
      const chosen = results[selectedIdx]
      if (chosen) {
        navigate(chosen.href)
        setOpen(false)
        setQuery('')
      }
    } else if (e.key === 'Escape') {
      setOpen(false)
    }
  }

  const iconFor = (cat: SearchResult['category']) => {
    switch (cat) {
      case 'Product':
        return <Package className="h-3.5 w-3.5 text-[#278765]" />
      case 'Batch':
        return <Layers className="h-3.5 w-3.5 text-[#5286C1]" />
      case 'Order':
        return <ClipboardList className="h-3.5 w-3.5 text-[#B7791F]" />
      case 'Supplier':
        return <Truck className="h-3.5 w-3.5 text-[#69776F]" />
      case 'Purchase Order':
        return <Box className="h-3.5 w-3.5 text-[#218C5B]" />
    }
  }

  return (
    <div ref={containerRef} className="relative w-full max-w-xs sm:max-w-sm">
      <div className="relative">
        <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#69776F]" />
        <input
          type="search"
          aria-label="Global search"
          placeholder="Search SKUs, batches, orders..."
          value={query}
          onChange={(e) => {
            setQuery(e.target.value)
            setOpen(true)
            setSelectedIdx(0)
          }}
          onFocus={() => setOpen(true)}
          onKeyDown={handleKeyDown}
          className="h-9 w-full rounded-[10px] border border-[#E2E8E4] bg-[#F7F9F7] pl-9 pr-3 text-sm text-[#24332C] placeholder:text-[#69776F]/75 focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#278765]/30 focus:border-[#278765]"
        />
      </div>

      {open && debounced.length >= 2 && (
        <div className="absolute left-0 right-0 top-11 z-50 rounded-[12px] border border-[#E2E8E4] bg-white p-1.5 shadow-lg">
          {results.length === 0 ? (
            <div className="px-3 py-4 text-center text-xs text-[#69776F]">
              No matching records for "{debounced}"
            </div>
          ) : (
            <ul role="listbox" className="max-h-72 overflow-y-auto divide-y divide-[#F0F4F1]">
              {results.map((item, idx) => (
                <li key={item.id}>
                  <button
                    type="button"
                    onClick={() => {
                      navigate(item.href)
                      setOpen(false)
                      setQuery('')
                    }}
                    className={`flex w-full items-center gap-3 rounded-[8px] px-3 py-2 text-left text-sm transition-colors ${
                      idx === selectedIdx ? 'bg-[#E9F5EC]/70' : 'hover:bg-[#F7F9F7]'
                    }`}
                  >
                    <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-[8px] bg-[#F0F4F1]">
                      {iconFor(item.category)}
                    </span>
                    <div className="min-w-0 flex-1">
                      <div className="truncate font-medium text-[#24332C]">{item.title}</div>
                      <div className="truncate text-xs text-[#69776F]">
                        {item.category} • {item.subtitle}
                      </div>
                    </div>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
    </div>
  )
}
