import type { Metadata } from 'next'
import Link from 'next/link'
import { BookOpen, Boxes, FlaskConical, Plug, Ruler, TerminalSquare, Webhook, type LucideIcon } from 'lucide-react'
import { DOCS } from './docsList'

export const metadata: Metadata = { title: 'Docs — FillScore', description: 'The documents of FillScore: the MCP client, the metrics package and the methodology.' }

const ICONS: Record<string, LucideIcon> = {
  '/docs/quickstart': TerminalSquare, '/docs/api': BookOpen, '/docs/webhooks': Webhook, '/docs/mcp': Plug, '/docs/package': Boxes, '/evals': FlaskConical, '/methodology': Ruler,
}

export default function DocsHub() {
  return (
    <div className="d-prose">
      <h1>Docs</h1>
      <p>What you can read, run and check yourself. FillScore audits past execution; none of these documents predicts or advises.</p>
      <ul className="d-cards">
        {DOCS.map((d) => {
          const Icon = ICONS[d.href]
          return (
            <li key={d.href}>
              <Link href={d.href}>
                {Icon ? <Icon aria-hidden="true" /> : null}
                <strong>{d.title}</strong>
                <span>{d.line}</span>
              </Link>
            </li>
          )
        })}
      </ul>
    </div>
  )
}
