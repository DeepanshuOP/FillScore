'use client'

import { useEffect, useRef, useState } from 'react'
import { Check, Copy } from 'lucide-react'
import { SegmentedTabs } from './SegmentedTabs'

export type CodeTab = { id: string; label: string; code: string }

/** Tabbed code (a prompt, a config) with a copy button. The text copied is the text of the tab that is showing. */
export function CodeCard({ tabs, label }: { tabs: CodeTab[]; label: string }) {
  const [id, setId] = useState(tabs[0].id)
  const [status, setStatus] = useState('')
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null)
  const active = tabs.find((t) => t.id === id) ?? tabs[0]
  useEffect(() => () => { if (timer.current) clearTimeout(timer.current) }, [])

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(active.code)
      setStatus('Copied')
    } catch {
      setStatus('Copy failed. Select the text instead.')
    }
    if (timer.current) clearTimeout(timer.current)
    timer.current = setTimeout(() => setStatus(''), 2500)
  }

  return (
    <div className="v8-code" role="group" aria-label={label}>
      <div className="v8-code-head">
        <SegmentedTabs label={`${label}: format`} items={tabs.map((t) => ({ id: t.id, label: t.label }))} value={active.id} onChange={(v) => { setId(v); setStatus('') }} size="sm" />
        <span className="flex items-center gap-1">
          <span role="status" className="v8-copied">{status}</span>
          <button type="button" className="v8-iconbtn" aria-label="Copy code" onClick={copy}>
            {status === 'Copied' ? <Check aria-hidden="true" className="size-4" /> : <Copy aria-hidden="true" className="size-4" />}
          </button>
        </span>
      </div>
      <pre tabIndex={0}><code>{active.code}</code></pre>
    </div>
  )
}
