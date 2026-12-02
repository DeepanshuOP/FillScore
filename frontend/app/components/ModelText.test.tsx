// @vitest-environment jsdom
/**
 * Orders of 2026-12-03, step 2. A block of recorded model text whose figure code placed in a form that breaks the round-to-zero rule
 * (">-0.01 bps") is never edited (CLAUDE.md rule 6). It is shown behind a closed "Show the recorded text" control, under the
 * language-model heading, and a sentence of code says what the figure rounds to. The Benchmark card of a demo account states in code
 * that no benchmark exists for it, and the recorded text sits behind the same control.
 */
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import { ModelText, RecordedBenchmark } from './ModelText'
import { BENCHMARK_DEMO_UNAVAILABLE } from '../utils/councilStatus'

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

const TEXT = 'The trader executed 268 limit orders and 76 market orders, paying a median spread of >-0.01 bps with no adverse market fills.'

describe('ModelText', () => {
  it('an ordinary recorded text is printed verbatim, in the open', () => {
    const html = renderToStaticMarkup(<ModelText text="The trader paid $23.96 in fees." />)
    expect(html).toContain('The trader paid $23.96 in fees.')
    expect(html).not.toContain('Show the recorded text')
  })

  it('a text with ">-0.01 bps" is not on the page while the control is closed', () => {
    const html = renderToStaticMarkup(<ModelText text={TEXT} />)
    expect(html).not.toContain('-0.01')
    expect(html).not.toContain('&gt;-0')
    expect(html).toContain('Show the recorded text')
    expect(html).toContain('rounds to zero')
  })

  it('opening the control shows the recorded text, verbatim', () => {
    const host = document.createElement('div')
    document.body.appendChild(host)
    const root = createRoot(host)
    act(() => root.render(<ModelText text={TEXT} />))
    act(() => { (host.querySelector('button[aria-expanded="false"]') as HTMLElement).click() })
    expect(host.textContent).toContain(TEXT)
    act(() => root.unmount())
  })
})

describe('RecordedBenchmark', () => {
  const html = renderToStaticMarkup(<RecordedBenchmark label="Model's label, as recorded: negative" finding="Alpha verdict: NEGATIVE." />)
  it('states in code that the benchmark is not available for this account', () => {
    expect(html).toContain(BENCHMARK_DEMO_UNAVAILABLE)
    expect(html).toContain('data-testid="council-benchmark-unavailable"')
  })
  it('keeps the language-model heading in the open and the recorded text behind a closed "Show the recorded text"', () => {
    expect(html).toContain('Language model: its finding, as recorded')
    expect(html).toContain('Show the recorded text')
    expect(html).not.toContain('Alpha verdict')
    expect(html).not.toContain('negative')
  })
  it('opening it shows the label and the finding verbatim', () => {
    const host = document.createElement('div')
    document.body.appendChild(host)
    const root = createRoot(host)
    act(() => root.render(<RecordedBenchmark label="Model's label, as recorded: negative" finding="Alpha verdict: NEGATIVE." />))
    act(() => { (host.querySelector('button[aria-expanded="false"]') as HTMLElement).click() })
    expect(host.textContent).toContain('Alpha verdict: NEGATIVE.')
    expect(host.textContent).toContain("Model's label, as recorded: negative")
    act(() => root.unmount())
  })
})
