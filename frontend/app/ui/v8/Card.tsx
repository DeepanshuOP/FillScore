import type { ReactNode } from 'react'
import { createElement } from 'react'
import { cn } from '../../../lib/utils'

/**
 * The bento card: a white outer card, a light-grey stage that holds one small white working UI (pass it as children), then a bold
 * title and one plain sentence. Without children there is no stage.
 */
export function Card({ title, sentence, headingLevel = 3, children, className, stageClassName, stageLabel }: {
  title: string
  sentence: string
  headingLevel?: 2 | 3 | 4
  children?: ReactNode
  className?: string
  stageClassName?: string
  stageLabel?: string
}) {
  return (
    <div className={cn('v8-card', className)}>
      {children !== undefined && children !== null ? (
        <div className={cn('v8-stage', stageClassName)} role={stageLabel ? 'group' : undefined} aria-label={stageLabel}>{children}</div>
      ) : null}
      <div className="v8-card-body">
        {createElement(`h${headingLevel}`, { className: 'v8-card-title' }, title)}
        <p className="v8-card-sentence">{sentence}</p>
      </div>
    </div>
  )
}
