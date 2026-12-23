'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { Check, Minus, Upload, X } from 'lucide-react';
import { MarketingNav } from '../components/marketing/MarketingNav';
import SiteFooter from '../components/SiteFooter';
import { buttonClass } from '../ui/buttonClass';
import { verifyEvidencePack, type VerifyResult } from '../lib/evidenceVerify';
import { checkSteps, type StepState } from './steps';

/** The fingerprint of FillScore's evidence signing key (public). Also written in the repository, docs/research/LOG.md §T. */
const PUBLISHED_FINGERPRINT = 'ba11aa53c4961be4';

/** The three outcomes (and the unreadable file), each with its own words; the mark and the colour only repeat them. */
const VERDICT: Record<VerifyResult['status'], string> = {
  valid: 'Signed by the trusted key',
  consistent: 'Consistent with its own key, origin not shown',
  invalid: 'At least one check failed',
  unreadable: 'The file could not be read as a pack',
};
const MARK: Record<StepState, React.ReactNode> = {
  wait: null, ok: <Check aria-hidden="true" />, fail: <X aria-hidden="true" />, open: <Minus aria-hidden="true" />,
};
const SAID: Record<StepState, string> = { wait: '', ok: 'Passed: ', fail: 'Failed: ', open: 'Not shown: ' };

/** The manifest rows (name, SHA-256 as listed) of a parsed pack, read defensively. Only used for display. */
function manifestRows(parsed: unknown): Array<{ name: string; sha256: string }> {
  const files = (parsed as { pack?: { manifest?: { files?: unknown } } } | null)?.pack?.manifest?.files;
  if (!Array.isArray(files)) return [];
  return files.flatMap((f) => (f && typeof f.name === 'string' && typeof f.sha256 === 'string' ? [{ name: f.name, sha256: f.sha256 }] : []));
}

/**
 * Check a signed report in this browser (design v9). The file is read here and never sent anywhere. The page is one timeline of the four
 * checks: it explains them before a file is chosen and shows how each one ended after. The outcome and the hash of every file follow.
 */
export default function VerifyPage() {
  const [trusted, setTrusted] = useState('');
  // the result with the question it answers, so a step never speaks about a key that was typed after the check
  const [done, setDone] = useState<{ result: VerifyResult; trusted: boolean; parsed: unknown } | null>(null);
  const [name, setName] = useState<string | null>(null);
  const [over, setOver] = useState(false);
  // The chosen file stays in memory in this tab (never sent), so changing the trusted key re-checks it at once.
  const [loaded, setLoaded] = useState<{ parsed: unknown } | null>(null);

  const onFile = async (file: File | undefined) => {
    if (!file) return;
    setName(file.name);
    let parsed: unknown = null;
    try { parsed = JSON.parse(await file.text()); } catch { parsed = null; }
    setLoaded({ parsed });
  };

  useEffect(() => {
    if (!loaded) return;
    let current = true;
    verifyEvidencePack(loaded.parsed, { trustedKey: trusted }).then((result) => { if (current) setDone({ result, trusted: trusted.trim() !== '', parsed: loaded.parsed }); });
    return () => { current = false; };
  }, [loaded, trusted]);

  const result = done?.result ?? null;
  const rows = done ? manifestRows(done.parsed) : [];
  const steps = checkSteps(result, done?.trusted ?? false);

  return (
    <>
      <MarketingNav />
      <main id="main" data-v8>
        <div className="s-rail">
          <header className="s-page-head">
            <h1 className="v8-display">Check a signed report</h1>
            <p className="v8-lead">Checked in your browser. Nothing is uploaded.</p>
          </header>

          <div className="s-sec s-verify">
            <div className="s-verify-in">
              <div className="s-drop" data-over={over}
                onDragOver={(e) => { e.preventDefault(); setOver(true); }}
                onDragLeave={() => setOver(false)}
                onDrop={(e) => { e.preventDefault(); setOver(false); void onFile(e.dataTransfer.files?.[0]); }}>
                <Upload aria-hidden="true" />
                <p>Drop a signed report here</p>
                <small>{name ?? 'or choose the file on your device'}</small>
                {/* the real file input stays in the tab order (visually hidden), named by the label drawn as a button; its focus ring shows on the button */}
                <span className="relative mt-3 inline-flex">
                  <input id="pack" type="file" accept="application/json,.json" onChange={(e) => onFile(e.target.files?.[0])} className="peer sr-only" />
                  <label htmlFor="pack" className={buttonClass('primary', 'md', 'cursor-pointer pointer-coarse:h-11 peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-ui-ink')}>
                    {name ? 'Choose another report file' : 'Choose a report file'}
                  </label>
                </span>
              </div>

              <div className="s-trust">
                <label htmlFor="trusted">Trusted key (optional)</label>
                <p>
                  A report carries its own public key, so a report made by anyone is consistent with its own key. To learn where a report came from, give a key you trust: a 16-character fingerprint, or a PEM public key.
                </p>
                <textarea id="trusted" rows={2} value={trusted} onChange={(e) => setTrusted(e.target.value)} spellCheck={false} placeholder={PUBLISHED_FINGERPRINT} />
                <button type="button" onClick={() => setTrusted(PUBLISHED_FINGERPRINT)} className={buttonClass('secondary', 'sm', 'pointer-coarse:min-h-11')}>
                  Use FillScore&apos;s published fingerprint
                </button>
                <p>
                  FillScore&apos;s fingerprint is <code>{PUBLISHED_FINGERPRINT}</code>. It is also written in the repository (<code>docs/research/LOG.md</code>, section T). A fingerprint read on this page comes from the same site as this page, so check it against the repository as well.
                </p>
              </div>
            </div>

            <section aria-live="polite" aria-label="The four checks" className="s-verify-out">
              <ol className="s-checks">
                {steps.map((s) => (
                  <li key={s.title} data-state={s.state}>
                    <i>{MARK[s.state]}</i>
                    <div><h2>{s.title}</h2><p><span className="sr-only">{SAID[s.state]}</span>{s.line}</p></div>
                  </li>
                ))}
              </ol>
              {result ? (
                <div className="s-verdict" data-status={result.status}>
                  <p className="s-verdict-word">{result.status.toUpperCase()}</p>
                  <p><strong>{VERDICT[result.status]}</strong></p>
                  <p>{result.message}</p>
                  {result.problems.length > 0 ? <ul>{result.problems.map((p) => <li key={p}>{p}</li>)}</ul> : null}
                  {rows.length > 0 ? (
                    <details>
                      <summary>The SHA-256 of every file</summary>
                      <dl>{rows.map((r) => <div key={r.name}><dt>{r.name}</dt><dd>{r.sha256}</dd></div>)}</dl>
                    </details>
                  ) : null}
                  {result.engine ? <small>{result.engine === 'webcrypto' ? 'Signature checked with the browser’s own WebCrypto (Ed25519).' : 'Signature checked with @noble/ed25519 3.2.0. This browser has no Ed25519 in WebCrypto.'}</small> : null}
                </div>
              ) : null}
            </section>
          </div>

          <section className="s-sec s-verify-notes" aria-label="About this check">
            <p>The signature and the SHA-256 of every file are recomputed here. The file is read on this device and is not sent to FillScore or to anyone else. The same check runs offline with <code>scripts/verify_evidence_pack.mjs</code> in the repository.</p>
            <p>The report lists measurements of past executions. It makes no statement about rules or regulation. <Link href="/methodology">How the numbers are made</Link>.</p>
          </section>
        </div>
      </main>
      <SiteFooter />
    </>
  );
}
