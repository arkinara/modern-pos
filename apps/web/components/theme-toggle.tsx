'use client';

import { Moon, Sun } from 'lucide-react';
import { useTheme } from '@/lib/theme';
import { cn } from '@/lib/utils';

export function ThemeToggle({ className }: { className?: string }) {
  const { theme, toggleTheme } = useTheme();
  const isDark = theme === 'dark';

  return (
    <button
      type="button"
      onClick={toggleTheme}
      aria-label={isDark ? 'Switch to light mode' : 'Switch to dark mode'}
      aria-pressed={isDark}
      title={isDark ? 'Switch to light mode' : 'Switch to dark mode'}
      className={cn(
        'inline-flex min-h-11 cursor-pointer items-center gap-2 rounded-control border border-border bg-surface px-3 text-xs font-medium text-text shadow-[var(--pos-shadow-xs)] transition-all duration-150 ease-out hover:bg-surface-muted active:scale-[0.98]',
        className,
      )}
    >
      {isDark ? (
        <>
          <Sun aria-hidden="true" className="size-3.5 text-warning" strokeWidth={2} />
          <span className="hidden sm:inline">Light</span>
        </>
      ) : (
        <>
          <Moon aria-hidden="true" className="size-3.5 text-muted" strokeWidth={2} />
          <span className="hidden sm:inline">Dark</span>
        </>
      )}
    </button>
  );
}
