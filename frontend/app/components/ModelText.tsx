'use client'

import { Disclosure } from '../ui/Disclosure'
import { BENCHMARK_DEMO_UNAVAILABLE, ROUND_ZERO_NOTE, breaksRoundToZero } from '../utils/councilStatus'

/**
 * One block of recorded model text. It is printed verbatim (recorded output is never edited, CLAUDE.md rule 6), except that a text
 * with a figure in the form the round-to-zero rule forbids (">-0.01 bps", a signed zero) is kept behind a closed "Show the recorded text"
 * control, with a sentence of code in its place (orders of 2026-12-03, step 2). A closed control renders nothing, so the figure is not on the page.
 */
export function ModelText({ text, className }: { text: string; className?: string }) {
  if (!breaksRoundToZero(text)) return <p className={className}>{text}</p>
  return (
    <div className="flex flex-col">
      <p className="text-[13px] leading-5 text-ui-graphite" data-testid="model-text-note">{ROUND_ZERO_NOTE}</p>
      <Disclosure summary="Show the recorded text"><p className={className}>{text}</p></Disclosure>
    </div>
  )
}

/**
 * The Benchmark card of a demo account: code states why no benchmark exists for it, and what the model wrote about it stays as recorded,
 * behind a closed control, under its language-model heading. `label` is the model's own rating word as recorded.
 */
export function RecordedBenchmark({ label, finding, sentences = [] }: { label: string; finding: string | null; sentences?: string[] }) {
  const hasText = Boolean(label) || Boolean(finding) || sentences.length > 0
  return (
    <>
      <p data-testid="council-benchmark-unavailable" className="text-sm text-ui-ink">{BENCHMARK_DEMO_UNAVAILABLE}</p>
      {hasText ? (
        <div data-testid="council-finding" className="space-y-1.5 font-ui text-[14px] leading-[1.45] text-ui-ink [overflow-wrap:anywhere]">
          <p className="text-[13px] font-medium leading-4 text-ui-graphite">Language model: its finding, as recorded</p>
          <Disclosure summary="Show the recorded text">
            <div className="space-y-1.5 text-[14px] leading-[1.45] text-ui-ink">
              {label ? <p className="text-[12px] text-ui-graphite" data-testid="council-model-label">{label}</p> : null}
              {finding ? <p>{finding}</p> : null}
              {sentences.map((s) => <p key={s}>{s}</p>)}
            </div>
          </Disclosure>
        </div>
      ) : null}
    </>
  )
}
