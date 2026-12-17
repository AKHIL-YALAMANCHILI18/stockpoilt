import * as React from 'react'
import { cn } from '@/lib/utils'

export const Input = React.forwardRef<HTMLInputElement, React.InputHTMLAttributes<HTMLInputElement>>(
  ({ className, type, ...props }, ref) => {
    return (
      <input
        type={type}
        className={cn(
          'flex h-9 w-full rounded-[10px] border border-[#E2E8E4] bg-white px-3 py-1.5 text-sm text-[#24332C] placeholder:text-[#69776F]/70 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#278765]/30 focus-visible:border-[#278765] disabled:cursor-not-allowed disabled:opacity-50',
          className
        )}
        ref={ref}
        {...props}
      />
    )
  }
)
Input.displayName = 'Input'

export const Textarea = React.forwardRef<
  HTMLTextAreaElement,
  React.TextareaHTMLAttributes<HTMLTextAreaElement>
>(({ className, ...props }, ref) => {
  return (
    <textarea
      className={cn(
        'flex min-h-[76px] w-full rounded-[10px] border border-[#E2E8E4] bg-white px-3 py-2 text-sm text-[#24332C] placeholder:text-[#69776F]/70 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#278765]/30 focus-visible:border-[#278765] disabled:cursor-not-allowed disabled:opacity-50',
        className
      )}
      ref={ref}
      {...props}
    />
  )
})
Textarea.displayName = 'Textarea'
