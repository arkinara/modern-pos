'use client';

import type { LucideIcon } from 'lucide-react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import {
  BarChart3,
  BookOpen,
  Boxes,
  CalendarDays,
  Clock,
  House,
  Megaphone,
  Package,
  Printer,
  ReceiptText,
  ScrollText,
  Settings as SettingsIcon,
  ShieldCheck,
  ShoppingCart,
  Users,
  UtensilsCrossed,
} from 'lucide-react';
import { navigationGroupsForRole } from '@/lib/back-office-nav';
import { useAuth } from '@/lib/auth';
import { cn } from '@/lib/utils';

const ICONS: Record<string, LucideIcon> = {
  '/home': House,
  '/menu': UtensilsCrossed,
  '/stock': Boxes,
  '/sales': ReceiptText,
  '/promotions': Megaphone,
  '/ordering': ShoppingCart,
  '/shifts': Clock,
  '/attendance': CalendarDays,
  '/purchasing': Package,
  '/printers': Printer,
  '/reports': BarChart3,
  '/bookkeeping': BookOpen,
  '/customers': Users,
  '/audit': ScrollText,
  '/permissions': ShieldCheck,
  '/settings': SettingsIcon,
};

export function SidebarNav({ collapsed = false }: { collapsed?: boolean }) {
  const pathname = usePathname();
  const { user } = useAuth();
  const groups = navigationGroupsForRole(user?.role);

  return (
    <nav aria-label="Back office" className="flex flex-col gap-3 pb-1">
      {groups.map((group, groupIndex) => (
        <div
          key={group.label}
          className={cn(
            'flex flex-col gap-0.5',
            collapsed && groupIndex > 0 ? 'border-t border-border/70 pt-2.5' : null,
          )}
        >
          {group.label === 'Home' || collapsed ? null : (
            <p className="px-2.5 pb-1 text-[0.65rem] font-semibold uppercase tracking-[0.14em] text-ink-muted">
              {group.label}
            </p>
          )}
          <div className="flex flex-col gap-1">
            {group.items.map((item) => {
              const active = pathname === item.href || pathname.startsWith(`${item.href}/`);
              const Icon = ICONS[item.href] ?? Boxes;
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  aria-current={active ? 'page' : undefined}
                  aria-label={collapsed ? item.label : undefined}
                  title={collapsed ? item.label : undefined}
                  className={cn(
                    'group flex min-h-11 shrink-0 cursor-pointer items-center rounded-control py-2 text-[0.84rem] font-medium transition-[color,background-color,transform] duration-150 ease-out',
                    collapsed ? 'justify-center px-0' : 'gap-2.5 px-2.5',
                    active
                      ? 'bg-nav-selected font-semibold text-nav-selected-text'
                      : 'text-nav-text hover:bg-surface-muted hover:text-text active:scale-[0.985]',
                  )}
                >
                  <Icon
                    aria-hidden="true"
                    className={cn(
                      'size-4 shrink-0 transition-colors duration-150',
                      active ? 'text-nav-selected-text' : 'text-muted group-hover:text-text',
                    )}
                    strokeWidth={active ? 2.1 : 1.75}
                  />
                  {collapsed ? null : <span className="truncate">{item.label}</span>}
                </Link>
              );
            })}
          </div>
        </div>
      ))}
    </nav>
  );
}
