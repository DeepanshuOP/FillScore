import { useId, type ReactNode } from 'react'
import { cn } from '../../../lib/utils'

/**
 * The card of the app (not the marketing `Card`, which has a grey stage and a title under it). A header row on top: the title, one short
 * subtitle, and the card's controls aligned right (UI | API, Show table). The body is below. It is a section named by its visible title.
 */
export function AppCard({ title, subtitle, controls, headingLevel = 2, children, className, bodyClassName }: {
  title: string
  subtitle: string
  controls?: ReactNode
  headingLevel?: 2 | 3
  children: ReactNode
  className?: string
  bodyClassName?: string
}) {
  const id = useId()
  const H = `h${headingLevel}` as 'h2' | 'h3'
  return (
    <section className={cn('v8-appcard', className)} aria-labelledby={id}>
      <header className="v8-appcard-head">
        <div className="v8-appcard-titles">
          <H id={id} className="v8-appcard-title">{title}</H>
          <p className="v8-appcard-sub">{subtitle}</p>
        </div>
        {controls ? <div className="v8-appcard-controls">{controls}</div> : null}
      </header>
      <div className={cn('v8-appcard-body', bodyClassName)}>{children}</div>
    </section>
  )
}
