'use client'

import { useEffect, useState } from 'react'
import { Card } from '../ui/blocks'
import { ValueState } from '../ui/ValueState'

type Json = { status: number; body: unknown }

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

/**
 * Coverage and gaps (F10): what the stored fills cover, what was not measured and why, and which exchange history limits applied.
 * Every count and sentence is the server's; this component only lays them out.
 */
export function CoveragePanel({ request, query }: { request: (path: string) => Promise<Json>; query: string }) {
  const [state, setState] = useState<Coverage | 'loading' | 'error'>('loading')
  useEffect(() => {
    let live = true
    request(`/audit/coverage${query}`)
      .then((r) => { if (live) setState(r.status === 200 && r.body ? (r.body as Coverage) : 'error') })
      .catch(() => { if (live) setState('error') })
    return () => { live = false }
  }, [request, query])

  return (
    <Card title="Coverage and gaps" sentence="What the stored fills cover, and what was not measured. All history, whatever period is chosen." id="coverage" testid="coverage-panel">
      {state === 'loading' ? <div className="h-24 rounded-lg bg-ui-overlay" aria-hidden="true" />
        : state === 'error' ? <p className="text-[14px] text-ui-graphite">The coverage statement could not be loaded.</p>
        : (
          <div className="grid gap-x-8 gap-y-4 text-[14px] lg:grid-cols-2">
            <div className="flex min-w-0 flex-col gap-4">
              <Measured m={state.measurement} />
              <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1">
                <dt className="text-ui-graphite">Fills imported</dt>
                <dd className="tabular-nums text-ui-ink" data-testid="coverage-imported">{state.fillsImported.toLocaleString('en-US')}</dd>
                {state.window ? (
                  <>
                    <dt className="text-ui-graphite">Window</dt>
                    <dd className="text-ui-ink">{utcMinute(state.window.first)} to {utcMinute(state.window.last)}</dd>
                  </>
                ) : null}
                {state.symbols.length > 0 ? (
                  <>
                    <dt className="text-ui-graphite">Symbols</dt>
                    <dd className="min-w-0 break-words text-ui-ink">{state.symbols.join(', ')}</dd>
                  </>
                ) : null}
              </dl>
            </div>
            <div className="flex min-w-0 flex-col gap-3">
              {state.measurement.notMeasured.length > 0 || state.measurement.awaiting ? (
                <div>
                  <h3 className="text-[13px] font-medium text-ui-ink">Not measured</h3>
                  <ul className="mt-1 flex flex-col gap-1 text-ui-graphite">
                    {state.measurement.notMeasured.map((g) => <li key={g.reason} data-testid="coverage-gap">{g.reason}: {g.fills.toLocaleString('en-US')}</li>)}
                    {state.measurement.awaiting ? <li data-testid="coverage-gap">awaiting measurement: {state.measurement.awaiting.toLocaleString('en-US')}</li> : null}
                  </ul>
                </div>
              ) : null}
              {state.venues.length > 0 ? (
                <div>
                  <h3 className="text-[13px] font-medium text-ui-ink">Venues</h3>
                  <ul className="mt-1 flex flex-col gap-1 text-ui-graphite">
                    {state.venues.map((v) => <li key={v.exchange} data-testid="coverage-venue">{VENUE_NAMES[v.exchange] ?? v.exchange}: {v.fills.toLocaleString('en-US')} {v.fills === 1 ? 'fill' : 'fills'}, {v.status}</li>)}
                  </ul>
                </div>
              ) : null}
              {state.historyLimits.length > 0 ? (
                <div>
                  <h3 className="text-[13px] font-medium text-ui-ink">Exchange history limits</h3>
                  <ul className="mt-1 flex flex-col gap-2 text-ui-graphite">
                    {state.historyLimits.map((l) => (
                      <li key={l.exchange} data-testid="coverage-limit">{l.text}{' '}
                        <a href={l.source} target="_blank" rel="noreferrer" className="text-ui-ink">Source</a>
                      </li>
                    ))}
                  </ul>
                </div>
              ) : null}
            </div>
          </div>
        )}
    </Card>
  )
}
