import type { ReactNode } from 'react'
import { cn } from '../../../lib/utils'

/** Browser chrome (three neutral dots and an address) around live product content. The window is the one object with a large shadow. */
export function AppWindow({ label, url, children, className, bodyClassName }: { label: string; url?: string; children: ReactNode; className?: string; bodyClassName?: string }) {
  return (
    <div role="group" aria-label={label} className={cn('v8-window', className)}>
      <div className="v8-window-chrome">
        <span className="v8-dots" aria-hidden="true"><i /><i /><i /></span>
        {url ? <span className="v8-url">{url}</span> : <span className="flex-1" />}
        <span className="v8-dots" aria-hidden="true" style={{ visibility: 'hidden' }}><i /><i /><i /></span>
      </div>
      <div className={cn('v8-window-body', bodyClassName)}>{children}</div>
    </div>
  )
}
