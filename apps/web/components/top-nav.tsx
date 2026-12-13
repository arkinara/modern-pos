'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { activeNavGroup, isNavHrefActive, navigationGroupsForRole } from '@/lib/back-office-nav';
import { useAuth } from '@/lib/auth';
import { cn } from '@/lib/utils';

/**
 * Top menu: one tab per navigation group, and under it the active group's
 * destinations. Below md the tabs live in the drawer and only the row of
 * destinations stays, scrolling sideways.
 */
export function TopNav() {
  const pathname = usePathname();
  const { user } = useAuth();
  const groups = navigationGroupsForRole(user?.role);
  const current = activeNavGroup(groups, pathname);
  const showPages = current !== null && current.items.length > 1;

  return (
    <nav aria-label="Back office" className="flex min-w-0 flex-1 flex-col gap-1">
      <div className="hidden min-h-16 min-w-0 flex-wrap items-center gap-1 md:flex">
        {groups.map((group) => {
          const first = group.items[0]!;
          const selected = group === current;
          const isPage = group.items.length === 1 && isNavHrefActive(pathname, first.href);
          return (
            <Link
              key={group.label}
              href={first.href}
              aria-current={isPage ? 'page' : undefined}
              data-selected={selected ? 'true' : undefined}
              className={cn(
                'flex min-h-11 shrink-0 cursor-pointer items-center rounded-full px-4 text-sm font-semibold transition-colors duration-150',
                selected
                  ? 'bg-nav-selected text-nav-selected-text'
                  : 'text-nav-text hover:bg-surface-muted hover:text-text',
              )}
            >
              {group.label === 'Administration' ? 'Admin' : group.label}
            </Link>
          );
        })}
      </div>
      {showPages ? (
        <div className="-mx-1 flex min-w-0 gap-1 overflow-x-auto px-1 pb-2">
          {current.items.map((item) => {
            const active = isNavHrefActive(pathname, item.href);
            return (
              <Link
                key={item.href}
                href={item.href}
                aria-current={active ? 'page' : undefined}
                className={cn(
                  'flex min-h-11 shrink-0 cursor-pointer items-center rounded-control px-3 text-[0.84rem] font-medium transition-colors duration-150',
                  active
                    ? 'bg-surface-muted font-semibold text-text shadow-[inset_0_-2px_0_var(--pos-tone)]'
                    : 'text-nav-text hover:bg-surface-muted hover:text-text',
                )}
              >
                {item.label}
              </Link>
            );
          })}
        </div>
      ) : null}
    </nav>
  );
}
