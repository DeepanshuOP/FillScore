'use client'

import { CalendarDays } from 'lucide-react'
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip'

/** The tooltip of the static period label, on the pages whose figures do not follow the period picker (orders of 2026-12-03). */
export const PERIOD_TOOLTIP = 'This page always covers the whole history'

/**
 * The period a page covers, as a static label (a calendar icon and the period in words) on the pages that always cover the whole
 * history (Flagged orders, Comparisons, AI review, Reports): Home, Costs, Orders and Fills have the picker (`PeriodPicker`). It is a
 * focusable button with aria-disabled, so a keyboard user reaches the tooltip too, and it changes nothing.
 */
export function PeriodLabel({ period }: { period: string }) {
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <button type="button" aria-disabled="true" data-testid="header-period"
          className="inline-flex min-h-9 cursor-default items-center gap-2 rounded-lg border border-ui-rule bg-ui-raised px-3 text-sm font-medium text-ui-graphite pointer-coarse:min-h-11">
          <CalendarDays aria-hidden="true" className="size-4" />
          <span><span className="sr-only">Period: </span>{period}</span>
        </button>
      </TooltipTrigger>
      <TooltipContent>{PERIOD_TOOLTIP}</TooltipContent>
    </Tooltip>
  )
}
