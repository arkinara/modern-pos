'use client';

import Image from 'next/image';
import { Menu, PanelLeftClose, PanelLeftOpen, X } from 'lucide-react';
import { usePathname } from 'next/navigation';
import { useEffect, useRef, useState } from 'react';
import { ApiStatus } from '@/components/api-status';
import { AppearanceMenu } from '@/components/appearance-menu';
import { OutletSwitcher } from '@/components/outlet-switcher';
import { PageTransition } from '@/components/page-transition';
import { SidebarNav } from '@/components/sidebar-nav';
import { Topbar } from '@/components/topbar';
import { TopNav } from '@/components/top-nav';
import { Popover } from '@/components/ui/popover';
import { UserMenu } from '@/components/user-menu';
import { useAuth } from '@/lib/auth';
import { useTheme } from '@/lib/theme';

function BrandMark({
  subtitle = true,
  collapsed = false,
}: {
  subtitle?: boolean;
  collapsed?: boolean;
}) {
  return (
    <div className={collapsed ? 'flex items-center justify-center' : 'flex items-center gap-3'}>
      <div className="flex size-9 shrink-0 items-center justify-center overflow-hidden rounded-full bg-white p-0.5 ring-1 ring-border">
        <Image
          src="/mingpos-logo.png"
          alt="MingPOS logo"
          width={36}
          height={36}
          className="size-full rounded-full object-contain"
          priority
        />
      </div>
      {collapsed ? null : (
        <div className="min-w-0">
          <p className="pos-display truncate text-base font-bold text-text">MingPOS</p>
          {subtitle ? (
            <p className="text-[0.65rem] font-semibold uppercase tracking-[0.16em] text-muted">
              Back office
            </p>
          ) : null}
        </div>
      )}
    </div>
  );
}

function SidebarContent({
  collapsed = false,
  onToggleCollapse,
  onCloseMobile,
}: {
  collapsed?: boolean;
  onToggleCollapse?: () => void;
  onCloseMobile?: () => void;
}) {
  return (
    <>
      <div
        className={
          collapsed
            ? 'flex flex-col items-center gap-2.5'
            : 'flex items-center justify-between gap-2 px-1'
        }
      >
        <BrandMark collapsed={collapsed} />
        {onToggleCollapse ? (
          <button
            type="button"
            onClick={onToggleCollapse}
            aria-label={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
            aria-pressed={collapsed}
            title={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
            className="hidden size-8 shrink-0 cursor-pointer items-center justify-center rounded-control text-muted transition-colors duration-150 hover:bg-surface-muted hover:text-text md:flex"
          >
            {collapsed ? (
              <PanelLeftOpen aria-hidden="true" className="size-4" strokeWidth={1.85} />
            ) : (
              <PanelLeftClose aria-hidden="true" className="size-4" strokeWidth={1.85} />
            )}
          </button>
        ) : null}
        {onCloseMobile ? (
          <button
            type="button"
            onClick={onCloseMobile}
            aria-label="Close navigation menu"
            className="flex size-11 cursor-pointer items-center justify-center rounded-control text-muted hover:bg-surface-muted hover:text-text md:hidden"
          >
            <X aria-hidden="true" className="size-5" strokeWidth={1.75} />
          </button>
        ) : null}
      </div>
      {collapsed ? null : <OutletSwitcher />}
      <div className="border-t border-border pt-3">
        <SidebarNav collapsed={collapsed} />
      </div>
      <div className="mt-auto border-t border-border pt-3">
        <UserMenu collapsed={collapsed} />
      </div>
    </>
  );
}

function AccountMenu() {
  const { user } = useAuth();
  if (!user) {
    return null;
  }
  return (
    <Popover
      label="Account"
      trigger={
        <span aria-hidden="true" className="text-xs font-bold">
          {user.email.slice(0, 2).toUpperCase()}
        </span>
      }
      triggerClassName="flex size-10 cursor-pointer items-center justify-center rounded-full bg-nav-selected text-nav-selected-text transition-opacity duration-150 hover:opacity-85"
      panelClassName="p-2"
    >
      <UserMenu />
    </Popover>
  );
}

export function BackOfficeShell({ children }: Readonly<{ children: React.ReactNode }>) {
  const pathname = usePathname();
  const { navPosition, sidebarCollapsed, toggleSidebarCollapsed } = useTheme();
  const [mobileNavOpen, setMobileNavOpen] = useState(false);
  const drawerRef = useRef<HTMLDivElement>(null);
  const navTop = navPosition === 'top';

  useEffect(() => {
    setMobileNavOpen(false);
  }, [pathname]);

  useEffect(() => {
    if (!mobileNavOpen) {
      return;
    }
    const opener = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    const focusables = () =>
      Array.from(
        drawerRef.current?.querySelectorAll<HTMLElement>(
          'a[href], button:not([disabled]), select, input, [tabindex]:not([tabindex="-1"])',
        ) ?? [],
      );
    focusables()[0]?.focus();

    // The drawer is modal: Escape closes it and Tab stays inside it.
    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === 'Escape') {
        setMobileNavOpen(false);
        return;
      }
      if (event.key !== 'Tab') {
        return;
      }
      const items = focusables();
      if (items.length === 0) {
        return;
      }
      const first = items[0]!;
      const last = items[items.length - 1]!;
      const inside = drawerRef.current?.contains(document.activeElement) ?? false;
      if (event.shiftKey && (document.activeElement === first || !inside)) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && (document.activeElement === last || !inside)) {
        event.preventDefault();
        first.focus();
      }
    }
    window.addEventListener('keydown', handleKeyDown);
    return () => {
      window.removeEventListener('keydown', handleKeyDown);
      opener?.focus();
    };
  }, [mobileNavOpen]);

  return (
    <div className="flex min-h-screen flex-col md:flex-row" data-nav-position={navPosition}>
      <a
        href="#main-content"
        className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-50 focus:rounded-control focus:bg-accent focus:px-4 focus:py-2 focus:text-sm focus:font-semibold focus:text-on-accent"
      >
        Skip to main content
      </a>

      {navTop ? null : (
        <aside
          data-collapsed={sidebarCollapsed ? 'true' : 'false'}
          className={`hidden shrink-0 flex-col gap-5 border-r border-border bg-ink py-5 transition-[width,padding,background-color] duration-200 ease-out md:sticky md:top-0 md:flex md:h-screen md:overflow-y-auto ${
            sidebarCollapsed
              ? 'px-2.5 md:w-[var(--pos-sidebar-collapsed)]'
              : 'px-3.5 md:w-[var(--pos-sidebar)]'
          }`}
        >
          <SidebarContent collapsed={sidebarCollapsed} onToggleCollapse={toggleSidebarCollapsed} />
        </aside>
      )}

      {mobileNavOpen ? (
        <div
          ref={drawerRef}
          className="fixed inset-0 z-40 flex md:hidden"
          role="dialog"
          aria-modal="true"
          aria-label="Navigation menu"
        >
          <div className="fixed inset-0 bg-black/45" onClick={() => setMobileNavOpen(false)} />
          <aside className="pos-animate-enter relative z-10 flex h-full w-[min(82vw,17rem)] flex-col gap-5 overflow-y-auto border-r border-border bg-ink px-3.5 py-5 shadow-[var(--pos-shadow-lg)]">
            <SidebarContent onCloseMobile={() => setMobileNavOpen(false)} />
          </aside>
        </div>
      ) : null}

      <div className="flex min-w-0 flex-1 flex-col">
        {navTop ? (
          <header className="sticky top-0 z-20 border-b border-border bg-ink/95 backdrop-blur-md transition-colors duration-150">
            <div className="mx-auto flex w-full max-w-[1380px] flex-wrap items-start gap-x-6 px-4 sm:px-8 lg:px-10">
              <div className="flex min-h-16 items-center gap-2.5">
                <button
                  type="button"
                  onClick={() => setMobileNavOpen(true)}
                  aria-label="Open navigation menu"
                  className="flex size-11 shrink-0 cursor-pointer items-center justify-center rounded-control border border-border bg-surface text-text hover:bg-surface-muted md:hidden"
                >
                  <Menu aria-hidden="true" className="size-4" strokeWidth={2} />
                </button>
                <BrandMark subtitle={false} />
              </div>
              <div className="order-last w-full md:order-none md:w-auto md:flex-1">
                <TopNav />
              </div>
              <div className="ml-auto flex min-h-16 items-center gap-2">
                <ApiStatus />
                <div className="hidden md:block">
                  <OutletSwitcher compact />
                </div>
                <AppearanceMenu />
                <AccountMenu />
              </div>
            </div>
          </header>
        ) : (
          <Topbar
            onOpenMenu={() => setMobileNavOpen(true)}
            sidebarCollapsed={sidebarCollapsed}
          />
        )}
        <main id="main-content" className="min-w-0 flex-1 px-4 py-6 sm:px-8 lg:px-10 lg:py-8">
          <div className="mx-auto w-full max-w-[1380px]">
            <PageTransition>{children}</PageTransition>
          </div>
        </main>
      </div>
    </div>
  );
}
