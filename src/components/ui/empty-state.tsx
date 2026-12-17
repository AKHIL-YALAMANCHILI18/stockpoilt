import React from 'react'
import { cn } from '@/lib/utils'

interface EmptyStateProps {
  icon: React.ReactNode
  title: string
  description: string
  action?: React.ReactNode
  className?: string
}

export function EmptyState({ icon, title, description, action, className }: EmptyStateProps) {
  return (
    <div
      className={cn(
        'flex flex-col items-center justify-center rounded-[12px] border border-dashed border-[#E2E8E4] bg-white px-6 py-12 text-center',
        className
      )}
    >
      <div className="mb-3 flex h-11 w-11 items-center justify-center rounded-full bg-[#F0F4F1] text-[#69776F]">
        {icon}
      </div>
      <h4 className="text-sm font-semibold text-[#24332C]">{title}</h4>
      <p className="mt-1 max-w-sm text-xs text-[#69776F]">{description}</p>
      {action && <div className="mt-4">{action}</div>}
    </div>
  )
}
