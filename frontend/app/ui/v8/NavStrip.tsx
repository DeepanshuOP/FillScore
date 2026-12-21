'use client'

import Link from 'next/link'
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react'
import type { ShellNavItem } from './AppShell'

/**
 * The page links of the app under 900 px: one line per tab, the strip scrolls sideways, a fade at the right edge shows while there is more
 * to see, and the active tab is scrolled into view (centred, as far as the ends allow). Scroll positions here are layout, never shown.
 */
export function NavStrip({ nav, activeId }: { nav: ShellNavItem[]; activeId: string }) {
  const strip = useRef<HTMLUListElement>(null)
  const [end, setEnd] = useState(false)
  const update = useCallback(() => {
    const s = strip.current
    if (s) setEnd(s.scrollLeft + s.clientWidth >= s.scrollWidth - 1)
  }, [])
  useLayoutEffect(() => {
    const s = strip.current
    const active = s?.querySelector<HTMLElement>('[aria-current="page"]')
    if (s && active) s.scrollLeft = Math.max(0, active.offsetLeft - (s.clientWidth - active.offsetWidth) / 2)
    update()
  }, [activeId, update])
  useEffect(() => {
    window.addEventListener('resize', update)
    return () => window.removeEventListener('resize', update)
  }, [update])
  return (
    <div className="v8-strip-wrap" data-end={end ? 'true' : 'false'}>
      <ul className="v8-strip" aria-label="Pages" ref={strip} onScroll={update}>
        {nav.map((n) => (
          <li key={n.id}>
            <Link href={n.href} className="v8-navlink" aria-current={n.id === activeId ? 'page' : undefined}>{n.icon}{n.label}</Link>
          </li>
        ))}
      </ul>
    </div>
  )
}
