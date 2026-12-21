'use client'

import { useId, useState, type ReactNode } from 'react'
import { SegmentedTabs } from './SegmentedTabs'

const ITEMS = [{ id: 'ui', label: 'UI' }, { id: 'api', label: 'API' }]
export type ViewId = 'ui' | 'api'

/** The UI | API switch alone, for a card header. `panelId` is the id of the panel it controls. */
export function ViewTabs({ view, onChange, panelId }: { view: ViewId; onChange: (v: ViewId) => void; panelId: string }) {
  return <SegmentedTabs label="View" items={ITEMS} value={view} onChange={(v) => onChange(v as ViewId)} controls={panelId} size="sm" />
}

/**
 * The panel under the switch: the screen, or the JSON. The JSON is `JSON.stringify(data, null, 2)` of the value passed in, character for
 * character: the browser formats nothing and computes nothing. `endpoint` is the request that returns it ("GET /api/...").
 */
export function ViewPanel({ view, ui, data, endpoint, panelId }: { view: ViewId; ui: ReactNode; data: unknown; endpoint: string; panelId: string }) {
  return (
    <div id={panelId} role="tabpanel">
      {view === 'api' ? <code className="v8-endpoint">{endpoint}</code> : null}
      {view === 'ui' ? ui : <pre className="v8-json" tabIndex={0} aria-label={`JSON returned by ${endpoint}`}>{JSON.stringify(data, null, 2)}</pre>}
    </div>
  )
}

/** The switch and its panel together (for a page that has no card header). */
export function ViewToggle({ ui, data, endpoint, defaultView = 'ui' }: { ui: ReactNode; data: unknown; endpoint: string; defaultView?: ViewId }) {
  const [view, setView] = useState<ViewId>(defaultView)
  const id = useId()
  const panelId = `${id}-panel`
  return (
    <div>
      <div className="v8-view-head"><ViewTabs view={view} onChange={setView} panelId={panelId} /></div>
      <ViewPanel view={view} ui={ui} data={data} endpoint={endpoint} panelId={panelId} />
    </div>
  )
}
