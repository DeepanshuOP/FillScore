'use client'

import { useId, useState } from 'react'

type Run = { question: string; answer: string; values: string[] }

/** The answer with every figure the code placed set apart, in the order the recording lists them. The words are the recording's own. */
export function markValues(answer: string, values: string[]): Array<{ text: string; placed: boolean }> {
  const out: Array<{ text: string; placed: boolean }> = []
  let rest = answer
  for (const v of values) {
    const at = rest.indexOf(v)
    if (at < 0) continue
    if (at > 0) out.push({ text: rest.slice(0, at), placed: false })
    out.push({ text: v, placed: true })
    rest = rest.slice(at + v.length)
  }
  if (rest) out.push({ text: rest, placed: false })
  return out
}

/** Recorded questions of the demo account. Choosing one shows its recorded answer; nothing is sent to a model. */
export function AskDemo({ runs }: { runs: Run[] }) {
  const [i, setI] = useState(0)
  const id = useId()
  return (
    <div className="s-ask">
      <div className="s-ask-list" role="group" aria-label="Recorded questions">
        {runs.map((r, k) => <button key={r.question} type="button" aria-pressed={k === i} aria-controls={id} onClick={() => setI(k)}>{r.question}</button>)}
      </div>
      <div id={id} className="s-ask-answer" aria-live="polite">
        <p key={i}>{markValues(runs[i].answer, runs[i].values).map((x, k) => (x.placed ? <mark key={k}>{x.text}</mark> : <span key={k}>{x.text}</span>))}</p>
        <small>Recorded answer. The marked figures were placed by code from the stored measurements.</small>
      </div>
    </div>
  )
}
