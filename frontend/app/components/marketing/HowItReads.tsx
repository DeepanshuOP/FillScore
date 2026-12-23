'use client'

import { useEffect, useState } from 'react'
import { GradeStamp } from '../../ui/GradeStamp'
import { apiBase } from '../../lib/apiBase'
import { FEE_LINE } from '../../dashboard/receiptCopy'
import { gradeView, type GradeView } from '../../dashboard/headline'
import { formatUsd, heroCosts } from '../../lib/landing/heroData'
import { formatSignedBps } from '../../ui/format'
import { OrderPlot } from '../home/OrderPlot'

/**
 * How one order is read, in three steps (design v9): the public prints around it, what it cost, and the grade the account got. Each step
 * is a sentence beside a working piece of the product. The order is the fixture of lib/landing; the grade is demo-moderate's served
 * grade, passed in by the page so the first paint has it. Without a served letter the place stays empty: no letter is made up.
 */
export function HowItReads({ initialGrade }: { initialGrade?: GradeView | null } = {}) {
  const [grade, setGrade] = useState<GradeView | null>(initialGrade ?? null)

  useEffect(() => {
    if (initialGrade) return          // already served with the page; nothing to fetch
    let live = true
    fetch(`${apiBase()}/audit/v2?userId=demo-moderate`)
      .then(async (r) => ({ status: r.status, body: await r.json().catch(() => null) }))
      .then((v) => { if (live) setGrade(gradeView(v.status, v.body)) })
      .catch(() => {})
    return () => { live = false }
  }, [initialGrade])

  const terms = [['Spread', heroCosts.spread], ['Impact and timing', heroCosts.impactTiming], [FEE_LINE, heroCosts.fees]] as const
  return (
    <>
      <section className="s-sec s-step" aria-labelledby="read-title">
        <div className="s-step-text">
          <h2 id="read-title">What we read.</h2>
          <p>Every trade the exchange published in the seconds around your order, with its price, its size and which side started it. Your fills are placed among them.</p>
        </div>
        <OrderPlot />
      </section>
      <section className="s-sec s-step" aria-labelledby="cost-title">
        <div className="s-step-text">
          <h2 id="cost-title">What it cost.</h2>
          <p>The order is compared with the price that was there when it was placed. The difference splits into three parts, and the parts add up.</p>
        </div>
        <div className="s-receipt">
          <dl>
            {terms.map(([label, t]) => (
              <div key={label}><dt><span className="lab">{label}</span></dt><dd>{t.bps === null ? null : <small>{formatSignedBps(t.bps)}</small>}{formatUsd(t.usd)}</dd></div>
            ))}
            <div className="s-receipt-total"><dt>Total</dt><dd>{heroCosts.total.bps === null ? null : <small>{formatSignedBps(heroCosts.total.bps)}</small>}{formatUsd(heroCosts.total.usd)}</dd></div>
          </dl>
          <p>Synthetic trader, real prices. The fee is the exchange’s published rate, not independently measured.</p>
        </div>
      </section>
      <section className="s-sec s-step" aria-labelledby="grade-title">
        <div className="s-step-text">
          <h2 id="grade-title">The grade.</h2>
          <p>One letter for the whole account, from every order in the period. It carries the version of the method that made it, and a published grade never changes silently.</p>
        </div>
        <div className="s-stage-grade">
          {grade?.kind === 'graded'
            ? <GradeStamp grade={grade.letter} score={grade.score} period="January 2024" version={grade.scoringVersion} />
            : null}
        </div>
      </section>
    </>
  )
}
