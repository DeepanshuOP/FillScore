'use client'

import type { ReactNode } from 'react'
import { Info } from 'lucide-react'
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover'
import { cn } from '../../lib/utils'
import type { StripKey, StripView } from '../dashboard/costStrip'

/**
 * Design v5 page blocks (PROPOSAL §3.3), promoted from the prototype to the production tokens (`--ui-*` inside `data-app`).
 * Presentation only: every value a block prints is passed in, already formatted by a view model or `app/lib/format.ts`.
 */

/** A dollar figure with its sign and symbol a step lighter than the digits. The text is the served string, unchanged. */
function lightSymbol(value: ReactNode): ReactNode {
  const m = typeof value === 'string' ? /^([−-]?\$)(\d.*)$/.exec(value) : null
  return m ? <><span className="font-normal text-ui-graphite">{m[1]}</span>{m[2]}</> : value
}

/** KPI tile: a 13 px label, a 28 px tabular figure, one sub-line. A tile that cannot show a figure says so in words in `value`. */
export function Tile({ label, value, sub, testid, className, info }: { label: string; value: ReactNode; sub?: ReactNode; testid?: string; className?: string; info?: string }) {
  return (
    <div className={cn('flex min-w-0 flex-col gap-1 rounded-xl border border-ui-rule bg-ui-raised p-4 shadow-ui', className)} data-testid={testid}>
      <p className="flex items-center gap-1 text-[13px] font-medium text-ui-graphite">{label}{info && typeof label === 'string' ? <span className="-my-2"><InfoTip label={label} text={info} /></span> : null}</p>
      <p className="kpi-figure text-[24px] text-ui-ink [overflow-wrap:anywhere] sm:text-[28px]">{lightSymbol(value)}</p>
      {sub ? <p className="text-[14px] leading-snug text-ui-graphite">{sub}</p> : null}
    </div>
  )
}

/** An "i" button that opens the method in a popover (a tap on a phone). The sentence a reader needs is printed in the card, not only here. */
export function InfoTip({ label, text, className }: { label: string; text: string; className?: string }) {
  return (
    <Popover>
      <PopoverTrigger asChild>
        <button type="button" aria-label={`About: ${label}`}
          className="inline-grid size-7 place-items-center rounded-lg text-ui-graphite hover:bg-ui-overlay hover:text-ui-ink pointer-coarse:size-11">
          <Info aria-hidden="true" className="size-[15px]" />
        </button>
      </PopoverTrigger>
      <PopoverContent data-app align="start" className={cn('w-[min(320px,calc(100vw-32px))] border border-ui-rule bg-ui-raised text-[13px] leading-snug text-ui-graphite', className)}>{text}</PopoverContent>
    </Popover>
  )
}

/** A white card: a 16 px title, one sentence, optional info, the content and a 12 px source line that names the data (never an API path). */
export function Card({ title, sentence, info, source, children, className, id, testid }: {
  title: ReactNode; sentence?: ReactNode; info?: string; source?: ReactNode; children: ReactNode; className?: string; id?: string; testid?: string
}) {
  const label = typeof title === 'string' ? title : 'this card'
  return (
    <section className={cn('flex min-w-0 flex-col gap-3 rounded-xl border border-ui-rule bg-ui-raised p-4 shadow-ui lg:p-5', className)} aria-labelledby={id ? `${id}-t` : undefined} data-testid={testid}>
      <div>
        <h2 id={id ? `${id}-t` : undefined} className="flex items-center gap-1 text-[16px] font-semibold text-ui-ink">{title}{info ? <InfoTip label={label} text={info} /> : null}</h2>
        {sentence ? <p className="mt-0.5 text-[14px] leading-snug text-ui-graphite">{sentence}</p> : null}
      </div>
      {children}
      {source ? <p className="text-[12px] text-ui-graphite">{source}</p> : null}
    </section>
  )
}

/** A quiet pulse in the shape of what is loading. The parent says in words what is coming (`role="status"`). */
export function Skeleton({ className }: { className?: string }) {
  return <div aria-hidden="true" className={cn('fa-skel', className)} />
}

/** A card whose request failed or got no answer: what is missing, and the one way on. */
export function LoadError({ what, onRetry }: { what: string; onRetry: () => void }) {
  return (
    <div role="alert" className="flex flex-col items-start gap-3 rounded-lg bg-ui-overlay px-4 py-3 text-[14px] text-ui-ink sm:flex-row sm:items-center sm:justify-between">
      <p>{what} could not be loaded.</p>
      <button type="button" onClick={onRetry} className="min-h-9 rounded-lg border border-ui-edge bg-ui-raised px-3 text-[14px] font-medium text-ui-ink hover:bg-ui-overlay pointer-coarse:min-h-11">Try again</button>
    </div>
  )
}

/** The colour of each part of a cost, one meaning on every page. The unfilled part is also hatched: it is modelled, nobody paid it. */
export const PART_FILL: Record<StripKey, string> = { fees: 'bg-ui-cost-fees', missed: 'bg-ui-cost-unfilled fa-modelled', execution: 'bg-ui-cost-execution' }
const PART_ORDER: StripKey[] = ['fees', 'missed', 'execution']
const PART_TESTID: Partial<Record<StripKey, string>> = { fees: 'tile-fees', missed: 'tile-unfilled' }

/** A swatch for a legend: filled in the part's colour, or a hollow square for a part that has no positive cost to draw. */
export function PartSwatch({ part, hollow }: { part: StripKey; hollow?: boolean }) {
  return <span aria-hidden="true" className={cn('inline-block size-2.5 shrink-0 rounded-[3px]', hollow ? 'ring-1 ring-ui-edge ring-inset' : PART_FILL[part])} />
}

/**
 * "Where the cost came from": one stacked bar whose widths are the server's shares (`describeStrip`), over a list of the three parts with
 * their dollars, which is also the legend. A part without positive dollars has no width and says so.
 */
export function CostBreakdown({ view, feesNote, unfilledNote }: { view: StripView; feesNote?: ReactNode; unfilledNote?: ReactNode }) {
  const parts = PART_ORDER.map((k) => view.parts.find((p) => p.key === k)!)
  const notes: Partial<Record<StripKey, ReactNode>> = { fees: feesNote, missed: unfilledNote }
  return (
    <div className="flex flex-col gap-2" data-testid="cost-breakdown">
      <div className="flex h-5 w-full gap-[2px] overflow-hidden rounded-[5px]" role="img" aria-label={view.sentence}>
        {parts.filter((p) => p.drawn).map((p) => <div key={p.key} style={{ width: p.width }} className={cn('h-full', PART_FILL[p.key])} />)}
      </div>
      <ul className="flex flex-col divide-y divide-ui-rule">
        {parts.map((p) => {
          const note = notes[p.key] ?? p.caption
          return (
            <li key={p.key} data-testid={PART_TESTID[p.key]} className="grid grid-cols-[auto_minmax(0,1fr)_auto] items-baseline gap-x-2.5 py-2.5">
              <PartSwatch part={p.key} hollow={!p.drawn} />
              <span className="text-[14px] font-medium text-ui-ink">{p.key === 'missed' ? 'Unfilled orders (modelled)' : p.label}</span>
              <span className="text-[16px] font-semibold text-ui-ink tabular-nums">{p.amount}</span>
              {note || !p.drawn ? <span className="col-start-2 text-[13px] leading-snug text-ui-graphite">{note}{note && !p.drawn ? '; ' : ''}{!p.drawn ? 'not drawn: no positive cost' : ''}</span> : null}
            </li>
          )
        })}
      </ul>
    </div>
  )
}

/** The grade's score inside its served range, on a 0 to 100 bar (CSS widths from served values only). */
export function GradeRange({ score, band }: { score: number; band: [number, number] }) {
  return (
    <div className="flex flex-col gap-1">
      <div className="relative h-2.5 w-full rounded-full bg-ui-overlay ring-1 ring-ui-rule" role="img" aria-label={`Score ${score.toFixed(1)} of 100, range ${band[0].toFixed(1)} to ${band[1].toFixed(1)}`}>
        <div className="absolute inset-y-0 rounded-full bg-ui-ink opacity-25" style={{ left: `${band[0]}%`, width: `${band[1] - band[0]}%` }} />
        <div className="absolute -top-1 h-[18px] w-[3px] rounded bg-ui-ink" style={{ left: `${score}%` }} />
      </div>
      <div className="flex justify-between text-[12px] text-ui-graphite"><span>0</span><span>100</span></div>
    </div>
  )
}
