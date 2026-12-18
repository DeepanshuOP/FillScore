import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { renderToStaticMarkup } from 'react-dom/server'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { TextReveal } from './TextReveal'
import { litWords, revealProgress } from './revealMath'

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

describe('revealProgress (hand-computed)', () => {
  // progress = clamp((0.9 * vh - top) / (height + 0.4 * vh), 0, 1)
  // vh 1000, height 200: denominator 200 + 400 = 600.
  it('is 0 while the block is still below 90% of the viewport height', () => {
    expect(revealProgress(900, 200, 1000)).toBe(0) // (900 - 900) / 600
    expect(revealProgress(1200, 200, 1000)).toBe(0) // negative, clamped
  })
  it('is 0.5 half way: top 600 gives (900 - 600) / 600', () => {
    expect(revealProgress(600, 200, 1000)).toBe(0.5)
  })
  it('is 1 once the block has risen 600 px past that line, and stays 1', () => {
    expect(revealProgress(300, 200, 1000)).toBe(1) // 600 / 600
    expect(revealProgress(-500, 200, 1000)).toBe(1)
  })
})

describe('litWords', () => {
  it('floor(progress x words): 0.25 of 10 words is 2, and the end is all of them', () => {
    expect(litWords(0, 10)).toBe(0)
    expect(litWords(0.25, 10)).toBe(2)
    expect(litWords(0.5, 10)).toBe(5)
    expect(litWords(1, 10)).toBe(10)
  })
})

describe('TextReveal', () => {
  it('server markup is the finished state: every word in ink, nothing armed', () => {
    const h = renderToStaticMarkup(<TextReveal as="h2">Finding a time took a week</TextReveal>)
    expect(h).toContain('data-armed="false"')
    expect((h.match(/data-lit="true"/g) ?? []).length).toBe(6)
    expect(h).toContain('<h2')
  })
  it('keeps the text readable as one string for assistive technology', () => {
    const h = renderToStaticMarkup(<TextReveal>Every fill has a cost</TextReveal>)
    expect(h.replace(/<[^>]+>/g, '')).toContain('Every fill has a cost')
  })

  const hostRender = (reduced: boolean) => {
    vi.stubGlobal('matchMedia', (q: string) => ({ matches: reduced && q.includes('reduce'), media: q, addEventListener() {}, removeEventListener() {} }))
    const host = document.createElement('div'); document.body.appendChild(host)
    const root = createRoot(host)
    act(() => root.render(<TextReveal>one two three four</TextReveal>))
    return { host, root }
  }
  afterEach(() => { vi.unstubAllGlobals(); document.body.innerHTML = '' })

  it('under reduced motion the words stay lit and no scroll listener is added', () => {
    const add = vi.spyOn(window, 'addEventListener')
    const { host, root } = hostRender(true)
    expect(host.querySelector('[data-armed]')!.getAttribute('data-armed')).toBe('false')
    expect(host.querySelectorAll('[data-lit="true"]').length).toBe(4)
    expect(add.mock.calls.filter((c) => c[0] === 'scroll').length).toBe(0)
    act(() => root.unmount())
  })
  it('with motion allowed it arms itself on mount and starts from the measured position', () => {
    const { host, root } = hostRender(false)
    // jsdom lays nothing out: top 0, height 0, viewport 768 (the jsdom default) gives 0.9 * 768 / (0 + 0.4 * 768) = 2.25, clamped to 1
    expect(host.querySelector('[data-armed]')!.getAttribute('data-armed')).toBe('true')
    expect(host.querySelectorAll('[data-lit="true"]').length).toBe(4)
    act(() => root.unmount())
  })
})
