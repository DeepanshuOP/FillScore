'use client'

import { useState } from 'react'
import { Activity, Home, Layers, ListChecks } from 'lucide-react'
import { AppShell } from '../../../ui/v8/AppShell'
import { AppWindow } from '../../../ui/v8/AppWindow'
import { Button } from '../../../ui/v8/Button'
import { Card } from '../../../ui/v8/Card'
import { CodeCard } from '../../../ui/v8/CodeCard'
import { InlineChip } from '../../../ui/v8/InlineChip'
import { NavTray } from '../../../ui/v8/NavTray'
import { PillBadge } from '../../../ui/v8/PillBadge'
import { ProofStrip } from '../../../ui/v8/ProofStrip'
import { SegmentedTabs } from '../../../ui/v8/SegmentedTabs'
import { TextReveal } from '../../../ui/v8/TextReveal'
import { ViewToggle } from '../../../ui/v8/ViewToggle'
import { ThemeToggle } from '../../../components/shell/ThemeToggle'
import manifest from '../../v7/tiles/manifest.json'

const SAMPLE = { orderId: manifest.orderId, side: manifest.figures.sideLabel, effectiveBps: manifest.figures.text.effective.bps, provenance: manifest.provenance }

function Block({ id, title, note, children }: { id: string; title: string; note: string; children: React.ReactNode }) {
  return (
    <section id={id} aria-labelledby={`${id}-h`} className="v8-section" style={{ paddingBlock: 40, borderTop: '1px solid var(--v8-hairline)' }}>
      <h2 id={`${id}-h`} className="v8-h3">{title}</h2>
      <p className="v8-small v8-muted" style={{ margin: '4px 0 20px', maxWidth: 640 }}>{note}</p>
      {children}
    </section>
  )
}

export default function SystemDemos() {
  const [tab, setTab] = useState('1h')
  const [tab2, setTab2] = useState('web')
  return (
    <>
      <div className="v8-container" style={{ paddingTop: 16, display: 'flex', justifyContent: 'flex-end' }}><ThemeToggle /></div>

      <Block id="c-nav" title="NavTray" note="Floating grey tray; links centre, text link and a dark pill right. Under 900 px the links sit behind a 44 px menu button.">
        <div style={{ margin: '-8px 0 0' }}>
          <NavTray links={[{ label: 'How it works', href: '/design-lab/v8/system#c-nav' }, { label: 'Methodology', href: '/methodology' }, { label: 'Verify', href: '/verify' }, { label: 'Docs', href: '/docs' }]}
            signIn={{ label: 'Sign in', href: '/login' }} cta={{ label: 'Open the demo', href: '/demo' }} current="/methodology" />
        </div>
      </Block>

      <Block id="c-btn" title="Button" note="Primary (dark), secondary (white, hairline) and ghost, in sm (44 px), md (48 px) and lg (56 px, 64 px from 640 px wide).">
        <div style={{ display: 'grid', gap: 16 }}>
          {(['sm', 'md', 'lg'] as const).map((s) => (
            <div key={s} style={{ display: 'flex', flexWrap: 'wrap', gap: 12, alignItems: 'center' }}>
              <Button size={s}>Open the demo</Button>
              <Button size={s} variant="secondary">Verify a report</Button>
              <Button size={s} variant="ghost">Read the method</Button>
              <Button size={s} disabled>Disabled</Button>
            </div>
          ))}
        </div>
      </Block>

      <Block id="c-pill" title="PillBadge" note="Small bordered pill above a headline, with an optional grey label chip.">
        <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap' }}>
          <PillBadge>Real Binance prints · Signed evidence</PillBadge>
          <PillBadge label="Read-only">Keys cannot trade or withdraw</PillBadge>
        </div>
      </Block>

      <Block id="c-chip" title="InlineChip" note="A small live object between the words of a headline, as tall as the lowercase letters. This one carries the effective cost stored in the v7 manifest.">
        <p className="v8-display" style={{ maxWidth: 980 }}>One fill cost <InlineChip label={`${manifest.figures.text.effective.bps} bps`}>{manifest.figures.text.effective.bps} bps</InlineChip> against the mid.</p>
      </Block>

      <Block id="c-reveal" title="TextReveal" note="Grey to ink word by word as the block scrolls in. Colour only. Reduced motion and no script show it finished.">
        <TextReveal as="h2" className="v8-h2">Every fill is held against the public prints of the same second, and the difference is written down.</TextReveal>
      </Block>

      <Block id="c-tabs" title="SegmentedTabs" note="Sliding white indicator; arrow keys, Home and End. The first paint has the tab's own fill, then the indicator takes over.">
        <div style={{ display: 'grid', gap: 16, justifyItems: 'start' }}>
          <SegmentedTabs label="Zoom level" value={tab} onChange={setTab} items={['24h', '1h', '1m', '10s', '1s', '+5m'].map((l) => ({ id: l, label: l }))} />
          <SegmentedTabs label="Surface" value={tab2} onChange={setTab2} items={[{ id: 'web', label: 'Web app' }, { id: 'api', label: 'API' }, { id: 'mcp', label: 'MCP' }]} />
        </div>
      </Block>

      <Block id="c-card" title="Card" note="White outer card, grey stage, a small white working UI, a bold title and one plain sentence.">
        <div style={{ display: 'grid', gap: 16, gridTemplateColumns: 'repeat(auto-fit, minmax(280px, 1fr))' }}>
          <Card title="One order, one cost" sentence="The stored effective cost of the order, against the mid at the fill.">
            <div className="v8-mini"><div className="v8-caption v8-muted">{SAMPLE.orderId}</div><div className="v8-figure" style={{ fontSize: 28, marginTop: 4 }}>{SAMPLE.effectiveBps} bps</div></div>
          </Card>
          <Card title="No stage" sentence="A card without a working UI is only the title and the sentence." />
        </div>
      </Block>

      <Block id="c-window" title="AppWindow" note="Browser chrome around live content. The only large shadow in the system.">
        <div className="v8-frame"><AppWindow label="Sample window" url="fillscore.app/orders"><div style={{ padding: 24 }}><div className="v8-h3">Orders</div><p className="v8-small v8-muted">Live content goes here.</p></div></AppWindow></div>
      </Block>

      <Block id="c-code" title="CodeCard" note="Tabs and a copy button. The text copied is the text showing.">
        <div style={{ maxWidth: 560 }}>
          <CodeCard label="Connect an agent" tabs={[
            { id: 'prompt', label: 'Prompt', code: 'Connect to the FillScore MCP server, then ask what the demo order cost against the mid.' },
            { id: 'mcp', label: 'MCP', code: '{\n  "mcpServers": {\n    "fillscore": { "command": "npx", "args": ["fillscore-mcp"] }\n  }\n}' },
          ]} />
        </div>
      </Block>

      <Block id="c-view" title="ViewToggle (UI | API)" note="The same object as a screen or as JSON. The JSON is the object, printed as it is.">
        <div style={{ maxWidth: 560 }}>
          <ViewToggle endpoint="GET /design-lab/v7/tiles/manifest.json (fields shown)" data={SAMPLE}
            ui={<div className="v8-mini"><div className="v8-caption v8-muted">{SAMPLE.provenance}</div><div className="v8-figure" style={{ fontSize: 28, marginTop: 4 }}>{SAMPLE.side} · {SAMPLE.effectiveBps} bps</div></div>} />
        </div>
      </Block>

      <Block id="c-proof" title="ProofStrip" note="Facts a reader can check, each a link. It replaces a row of customer logos.">
        <ProofStrip items={[
          { label: 'Signed evidence', detail: 'Ed25519 packs, verified in the browser', href: '/verify' },
          { label: 'OpenAPI 3.1', detail: 'one description of every route', href: '/docs/api' },
          { label: 'Read-only MCP', detail: 'agents read, never trade', href: '/docs' },
        ]} />
      </Block>

      <Block id="c-shell" title="AppShell" note="Grey sidebar, grey top bar, one white content area. Shown inside a fixed-height frame.">
        <div style={{ height: 420, overflow: 'hidden', borderRadius: 'var(--v8-r-frame)', border: '1px solid var(--v8-hairline)', transform: 'translateZ(0)' }}>
          <AppShell title="Home" activeId="home" nav={[
            { id: 'home', label: 'Home', href: '#c-shell', icon: <Home aria-hidden="true" className="size-4" /> },
            { id: 'costs', label: 'Costs', href: '#c-shell', icon: <Activity aria-hidden="true" className="size-4" /> },
            { id: 'orders', label: 'Orders', href: '#c-shell', icon: <ListChecks aria-hidden="true" className="size-4" /> },
            { id: 'fills', label: 'Fills', href: '#c-shell', icon: <Layers aria-hidden="true" className="size-4" /> },
          ]}><p className="v8-small v8-muted">Page content.</p></AppShell>
        </div>
      </Block>
    </>
  )
}
