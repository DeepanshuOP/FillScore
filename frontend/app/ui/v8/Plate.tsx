import type { ReactNode } from 'react'
import { cn } from '../../../lib/utils'

/** A grey plate (radius 28, a 1 px hairline) that a product window sits on. Padding is 12 px on a phone and 32 px from 1200 px up. */
export function Plate({ children, className }: { children: ReactNode; className?: string }) {
  return <div className={cn('v8-plate', className)}>{children}</div>
}
