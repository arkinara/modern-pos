'use client';

import type { ApiSchemas } from '@modern-pos/api-client';
import { useQuery } from '@tanstack/react-query';
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { ConfirmDialog } from '@/components/confirm-dialog';
import { api } from './api';
import { useAuth } from './auth';

const STORAGE_KEY = 'modern-pos.active-outlet';

interface ActiveOutletValue {
  outletId: string | null;
  outlets: ApiSchemas['Outlet'][];
  outletsLoading: boolean;
  outletsError: boolean;
  setOutletId: (outletId: string) => void;
  retryOutlets: () => void;
  setFormDirty: (key: symbol, dirty: boolean) => void;
}

const ActiveOutletContext = createContext<ActiveOutletValue | null>(null);

export function ActiveOutletProvider({ children }: { children: React.ReactNode }) {
  const { user } = useAuth();
  const [selected, setSelected] = useState<string | null>(null);
  const [pendingOutletId, setPendingOutletId] = useState<string | null>(null);
  const dirtyFormsRef = useRef<Set<symbol>>(new Set());
  const outletIds = useMemo(() => user?.outletIds ?? [], [user?.outletIds]);

  const setFormDirty = useCallback((key: symbol, dirty: boolean) => {
    if (dirty) {
      dirtyFormsRef.current.add(key);
    } else {
      dirtyFormsRef.current.delete(key);
    }
  }, []);

  useEffect(() => {
    if (outletIds.length === 0) {
      setSelected(null);
      return;
    }

    const stored = window.localStorage.getItem(STORAGE_KEY);
    setSelected((current) => {
      if (current && outletIds.includes(current)) {
        return current;
      }
      return stored && outletIds.includes(stored) ? stored : outletIds[0]!;
    });
  }, [outletIds]);

  const outletsQuery = useQuery({
    queryKey: ['outlets'],
    queryFn: () => api.listOutlets(),
    enabled: Boolean(user),
  });

  const outlets = useMemo(() => {
    const rows = outletsQuery.data?.items ?? [];
    return rows.filter((outlet) => outletIds.includes(outlet.id));
  }, [outletIds, outletsQuery.data?.items]);

  const outletId =
    selected !== null && outletIds.includes(selected) ? selected : (outletIds[0] ?? null);

  function commitOutlet(next: string): void {
    dirtyFormsRef.current.clear();
    window.localStorage.setItem(STORAGE_KEY, next);
    setSelected(next);
  }

  function selectOutlet(next: string): void {
    if (!outletIds.includes(next) || next === outletId) {
      return;
    }
    if (dirtyFormsRef.current.size > 0) {
      setPendingOutletId(next);
      return;
    }
    commitOutlet(next);
  }

  return (
    <ActiveOutletContext.Provider
      value={{
        outletId,
        outlets,
        outletsLoading: outletsQuery.isPending,
        outletsError: outletsQuery.isError,
        setOutletId: selectOutlet,
        retryOutlets: () => {
          void outletsQuery.refetch();
        },
        setFormDirty,
      }}
    >
      {children}
      <ConfirmDialog
        open={Boolean(pendingOutletId)}
        destructive
        title="Discard unsaved changes?"
        description="You have unsaved edits on this screen. Switching outlets will discard them."
        confirmLabel="Discard and switch"
        cancelLabel="Stay here"
        onConfirm={() => {
          if (pendingOutletId) {
            commitOutlet(pendingOutletId);
          }
          setPendingOutletId(null);
        }}
        onCancel={() => setPendingOutletId(null)}
      />
    </ActiveOutletContext.Provider>
  );
}

export function useActiveOutlet(): ActiveOutletValue {
  const context = useContext(ActiveOutletContext);
  if (!context) {
    throw new Error('useActiveOutlet must be used inside ActiveOutletProvider');
  }
  return context;
}

export function useActiveOutletId(): string | null {
  return useActiveOutlet().outletId;
}

export function useRegisterUnsavedChanges(dirty: boolean): void {
  const context = useContext(ActiveOutletContext);
  const keyRef = useRef<symbol | null>(null);

  useEffect(() => {
    if (!context) {
      return;
    }
    if (!keyRef.current) {
      keyRef.current = Symbol('dirty-form');
    }
    const key = keyRef.current;
    context.setFormDirty(key, dirty);
    return () => {
      context.setFormDirty(key, false);
    };
  }, [context, dirty]);
}
