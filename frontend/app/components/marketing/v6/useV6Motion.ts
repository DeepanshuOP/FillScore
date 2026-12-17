'use client'

import { useEffect, type RefObject } from 'react'

type Gsap = typeof import('gsap')['gsap']
export interface MotionKit {
  gsap: Gsap
  ScrollTrigger: typeof import('gsap/ScrollTrigger')['ScrollTrigger']
  SplitText: typeof import('gsap/SplitText')['SplitText']
  root: HTMLElement
  /** Line reveal for headings: lines rise from a mask (900 ms, expo.out, stagger 80 ms), once. `trigger` true waits for scroll. */
  lines: (el: Element, opts?: { trigger?: boolean; delay?: number }) => void
  /** Section reveal: opacity 0 to 1 and 24 px rise, 500 ms, once, at 85 percent of the viewport. Never used on a number. */
  reveal: (els: Element | Element[] | NodeListOf<Element>) => void
}

/**
 * Marketing motion of the v6 prototypes (DIRECTION.md 3.2): GSAP with ScrollTrigger and SplitText, and Lenis smooth scroll, all loaded
 * by dynamic import after first paint, on marketing pages only. With prefers-reduced-motion: reduce nothing is loaded and nothing
 * moves: the page is its finished frame (every start state is set by the scene, in JavaScript, never in CSS). Lenis is driven by
 * GSAP's ticker and updates ScrollTrigger, as on the production landing page; it is destroyed on unmount. Touch stays native.
 * Only transform, opacity and clip-path are animated, and no number is ever tweened.
 */
export function useV6Motion(root: RefObject<HTMLElement | null>, setup: (kit: MotionKit) => void, opts: { lenis?: boolean } = {}) {
  useEffect(() => {
    const el = root.current
    if (!el) return
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) { el.dataset.motion = 'off'; return }
    let dead = false
    let cleanup = () => undefined as void
    void Promise.all([import('gsap'), import('gsap/ScrollTrigger'), import('gsap/SplitText'), opts.lenis ? import('lenis') : Promise.resolve(null)]).then(
      ([{ gsap }, { ScrollTrigger }, { SplitText }, lenisMod]) => {
        if (dead) return
        gsap.registerPlugin(ScrollTrigger, SplitText)
        let lenis: import('lenis').default | null = null
        let tick: ((t: number) => void) | null = null
        if (lenisMod) {
          lenis = new lenisMod.default({ lerp: 0.11, wheelMultiplier: 0.9, anchors: true })
          lenis.on('scroll', ScrollTrigger.update)
          tick = (t: number) => lenis!.raf(t * 1000)
          gsap.ticker.add(tick)
          gsap.ticker.lagSmoothing(0)
          document.documentElement.dataset.lenis = 'on'
        }
        const ctx = gsap.context(() => {
          const kit: MotionKit = {
            gsap, ScrollTrigger, SplitText, root: el,
            lines: (target, o = {}) => {
              SplitText.create(target, {
                type: 'lines', mask: 'lines', autoSplit: true, aria: 'none',
                onSplit: (self) => gsap.from(self.lines, {
                  yPercent: 105, duration: 0.9, ease: 'expo.out', stagger: 0.08, delay: o.delay ?? 0,
                  ...(o.trigger ? { scrollTrigger: { trigger: target, start: 'top 85%', once: true } } : {}),
                }),
              })
            },
            reveal: (els) => {
              const list = els instanceof Element ? [els] : Array.from(els)
              for (const e of list) gsap.from(e, { opacity: 0, y: 24, duration: 0.5, ease: 'power3.out', scrollTrigger: { trigger: e, start: 'top 85%', once: true } })
            },
          }
          setup(kit)
        }, el)
        el.dataset.motion = 'on'
        cleanup = () => {
          ctx.revert()
          if (tick) gsap.ticker.remove(tick)
          lenis?.destroy()
          delete document.documentElement.dataset.lenis
        }
      },
    )
    return () => { dead = true; cleanup() }
    // the scene's setup is a closure over stable refs; it runs once per mount
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])
}
