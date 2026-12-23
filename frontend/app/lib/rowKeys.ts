import type { KeyboardEvent } from 'react'

/**
 * Up and Down move the focus between the rows of a table or list that can be opened (`tabindex="0"`); Home and End go to the first and the
 * last. Only when the row itself has the focus, so a button inside a row keeps its own keys. Returns true when it handled the key.
 */
/** The same keys for a list whose rows are real buttons: put it on the list; `selector` finds the row buttons. */
export function moveButtonFocus(e: KeyboardEvent<HTMLElement>, selector: string): void {
  if (!['ArrowDown', 'ArrowUp', 'Home', 'End'].includes(e.key)) return
  const rows = [...e.currentTarget.querySelectorAll<HTMLElement>(selector)]
  const at = rows.indexOf(e.target as HTMLElement)
  if (at < 0) return
  e.preventDefault()
  rows[e.key === 'Home' ? 0 : e.key === 'End' ? rows.length - 1 : Math.min(rows.length - 1, Math.max(0, at + (e.key === 'ArrowDown' ? 1 : -1)))]?.focus()
}

export function moveRowFocus(e: KeyboardEvent<HTMLElement>): boolean {
  if (e.target !== e.currentTarget || !['ArrowDown', 'ArrowUp', 'Home', 'End'].includes(e.key)) return false
  const rows = [...(e.currentTarget.parentElement?.children ?? [])].filter((r): r is HTMLElement => r instanceof HTMLElement && r.tabIndex === 0)
  const at = rows.indexOf(e.currentTarget)
  const to = e.key === 'Home' ? 0 : e.key === 'End' ? rows.length - 1 : at + (e.key === 'ArrowDown' ? 1 : -1)
  e.preventDefault()
  rows[Math.min(rows.length - 1, Math.max(0, to))]?.focus()
  return true
}
