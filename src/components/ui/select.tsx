import * as React from 'react'
import { cn } from '@/lib/utils'

export const NativeSelect = React.forwardRef<
  HTMLSelectElement,
  React.SelectHTMLAttributes<HTMLSelectElement>
>(({ className, children, ...props }, ref) => (
  <select
    ref={ref}
    className={cn(
      'flex h-9 w-full rounded-[10px] border border-[#E2E8E4] bg-white px-3 py-1.5 text-sm text-[#24332C] transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#278765]/30 focus-visible:border-[#278765] disabled:cursor-not-allowed disabled:opacity-50',
      className
    )}
    {...props}
  >
    {children}
  </select>
))
NativeSelect.displayName = 'NativeSelect'
