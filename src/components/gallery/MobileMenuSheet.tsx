'use client';

import type { ReactNode } from 'react';
import {
  Sheet,
  SheetContent,
  SheetHeader,
  SheetTitle,
} from '@/components/ui/sheet';

export interface MobileMenuSheetProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  primaryControls: ReactNode;
  metaControls: ReactNode;
}

export function MobileMenuSheet({
  open,
  onOpenChange,
  primaryControls,
  metaControls,
}: MobileMenuSheetProps) {
  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent side="right" className="w-[min(100%,320px)] border-[var(--rule)] bg-[var(--bg-elev)]">
        <SheetHeader>
          <SheetTitle className="font-mono text-xs tracking-[0.18em] uppercase text-[var(--obs-muted)]">
            Меню
          </SheetTitle>
        </SheetHeader>
        <div className="flex flex-col gap-3 px-4 pb-6">
          <div className="flex flex-wrap gap-2">{primaryControls}</div>
          <div className="flex flex-wrap gap-2">{metaControls}</div>
        </div>
      </SheetContent>
    </Sheet>
  );
}
