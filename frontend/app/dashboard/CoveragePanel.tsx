'use client'

import type { ReactNode } from 'react'
import { Card, LoadError, Skeleton } from '../ui/blocks'
import { ValueState } from '../ui/ValueState'
import { useServed, type Request } from './useServed'

/** GET /api/audit/coverage (backend/src/services/coverage.ts). */
interface Coverage {
  fillsImported: number
  window: { first: string; last: string } | null
  symbols: string[]
  venues: { exchange: string; fills: number; status: string }[]
  measurement: {
    state: 'measured' | 'insufficient' | 'not-computed'
    notMeasured: { reason: string; fills: number }[]
    awaiting: number | null
    measuredSharePct: number | null
    note: string
  }
  historyLimits: { exchange: string; text: string; source: string }[]
}

const VENUE_NAMES: Record<string, string> = { binance: 'Binance', bybit: 'Bybit', okx: 'OKX' }
const utcMinute = (iso: string) => `${iso.slice(0, 10)} ${iso.slice(11, 16)} UTC`
/** The served sentence without its leading state name, which ValueState already prints. */
const why = (note: string) => note.replace(/^(Insufficient data|Not computed for this data):\s*/, '')

function Measured({ m }: { m: Coverage['measurement'] }) {
  if (m.state === 'measured' && m.measuredSharePct !== null) {
    return (
      <div className="flex flex-col gap-1">
        <ValueState state="measured" label="Fills measured" value={String(m.measuredSharePct)} unit="%" />
        <p className="text-[13px] text-ui-graphite">{m.note}</p>
      </div>
    )
  }
  if (m.state === 'not-computed') return <ValueState state="not-computed" label="Fills measured" reason={why(m.note)} />
  return <ValueState state="insufficient" label="Fills measured" reason={why(m.note)} />
}

function Fact({ label, children, testid }: { label: string; children: ReactNode; testid?: string }) {
  return <div className="min-w-0"><dt className="text-[13px] text-ui-graphite">{label}</dt><dd className="break-words text-ui-ink" data-testid={testid}>{children}</dd></div>
}

/**
 * Coverage and gaps (F10): what the stored fills cover, what was not measured and why, and which exchange history limits applied.
 * Every count and sentence is the server's; this component only lays them out.
 */
export function CoveragePanel({ request, query }: { request: Request; query: string }) {
  const [served, retry] = useServed(request, `/audit/coverage${query}`)
  const c = served.state === 'ready' ? (served.body as Coverage) : null
  const gaps = c ? c.measurement.notMeasured.length > 0 || !!c.measurement.awaiting : false
  return (
    <Card title="Coverage and gaps" sentence="What the stored fills cover, and what was not measured, over the whole history." id="coverage" testid="coverage-panel">
      {served.state === 'error' ? <LoadError what="The coverage statement" onRetry={retry} />
        : !c ? <div role="status" aria-label="Loading the coverage statement"><Skeleton className="h-24" /></div>
        : (
          <div className="flex flex-col gap-4 text-[14px]">
            <dl className="grid gap-x-8 gap-y-3 sm:grid-cols-2 xl:grid-cols-[auto_auto_1fr]">
              <Fact label="Fills imported" testid="coverage-imported">{c.fillsImported.toLocaleString('en-US')}</Fact>
              {c.window ? <Fact label="Window">{utcMinute(c.window.first)} to {utcMinute(c.window.last)}</Fact> : null}
              {c.symbols.length > 0 ? <Fact label="Symbols">{c.symbols.join(', ')}</Fact> : null}
            </dl>
            <div className="grid gap-x-8 gap-y-4 border-t border-ui-rule pt-4 lg:grid-cols-2">
              <div className="flex min-w-0 flex-col gap-2"><h3 className="text-[13px] font-medium text-ui-ink">Share of fills measured</h3><Measured m={c.measurement} /></div>
              <div className="flex min-w-0 flex-col gap-3">
                {gaps ? (
                  <div>
                    <h3 className="text-[13px] font-medium text-ui-ink">Not measured</h3>
                    <ul className="mt-1 flex flex-col gap-1 text-ui-graphite">
                      {c.measurement.notMeasured.map((g) => <li key={g.reason} data-testid="coverage-gap">{g.reason}: {g.fills.toLocaleString('en-US')}</li>)}
                      {c.measurement.awaiting ? <li data-testid="coverage-gap">awaiting measurement: {c.measurement.awaiting.toLocaleString('en-US')}</li> : null}
                    </ul>
                  </div>
                ) : null}
                {c.venues.length > 0 ? (
                  <div>
                    <h3 className="text-[13px] font-medium text-ui-ink">Venues</h3>
                    <ul className="mt-1 flex flex-col gap-1 text-ui-graphite">
                      {c.venues.map((v) => <li key={v.exchange} data-testid="coverage-venue">{VENUE_NAMES[v.exchange] ?? v.exchange}: {v.fills.toLocaleString('en-US')} {v.fills === 1 ? 'fill' : 'fills'}, {v.status}</li>)}
                    </ul>
                  </div>
                ) : null}
                {c.historyLimits.length > 0 ? (
                  <div>
                    <h3 className="text-[13px] font-medium text-ui-ink">Exchange history limits</h3>
                    <ul className="mt-1 flex flex-col gap-2 text-ui-graphite">
                      {c.historyLimits.map((l) => (
                        <li key={l.exchange} data-testid="coverage-limit">{l.text}{' '}
                          <a href={l.source} target="_blank" rel="noreferrer" className="text-ui-ink">Source</a>
                        </li>
                      ))}
                    </ul>
                  </div>
                ) : null}
              </div>
            </div>
          </div>
        )}
    </Card>
  )
}
