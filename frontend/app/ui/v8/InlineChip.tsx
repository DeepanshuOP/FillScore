import type { ReactNode } from 'react'

/**
 * A small live object set between the words of a headline, as tall as the lowercase letters. Text chips read as text.
 * A graphic chip (a drawing) is an image with a label, so the headline still reads as one sentence to assistive technology.
 */
export function InlineChip({ label, graphic = false, children }: { label: string; graphic?: boolean; children: ReactNode }) {
  if (graphic) return <span className="v8-chip" role="img" aria-label={label}><span aria-hidden="true" style={{ display: 'contents' }}>{children}</span></span>
  return <span className="v8-chip"><span className="v8-chip-in">{children}</span></span>
}
