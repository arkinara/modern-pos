'use client';

import { Building2 } from 'lucide-react';
import { useActiveOutlet } from '@/lib/active-outlet';

const selectClass =
  'h-11 w-full cursor-pointer rounded-control border border-border bg-surface px-2.5 text-sm font-medium normal-case tracking-normal text-text shadow-[var(--pos-shadow-xs)] transition-colors hover:border-control';

export function OutletSwitcher({ compact = false }: { compact?: boolean }) {
  const { outletId, outlets, outletsLoading, outletsError, setOutletId, retryOutlets } =
    useActiveOutlet();

  if (outletsLoading && !outletId) {
    return (
      <p className="text-xs text-muted" role="status">
        Loading outlets
      </p>
    );
  }

  if (outletsError) {
    return (
      <div
        role="alert"
        className="flex items-center justify-between gap-2 rounded-control border border-danger/25 bg-danger-soft px-2.5 py-2 text-xs font-medium text-danger"
      >
        <span>Outlets unavailable</span>
        <button
          type="button"
          onClick={retryOutlets}
          className="cursor-pointer rounded px-2 py-1 text-xs font-semibold underline underline-offset-2 hover:bg-danger/10"
        >
          Retry
        </button>
      </div>
    );
  }

  if (!outletId) {
    return <p className="text-xs text-ink-muted">No outlet assigned</p>;
  }

  if (compact) {
    return (
      <select
        className="h-10 max-w-[12rem] cursor-pointer truncate rounded-full border border-border bg-surface px-3 text-sm font-semibold text-text transition-colors hover:border-control"
        value={outletId}
        onChange={(event) => setOutletId(event.target.value)}
        aria-label="Active outlet"
      >
        {outlets.length === 0 ? <option value={outletId}>Loading outlet</option> : null}
        {outlets.map((outlet) => (
          <option key={outlet.id} value={outlet.id}>
            {outlet.name}
          </option>
        ))}
      </select>
    );
  }

  return (
    <label className="flex flex-col gap-1 text-xs font-medium uppercase tracking-[0.14em] text-ink-muted">
      <span className="flex items-center gap-2">
        <Building2 aria-hidden="true" className="size-4" strokeWidth={1.75} />
        Outlet
      </span>
      <select
        className={selectClass}
        value={outletId}
        onChange={(event) => setOutletId(event.target.value)}
        aria-label="Active outlet"
      >
        {outlets.length === 0 ? <option value={outletId}>Loading outlet</option> : null}
        {outlets.map((outlet) => (
          <option key={outlet.id} value={outlet.id}>
            {outlet.name}
          </option>
        ))}
      </select>
    </label>
  );
}
