import { cn } from '../../lib/utils'

/** Button styles (design v9), usable from server and client code alike (a Link styled as a button). */
export type Variant = 'primary' | 'secondary' | 'quiet' | 'destructive'
export type Size = 'sm' | 'md' | 'lg'

/**
 * Primary is an ink block with one light line along its top edge (the only depth a control has); secondary is a white block with a
 * hairline; quiet is a word that takes a grey ground on hover; destructive is outlined in the danger ink. No colour paints a control.
 */
export const VARIANT: Record<Variant, string> = {
  primary: 'bg-ui-action text-ui-on-action border border-ui-action shadow-ui-button hover:bg-[color-mix(in_srgb,var(--ui-action),var(--ui-surface)_16%)]',
  secondary: 'bg-ui-raised text-ui-ink border border-ui-rule shadow-ui hover:bg-ui-overlay',
  quiet: 'bg-transparent text-ui-graphite no-underline hover:bg-ui-overlay hover:text-ui-ink',
  destructive: 'bg-transparent text-ui-danger border border-[color-mix(in_srgb,var(--ui-danger)_70%,transparent)] hover:bg-[color-mix(in_srgb,var(--ui-danger)_8%,transparent)]',
}
// design v5 step 8: on a touch screen every button is at least 44 px high (pointer-coarse), the desktop sizes are unchanged
export const SIZE: Record<Size, string> = {
  sm: 'h-8 px-3 rounded-[9px] text-[13px] gap-1.5 pointer-coarse:h-11',
  md: 'h-10 px-4 rounded-[11px] text-[14px] gap-2 pointer-coarse:h-11',
  lg: 'h-13 px-6 rounded-[14px] text-[17px] gap-2.5',
}
export const BASE = 'inline-flex shrink-0 items-center justify-center font-medium whitespace-nowrap transition-[background-color,color,border-color,transform] duration-150 ease-out active:scale-[0.98] motion-reduce:active:scale-100 disabled:cursor-not-allowed disabled:opacity-50 disabled:active:scale-100 [&_svg]:size-4'

export function buttonClass(variant: Variant = 'primary', size: Size = 'md', className?: string) {
  return cn(BASE, SIZE[size], VARIANT[variant], className)
}
