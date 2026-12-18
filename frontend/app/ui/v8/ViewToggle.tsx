'use client'

import { useId, useState, type ReactNode } from 'react'
import { SegmentedTabs } from './SegmentedTabs'

const ITEMS = [{ id: 'ui', label: 'UI' }, { id: 'api', label: 'API' }]

/**
 * The same object as a screen or as JSON. The JSON is `JSON.stringify(data, null, 2)` of the value passed in, character for character:
 * the browser formats nothing and computes nothing. `endpoint` is the request that returns it ("GET /api/...").
 */
export function ViewToggle({ ui, data, endpoint, defaultView = 'ui' }: { ui: ReactNode; data: unknown; endpoint: string; defaultView?: 'ui' | 'api' }) {
  const [view, setView] = useState<string>(defaultView)
  const id = useId()
  return (
    <div>
      <div className="v8-view-head">
        <SegmentedTabs label="View" items={ITEMS} value={view} onChange={setView} controls={`${id}-panel`} size="sm" />
        {view === 'api' ? <code className="v8-endpoint">{endpoint}</code> : null}
      </div>
      <div id={`${id}-panel`} role="tabpanel">
        {view === 'ui' ? ui : <pre className="v8-json" tabIndex={0} aria-label={`JSON returned by ${endpoint}`}>{JSON.stringify(data, null, 2)}</pre>}
      </div>
    </div>
  )
}
