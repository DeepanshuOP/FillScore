'use client'

import { useEffect, useRef, useState, type CSSProperties } from 'react'
import { barBox, HORIZONS, STOPS, stopToX, type HorizonId } from '../../lib/home/playModel'
import { useReducedMotion } from '../../ui/v8/useReducedMotion'

export type PlayBars = { realized: string; impact: string; realizedBps: number; impactBps: number }
export type PlayHorizon = { id: HorizonId; at: string; mid: string; y: number; bars: PlayBars }
export type PlayData = {
  /** Three drawings in a unit box scaled to 1000 x 400: the price line, the buyer-initiated and the seller-initiated prints. */
  line: string; buys: string; sells: string
  midY: number; fillY: number
  fill: { side: string; qty: string; price: string; time: string; mid: string; effective: string; effectiveBps: number }
  horizons: PlayHorizon[]
}

const LIMIT = 36   // the bars' box runs from -36 to +36 bps: wide enough for the largest part, 31.72 bps
const css = (v: Record<string, string>) => v as CSSProperties
const pct = (v: number) => `${(v * 100).toFixed(3)}%`

/** One served figure as a bar from zero: a cost grows to the right, a gain to the left. */
function Bar({ name, note, text, to, tone }: { name: string; note: string; text: string; to: number; tone: 'part' | 'sum' }) {
  const b = barBox(0, to, LIMIT)
  return (
    <div className="s-bar" data-tone={tone}>
      <span className="s-bar-name">{name}<small>{note}</small></span>
      <span className="s-bar-track" aria-hidden="true">
        <i style={css({ '--l': pct(b.left), '--r': pct(1 - b.left - b.width) })} />
      </span>
      <span className="s-bar-text">{text}</span>
    </div>
  )
}

const dwell = (pos: number) => {
  const i = Math.floor(pos)
  const f = Math.min(1, Math.max(0, (pos - i - 0.22) / 0.56))
  return i + f * f * (3 - 2 * f)
}

/**
 * "Five minutes after one fill": scrolling is time. The steps are plain text in the document; beside them (above them on a phone) a sticky
 * stage holds the public prints around one demo fill. Each step's text also stays in place until the next one takes over, so it can be
 * read while the page moves. As the reader moves from step to step the prints play out along the axis, each later mid lands when its
 * time is reached, and the split of the cost below changes to that horizon. The server sends the finished drawing (every print, the
 * 5 minute split), which is also what a reader without scripts sees; with reduced motion each step shows its own finished frame.
 */
export function PlayOut({ data }: { data: PlayData }) {
  const root = useRef<HTMLDivElement>(null)
  const plot = useRef<HTMLDivElement>(null)
  const stage = useRef<HTMLDivElement>(null)
  const [step, setStep] = useState(HORIZONS.length)
  const reduced = useReducedMotion()

  // on a phone the text stays right under the stage, so it needs the stage's height
  useEffect(() => {
    const el = stage.current
    if (!el || typeof ResizeObserver === 'undefined') return
    const ro = new ResizeObserver(() => root.current?.style.setProperty('--stage', `${el.offsetHeight}px`))
    ro.observe(el)
    return () => ro.disconnect()
  }, [])

  useEffect(() => {
    const list = root.current?.querySelector('ol')
    const el = plot.current
    if (!list || !el) return
    const place = (x: number) => el.style.setProperty('--x', x.toFixed(4))
    let kill = () => {}
    let dead = false
    void Promise.all([import('gsap'), import('gsap/ScrollTrigger')]).then(([{ default: gsap }, { ScrollTrigger }]) => {
      if (dead) return
      gsap.registerPlugin(ScrollTrigger)
      const at = { pos: 0 }
      const show = () => {
        const near = Math.round(at.pos)
        place(reduced ? STOPS[near] : stopToX(dwell(at.pos)))
        setStep(near)
      }
      const n = STOPS.length
      const read = (p: number) => Math.min(n - 1, Math.max(0, p * n - 0.5))
      const st = ScrollTrigger.create({
        // the line where one step hands over to the next: a little under the place where the text rests, lower on a phone (it rests under the stage)
        trigger: list, start: () => `top ${window.innerWidth >= 1024 ? 40 : 72}%`, end: () => `bottom ${window.innerWidth >= 1024 ? 40 : 72}%`,
        onRefresh: (s) => { at.pos = read(s.progress); show() },
        onUpdate: (s) => {
          if (reduced) { at.pos = read(s.progress); show(); return }
          gsap.to(at, { pos: read(s.progress), duration: 0.35, ease: 'power2.out', overwrite: true, onUpdate: show })
        },
      })
      kill = () => { gsap.killTweensOf(at); st.kill() }
    })
    return () => { dead = true; kill() }
  }, [reduced])

  const h = step === 0 ? null : data.horizons[step - 1]
  const f = data.fill
  return (
    <div ref={root} className="s-play">
      <div ref={stage} className="s-play-stage">
        <div className="s-play-card">
          <div className="s-play-head">
            <p>BTCUSDT, public prints</p>
            <ul aria-hidden="true"><li><i className="v8-key v8-key-buy" />Buyer-initiated</li><li><i className="v8-key v8-key-sell" />Seller-initiated</li></ul>
          </div>
          <div ref={plot} className="s-plot" role="img" aria-label={`Public prints from 5 seconds before to 5 minutes after the fill. The mid went from ${f.mid} to ${data.horizons[3].mid}.`} style={css({ '--x': '1' })}>
            <svg className="s-plot-ghost" viewBox="0 0 1000 400" preserveAspectRatio="none" aria-hidden="true"><path d={data.line} /></svg>
            <svg className="s-plot-live" viewBox="0 0 1000 400" preserveAspectRatio="none" aria-hidden="true">
              <path className="l" d={data.line} /><path className="b" d={data.buys} /><path className="s" d={data.sells} />
            </svg>
            <span className="s-midline" style={css({ '--y': pct(data.midY), '--at': pct(STOPS[0]) })} />
            <span className="s-playhead" />
            {data.horizons.map((x, i) => (
              <span key={x.id} className="s-land" data-on={step >= i + 1} data-now={step === i + 1} data-side={i === 3 ? 'left' : i === 2 ? 'room' : 'right'}
                style={css({ '--px': pct(STOPS[i + 1]), '--y': pct(x.y), '--top': pct(Math.min(x.y, data.midY)), '--h': pct(Math.abs(x.y - data.midY)) })}>
                <i className="s-gap" /><i className="s-ring" /><b>{x.mid}</b>
              </span>
            ))}
            <span className="s-fill" style={css({ '--px': pct(STOPS[0]), '--y': pct(data.fillY) })}><i /><b>{f.side} {f.price}</b></span>
          </div>
          <div className="s-axis" aria-hidden="true">
            <span style={{ left: pct(STOPS[0]) }}>fill</span>
            {HORIZONS.map((x, i) => <span key={x.id} data-now={step === i + 1} data-last={i === 3} style={{ left: pct(STOPS[i + 1]) }}>{x.tick}</span>)}
          </div>
          <div className="s-bars">
            <Bar name="Price impact" note="how far the mid moved" text={h ? `${h.bars.impact} bps` : 'not yet'} to={h ? h.bars.impactBps : 0} tone="part" />
            <Bar name="Realized" note="against the later mid" text={h ? `${h.bars.realized} bps` : 'not yet'} to={h ? h.bars.realizedBps : 0} tone="part" />
            <Bar name="Effective cost" note="the two together" text={`${f.effective} bps`} to={f.effectiveBps} tone="sum" />
          </div>
        </div>
      </div>
      <ol className="s-steps">
        <li data-now={step === 0}>
          <div>
            <h3>The fill</h3>
            <p>At {f.time} UTC the demo account sold {f.qty} BTC at {f.price}. The mid, halfway between the last buyer-initiated and seller-initiated prints, was {f.mid}. Against it the sale cost {f.effective} bps.</p>
          </div>
        </li>
        {data.horizons.map((x, i) => (
          <li key={x.id} data-now={step === i + 1}>
            <div>
              <h3>{HORIZONS[i].label}</h3>
              <p>The mid stood at {x.mid}. {SENTENCE[x.id](x, f.effective)}</p>
            </div>
          </li>
        ))}
      </ol>
    </div>
  )
}

const SENTENCE: Record<HorizonId, (h: PlayHorizon, effective: string) => string> = {
  // the two words are explained here, where the first later mid appears
  '1': (h, effective) => `How far it had moved since the fill is the price impact: ${h.bars.impact} bps. The same sale measured against this later mid is the realized part: ${h.bars.realized} bps. Together they are the ${effective} bps the sale cost.`,
  '15': (h) => `The price had kept falling after the sale, so impact read ${h.bars.impact} bps and the realized part ${h.bars.realized} bps.`,
  '60': (h) => `The price had turned. The same fill now read ${h.bars.impact} bps of impact and ${h.bars.realized} bps realized.`,
  '300': (h) => `Impact ${h.bars.impact} bps, realized ${h.bars.realized} bps. The cost of the fill never changed, only its split did. That is why every split in FillScore names its horizon.`,
}
