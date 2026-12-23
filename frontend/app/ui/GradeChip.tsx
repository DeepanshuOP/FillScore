import { cn } from '../../lib/utils'

/** Share of the grade colour in the chip's ground (the rest is the card): a 6% tint of ink. The contrast test reads it. */
export const CHIP_TINT = 6

const GRADES = new Set(['A', 'B', 'C', 'D', 'F'])
const SIZE = {
  sm: 'size-7 rounded-[8px] text-[0.875rem]',
  md: 'size-10 rounded-[11px] text-xl',
  lg: 'size-14 rounded-[14px] text-[1.75rem]',
  xl: 'size-20 rounded-[18px] text-[2.75rem]',
} as const

/**
 * A grade letter on a small grey block (design v9). Every grade wears the same ink: it is the auditor's mark, never a good/bad
 * colour. The letter is the served grade, never computed here.
 */
export function GradeChip({ grade, size = 'md', className, label }: { grade: string; size?: keyof typeof SIZE; className?: string; label?: string }) {
  const g = GRADES.has(grade) ? grade.toLowerCase() : null
  const colour = g ? `var(--ui-grade-${g})` : 'var(--ui-graphite)'
  return (
    <span
      role={label ? 'img' : undefined}
      aria-label={label}
      aria-hidden={label ? undefined : true}
      data-grade={grade}
      className={cn('inline-grid shrink-0 place-items-center font-display leading-none font-bold', SIZE[size], className)}
      style={{ color: colour, background: CHIP_TINT ? `color-mix(in srgb, ${colour} ${CHIP_TINT}%, var(--ui-raised))` : 'transparent' }}
    >
      {grade}
    </span>
  )
}
