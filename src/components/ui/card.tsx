import { forwardRef, type HTMLAttributes } from 'react'
export const Card = forwardRef<HTMLDivElement, HTMLAttributes<HTMLDivElement>>(
  ({ className, ...props }, ref) => <div ref={ref} className={`rounded-lg border ${className ?? ''}`} {...props} />
)
Card.displayName = 'Card'
