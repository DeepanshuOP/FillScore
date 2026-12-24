'use client'

import { ChevronDown } from 'lucide-react'
import { DropdownMenu, DropdownMenuContent, DropdownMenuRadioGroup, DropdownMenuRadioItem, DropdownMenuTrigger } from '@/components/ui/dropdown-menu'
import { cn } from '../../lib/utils'

const word = (v: string) => (v === 'ALL' ? 'All' : v)

/** "Symbol: All" opens the choices: the filter chip of the list pages (Orders, Fills). Moved here from TradesLedger so both share it. */
export function FilterChip({ label, value, options, onChange }: { label: string; value: string; options: string[]; onChange: (v: string) => void }) {
  return (
    // not modal: a modal menu hides the page from assistive technology while its controls can still take focus (axe aria-hidden-focus)
    <DropdownMenu modal={false}>
      <DropdownMenuTrigger className={cn('inline-flex min-h-9 items-center gap-1 rounded-lg border border-ui-rule bg-ui-overlay px-3 text-[14px] font-medium text-ui-ink pointer-coarse:min-h-11', value !== 'ALL' && 'ring-1 ring-ui-ink')}
        aria-label={`${label}: ${word(value)}`}>
        {label}: {word(value)}<ChevronDown aria-hidden="true" className="size-4 text-ui-graphite" />
      </DropdownMenuTrigger>
      <DropdownMenuContent align="start" data-app>
        <DropdownMenuRadioGroup value={value} onValueChange={onChange}>
          {options.map((o) => <DropdownMenuRadioItem key={o} value={o}>{word(o)}</DropdownMenuRadioItem>)}
        </DropdownMenuRadioGroup>
      </DropdownMenuContent>
    </DropdownMenu>
  )
}
