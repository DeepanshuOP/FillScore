/**
 * A3 (orders of 2026-11-23): provenance prints once per page. Rewritten for the v5 landing (orders of 2026-11-26), same fact: the old
 * ticker-tape label and phone receipt are gone, so the hero's provenance is the receipt's header line (the object that can be
 * screenshotted alone) and the caption under it, and the headline block (headline, sentence, buttons) repeats nothing.
 */
import { describe, expect, it } from 'vitest'
import { renderToStaticMarkup } from 'react-dom/server'
import { ReceiptHero } from './ReceiptHero'

const LINE = /synthetic trader, real prices/gi

describe('hero provenance', () => {
  it('the receipt header names it once, the caption states it in a sentence, and the copy block before the receipt states none', () => {
    const html = renderToStaticMarkup(<ReceiptHero />)
    expect(html.match(LINE)?.length).toBe(1)
    expect(html).toContain('One demo order from a synthetic trader')
    const copyBlock = html.slice(0, html.indexOf('data-testid="hero-receipt"'))
    expect(copyBlock).not.toMatch(/synthetic/i)
  })
})
