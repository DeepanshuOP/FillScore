/**
 * Deepanshu's decision (2026-11-23): every receipt-style fee line reads "Fees (published rate)" on the line itself, as the
 * unfilled line reads "Unfilled orders (modelled)". Reason: the fee figure is the published rate applied to the fills, not an
 * independently measured fee (DESIGN.md section 12 rule 6), and a note fold is not where that may live alone.
 * The receipt of /how-it-works is the public page that prints a fee line (the hero receipt left the home with design v9).
 */
import { describe, expect, it } from 'vitest'
import { renderToStaticMarkup } from 'react-dom/server'
import { HowItReads } from './HowItReads'
import { FEE_LINE } from '../../dashboard/receiptCopy'

describe('fee line wording on the marketing receipts', () => {
  const html = renderToStaticMarkup(<HowItReads />)
  it('the shared label is the decided wording', () => {
    expect(FEE_LINE).toBe('Fees (published rate)')
  })
  it('/how-it-works receipt: the fee line reads Fees (published rate), and says it was not independently measured', () => {
    expect(html).toContain('<span class="lab">Fees (published rate)</span>')
    expect(html).not.toContain('<span class="lab">Fees</span>')
    expect(html).toContain('not independently measured')
  })
  // hand values of the committed fixture landing-order.replay.json: fees 10.0 bps and $0.25, total $0.25 and 10.0 bps
  it('the receipt prints the measured figures of the fixture, with a true minus sign', () => {
    const text = html.replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ')
    expect(text).toContain('Fees (published rate) 10.0 bps $0.25')
    expect(text).toContain('Total 10.0 bps $0.25')
    expect(text).not.toMatch(/-\$|-\d/)
  })
})
