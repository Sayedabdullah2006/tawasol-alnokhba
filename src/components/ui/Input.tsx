'use client'

import { cn } from '@/lib/utils'
import { type InputHTMLAttributes, forwardRef } from 'react'

interface InputProps extends InputHTMLAttributes<HTMLInputElement> {
  label?: string
  error?: string
}

const Input = forwardRef<HTMLInputElement, InputProps>(
  ({ label, error, className, id, ...props }, ref) => {
    return (
      <div className="flex flex-col gap-1.5">
        {label && (
          <label htmlFor={id} className="text-sm font-medium text-dark">
            {label}
          </label>
        )}
        <input
          ref={ref}
          id={id}
          className={cn(
            'w-full rounded-[var(--radius-md)] border bg-[var(--surface)] px-4 py-3 text-dark placeholder:text-muted/60',
            'focus:border-[var(--info)] focus:outline-none focus:ring-2 focus:ring-[var(--info-soft)]',
            'transition-all duration-200 min-h-[48px] text-[14px]',
            error ? 'border-[var(--danger)]' : 'border-[var(--hairline)]',
            className
          )}
          {...props}
        />
        {error && <p className="text-xs text-red-500">{error}</p>}
      </div>
    )
  }
)

Input.displayName = 'Input'
export default Input
