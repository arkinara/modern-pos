'use client';

import { Menu } from 'lucide-react';
import { ApiStatus } from '@/components/api-status';
import { AppearanceMenu } from '@/components/appearance-menu';
import { OutletSwitcher } from '@/components/outlet-switcher';

export function Topbar({
  onOpenMenu,
  sidebarCollapsed = false,
}: {
  onOpenMenu?: () => void;
  sidebarCollapsed?: boolean;
}) {
  return (
    <header className="sticky top-0 z-20 flex h-14 items-center justify-between gap-4 border-b border-border bg-canvas/90 px-4 backdrop-blur-md transition-colors duration-150 sm:px-8 lg:px-10">
      <div className="flex min-w-0 items-center gap-2.5">
        {onOpenMenu ? (
          <button
            type="button"
            onClick={onOpenMenu}
            aria-label="Open navigation menu"
            className="flex size-11 shrink-0 cursor-pointer items-center justify-center rounded-control border border-border bg-surface text-text hover:bg-surface-muted md:hidden"
          >
            <Menu aria-hidden="true" className="size-4" strokeWidth={2} />
          </button>
        ) : null}
      </div>
      <div className="flex items-center gap-2.5">
        {sidebarCollapsed ? (
          <div className="hidden md:block">
            <OutletSwitcher compact />
          </div>
        ) : null}
        <ApiStatus />
        <AppearanceMenu />
      </div>
    </header>
  );
}
