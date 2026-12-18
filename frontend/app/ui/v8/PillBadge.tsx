import type { ReactNode } from 'react'

/** A small bordered pill above a headline: an optional grey label chip and one line. Not interactive. */
export function PillBadge({ label, children }: { label?: string; children: ReactNode }) {
  return (
    <span className="v8-pill">
      {label ? <span className="v8-pill-label">{label}</span> : null}
      {children}
    </span>
  )
}
