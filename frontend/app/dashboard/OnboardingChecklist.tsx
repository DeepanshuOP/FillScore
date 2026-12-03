'use client'

import Link from 'next/link'
import { useEffect, useRef, useState, type ReactNode } from 'react'
import { Check } from 'lucide-react'
import { authFetch } from '../lib/authFetch'
import { apiBase } from '../lib/apiBase'
import { Card } from '../ui/blocks'
import { buttonClass } from '../ui/buttonClass'
import { cn } from '../../lib/utils'
import { sampleHref } from '../utils/navLinks'
import { describeChecklist, type Checklist } from './onboardingView'

const STATUS_WORDS = { done: 'Done', next: 'Next step', todo: 'Not done', optional: 'Optional' } as const

/** The checklist as drawn: ticks for done steps, the one primary action on the next step, a quiet link on the optional step. */
export function ChecklistCard({ view, footer }: { view: Checklist; footer?: ReactNode }) {
  return (
    <Card title="Set up FillScore" sentence="Four steps take an account from a read-only key to a signed report." id="onboarding" testid="onboarding-checklist">
      {view.unreadable ? <p className="text-[14px] text-ui-graphite" data-testid="onboarding-unreadable">{view.unreadable}</p> : (
        <ol className="flex flex-col divide-y divide-ui-rule">
          {view.items.map((i) => (
            <li key={i.key} data-step={i.key} data-status={i.status} className="flex gap-3 py-3 first:pt-0 last:pb-0">
              <span aria-hidden="true" className={cn('mt-0.5 grid size-6 shrink-0 place-items-center rounded-full border text-ui-on-action',
                i.status === 'done' ? 'border-ui-action bg-ui-action' : i.status === 'next' ? 'border-ui-ink bg-transparent' : 'border-ui-edge bg-transparent')}>
                {i.status === 'done' ? <Check className="size-3.5" /> : null}
              </span>
              <div className="min-w-0 flex-1">
                <p className="text-[15px] font-medium text-ui-ink">{i.label}<span className="sr-only">: {STATUS_WORDS[i.status]}</span></p>
                <p className="text-[14px] leading-snug text-ui-graphite">{i.detail}</p>
                {i.action ? (
                  <Link href={i.action.href}
                    className={i.primary ? buttonClass('primary', 'md', 'mt-2 no-underline pointer-coarse:h-11') : 'mt-1 inline-flex items-center text-[14px] text-ui-ink underline underline-offset-4 pointer-coarse:min-h-11'}>
                    {i.action.label}
                  </Link>
                ) : null}
              </div>
            </li>
          ))}
        </ol>
      )}
      {footer}
      <p className="border-t border-ui-rule pt-3 text-[14px] text-ui-graphite">
        Every page can be opened on sample data first: a synthetic trader, real prices.{' '}
        <Link href={sampleHref()} data-testid="show-sample" className="inline-flex items-center text-ui-ink underline underline-offset-4 pointer-coarse:min-h-11">Show sample data</Link>
      </p>
    </Card>
  )
}

interface Props { accessToken: string | null | undefined; refreshAccessToken: () => Promise<string | null>; footer?: ReactNode }

/** Home of a signed-in account without measured orders: reads the account's real step states from the server. */
export function OnboardingChecklist({ accessToken, refreshAccessToken, footer }: Props) {
  const [view, setView] = useState<Checklist | null>(null)
  const refreshRef = useRef(refreshAccessToken)
  useEffect(() => { refreshRef.current = refreshAccessToken })
  useEffect(() => {
    if (!accessToken) return
    let current = true
    authFetch(`${apiBase()}/account/onboarding`, {}, { accessToken, refreshAccessToken: () => refreshRef.current() })
      .then(async (r) => describeChecklist(r.status, await r.json().catch(() => null)))
      .catch(() => describeChecklist(0, null))
      .then((v) => { if (current) setView(v) })
    return () => { current = false }
  }, [accessToken])
  if (!view) return <div className="panel h-64 opacity-60" aria-hidden="true" />
  return <ChecklistCard view={view} footer={footer} />
}
