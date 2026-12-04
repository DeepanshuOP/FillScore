'use client'

import dynamic from 'next/dynamic'

const ApiReference = dynamic(() => import('./ApiReference'), {
  ssr: false,
  loading: () => <p role="status" className="text-[16px] text-ui-graphite">Loading the API reference…</p>,
})

export function ApiReferenceLoader() { return <ApiReference /> }
