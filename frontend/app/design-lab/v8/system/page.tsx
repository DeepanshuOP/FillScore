import { contrastRatio } from '../../../ui/contrast'
import { V8_COLORS, V8_MOTION, V8_RADII, V8_SHADOWS, V8_SPACING, V8_TYPE } from '../../../ui/v8/tokens'
import SystemDemos from './SystemDemos'

// Design v8 system page: every token (read from tokens.ts, which tokens.test.ts holds equal to v8.css) and every component.
// The contrast ratios here are design documentation computed on the server; no product figure is computed in a browser.

const r1 = (n: number) => (Math.round(n * 10) / 10).toFixed(1)

export default function SystemPage() {
  return (
    <div className="pb-24">
      <div className="v8-container" style={{ paddingTop: 48 }}>
        <p className="v8-caption v8-muted">Design v8 · dev only</p>
        <h1 className="v8-display" style={{ marginTop: 8 }}>System</h1>
        <p className="v8-lead" style={{ marginTop: 16, maxWidth: 640 }}>Tokens first, then every component. Toggle the theme on the right to see both.</p>

        <section aria-labelledby="t-colour" className="v8-section" style={{ paddingBlock: 40 }}>
          <h2 id="t-colour" className="v8-h3">Colour</h2>
          <div style={{ display: 'grid', gap: 8, gridTemplateColumns: 'repeat(auto-fill, minmax(220px, 1fr))', marginTop: 16 }}>
            {V8_COLORS.map((c) => (
              <div key={c.name} style={{ border: '1px solid var(--v8-hairline)', borderRadius: 'var(--v8-r-button-lg)', overflow: 'hidden' }}>
                <div style={{ height: 56, background: `var(--v8-${c.name})`, borderBottom: '1px solid var(--v8-hairline)' }} />
                <div style={{ padding: '10px 12px' }}>
                  <div className="v8-small" style={{ fontWeight: 600 }}>--v8-{c.name}</div>
                  <div className="v8-figure v8-muted">{c.light} · {c.dark}</div>
                  <div className="v8-caption v8-muted" style={{ marginTop: 4 }}>{c.role}</div>
                  {c.name !== 'page' && c.name !== 'card' && c.name !== 'stage' && c.name !== 'tray' && c.name !== 'ink-on' ? <div className="v8-caption v8-muted">on page, light: {r1(contrastRatio(c.light, V8_COLORS[0].light))}:1</div> : null}
                </div>
              </div>
            ))}
          </div>
        </section>

        <section aria-labelledby="t-radius" style={{ paddingBlock: 24 }}>
          <h2 id="t-radius" className="v8-h3">Radius, nested: each container is at least 4 px rounder than what it holds</h2>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 16, marginTop: 16 }}>
            {V8_RADII.map((r) => (
              <div key={r.name} style={{ width: 150 }}>
                <div style={{ height: 72, background: 'var(--v8-stage)', borderRadius: `var(--v8-${r.name})`, boxShadow: 'inset 0 0 0 1px var(--v8-hairline)' }} />
                <div className="v8-small" style={{ fontWeight: 600, marginTop: 6 }}>{r.name} · {r.value}</div>
                <div className="v8-caption v8-muted">{r.role}</div>
              </div>
            ))}
          </div>
        </section>

        <section aria-labelledby="t-space" style={{ paddingBlock: 24 }}>
          <h2 id="t-space" className="v8-h3">Spacing and tap size</h2>
          <div style={{ display: 'grid', gap: 6, marginTop: 16 }}>
            {V8_SPACING.map((s) => (
              <div key={s.name} style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
                <span className="v8-figure" style={{ width: 56 }}>{s.name}</span>
                <span style={{ height: 12, width: `var(--v8-${s.name})`, background: 'var(--v8-ink)', borderRadius: 3 }} />
                <span className="v8-figure v8-muted">{s.value}</span>
                <span className="v8-caption v8-muted">{s.role}</span>
              </div>
            ))}
            <div className="v8-caption v8-muted">--v8-hit: 44px, the minimum height and width of every control.</div>
          </div>
        </section>

        <section aria-labelledby="t-type" style={{ paddingBlock: 24 }}>
          <h2 id="t-type" className="v8-h3">Type</h2>
          <div style={{ display: 'grid', gap: 18, marginTop: 16 }}>
            {V8_TYPE.map((t) => (
              <div key={t.name} style={{ display: 'grid', gap: 4 }}>
                <div className="v8-caption v8-muted">{t.name} · {t.font} · {t.weight} · {t.size} / {t.line} · tracking {t.tracking} · {t.role}</div>
                <div style={{ fontFamily: t.font === 'Cal Sans' ? 'var(--v8-font-display)' : t.font === 'Geist Mono' ? 'var(--v8-font-mono)' : 'var(--v8-font-body)', fontWeight: t.weight, fontSize: `var(--v8-t-${t.name}-size)`, lineHeight: t.line, letterSpacing: t.tracking, fontVariantNumeric: 'tabular-nums' }}>
                  {t.name === 'figure' ? '0123456789 +0.76 bps  42,555.415' : 'Every fill has a cost'}
                </div>
              </div>
            ))}
          </div>
        </section>

        <section aria-labelledby="t-motion" style={{ paddingBlock: 24 }}>
          <h2 id="t-motion" className="v8-h3">Motion and shadow</h2>
          <ul style={{ margin: '16px 0 0', padding: 0, listStyle: 'none', display: 'grid', gap: 4 }}>
            {V8_MOTION.map((m) => <li key={m.name} className="v8-figure">--v8-{m.name}: {m.value} <span className="v8-muted">{m.role}</span></li>)}
          </ul>
          <p className="v8-caption v8-muted" style={{ marginTop: 8 }}>Under prefers-reduced-motion every duration is 0.01 ms and scroll-linked motion is off.</p>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 24, marginTop: 20 }}>
            {V8_SHADOWS.map((s) => (
              <div key={s.name} style={{ width: 200 }}>
                <div style={{ height: 72, borderRadius: 'var(--v8-r-button-lg)', background: 'var(--v8-card)', boxShadow: `var(--v8-${s.name})` }} />
                <div className="v8-small" style={{ fontWeight: 600, marginTop: 8 }}>{s.name}</div>
                <div className="v8-caption v8-muted">{s.role}</div>
              </div>
            ))}
          </div>
        </section>
      </div>
      <div className="v8-container"><SystemDemos /></div>
    </div>
  )
}
