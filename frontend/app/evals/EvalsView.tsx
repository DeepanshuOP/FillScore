import type { ReactNode } from 'react'
import type { EvalResults, RagResults } from './data'

/**
 * The body of /evals (order of 2026-12-05, D1). It prints what the committed result files hold: every figure, version and date is a field of
 * a file, and the page has no number of its own (EvalsView.test.tsx scans the printed text for any figure that is in no file). A share that
 * was not measured prints "insufficient data".
 */
const NA = 'insufficient data'
const pct = (v: number | null) => (v === null ? NA : `${v.toFixed(1)}%`)
const share = (n: number, pctValue: number | null) => `${n} (${pct(pctValue)})`

function Table({ head, children }: { head: string[]; children: ReactNode }) {
  return (
    // on a phone the table scrolls sideways inside its own box; the box takes the focus so the arrow keys can scroll it
    <div className="mt-4 overflow-x-auto" role="group" aria-label={`Table by ${head[0].toLowerCase()}`} tabIndex={0}>
      <table className="w-full min-w-[640px] border-collapse text-left text-[14px]">
        <thead><tr className="border-b border-ui-rule text-ui-graphite">{head.map((h) => <th key={h} scope="col" className="px-3 py-2 font-medium">{h}</th>)}</tr></thead>
        <tbody>{children}</tbody>
      </table>
    </div>
  )
}
const Td = ({ children }: { children: ReactNode }) => <td className="border-b border-ui-rule px-3 py-2 tabular-nums">{children}</td>

function Provenance({ r }: { r: { command: string; source: string[]; date: string; dateBasis: string } }) {
  return (
    <dl className="mt-3 grid gap-x-6 gap-y-1 text-[13px] text-ui-graphite sm:grid-cols-[max-content_1fr]">
      <dt>Command</dt><dd><code className="font-mono text-ui-ink">{r.command}</code></dd>
      <dt>Source files</dt><dd className="min-w-0">{r.source.map((s) => <code key={s} className="mr-3 inline-block max-w-full font-mono text-ui-ink [overflow-wrap:anywhere]">{s}</code>)}</dd>
      <dt>Date</dt><dd><span className="text-ui-ink">{r.date}</span>: {r.dateBasis}</dd>
    </dl>
  )
}
const Caveats = ({ items }: { items: string[] }) => <ul className="mt-4 list-disc space-y-1 pl-5 text-[14px] text-ui-graphite">{items.map((c) => <li key={c}>{c}</li>)}</ul>

const frac = (v: number | null) => (v === null ? NA : v.toFixed(2))

/** "Ask the method" (F01): retrieval, the recorded live run, and the memory decision. Every figure is a field of a result file. */
export function RagEvals({ rag }: { rag: RagResults }) {
  const { retrieval: r, answers: a, memory: m } = rag
  return (
    <>
      <section aria-labelledby="ev-rag-ret">
        <h2 id="ev-rag-ret" className="text-[20px] font-semibold text-ui-ink">{r.title}</h2>
        <Provenance r={r} />
        <Table head={['Question set', 'Questions', 'Recall at rank one', 'Recall at rank three', `Recall within the top ${r.k}`, 'Mean reciprocal rank', `Not in the top ${r.k}`]}>
          {([['Original', r], ['Held out', r.heldOut]] as const).map(([name, s]) => (
            <tr key={name}><Td>{name}</Td><Td>{s.questions}</Td><Td>{frac(s.recallAt1)}</Td><Td>{frac(s.recallAt3)}</Td><Td>{frac(s.recallAt5)}</Td><Td>{frac(s.mrr)}</Td><Td>{s.missed.length ? s.missed.join(', ') : 'none'}</Td></tr>
          ))}
        </Table>
        <p className="mt-4 text-[14px] text-ui-graphite">Retrieval is keyword ranking over the public index, which holds {r.chunks} chunks. The last column lists the questions whose answer chunk was ranked lower or not found.</p>
        <Caveats items={r.caveats} />
      </section>

      <section aria-labelledby="ev-rag-ans">
        <h2 id="ev-rag-ans" className="text-[20px] font-semibold text-ui-ink">{a.title}</h2>
        <Provenance r={a} />
        <Table head={['Group', 'Questions', 'Answered', 'Answered by the model', 'Code-built best match', 'No answer', 'Refused by rule', 'Answered wrongly', 'Rate']}>
          <tr><Td>In scope</Td><Td>{a.inScope.questions}</Td><Td>{a.inScope.answered}</Td><Td>{a.inScope.answeredByModel}</Td><Td>{a.inScope.degraded}</Td><Td>{a.inScope.noAnswer}</Td><Td>{NA}</Td><Td>{NA}</Td><Td>{frac(a.inScope.answerRate)}</Td></tr>
          <tr><Td>Out of scope</Td><Td>{a.outOfScope.questions}</Td><Td>{NA}</Td><Td>{NA}</Td><Td>{NA}</Td><Td>{a.outOfScope.noAnswer}</Td><Td>{a.outOfScope.refusedByRule}</Td><Td>{a.outOfScope.answeredWrongly}</Td><Td>{frac(a.outOfScope.refusalRate)}</Td></tr>
        </Table>
        <p className="mt-4 text-[14px] text-ui-graphite">
          Of the {a.goldHit.of} answers written from model selections, {a.goldHit.hit} showed a sentence of a chunk that answers the question (share {frac(a.goldHit.rate)}).
          {' '}{a.faithfulness.verbatimInSource} of the {a.faithfulness.sentencesShown} sentences shown were the index&apos;s own sentence at the cited id (share {frac(a.faithfulness.rate)}).
          {a.judge ? ` A recorded relevance judge labelled ${a.judge.judged} answers: ${a.judge.answers} answers, ${a.judge.partly} partly, ${a.judge.unrelated} unrelated, ${a.judge.missing} not judged (share ${frac(a.judge.answersRate)}).` : ''}
          {' '}{a.liveCallsUsed} of the {a.liveCallsCap} live calls allowed were used; the selector was called {a.selectorCalls} times. Prompt {a.ragPromptVersion}, rules {a.ragRulesVersion}.
        </p>
        <Caveats items={a.caveats} />
      </section>

      <section aria-labelledby="ev-rag-mem">
        <h2 id="ev-rag-mem" className="text-[20px] font-semibold text-ui-ink">{m.title}</h2>
        <Provenance r={m} />
        <Table head={['Configuration', 'Resident memory (MB)', 'Recall within the top five', 'Mean reciprocal rank']}>
          <tr><Td>The service, without the index</Td><Td>{m.withoutIndex}</Td><Td>{NA}</Td><Td>{NA}</Td></tr>
          <tr><Td>With the public index (keyword ranking, shipped)</Td><Td>{m.withPublicIndex}</Td><Td>{frac(m.vectorsExperiment.bm25.recallAt5)}</Td><Td>{frac(m.vectorsExperiment.bm25.mrr)}</Td></tr>
          <tr><Td>With the embedding model (vectors alone, not shipped)</Td><Td>{m.withEmbeddingModel ?? NA}</Td><Td>{frac(m.vectorsExperiment.vectors.recallAt5)}</Td><Td>{frac(m.vectorsExperiment.vectors.mrr)}</Td></tr>
          <tr><Td>Keyword ranking and vectors fused (not shipped)</Td><Td>{m.withEmbeddingModel ?? NA}</Td><Td>{frac(m.vectorsExperiment.hybrid_rrf.recallAt5)}</Td><Td>{frac(m.vectorsExperiment.hybrid_rrf.mrr)}</Td></tr>
        </Table>
        <p className="mt-4 text-[14px] text-ui-graphite">
          The instance has {m.instanceLimitMb} MB. Rule written before measuring: {m.ruleBeforeMeasuring}. Vectors {m.vectorsShipped ? 'were' : 'were not'} shipped.
        </p>
        <Caveats items={m.caveats} />
      </section>
    </>
  )
}

export function EvalsView({ results, rag }: { results: EvalResults; rag?: RagResults }) {
  const { invariants: inv, placeholders: ph, ask } = results
  return (
    <div className="flex flex-col gap-14">
      <section aria-labelledby="ev-inv">
        <h2 id="ev-inv" className="text-[20px] font-semibold text-ui-ink">{inv.title}</h2>
        <Provenance r={inv} />
        <Table head={['Arm', 'Runs', 'Invariants per run', 'Gated violations', 'evidence_cited misses (measured)', `Flagged by claim rules ${inv.claimRulesMeasured.flaggedRules120}`, `Flagged by claim rules ${inv.claimRulesMeasured.flaggedRules130}`]}>
          {inv.rows.map((r) => (
            <tr key={r.key}>
              <Td>{r.label}</Td><Td>{r.runs}</Td><Td>{r.invariantsPerRun}</Td><Td>{r.gatedViolations}</Td>
              <Td>{r.evidenceCitedMisses} of {r.runs}</Td><Td>{r.flaggedRules120} of {r.runs}</Td><Td>{r.flaggedRules130} of {r.runs}</Td>
            </tr>
          ))}
        </Table>
        <p className="mt-4 text-[14px] text-ui-graphite">
          Versions in force now: prompt {inv.currentVersions.prompt}, claim rules {inv.currentVersions.claimRules}, single-call prompt {inv.currentVersions.singlePrompt}.
          The Council recordings were made under prompt versions {inv.madeUnder.promptVersions.join(', ')}, the single-call recordings under {inv.madeUnder.singlePromptVersions.join(', ')},
          {' '}and the stored answers carry claim rules {inv.madeUnder.claimRulesVersions.join(', ')} (no stamp means the first rules).
          {' '}{inv.recordingsAtCurrentPromptVersion} of the {inv.recordingsTotal} recordings were made under the Council prompt version in force now.
        </p>
        <Caveats items={inv.caveats} />
      </section>

      <section aria-labelledby="ev-ph">
        <h2 id="ev-ph" className="text-[20px] font-semibold text-ui-ink">{ph.title}</h2>
        <Provenance r={ph} />
        <Table head={['Arm', 'Role', 'Model (as recorded)', 'Runs', 'Agent outputs', 'Written by the model', 'Regenerated', 'Code fallback', 'Numeral redactions', 'Claim-rule redactions']}>
          {ph.rows.map((r) => (
            <tr key={`${r.arm}|${r.role}|${r.model}`}>
              <Td>{r.arm}</Td><Td>{r.role}</Td><Td>{r.model}</Td><Td>{r.runs}</Td><Td>{r.outputs}</Td>
              <Td>{share(r.written, r.writtenPct)}</Td><Td>{share(r.regenerated, r.regeneratedPct)}</Td><Td>{share(r.fallback, r.fallbackPct)}</Td>
              <Td>{r.numeralRedactions}</Td><Td>{r.claimRedactions}</Td>
            </tr>
          ))}
        </Table>
        <p className="mt-4 text-[14px] text-ui-graphite">{ph.runsCounted} stored runs were counted.</p>
        <Caveats items={ph.caveats} />
      </section>

      <section aria-labelledby="ev-ask">
        <h2 id="ev-ask" className="text-[20px] font-semibold text-ui-ink">{ask.title}</h2>
        <Provenance r={ask} />
        <Table head={['Ask path', 'Questions', 'Answers used as the model wrote them', 'Degraded', 'Schema-invalid', 'Mean live calls per question']}>
          {ask.rows.map((r) => (
            <tr key={r.key}><Td>{r.label}</Td><Td>{r.questions}</Td><Td>{r.written}</Td><Td>{r.degraded}</Td><Td>{r.schemaInvalid}</Td><Td>{r.callsMean === null ? NA : r.callsMean.toFixed(2)}</Td></tr>
          ))}
        </Table>
        <p className="mt-4 text-[14px] text-ui-graphite">
          Account {ask.madeUnder.account}, model {ask.madeUnder.models.join(', ')}, ask prompt {ask.madeUnder.askPromptVersions.join(', ')}, ask claim rules {ask.madeUnder.askClaimRulesVersions.join(', ')};
          {' '}{ask.liveCallsUsed} of the {ask.liveCallCap} live calls allowed were used.
          Versions in force now: ask prompt {ask.currentVersions.askPrompt}, ask claim rules {ask.currentVersions.askClaimRules}.
        </p>
        <Caveats items={ask.caveats} />
      </section>
      {rag ? <RagEvals rag={rag} /> : null}
    </div>
  )
}
