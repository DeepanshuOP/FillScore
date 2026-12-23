import type { Metadata } from 'next'
import Link from 'next/link'
import { ApiReferenceLoader } from './ApiReferenceLoader'

export const metadata: Metadata = { title: 'API reference — FillScore Docs' }

export default function ApiDoc() {
  return (
    <div>
      <div className="d-prose">
        <h1>API reference</h1>
        <p>
          Every route the backend serves, with the key scope each read route needs. The description is OpenAPI 3.1 at{' '}
          <a href="/api/openapi.json">/api/openapi.json</a>. The routes report findings about past orders; none predicts or advises.
          To call them with a key, see the <Link href="/docs/quickstart">quickstart</Link>.
        </p>
      </div>
      <div className="mt-8" data-nocopy=""><ApiReferenceLoader /></div>
    </div>
  )
}
