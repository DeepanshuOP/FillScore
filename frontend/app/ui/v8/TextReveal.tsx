'use client'

import { createElement, useLayoutEffect, useState } from 'react'
import { litWords, revealProgress } from './revealMath'
import { useReducedMotion } from './useReducedMotion'

/**
 * Text that goes from grey to ink word by word as its block scrolls into view. Colour only: nothing moves. The server markup and
 * reduced motion show the finished state (every word ink), so no-script visitors and people who asked for less motion get the same
 * words in the same colour. Use it on large text only: the grey is the 3:1 large-text tone (--v8-faint).
 */
export function TextReveal({ children, as = 'p', className }: { children: string; as?: 'h1' | 'h2' | 'h3' | 'p' | 'div'; className?: string }) {
  const words = children.split(/\s+/).filter(Boolean)
  const [el, setEl] = useState<HTMLElement | null>(null)
  const reduced = useReducedMotion()
  const [armed, setArmed] = useState(false)
  const [lit, setLit] = useState(words.length)

  useLayoutEffect(() => {
    if (reduced) { setArmed(false); setLit(words.length); return } // eslint-disable-line react-hooks/set-state-in-effect -- the finished state
    if (!el) return
    const update = () => {
      const r = el.getBoundingClientRect()
      setLit(litWords(revealProgress(r.top, r.height, window.innerHeight), words.length))
    }
    setArmed(true)
    update()
    let raf = 0
    const onScroll = () => { cancelAnimationFrame(raf); raf = requestAnimationFrame(update) }
    window.addEventListener('scroll', onScroll, { passive: true })
    window.addEventListener('resize', onScroll)
    return () => { cancelAnimationFrame(raf); window.removeEventListener('scroll', onScroll); window.removeEventListener('resize', onScroll) }
  }, [reduced, words.length, el])

  return createElement(
    as,
    { ref: setEl, className, 'data-armed': armed ? 'true' : 'false' },
    words.map((w, i) => (
      <span key={i}>
        <span className="v8-reveal-word" data-lit={i < lit ? 'true' : 'false'}>{w}</span>
        {i < words.length - 1 ? ' ' : null}
      </span>
    )),
  )
}
