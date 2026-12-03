'use client'

import type { ReactNode } from 'react'
import { X } from 'lucide-react'
import { Drawer, DrawerClose, DrawerContent, DrawerDescription, DrawerTitle } from '@/components/ui/drawer'

/** The period picker on a phone: a bottom sheet (Vaul). Its own file, so Vaul loads only when the sheet is first opened. */
export default function PeriodSheet({ open, onOpenChange, children }: { open: boolean; onOpenChange: (open: boolean) => void; children: ReactNode }) {
  return (
    <Drawer open={open} onOpenChange={onOpenChange}>
      <DrawerContent data-app className="bg-ui-surface text-ui-ink">
        <DrawerTitle className="sr-only">Period</DrawerTitle>
        <DrawerDescription className="sr-only">Choose the period the figures cover, and whether to compare with the period before</DrawerDescription>
        <div className="max-h-[80dvh] overflow-y-auto px-4 pt-3 pb-[calc(24px+env(safe-area-inset-bottom))]">
          <div className="mb-3 flex items-center justify-between">
            <p className="text-[16px] font-semibold">Period</p>
            <DrawerClose asChild><button type="button" aria-label="Close" className="inline-flex size-11 items-center justify-center rounded-lg hover:bg-ui-overlay"><X aria-hidden="true" className="size-5" /></button></DrawerClose>
          </div>
          {children}
        </div>
      </DrawerContent>
    </Drawer>
  )
}
