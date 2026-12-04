'use client'

import '@scalar/api-reference-react/style.css'
import { ApiReferenceReact } from '@scalar/api-reference-react'

/** The interactive reference (Scalar, MIT). Imported only by /docs/api through next/dynamic with ssr off, so no other route loads it.
 *  It reads the description the backend serves at GET /api/openapi.json (the same routes the app serves; a backend test keeps them equal). */
export default function ApiReference() {
  const base = (process.env.NEXT_PUBLIC_API_URL || '/api').replace(/\/$/, '')
  return <ApiReferenceReact configuration={{ url: `${base}/openapi.json`, hideClientButton: true, hideDarkModeToggle: true, withDefaultFonts: false, telemetry: false, theme: 'none', layout: 'modern' }} />
}
