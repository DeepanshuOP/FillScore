'use client'

import { Tabs } from 'radix-ui'
import { useState } from 'react'
import { CopyButton } from './CopyButton'

export type CodeFile = { id: string; title: string; file: string; code: string }

/** One card of code. Several files are tabs of the same card; every file stays in the page, so it can be searched, copied and tested. */
export function CodeCard({ files }: { files: readonly CodeFile[] }) {
  const [at, setAt] = useState(files[0].id)
  const now = files.find((f) => f.id === at) ?? files[0]
  return (
    <Tabs.Root value={at} onValueChange={setAt} className="d-code">
      <div className="d-code-head" data-nocopy="">
        <Tabs.List aria-label="Language" className="d-tabs">
          {files.map((f) => <Tabs.Trigger key={f.id} value={f.id}>{f.title}</Tabs.Trigger>)}
        </Tabs.List>
        <CopyButton text={now.code} />
      </div>
      {files.map((f) => (
        <Tabs.Content key={f.id} value={f.id} forceMount hidden={f.id !== at} tabIndex={-1}>
          <pre tabIndex={0} data-file={f.file} data-testid={`example-${f.id}`}>{f.code}</pre>
        </Tabs.Content>
      ))}
    </Tabs.Root>
  )
}

/** One block of code without tabs. */
export function CodeBlock({ code, title, testid }: { code: string; title: string; testid?: string }) {
  return (
    <div className="d-code">
      <div className="d-code-head" data-nocopy=""><p>{title}</p><CopyButton text={code} /></div>
      <pre tabIndex={0} data-testid={testid}>{code}</pre>
    </div>
  )
}
