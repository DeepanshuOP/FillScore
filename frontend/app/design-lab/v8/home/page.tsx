import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { AppWindow } from '../../../ui/v8/AppWindow'
import { Button } from '../../../ui/v8/Button'
import { NavTray } from '../../../ui/v8/NavTray'
import { PillBadge } from '../../../ui/v8/PillBadge'
import { Plate } from '../../../ui/v8/Plate'
import { ProofStrip, type ProofItem } from '../../../ui/v8/ProofStrip'
import { TradeInspector } from '../../../ui/v8/inspector/TradeInspector'
import type { InspectorManifest } from '../../../ui/v8/inspector/inspectorModel'
import '../../../ui/v8/inspector/inspector.css'
import { DayPoster } from '../../../components/home/DayPoster'
import { loadDayLine } from '../../../lib/home/dayLine'
import { Headline, SUBLINE } from '../../../components/home/Headline'
import { loadSpark } from '../../../lib/home/sparkData'

export const dynamic = 'force-dynamic'

const NAV = [
  { label: 'How it works', href: '/design-lab/v8/home#how' },
  { label: 'Methodology', href: '/methodology' },
  { label: 'Verify', href: '/verify' },
  { label: 'Docs', href: '/docs/api' },
]
const PROOF: ProofItem[] = [
  { label: 'Ed25519-signed evidence', detail: 'Each report carries a signature you can verify', href: '/verify' },
  { label: 'OpenAPI 3.1', detail: 'The API is described in one file', href: '/docs/api' },
  { label: 'Read-only MCP server', detail: 'Agents read grades; none can trade', href: 'https://github.com/DeepanshuOP/FillScore/tree/main/mcp-server' },
  { label: 'fillscore-metrics on PyPI', detail: 'The cost formulas as a package', href: 'https://pypi.org/project/fillscore-metrics/' },
  { label: 'Open source on GitHub', detail: 'The code that produced these numbers', href: 'https://github.com/DeepanshuOP/FillScore' },
]

export default async function HomeHero({ searchParams }: { searchParams: Promise<{ poster?: string }> }) {
  const { poster } = await searchParams
  const manifest = JSON.parse(readFileSync(join(process.cwd(), 'app/design-lab/v7/tiles/manifest.json'), 'utf8')) as InspectorManifest
  const spark = loadSpark(manifest)
  const still = poster === '1'

  return (
    <>
      <NavTray links={NAV} signIn={{ label: 'Sign in', href: '/login' }} cta={{ label: 'Open the demo', href: '/design-lab/v8/app' }} />
      <main>
        <section className="v8-container v8-hero" aria-labelledby="hero-h">
          <div className="v8-hero-inner">
            <PillBadge>Real Binance prints · Signed evidence</PillBadge>
            <h1 id="hero-h" className="v8-display"><Headline m={manifest} spark={spark} /></h1>
            <p className="v8-lead">{SUBLINE}</p>
            <div className="v8-hero-actions">
              <Button href="/design-lab/v8/app" size="lg">Open the demo</Button>
              <Button href="/verify" variant="secondary" size="lg">Verify a report</Button>
            </div>
            <p className="v8-quiet">Read-only keys · Nothing to install · <a className="v8-minichip" href="/docs/mcp">MCP for agents</a></p>
          </div>
        </section>

        <section className="v8-container v8-hero-frame" aria-label="A real fill, zoomed from a day to a second">
          <Plate className="v8-hero-plate">
            <AppWindow label="Trade Inspector" url="fillscore.app/inspect/demo-moderate" className="v8-hero-window" bodyClassName="v8-insp-body">
              <TradeInspector
                manifest={manifest}
                tilesBase="/design-lab/v7/tiles"
                still={still}
                poster={<DayPoster day={loadDayLine(manifest)} alt={`Still of the Trade Inspector: one ${manifest.figures.sideLabel} fill of ${manifest.figures.text.qty} BTC on a day of public Binance prints.`} />}
              />
            </AppWindow>
          </Plate>
          <p className="v8-prov">{manifest.provenance}. Prices are the {manifest.source.prints.toLocaleString('en-US')} public prints of that day (<a href={manifest.source.url} rel="noopener noreferrer">source file</a>, checked against its published checksum). The trader is synthetic.</p>
        </section>

        <section className="v8-container v8-proof-wrap" aria-label="Proof">
          <p>Facts you can check, instead of logos</p>
          <ProofStrip items={PROOF} />
        </section>
        <div id="how" className="v8-section" />
      </main>
    </>
  )
}
