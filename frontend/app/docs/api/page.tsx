import type { Metadata } from 'next'
import Link from 'next/link'
import { ApiReferenceLoader } from './ApiReferenceLoader'

export const metadata: Metadata = { title: 'API reference — FillScore Docs' }

export default function ApiDoc() {
  return (
    <div>
      <h1 className="text-[32px] font-semibold leading-tight text-ui-ink">API reference</h1>
      <p className="mt-3 text-[16px] leading-7 text-ui-graphite">
        Every route the backend serves, with the key scope each read route needs. The description is OpenAPI 3.1 at{' '}
        <a className="underline" href="/api/openapi.json">/api/openapi.json</a>. The routes report findings about past orders; none predicts or advises.
        To call them with a key, see the <Link className="underline" href="/docs/quickstart">quickstart</Link>.
      </p>
      <div className="mt-8"><ApiReferenceLoader /></div>
    </div>
  )
}
