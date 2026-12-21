'use client'

import { Fragment, useCallback, useEffect, useId, useState } from 'react'
import { describeBreakdown } from './breakdown'
import { costByDayView } from '../../../dashboard/costByDayView'
import { describeQueue } from '../../../dashboard/explainView'
import { describeHeadline, gradeView } from '../../../dashboard/headline'
import { kpiTiles } from '../../../dashboard/tiles'
import { withGradeLabels } from './gradeTiles'
import { recordedAnswers, type RecordedAnswer, type RecordedDoc } from '../../../dashboard/askRecorded'
import { apiBase as defaultApiBase } from '../../../lib/apiBase'
import { formatPeriodLabel } from '../../../utils/periodLabel'
import { Button } from '../Button'
import { AppCard } from '../AppCard'
import { ViewPanel, ViewTabs, type ViewId } from '../ViewToggle'
import { CostColumns } from './CostColumns'
import { loadJson, stillLoadingText, type JsonResult } from './loadJson'

const NAMES = ['score', 'v2', 'orders-summary', 'cost-by-day', 'coverage', 'exceptions'] as const
type Name = (typeof NAMES)[number]
type Results = Partial<Record<Name, JsonResult>>
const VENUES: Record<string, string> = { binance: 'Binance', bybit: 'Bybit', okx: 'OKX', multi: 'Several venues' }

const waited = (ms: number) => (ms >= 1000 ? `${ms / 1000} seconds` : `${ms} ms`)
const bodyOf = (r: JsonResult | undefined): unknown => (r && r.state === 'ok' ? r.body : null)
const statusOf = (r: JsonResult | undefined): number | null => (r && r.state === 'ok' ? r.status : null)
const failure = (r: JsonResult | undefined, timeoutMs: number): string | null =>
  !r ? null : r.state === 'timeout' ? `did not answer within ${waited(timeoutMs)}` : r.state === 'error' ? `could not be reached (${r.message})` : null

function Skeleton({ h }: { h: number }) { return <div className="v8-skel" style={{ height: h }} aria-hidden="true" /> }

/** A figure that is missing: a muted mono "—", the state in small muted text under it (its words as served). Never a bold dark sentence. */
function NoData({ state, testid }: { state: string; testid?: string }) {
  return (
    <div className="v8-nodata-block">
      <p className="v8-nodata-fig v8-figure" aria-hidden="true">—</p>
      <p className="v8-nodata-state" data-testid={testid}>{state}</p>
    </div>
  )
}

function Tile({ label, value, sub, testid }: { label: string; value: string; sub?: string; testid: string }) {
  const none = value === 'not computed' || value === 'insufficient data'
  return (
    <div className="v8-kpi" data-testid={testid}>
      <p className="v8-kpi-label">{label}</p>
      <p className="v8-kpi-value v8-figure" data-none={none ? 'true' : 'false'}>{none ? '—' : value}</p>
      {none ? <p className="v8-kpi-state">{value}</p> : null}
      {sub ? <p className="v8-kpi-sub">{sub}</p> : null}
    </div>
  )
}

/** Cost per day: the chart in the body, and "Show table" in the card header (the same values as a table under the chart). */
function DaysCard({ days }: { days: ReturnType<typeof costByDayView> | null }) {
  const [open, setOpen] = useState(false)
  const regionId = useId()
  const rows = days && days.kind === 'rows' ? days : null
  const controls = rows ? (
    <Button variant="secondary" size="sm" aria-expanded={open} aria-controls={regionId} onClick={() => setOpen((v) => !v)}>{open ? 'Hide table' : 'Show table'}</Button>
  ) : undefined
  return (
    <AppCard title="Cost per day" subtitle="Total cost of the orders of each day, UTC." controls={controls}>
      <div data-testid="cost-by-day">
        {!days ? <Skeleton h={200} />
          : days.kind === 'state' ? <NoData state={days.text} testid="cost-by-day-state" />
            : (
              <>
                <CostColumns rows={days.rows} axis={days.axis} />
                {open ? (
                  <div id={regionId} className="v8-table-wrap" role="region" aria-label="Cost per day, as a table" tabIndex={0}>
                    <table className="v8-table">
                      <caption className="v8-sr-only">The same values as the chart</caption>
                      <thead><tr><th>Day (UTC)</th><th>Orders</th><th>Total</th><th>Fees</th><th>Unfilled (modelled)</th><th>Execution</th></tr></thead>
                      <tbody>{days.rows.map((r) => <tr key={r.day}><td>{r.day}</td><td>{r.orders}</td><td>{r.totalText}</td><td>{r.feesText}</td><td>{r.unfilledText}</td><td>{r.executionText}</td></tr>)}</tbody>
                    </table>
                  </div>
                ) : null}
              </>
            )}
      </div>
    </AppCard>
  )
}

const pct = (f: number) => `${(f * 100).toFixed(3)}%`

/**
 * Where the cost came from: one signed bar around a labelled 0 (execution left of it when it was better than the market, the costs right
 * of it, a served signed figure on each segment), then the three parts as rows and the served total under a rule. Ink and greys only:
 * blue and orange mean buyer- and seller-initiated prints in the product. Placement is layout of the served values (`breakdown.ts`).
 */
function CostBreakdown({ body, feesNotMeasured }: { body: unknown; feesNotMeasured: boolean }) {
  const b = describeBreakdown(body, feesNotMeasured)
  if (!b) return <NoData state="insufficient data: the cost of these orders was not measured." testid="cost-breakdown-state" />
  return (
    <div className="v8-div" data-testid="cost-breakdown">
      <div className="v8-div-bar" role="img" aria-label={b.name} data-testid="cost-bar">
        <div className="v8-div-track">
          {b.bar.segs.map((s, i) => s ? (
            <span key={b.rows[i].key} className="v8-div-seg" data-part={b.rows[i].key} style={{ left: pct(s.left), width: pct(s.width) }}><b className="v8-div-fig v8-figure">{s.text}</b></span>
          ) : null)}
          <i className="v8-div-zero" data-edge={b.bar.zero < 0.04 ? 'left' : b.bar.zero > 0.96 ? 'right' : 'mid'} style={{ left: pct(b.bar.zero) }}><span>0</span></i>
        </div>
      </div>
      <table className="v8-div-table">
        <caption className="v8-sr-only">The three parts of the cost and their total</caption>
        <tbody>
          {b.rows.map((r) => (
            <tr key={r.key}>
              <th scope="row"><i className="v8-div-key" data-part={r.key} aria-hidden="true" />{r.label}{r.caption ? <small>{r.caption}</small> : null}</th>
              <td className="v8-figure">{r.text ?? <span className="v8-nodata">—</span>}</td>
            </tr>
          ))}
        </tbody>
        <tfoot><tr><th scope="row">Total</th><td className="v8-figure">{b.total}</td></tr></tfoot>
      </table>
    </div>
  )
}

type Coverage = { fillsImported: number; window: { first: string; last: string } | null; symbols: string[]; venues: { exchange: string; fills: number; status: string }[]; measurement: { state: string; measuredSharePct: number | null; note: string; notMeasured: { reason: string; fills: number }[]; awaiting: number | null } }
const utcMinute = (iso: string) => `${iso.slice(0, 10)} ${iso.slice(11, 16)} UTC`

function CoverageUi({ c }: { c: Coverage }) {
  return (
    <div className="v8-cov">
      {c.measurement.state === 'measured' && c.measurement.measuredSharePct !== null
        ? <p className="v8-cov-state" data-state={c.measurement.state}><b>{c.measurement.measuredSharePct}% of fills measured</b></p>
        : <NoData state={c.measurement.state === 'not-computed' ? 'Not computed for this data' : 'Insufficient data'} />}
      <p className="v8-note">{c.measurement.note}</p>
      <dl className="v8-dl">
        <dt>Fills imported</dt><dd className="v8-figure">{c.fillsImported.toLocaleString('en-US')}</dd>
        {c.window ? <><dt>Window</dt><dd>{utcMinute(c.window.first)} to {utcMinute(c.window.last)}</dd></> : null}
        {c.symbols.length ? <><dt>Symbols</dt><dd>{c.symbols.join(', ')}</dd></> : null}
        {c.venues.map((v) => <Fragment key={v.exchange}><dt>{VENUES[v.exchange] ?? v.exchange}</dt><dd>{v.fills.toLocaleString('en-US')} {v.fills === 1 ? 'fill' : 'fills'}, {v.status}</dd></Fragment>)}
      </dl>
      {c.measurement.notMeasured.length ? (
        <ul className="v8-note-list">{c.measurement.notMeasured.map((g) => <li key={g.reason}>{g.reason}: {g.fills.toLocaleString('en-US')}</li>)}</ul>
      ) : null}
    </div>
  )
}

function ExceptionsUi({ status, body }: { status: number; body: unknown }) {
  const v = describeQueue(status, body)
  return (
    <div className="v8-exc">
      {v.summary && v.kind === 'insufficient' && (body as { checked?: number } | null)?.checked === 0
        ? <NoData state={v.summary} testid="exceptions-state" />
        : v.summary ? <p className="v8-exc-summary">{v.summary}</p> : null}
      {v.note ? <p className="v8-note">{v.note}</p> : null}
      {v.kind === 'empty' ? <p className="v8-note">No measured order met a rule.</p> : null}
      {v.items.length ? (
        <ul className="v8-exc-list">
          {v.items.slice(0, 5).map((i) => (
            <li key={i.orderId}><span><b>{i.symbol}</b><small>{i.ruleLabels.join(', ')}</small></span><span className="v8-figure">{i.usd}</span></li>
          ))}
        </ul>
      ) : null}
      {v.threshold ? <p className="v8-note">{v.threshold}</p> : null}
    </div>
  )
}

/** The recorded answers of the Ask agent (ADR-0018): verbatim, labelled, never live. Only the account they were recorded for shows them. */
function AskUi({ account }: { account: string }) {
  const [doc, setDoc] = useState<RecordedDoc | null>(null)
  const [picked, setPicked] = useState(0)
  useEffect(() => {
    let live = true
    void import('../../../lib/ask/ask-recorded-claims-1.1.0.json').then((m) => { if (live) setDoc(m.default as unknown as RecordedDoc) }).catch(() => undefined)
    return () => { live = false }
  }, [])
  if (!doc) return <Skeleton h={120} />
  if (doc.account !== account) return <p className="v8-note">No recorded questions for this demo trader. Recorded answers exist for demo-moderate.</p>
  const answers: RecordedAnswer[] = recordedAnswers(doc)
  const a = answers[picked] ?? answers[0]
  return (
    <div className="v8-ask">
      <ul className="v8-chips" aria-label="Recorded questions">
        {answers.map((x, i) => <li key={x.question}><button type="button" className="v8-qchip" data-picked={i === picked ? 'true' : 'false'} onClick={() => setPicked(i)}>{x.question}</button></li>)}
      </ul>
      {a ? (
        <div className="v8-slip" data-testid="ask-answer">
          <p className="v8-slip-tag">RECORDED ANSWER, NOT LIVE</p>
          <p className="v8-slip-answer">{a.view.error ?? a.view.answer}</p>
          {a.view.values.length ? <ul className="v8-slip-values v8-figure">{a.view.values.map((v) => <li key={v}>{v}</li>)}</ul> : null}
          <p className="v8-note">{a.credit}</p>
        </div>
      ) : null}
    </div>
  )
}

/**
 * The app's Home in the v8 language: four tiles, where the cost came from (with the JSON of the same object), cost per day, coverage,
 * exceptions, and the recorded Ask. Every figure is a string the existing view models format from the served answers; this file lays
 * them out. A request has a time limit (`timeoutMs`); when the account does not load, the page says why and offers a retry.
 */
export function AppHome({ account, apiBase = defaultApiBase(), fetchImpl, timeoutMs = 12_000 }: { account: string; apiBase?: string; fetchImpl?: typeof fetch; timeoutMs?: number }) {
  const [attempt, setAttempt] = useState(0)
  const [got, setGot] = useState<{ key: string; results: Results }>({ key: '', results: {} })
  const [elapsed, setElapsed] = useState<{ key: string; ms: number }>({ key: '', ms: 0 })
  const key = `${account}#${attempt}`

  useEffect(() => {
    let live = true
    const t0 = Date.now()
    const tick = setInterval(() => { if (live) setElapsed({ key, ms: Date.now() - t0 }) }, 1000)
    for (const name of NAMES) {
      void loadJson(`${apiBase}/audit/${name}?userId=${encodeURIComponent(account)}`, { fetchImpl, timeoutMs }).then((r) => {
        if (live) setGot((g) => ({ key, results: { ...(g.key === key ? g.results : {}), [name]: r } }))
      })
    }
    return () => { live = false; clearInterval(tick) }
  }, [account, apiBase, fetchImpl, timeoutMs, key])

  const results = got.key === key ? got.results : {}
  const ms = elapsed.key === key ? elapsed.ms : 0
  const retry = useCallback(() => setAttempt((n) => n + 1), [])
  const score = results.score
  const down = failure(score, timeoutMs)

  if (!score) {
    const note = stillLoadingText(ms)
    return (
      <div className="v8-home" role="status" aria-label="Loading the audit">
        <span className="v8-sr-only">Loading the audit.</span>
        <div className="v8-kpis"><Skeleton h={112} /><Skeleton h={112} /><Skeleton h={112} /><Skeleton h={112} /></div>
        <div className="v8-two"><Skeleton h={320} /><Skeleton h={320} /></div>
        {note ? <p className="v8-note" style={{ textAlign: 'center' }}>{note}</p> : null}
      </div>
    )
  }
  if (down || statusOf(score) !== 200) {
    return (
      <div className="v8-home v8-fail">
        <h2 className="v8-card-title">The audit did not load.</h2>
        <p className="v8-note">The server {down ?? `answered ${statusOf(score) ?? 'with nothing'} for this account`}. Nothing is shown in its place: no figure is estimated.</p>
        <Button variant="secondary" onClick={retry}>Try again</Button>
      </div>
    )
  }

  const audit = score.state === 'ok' ? (score.body as { dataSource?: string; exchange?: string; period: { start: string; end: string } }) : null
  const demo = audit?.dataSource === 'synthetic-demo'
  const ordersRes = results['orders-summary']
  const v2 = results.v2
  const isDemo = demo
  const headline = describeHeadline(bodyOf(ordersRes), isDemo)
  const grade = gradeView(statusOf(v2), bodyOf(v2))
  const band = (bodyOf(v2) as { result?: { band?: [number, number] | null } } | null)?.result?.band ?? null
  const tiles = ordersRes && v2 ? withGradeLabels(kpiTiles(headline, bodyOf(ordersRes), grade, band), grade, audit) : null
  const days = results['cost-by-day'] ? costByDayView(bodyOf(results['cost-by-day'])) : null
  const cov = results.coverage
  const exc = results.exceptions

  return (
    <div className="v8-home" data-testid="app-home">
      <div className="v8-banner" data-testid="provenance" data-source={audit?.dataSource ?? 'unknown'}>
        <span>{demo ? <><b>Demo account</b> · synthetic trader, real Binance prices · read-only</> : audit?.dataSource === 'real-user' ? <><b>Your exchange data</b> · read-only keys</> : <>Data source not stated for this account</>}</span>
        {audit ? <span className="v8-banner-meta">{formatPeriodLabel(audit.period.start, audit.period.end)} · {VENUES[audit.exchange?.toLowerCase() ?? ''] ?? audit.exchange}</span> : null}
      </div>

      {tiles ? (
        <div className="v8-kpis" data-testid="kpi-tiles" data-count={tiles.length}>
          {tiles.map((t) => <Tile key={t.id} label={t.label} value={t.value} sub={t.sub} testid={`tile-${t.id}`} />)}
        </div>
      ) : <div className="v8-kpis"><Skeleton h={112} /><Skeleton h={112} /><Skeleton h={112} /><Skeleton h={112} /></div>}

      <div className="v8-two">
        <CostCard res={ordersRes} problem={failure(ordersRes, timeoutMs)} feesNotMeasured={headline?.feesNotMeasured ?? false} endpoint={`GET ${apiBase}/audit/orders-summary?userId=${account}`} />

        <DaysCard days={days} />
      </div>

      <div className="v8-two">
        <AppCard title="Coverage" subtitle="What the stored fills cover, and what was not measured.">
          <div data-testid="coverage">
            {!cov ? <Skeleton h={160} />
              : failure(cov, timeoutMs) ? <p className="v8-note">The coverage statement {failure(cov, timeoutMs)}.</p>
                : statusOf(cov) === 200 && bodyOf(cov) ? <CoverageUi c={bodyOf(cov) as Coverage} /> : <p className="v8-note">The coverage statement could not be loaded.</p>}
          </div>
        </AppCard>
        <AppCard title="Flagged orders" subtitle="Orders that met one of the fixed rules.">
          <div data-testid="exceptions">
            {!exc ? <Skeleton h={160} />
              : failure(exc, timeoutMs) ? <p className="v8-note">The exception queue {failure(exc, timeoutMs)}.</p>
                : <ExceptionsUi status={statusOf(exc) ?? 0} body={bodyOf(exc)} />}
          </div>
        </AppCard>
      </div>

      <AppCard title="Ask about past orders" subtitle="Answers recorded from the real agent, not live.">
        <AskUi account={account} />
      </AppCard>
    </div>
  )
}

/** Where the cost came from. The UI | API switch is in the card header; the body is the screen or the JSON of the same served object. */
function CostCard({ res, problem, feesNotMeasured, endpoint }: { res: JsonResult | undefined; problem: string | null; feesNotMeasured: boolean; endpoint: string }) {
  const [view, setView] = useState<ViewId>('ui')
  const panelId = useId()
  const ready = res && !problem
  return (
    <AppCard title="Where the cost came from" subtitle="The parts add up to the total."
      controls={ready ? <ViewTabs view={view} onChange={setView} panelId={panelId} /> : undefined}>
      {!res ? <Skeleton h={180} />
        : problem ? <p className="v8-note">The cost breakdown {problem}.</p>
          : <ViewPanel view={view} ui={<CostBreakdown body={bodyOf(res)} feesNotMeasured={feesNotMeasured} />} data={bodyOf(res)} endpoint={endpoint} panelId={panelId} />}
    </AppCard>
  )
}
