import type { DayLine } from '../../lib/home/dayLine'

const pct = (v: number) => `${(v * 100).toFixed(3)}%`

/**
 * The first frame of the Trade Inspector (24 h), drawn by the server in the theme's own colours: it fits any size, it needs no image file,
 * and the canvas that replaces it has the same margins, line and labels (`MARGIN` in inspector/draw.ts), so nothing seems to move.
 */
export function DayPoster({ day, alt }: { day: DayLine; alt: string }) {
  return (
    <div className="s-day" role="img" aria-label={alt}>
      {day.prices.map((p) => <span key={p.text} className="s-day-price" data-minor={p.minor} style={{ top: pct(p.y) }}><small>{p.text}</small></span>)}
      {day.times.map((t) => <span key={t.text} className="s-day-time" data-minor={t.minor} style={{ left: pct(t.x) }}><small>{t.text}</small></span>)}
      <svg viewBox="0 0 2000 1000" preserveAspectRatio="none" aria-hidden="true"><path d={day.path} /></svg>
      <i style={{ left: pct(day.fill.x), top: pct(day.fill.y) }} />
    </div>
  )
}
