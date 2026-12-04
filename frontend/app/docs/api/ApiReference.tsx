'use client'

import '@scalar/api-reference-react/style.css'
import { ApiReferenceReact } from '@scalar/api-reference-react'
import { apiBase } from '../../lib/apiBase'

/** The interactive reference (Scalar, MIT). Imported only by /docs/api through next/dynamic with ssr off, so no other route loads it.
 *  It reads the description the backend serves at GET /api/openapi.json (the same routes the app serves; a backend test keeps them equal). */
export default function ApiReference() {
  return <ApiReferenceReact configuration={{ url: `${apiBase()}/openapi.json`, hideClientButton: true, hideDarkModeToggle: true, withDefaultFonts: false, telemetry: false, theme: 'none', layout: 'modern' }} />
}
