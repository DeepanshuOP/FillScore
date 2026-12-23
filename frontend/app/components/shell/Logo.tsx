import { cn } from '../../../lib/utils'

/**
 * The mark: a price path that a fill sits on. The same picture as the inspector, at 20 px: the line is the market, the dot is the
 * trade. One ink, so it reads on white, on grey and on the dark footer.
 */
export function Mark({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true" className={cn('size-[22px] shrink-0', className)}>
      <rect width="24" height="24" rx="7" fill="currentColor" />
      <path d="M4.5 9.5 8 7l3.5 7.5" fill="none" stroke="var(--ui-surface)" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
      <path d="M14.9 13.2 19.5 8" fill="none" stroke="var(--ui-surface)" strokeWidth="1.8" strokeLinecap="round" />
      <circle cx="12.6" cy="15.6" r="2.4" fill="var(--ui-surface)" />
    </svg>
  )
}

/** The FillScore wordmark (design v9): the mark, then the name in Cal Sans. */
export function Logo({ compact = false, className }: { compact?: boolean; className?: string }) {
  return (
    <span className={cn('inline-flex items-center gap-2 font-display text-ui-ink', className)}>
      <Mark />
      {compact ? <span className="sr-only">FillScore</span> : <span className="text-[20px] leading-none font-bold tracking-[-0.01em]">FillScore</span>}
    </span>
  )
}
