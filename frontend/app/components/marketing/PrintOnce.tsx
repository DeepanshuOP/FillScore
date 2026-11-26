'use client'

import { useEffect } from 'react'
import { PRINT_KEY, PRINT_MS } from './printKey'

/**
 * The hero receipt prints line by line once per visit. An inline script in app/page.tsx adds `fs-print` to <html> before the first
 * paint when this visit has not seen it and motion is allowed (landing.css then holds each line back until its turn). Once the
 * last line is down, this marks the visit and removes the class, so a return to the page, within this visit, shows the finished
 * receipt at once. Without script, or with reduced motion, the class is never added and the finished frame shows.
 */

export function PrintOnce() {
  useEffect(() => {
    const root = document.documentElement
    if (!root.classList.contains('fs-print')) return
    const done = () => {
      root.classList.remove('fs-print')
      try { sessionStorage.setItem(PRINT_KEY, '1') } catch { /* storage blocked: the receipt may print again on the next visit */ }
    }
    const t = window.setTimeout(done, PRINT_MS)
    return () => { window.clearTimeout(t); done() }
  }, [])
  return null
}
