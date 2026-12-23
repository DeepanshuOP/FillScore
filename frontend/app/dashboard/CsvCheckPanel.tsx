'use client';
import React, { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { ChevronDown, FileText, FileUp, Upload } from 'lucide-react';
import { cn } from '../../lib/utils';
import { authFetch } from '../lib/authFetch';
import { Card, Skeleton, Tile } from '../ui/blocks';
import { Button } from '../ui/Button';
import { Field } from '../ui/Field';
import { Banner } from '../ui/Banner';
import { Disclosure } from '../ui/Disclosure';
import { DataTable, type Column } from '../ui/DataTable';
import { ValueState } from '../ui/ValueState';
import { apiBase } from '../lib/apiBase';
import { CSV_COPY, SAMPLE_HINT, buildCsvRequest, describeCsvCheck, describeSampleCheck, fileIsTooLarge, parseRetryAfter, type CsvCheckView, type CsvRow, type MappingInputs } from './csvCheckView';

interface Props { mlBaseUrl: string; accessToken: string | null | undefined; refreshAccessToken: () => Promise<string | null> }

const FIELDS: Array<[keyof MappingInputs, string, boolean]> = [
  ['time', 'Time column', true], ['pair', 'Pair column (for example BTC-USD)', true], ['side', 'Side column (buy or sell)', true],
  ['price', 'Price column', true], ['quantity', 'Quantity column', true], ['fee', 'Fee column (optional)', false],
  ['fee_currency', 'Fee currency column (optional)', false], ['id', 'Trade id column (optional)', false],
];

// a styled select: the native control (keyboard, screen reader and touch behave as the platform's), drawn without its own arrow; the page adds a chevron
const SELECT = 'min-h-10 pointer-coarse:min-h-11 w-full appearance-none rounded-lg border border-ui-edge bg-ui-raised py-2 pr-9 pl-3 text-[14px] text-ui-ink disabled:cursor-not-allowed disabled:opacity-60';

const COLUMNS: Column<CsvRow>[] = [
  { key: 'time', header: 'Time', sortValue: r => r.time, cell: r => r.time },
  { key: 'symbol', header: 'Market', cell: r => r.symbol },
  { key: 'side', header: 'Side', priority: 'low', cell: r => r.side },
  { key: 'price', header: 'Price', numeric: true, priority: 'low', cell: r => r.price },
  { key: 'quantity', header: 'Quantity', numeric: true, priority: 'low', cell: r => r.quantity },
  { key: 'cost', header: 'Cost vs mid', numeric: true, cell: r => r.cost === 'insufficient data'
    ? <ValueState state="insufficient" label="Cost vs mid" size="cell" reason={r.note || undefined} />
    : <ValueState state="measured" label="Cost vs mid" value={r.cost} size="cell" /> },
  { key: 'fee', header: 'Fee', numeric: true, priority: 'low', cell: r => r.fee },
  { key: 'note', header: 'Reason', cell: r => r.note || '' },   // design v5, PROPOSAL §4 row 15: the reason a fill was not compared stays in view
];

/** Check an exchange export (M6 §1; design v5 step 4): a drop zone, then tiles and a table. Each fill is checked against the public price at its
 *  second. Own files: signed-in accounts only; the sample file for everyone. The file is read in this tab, sent once to the check, and not stored. */
export default function CsvCheckPanel({ mlBaseUrl, accessToken, refreshAccessToken }: Props) {
  const [format, setFormat] = useState<'kraken' | 'mapped'>('kraken');
  const [mapping, setMapping] = useState<MappingInputs>({ time_format: 'iso' });
  const [text, setText] = useState<string | null>(null);
  const [fileName, setFileName] = useState<string | null>(null);
  const [busy, setBusy] = useState<'file' | 'sample' | null>(null);
  const [view, setView] = useState<CsvCheckView | null>(null);
  // the answer arrives under a tall drop zone: bring it into view, so a click never looks as if nothing happened
  const answer = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!view) return;
    const still = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    answer.current?.scrollIntoView?.({ behavior: still ? 'auto' : 'smooth', block: 'start' });
  }, [view]);
  const [dragging, setDragging] = useState(false);
  const fileInput = useRef<HTMLInputElement>(null);

  const onFile = async (f: File | undefined) => {
    setView(null);
    if (!f) { setText(null); setFileName(null); return; }
    setFileName(f.name);
    setText(await f.text());
  };

  const send = async () => {
    if (text === null || busy) return;
    if (fileIsTooLarge(text)) { setView(describeCsvCheck(413, null)); return; }     // the service would refuse it; do not send it
    setBusy('file');
    setView(null);
    try {
      // authFetch adds the login token and, when it has expired, refreshes it once and repeats the call
      const res = await authFetch(`${mlBaseUrl}/ml/csv/check`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(buildCsvRequest(format, text, mapping)),
      }, { accessToken: accessToken ?? null, refreshAccessToken });
      setView(describeCsvCheck(res.status, await res.json().catch(() => null), parseRetryAfter(res.headers.get('Retry-After'))));
    } catch {
      setView(describeCsvCheck(0, null));
    } finally {
      setBusy(null);
    }
  };

  // A5: the committed sample file, for everyone (signed out and demo included). Nothing of the visitor's is sent; the server owns the file.
  const trySample = async () => {
    if (busy) return;
    setBusy('sample');
    setView(null);
    try {
      const res = await fetch(`${apiBase()}/check/sample`, { method: 'POST' });
      setView(describeSampleCheck(res.status, await res.json().catch(() => null), parseRetryAfter(res.headers.get('Retry-After'))));
    } catch {
      setView(describeSampleCheck(0, null));
    } finally {
      setBusy(null);
    }
  };

  const signedIn = !!accessToken;
  // the drop zone's primary button: the sample file for a visitor or a demo (the check of their own file needs an account), the file chooser otherwise
  const chooseVariant = signedIn && text === null ? 'primary' : 'secondary';
  const sampleVariant = signedIn ? 'secondary' : 'primary';

  return (
    <div data-testid="csv-check-panel" className="flex flex-col gap-4">
      <div onDragOver={(e) => { e.preventDefault(); setDragging(true); }} onDragLeave={() => setDragging(false)}
        onDrop={(e) => { e.preventDefault(); setDragging(false); if (!busy) void onFile(e.dataTransfer.files?.[0]); }} data-testid="csv-dropzone"
        className={cn('flex flex-col items-center gap-3 rounded-2xl border border-dashed bg-ui-raised px-5 py-9 text-center', dragging ? 'border-ui-ink bg-ui-overlay' : 'border-ui-edge')}>
        <Upload aria-hidden="true" className="size-7 text-ui-graphite" />
        <h2 className="text-[16px] font-semibold text-ui-ink">Drop an exchange export here</h2>
        <p className="max-w-[60ch] text-[14px] leading-snug text-ui-graphite">{CSV_COPY.hint}</p>
        <input id="csv-file" ref={fileInput} type="file" accept=".csv,text/csv" className="sr-only" tabIndex={-1} aria-label="Trade history file" disabled={!!busy}
          onChange={(e) => { void onFile(e.target.files?.[0]); e.target.value = ''; }} />
        <div className="flex flex-wrap items-center justify-center gap-2">
          {text !== null ? <Button onClick={send} loading={busy === 'file'} disabled={busy === 'sample'}>{busy === 'file' ? 'Checking…' : CSV_COPY.button}</Button> : null}
          <Button variant={chooseVariant} onClick={() => fileInput.current?.click()} disabled={!!busy}><FileUp aria-hidden="true" />Choose a file</Button>
          <Button variant={sampleVariant} onClick={trySample} loading={busy === 'sample'} disabled={busy === 'file'} data-testid="try-sample">{busy === 'sample' ? 'Checking the sample…' : <><FileText aria-hidden="true" />Try the sample file</>}</Button>
        </div>
        {fileName ? <p className="text-[14px] text-ui-ink" data-testid="csv-file-name">{fileName}</p> : null}
        <div className="flex items-center gap-2">
          <label htmlFor="csv-format" className="shrink-0 text-[14px] text-ui-graphite max-sm:sr-only">File format</label>
          <div className="relative">
            <select id="csv-format" value={format} onChange={(e) => setFormat(e.target.value as 'kraken' | 'mapped')} className={SELECT} disabled={!!busy}>
              <option value="kraken">Kraken: Trades export (CSV)</option>
              <option value="mapped">Another exchange: I map the columns</option>
            </select>
            <ChevronDown aria-hidden="true" className="pointer-events-none absolute top-1/2 right-3 size-4 -translate-y-1/2 text-ui-graphite" />
          </div>
        </div>
        {!signedIn ? (
          <p className="text-[14px] text-ui-graphite" data-testid="csv-signin-note">Checking your own file needs a signed-in account. <Link href="/login" className="text-ui-ink underline underline-offset-4">Log in</Link></p>
        ) : null}
      </div>
      <p className="max-w-[68ch] text-[13px] text-ui-graphite">{SAMPLE_HINT}</p>

      {format === 'mapped' && (
        <Card title="Map the columns" sentence="Name the column of your file that holds each value.">
          <div className="grid grid-cols-[repeat(auto-fit,minmax(14rem,1fr))] gap-4">
            {FIELDS.map(([k, label, required]) => (
              <Field key={k} label={label} value={mapping[k] ?? ''} onChange={e => setMapping({ ...mapping, [k]: e.target.value })} aria-required={required} />
            ))}
            <div className="flex flex-col gap-1">
              <label htmlFor="csv-time-format" className="text-sm font-medium text-ui-ink">Time format</label>
              <select id="csv-time-format" value={mapping.time_format ?? 'iso'} onChange={e => setMapping({ ...mapping, time_format: e.target.value })} className={SELECT}>
                <option value="iso">ISO text (2024-01-15T14:00:01Z)</option>
                <option value="epoch_s">Seconds since 1970</option>
                <option value="epoch_ms">Milliseconds since 1970</option>
              </select>
            </div>
          </div>
        </Card>
      )}

      {busy ? (
        <div role="status" aria-label="Comparing each fill with the public price" className="grid grid-cols-2 gap-3 xl:grid-cols-4">
          {[0, 1, 2, 3].map((n) => <Skeleton key={n} className="h-28" />)}
        </div>
      ) : null}
      {view?.error && <div data-testid="csv-error" ref={answer} className="scroll-mt-20"><Banner kind="refused" title={view.error} /></div>}
      {view && !view.error && (
        <div data-testid="csv-result" ref={answer} className="flex scroll-mt-20 flex-col gap-4">
          {view.sampleLabel ? <p data-testid="sample-label" className="inline-flex w-fit rounded-md bg-ui-banner px-3 py-1.5 text-[14px] font-medium text-ui-banner-text">{view.sampleLabel}</p> : null}
          <p className="text-[16px] font-medium text-ui-ink">{view.headline}</p>
          <div className="grid grid-cols-2 gap-3 xl:grid-cols-4" data-testid="csv-tiles">
            {view.tiles.map((t) => <Tile key={t.id} label={t.label} value={t.value} sub={t.sub} testid={`csv-tile-${t.id}`} />)}
          </div>
          {view.unmeasured.map(l => <p key={l} className="text-[14px] text-ui-graphite">Not compared, {l}.</p>)}
          {view.skipped.map(l => <p key={l} className="text-[14px] text-ui-graphite">{l}.</p>)}
          {view.rows.length > 0 && (
            <Card title="Each fill, compared" sentence="The cost of each fill against the public price at its second.">
              <DataTable caption="Each fill compared with the public price" columns={COLUMNS} rows={view.rows} rowId={r => r.key} />
            </Card>
          )}
          {view.provenance && <p className="max-w-[68ch] text-[14px] text-ui-graphite">{view.provenance}</p>}
          <Disclosure summary="The findings in words">
            <div className="flex flex-col gap-1.5">{view.lines.map(l => <p key={l}>{l}</p>)}</div>
          </Disclosure>
          {view.assumptions.length > 0 && (
            <Disclosure summary="What this check assumes">
              <ul className="list-disc pl-5">
                {view.assumptions.map(a => <li key={a}>{a}</li>)}
              </ul>
            </Disclosure>
          )}
        </div>
      )}
    </div>
  );
}
