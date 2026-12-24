'use client'

import { useEffect, useState } from 'react'

const AFTER_MS = 4000

/** Said while a question to the model service has waited four seconds: the free server stops when idle and starts again on a request. */
export function WakingNote({ busy }: { busy: boolean }) {
  return <div role="status" className="max-w-[640px] text-[14px] text-ui-graphite" data-testid="waking-note">{busy ? <Late /> : null}</div>
}

function Late() {
  const [late, setLate] = useState(false)
  useEffect(() => { const t = setTimeout(() => setLate(true), AFTER_MS); return () => clearTimeout(t) }, [])
  return late ? <p>This question needs a live model, and its server was asleep. It is starting now, which can take up to a minute.</p> : null
}
