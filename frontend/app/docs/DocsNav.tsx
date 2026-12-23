'use client'

import Link from 'next/link'
import { usePathname } from 'next/navigation'
import { useEffect, useRef } from 'react'
import { DOCS } from './docsList'

const GROUPS = [
  { name: 'Start', hrefs: ['/docs', '/docs/quickstart'] },
  { name: 'Build', hrefs: ['/docs/api', '/docs/webhooks', '/docs/mcp', '/docs/package'] },
  { name: 'Method', hrefs: ['/methodology', '/evals'] },
] as const

/** The docs shell's left list: three groups on a wide screen, one row that scrolls sideways on a phone. The open document has `aria-current`. */
export function DocsNav() {
  const path = usePathname()
  const ref = useRef<HTMLElement>(null)
  const titles = new Map<string, string>([['/docs', 'Overview'], ...DOCS.map((d) => [d.href, d.title] as const)])
  useEffect(() => {
    const nav = ref.current, on = nav?.querySelector<HTMLElement>('[aria-current="page"]')
    if (nav && on) nav.scrollLeft = on.offsetLeft - 16
  }, [path])
  return (
    <nav ref={ref} aria-label="Docs" className="d-nav">
      {GROUPS.map((g) => (
        <div key={g.name}>
          <p>{g.name}</p>
          <ul>{g.hrefs.map((h) => <li key={h}><Link href={h} aria-current={path === h ? 'page' : undefined}>{titles.get(h)}</Link></li>)}</ul>
        </div>
      ))}
    </nav>
  )
}
