'use client'

import { useEffect, useMemo, useState } from 'react'
import { RotateCcw } from 'lucide-react'

export type FillRecord = { symbol: string; side: string; qty: string; price: string; mid: string; time: string; effectiveBps: string; sha256: string }

const bump = (s: string, at: number) => s.slice(0, at) + String((Number(s[at]) + 1) % 10) + s.slice(at + 1)

/** The SHA-256 of a record's JSON text, made by the browser itself. */
export async function hashRecord(record: Omit<FillRecord, 'sha256'>): Promise<string> {
  const bytes = new TextEncoder().encode(JSON.stringify(record))
  const digest = await crypto.subtle.digest('SHA-256', bytes)
  return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, '0')).join('')
}

/**
 * "Change a digit": the price of one demo fill, digit by digit, beside the 64 characters of its SHA-256. Pressing a digit changes it and
 * the browser hashes the record again, so the reader sees for themselves that an edited record no longer matches. The recorded price is
 * always one press away, and an edited one is labelled as edited: it is never shown as a measurement.
 */
export function HashPanel({ record }: { record: FillRecord }) {
  const { sha256, ...rest } = record
  const [price, setPrice] = useState(record.price)
  const [hash, setHash] = useState<string | null>(sha256)
  const edited = price !== record.price
  const symbol = rest.symbol, side = rest.side, qty = rest.qty, mid = rest.mid, time = rest.time, effectiveBps = rest.effectiveBps

  useEffect(() => {
    let live = true
    // key order is the order the record was hashed in (e2e-shots/home-data.ts)
    hashRecord({ symbol, side, qty, price, mid, time, effectiveBps }).then((h) => { if (live) setHash(h) }).catch(() => { if (live) setHash(null) })
    return () => { live = false }
  }, [price, symbol, side, qty, mid, time, effectiveBps])

  const cells = useMemo(() => [...(hash ?? sha256)], [hash, sha256])
  const differ = cells.filter((c, i) => c !== sha256[i]).length
  return (
    <div className="s-hash">
      <div className="s-hash-record">
        <p className="s-hash-label">{edited ? 'Price, edited by you' : 'Price, as recorded'}</p>
        <div className="s-digits" role="group" aria-label="The recorded price. Press a digit to change it.">
          {[...price].map((ch, i) => (/\d/.test(ch)
            ? <button key={i} type="button" data-edited={ch !== record.price[i]} aria-label={`Digit ${ch}, press to change it`} onClick={() => setPrice((p) => bump(p, i))}>{ch}</button>
            : <span key={i} aria-hidden="true">{ch}</span>))}
        </div>
        <dl>
          <div><dt>Side</dt><dd>{side}</dd></div>
          <div><dt>Quantity</dt><dd>{qty} BTC</dd></div>
          <div><dt>Mid</dt><dd>{mid}</dd></div>
          <div><dt>Time</dt><dd>{time}</dd></div>
        </dl>
      </div>
      <div className="s-hash-out">
        <div className="s-hash-grid" role="img" aria-label={edited ? `The hash of the edited record. ${differ} of 64 characters differ from the recorded hash.` : `The recorded hash, ${sha256}`}>
          {cells.map((c, i) => <span key={i} data-differs={c !== sha256[i]}>{c}</span>)}
        </div>
        <div className="s-hash-foot">
          <p role="status" data-match={!edited}>
            {hash === null ? 'This browser could not compute the hash.' : edited ? `Does not match: ${differ} of 64 characters differ.` : 'Matches the recorded hash.'}
          </p>
          <button type="button" className="v8-btn" data-variant="secondary" data-size="sm" disabled={!edited} onClick={() => setPrice(record.price)}><RotateCcw aria-hidden="true" className="size-4" />Restore</button>
        </div>
      </div>
    </div>
  )
}
