'use client'

import { Check, Copy } from 'lucide-react'
import { useEffect, useState } from 'react'
import { domToMarkdown } from './domToMarkdown'

/** Copies a text, or the whole docs page as Markdown. The label says what happened, also when the browser refused the clipboard. */
export function CopyButton({ text, label = 'Copy', page = false }: { text?: string; label?: string; page?: boolean }) {
  const [state, setState] = useState<'idle' | 'copied' | 'failed'>('idle')
  useEffect(() => {
    if (state === 'idle') return
    const t = setTimeout(() => setState('idle'), 1800)
    return () => clearTimeout(t)
  }, [state])
  const copy = async () => {
    const main = document.getElementById('main')
    try {
      await navigator.clipboard.writeText(page && main ? domToMarkdown(main) : text ?? '')
      setState('copied')
    } catch { setState('failed') }
  }
  return (
    <button type="button" className="d-copy" data-nocopy="" onClick={copy}>
      {state === 'copied' ? <Check aria-hidden="true" /> : <Copy aria-hidden="true" />}
      <span aria-live="polite">{state === 'copied' ? 'Copied' : state === 'failed' ? 'Copy was blocked' : label}</span>
    </button>
  )
}
