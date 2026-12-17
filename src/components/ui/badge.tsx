import * as React from 'react'
import { cva, type VariantProps } from 'class-variance-authority'
import { cn } from '@/lib/utils'

const badgeVariants = cva(
  'inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-xs font-medium border transition-colors',
  {
    variants: {
      variant: {
        neutral: 'bg-[#F0F4F1] text-[#24332C] border-[#E2E8E4]',
        success: 'bg-[#E9F5EC] text-[#218C5B] border-[#C5E4CE]',
        warning: 'bg-[#FEF6E7] text-[#B7791F] border-[#F6DFB0]',
        danger: 'bg-[#FDF0F0] text-[#DC5656] border-[#F5C6C6]',
        info: 'bg-[#EEF4FB] text-[#5286C1] border-[#C8DDF3]',
        purple: 'bg-[#F4F1FA] text-[#6E59A5] border-[#DDD5EE]',
      },
    },
    defaultVariants: {
      variant: 'neutral',
    },
  }
)

export interface BadgeProps
  extends React.HTMLAttributes<HTMLSpanElement>,
    VariantProps<typeof badgeVariants> {}

export function Badge({ className, variant, ...props }: BadgeProps) {
  return <span className={cn(badgeVariants({ variant }), className)} {...props} />
}
