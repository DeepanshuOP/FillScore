'use client'

import { cn } from '../../lib/utils'

/** The filter chips of the list pages (Orders, Fills): one pressed option of a few, 32 px high, 44 px on touch. Moved here from OrdersView so both pages share it. */
export function Segmented<T extends string>({ value, options, onChange, label }: { value: T; options: Array<[T, string]>; onChange: (v: T) => void; label: string }) {
  return (
    <div role="group" aria-label={label} className="flex gap-0.5 rounded-lg border border-ui-rule bg-ui-overlay p-[3px] text-[14px]">
      {options.map(([k, text]) => (
        <button key={k} type="button" aria-pressed={value === k} onClick={() => onChange(k)}
          className={cn('min-h-8 rounded-md px-3 font-medium transition-colors pointer-coarse:min-h-11 pointer-coarse:min-w-11', value === k ? 'bg-ui-raised text-ui-ink shadow-ui' : 'text-ui-graphite hover:text-ui-ink')}>{text}</button>
      ))}
    </div>
  )
}
