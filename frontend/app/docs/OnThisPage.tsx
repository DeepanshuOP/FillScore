'use client'

import { usePathname } from 'next/navigation'
import { useEffect, useState } from 'react'
import { CopyButton } from './CopyButton'

type Item = { id: string; text: string }

/** The third column of the docs: the sections of the open document, the one being read marked, and the page as Markdown. */
export function OnThisPage() {
  const path = usePathname()
  const [items, setItems] = useState<Item[]>([])
  const [at, setAt] = useState('')

  useEffect(() => {
    const heads = [...document.querySelectorAll<HTMLElement>('#main h2[id]')]
    const list = heads.map((h) => ({ id: h.id, text: h.textContent ?? '' }))
    const frame = requestAnimationFrame(() => { setItems(list); setAt(list[0]?.id ?? '') })
    const seen = new Set<string>()
    const io = new IntersectionObserver((entries) => {
      for (const e of entries) if (e.isIntersecting) seen.add(e.target.id); else seen.delete(e.target.id)
      const first = list.find((i) => seen.has(i.id))
      if (first) setAt(first.id)
    }, { rootMargin: '-96px 0px -60% 0px' })
    heads.forEach((h) => io.observe(h))
    return () => { cancelAnimationFrame(frame); io.disconnect() }
  }, [path])

  return (
    <aside className="d-toc" aria-label="This page">
      {items.length > 1 ? (
        <nav aria-label="On this page">
          <p>On this page</p>
          <ul>{items.map((i) => <li key={i.id}><a href={`#${i.id}`} aria-current={at === i.id ? 'location' : undefined}>{i.text}</a></li>)}</ul>
        </nav>
      ) : null}
      <div className="d-toc-tools">
        <CopyButton page label="Copy page as Markdown" />
        <a href="/llms.txt">llms.txt</a>
      </div>
    </aside>
  )
}
