import type { Metadata } from 'next';
import Link from 'next/link';
import type { ReactNode } from 'react';
import { Link as LinkIcon } from 'lucide-react';
import { DocsShell } from '../docs/DocsShell';
import data from './methodology.json';
import { AskMethod } from '../components/ask/AskMethod';

export const metadata: Metadata = {
  title: 'Methodology — FillScore',
  description: 'How FillScore measures execution quality from public market prints, and how the measured score is computed.',
};

const NAMES: Record<string, string> = {
  slippage: 'Slippage', fees: 'Fees', timing: 'Timing', spread: 'Spread',
  execution: 'Execution cost (spread and impact)', unfilled: 'Unfilled orders',
};
/** The colour of a scored part: the same cost has the same colour on every page. */
const PART_KEY: Record<string, string> = { execution: 's-k-execution', fees: 's-k-fees', unfilled: 's-k-unfilled' };

/** A heading with an id anchor and a link icon that shows on hover or focus. */
function Anchor({ id, level, children, label }: { id: string; level: 2 | 3; children: ReactNode; label: string }) {
  const H = level === 2 ? 'h2' : 'h3';
  return (
    <H id={id} className="group">
      {children}
      <a href={`#${id}`} aria-label={`Link to ${label}`} data-nocopy
        className="ml-2 inline-flex align-middle text-ui-graphite opacity-0 transition-opacity hover:text-ui-ink focus-visible:opacity-100 group-hover:opacity-100 pointer-coarse:hidden">
        <LinkIcon aria-hidden="true" className="size-4" />
      </a>
    </H>
  );
}

/** Rendered from methodology.json, which ml-service/scripts/gen_methodology.py generates from the metric registry and
 *  the committed scoring version file. A test fails when the JSON is stale, so this page matches the code. */
export default function MethodologyPage() {
  const s = data.scoring;
  const weights = Object.entries(s.weights);
  const toc = [
    { id: 'two-scores', label: 'Two scores, side by side' },
    { id: 'benchmarks', label: 'Benchmarks from public prints' },
    { id: 'metrics', label: 'Metrics' },
    { id: 'measured-score', label: `The measured score (${s.version})` },
    { id: 'research-views', label: 'What the audit does not include' },
    { id: 'verifying', label: 'Verifying a score' },
  ];
  return (
    <DocsShell>
      <header className="d-prose">
        <h1>Methodology</h1>
        <p>
          FillScore grades past executions. It does not predict prices or tell anyone how to trade. Every number on
          the dashboard comes from the code described here. AI text may explain a number, but it never produces one.
        </p>
        <p className="d-meta"><code>Measurement {data.measureVersion}</code> <code>Scoring {s.version}</code></p>
      </header>

      {/* the right column lists the sections on a wide screen; below that the list opens here */}
      <details className="d-fold" data-nocopy>
        <summary>On this page</summary>
        <ol>{toc.map((i) => <li key={i.id}><a href={`#${i.id}`}>{i.label}</a></li>)}</ol>
      </details>

      <section aria-labelledby="ask-method" className="d-ask" data-testid="methodology-ask" data-nocopy>
        <h2 id="ask-method">Ask the method</h2>
        <AskMethod mlBaseUrl={process.env.NEXT_PUBLIC_ML_URL ?? 'http://localhost:8000'} demoId="demo-moderate" />
      </section>

      <article className="d-prose">
        <Anchor id="two-scores" level={2} label="two scores">Two scores, side by side</Anchor>
        <p>
          The v1 score is rule-based: it uses fixed rules written before real market data was measured. It stays
          unchanged so that published grades never move. The v2 score is measured: every input comes from public trade
          prints and from the account&apos;s own orders and commission rates.
        </p>

        <Anchor id="benchmarks" level={2} label="benchmarks">Benchmarks from public prints</Anchor>
        <p>
          The exchange marks the aggressor side of every public trade. The last buyer-initiated print stands in for the
          best ask, and the last seller-initiated print for the best bid. Only prints strictly before the fill are used,
          so a fill never sets its own benchmark. Each side is at most {data.benchmarks.maxQuoteAgeMs / 1000} seconds old.
          When only one side is fresh, the last print is the reference. When nothing is fresh, the fill is shown as not
          measured. No value is ever filled in.
        </p>
        <p>Horizons for realized spread and price impact: {data.benchmarks.horizonsS.join(', ')} seconds.</p>

        <Anchor id="metrics" level={2} label="metrics">Metrics</Anchor>
        <div className="d-metrics">
          {data.metrics.map((m) => (
            <section key={m.id}>
              <Anchor id={`metric-${m.id.replace(/[^a-z0-9]+/gi, '-')}`} level={3} label={m.id}><code>{m.id}</code></Anchor>
              <p className="d-meta">Unit: {m.unit}</p>
              <p>{m.doc}</p>
              <p className="d-meta">Inputs: {m.inputs.join(', ')}</p>
            </section>
          ))}
        </div>

        <Anchor id="measured-score" level={2} label="the measured score">The measured score ({s.version})</Anchor>
        <p>
          {weights.length === 3 ? 'Three' : 'Four'} components, each scored 0–100. Lower cost scores higher. {s.anchorRule}
        </p>
        {s.weightRule && <p>{s.weightRule}</p>}
        <div className="s-strip d-weights" aria-hidden="true">{weights.map(([k, w]) => <i key={k} className={PART_KEY[k] ?? 's-k-total'} style={{ width: `${(w * 100).toFixed(3)}%` }} />)}</div>
        <div className="d-metrics">
          {weights.map(([k, w]) => (
            <section key={k}>
              <h3><i className={PART_KEY[k] ?? 's-k-total'} aria-hidden="true" />{NAMES[k] ?? k} <code>weight {Math.round(w * 100)}%</code></h3>
              <p>{(s.components as Record<string, string>)[k]}</p>
            </section>
          ))}
          {s.timingScored === false && (
            <section>
              <h3>Timing, information only, not scored</h3>
              <p>{(s.components as Record<string, string>).timing}</p>
            </section>
          )}
        </div>
        <p>
          A letter grade is shown only when at least {s.minFills} fills were measured in every component. With fewer
          fills the dashboard shows a 95% bootstrap range and the reason instead of a letter. A component without
          measured fills reads &quot;insufficient data&quot;.
        </p>
        <p>
          Calibration: {s.symbols.join(', ')}, from {s.calibrationFiles} checksum-verified daily files of Binance public
          trades ({s.calibrationWindow.days.length} days, {s.calibrationWindow.start} to {s.calibrationWindow.end}; rule:{' '}
          {s.calibrationWindow.rule}). An hour&apos;s timing value needs samples on at least {s.minProfileDays} of those
          days. A symbol outside this set reads &quot;insufficient data&quot; for spread, slippage and timing.
        </p>

        <Anchor id="research-views" level={2} label="research views that are not part of the audit">What the audit does not include</Anchor>
        <p data-testid="research-views">
          Post-trade markouts and the correlation of fills with large trades are research views. They are not part of the audit and the app does not
          show them. The demo data carries no post-trade prices and no large-trade enrichment, and a value that was not measured is never shown.
        </p>

        <Anchor id="verifying" level={2} label="verifying a score">Verifying a score</Anchor>
        <p>
          Each measured score stores an integrity hash: SHA-256 over the version file, every stored measurement it used
          and the checksums of the market data. &quot;Verify integrity&quot; on the dashboard recomputes the hash from the
          stored inputs. The version file has SHA-256 <code>{s.versionFileSha256.slice(0, 16)}…</code>
        </p>
        <p className="d-end"><Link href="/app">Back to the app</Link></p>
      </article>
    </DocsShell>
  );
}
