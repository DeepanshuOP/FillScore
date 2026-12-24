import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import Link from 'next/link'
import SiteFooter from './components/SiteFooter'
import { Headline, SUBLINE } from './components/home/Headline'
import { DayPoster } from './components/home/DayPoster'
import { Agents, Bento, Closing, Evidence, Traders } from './components/home/Sections'
import { MarketingNav } from './components/marketing/MarketingNav'
import { PlayOut } from './components/marketing/PlayOut'
import { loadDayLine } from './lib/home/dayLine'
import { loadPlay } from './lib/home/playData'
import { loadSpark } from './lib/home/sparkData'
import { Button } from './ui/v8/Button'
import { Plate } from './ui/v8/Plate'
import { ProofStrip, type ProofItem } from './ui/v8/ProofStrip'
import { TradeInspector } from './ui/v8/inspector/TradeInspector'
import type { InspectorManifest } from './ui/v8/inspector/inspectorModel'
import './ui/v8/inspector/inspector.css'

const PROOF: ProofItem[] = [
  { label: 'Signed reports', detail: 'Ed25519, checked in your browser', href: '/verify' },
  { label: 'Published method', detail: 'Every formula with its source', href: '/methodology' },
  { label: 'OpenAPI 3.1', detail: 'The whole API in one file', href: '/docs/api' },
  { label: 'fillscore-metrics', detail: 'The formulas, on PyPI', href: 'https://pypi.org/project/fillscore-metrics/' },
  { label: 'Open source', detail: 'The code behind each figure', href: 'https://github.com/DeepanshuOP/FillScore' },
]

// Each read names its folder in the call itself: the build then puts only that folder in the server output, not the whole project.
const example = (name: string) => readFileSync(join(process.cwd(), 'app/docs/quickstart/examples', name), 'utf8')
const readManifest = () => JSON.parse(readFileSync(join(process.cwd(), 'public/trade/manifest.json'), 'utf8')) as InspectorManifest
/** The command block of docs/mcp that adds the server on a demo account, as the page prints it. */
const mcpCommand = () => /```bash\n(claude mcp add[\s\S]*?)\n```/.exec(readFileSync(join(process.cwd(), 'app/docs/content/mcp.md'), 'utf8'))?.[1] ?? ''

/**
 * The public home (design v9). The Trade Inspector holds one real order of a demo account; "Five minutes after one fill" plays out the
 * public prints that followed it as the reader scrolls; then the account, the evidence, the ways to read it, and three finished audits.
 * Every figure is text cut from the committed demo build or the tile manifest; the page asks the API for nothing.
 */
export default function Home() {
  const manifest = readManifest()
  const t = manifest.figures.text
  return (
    <>
      <MarketingNav />
      <main id="main" data-v8>
        <section className="v8-container v8-hero s-hero" aria-labelledby="hero-title">
          <div className="v8-hero-inner">
            <h1 id="hero-title" className="v8-display"><Headline m={manifest} spark={loadSpark(manifest)} /></h1>
            <p className="v8-lead">{SUBLINE}</p>
            <div className="v8-hero-actions">
              <Button href="/demo" size="lg">Try the demo</Button>
              <Button href="/how-it-works" variant="secondary" size="lg">How it works</Button>
            </div>
          </div>
        </section>
        <section className="v8-container" aria-label="A real fill, from a day down to a second">
          <Plate className="v8-hero-plate s-hero-plate">
            <div role="group" aria-label="Trade Inspector" className="v8-window v8-hero-window">
              <TradeInspector intro manifest={manifest} tilesBase="/trade"
                poster={<DayPoster day={loadDayLine(manifest)} alt={`One ${manifest.figures.sideLabel} fill of ${t.qty} BTC on a day of public Binance prints.`} />} />
            </div>
          </Plate>
          <p className="v8-prov">Synthetic trader, real Binance prices. The {manifest.source.prints.toLocaleString('en-US')} prints of 3 January 2024 come from <a href={manifest.source.url} rel="noopener noreferrer">Binance’s public file</a>, checked against its published checksum.</p>
          <div className="s-proof"><ProofStrip items={PROOF} /></div>
        </section>
        <div className="s-rail">
          <section className="s-sec" aria-labelledby="play-title">
            <h2 id="play-title" className="s-h2">Five minutes after one fill. <span>Scroll to let them pass.</span></h2>
            <PlayOut data={loadPlay(manifest)} />
            <p className="s-note">The time axis is stretched near the fill, so one second is as easy to read as one minute. Price impact coincided with the fill; it does not show what moved the price. <Link href="/methodology">Read the method</Link></p>
          </section>
          <Bento />
          <Evidence />
          <Agents tabs={[
            { id: 'mcp', label: 'MCP', code: mcpCommand() },
            { id: 'curl', label: 'cURL', code: example('quickstart.sh') },
            { id: 'ts', label: 'TypeScript', code: example('quickstart.ts') },
            { id: 'py', label: 'Python', code: example('quickstart.py') },
          ]} />
          <Traders />
          <Closing />
        </div>
      </main>
      <SiteFooter />
    </>
  )
}
