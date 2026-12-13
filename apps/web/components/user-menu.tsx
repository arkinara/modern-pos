'use client';

import { LogOut } from 'lucide-react';
import { useState } from 'react';
import { Button } from '@/components/ui/button';
import { useAuth } from '@/lib/auth';

export function UserMenu({ collapsed = false }: { collapsed?: boolean }) {
  const { user, signOut } = useAuth();
  const [pending, setPending] = useState(false);

  if (!user) {
    return null;
  }

  async function handleSignOut(): Promise<void> {
    setPending(true);
    try {
      await signOut();
    } finally {
      setPending(false);
    }
  }

  const initials = user.email.slice(0, 2).toUpperCase();

  if (collapsed) {
    return (
      <div className="flex flex-col items-center gap-2">
        <div
          title={`${user.email} (${user.role})`}
          className="flex size-9 items-center justify-center rounded-full bg-brand-soft text-xs font-bold text-brand"
        >
          {initials}
        </div>
        <Button
          type="button"
          variant="ghost"
          size="sm"
          aria-label={pending ? 'Signing out' : 'Sign out'}
          title="Sign out"
          className="size-9 px-0 text-muted hover:bg-surface-muted hover:text-text"
          onClick={handleSignOut}
          disabled={pending}
        >
          <LogOut aria-hidden="true" className="size-4" strokeWidth={1.75} />
        </Button>
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-2 rounded-control border border-border bg-surface p-2.5 shadow-[var(--pos-shadow-xs)]">
      <div className="flex items-center gap-2.5">
        <div
          aria-hidden="true"
          className="flex size-8 shrink-0 items-center justify-center rounded-full bg-brand-soft text-xs font-bold text-brand"
        >
          {initials}
        </div>
        <div className="min-w-0">
          <p className="truncate text-xs font-semibold text-text">{user.email}</p>
          <p className="text-[0.65rem] font-medium uppercase tracking-[0.14em] text-muted">
            {user.role}
          </p>
        </div>
      </div>
      <Button
        type="button"
        variant="ghost"
        size="sm"
        className="w-full justify-start text-muted hover:bg-surface-muted hover:text-text"
        onClick={handleSignOut}
        disabled={pending}
      >
        <LogOut aria-hidden="true" className="size-3.5" strokeWidth={1.75} />
        {pending ? 'Signing out' : 'Sign out'}
      </Button>
    </div>
  );
}
