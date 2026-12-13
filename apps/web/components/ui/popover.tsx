'use client';

import { useCallback, useEffect, useId, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { cn } from '@/lib/utils';

interface PopoverProps {
  /** Accessible name for the trigger button. */
  label: string;
  trigger: React.ReactNode;
  triggerClassName?: string;
  panelClassName?: string;
  align?: 'start' | 'end';
  side?: 'bottom' | 'top';
  children: React.ReactNode | ((close: () => void) => React.ReactNode);
}

const FOCUSABLE_SELECTOR =
  'button:not([disabled]), [href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

/** Small disclosure panel: portals to body to avoid clipping, manages focus, and restores focus to trigger. */
export function Popover({
  label,
  trigger,
  triggerClassName,
  panelClassName,
  align = 'end',
  side = 'bottom',
  children,
}: PopoverProps) {
  const [open, setOpen] = useState(false);
  const [coords, setCoords] = useState<{ top: number; left: number; transform?: string } | null>(
    null,
  );
  const rootRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const panelRef = useRef<HTMLDivElement>(null);
  const panelId = useId();

  const close = useCallback((restoreFocus = false) => {
    setOpen(false);
    if (restoreFocus) {
      requestAnimationFrame(() => triggerRef.current?.focus());
    }
  }, []);

  const updatePosition = useCallback(() => {
    const triggerEl = triggerRef.current;
    if (!triggerEl) {
      return;
    }
    const rect = triggerEl.getBoundingClientRect();
    const gap = 8;
    const panelWidth = panelRef.current?.offsetWidth ?? 288;
    const viewportW = window.innerWidth;
    const rawLeft = align === 'end' ? rect.right - panelWidth : rect.left;
    const left = Math.max(8, Math.min(rawLeft, viewportW - panelWidth - 8));

    if (side === 'top') {
      setCoords({ top: Math.max(8, rect.top - gap), left, transform: 'translateY(-100%)' });
    } else {
      setCoords({ top: rect.bottom + gap, left });
    }
  }, [align, side]);

  useLayoutEffect(() => {
    if (!open) {
      return;
    }
    updatePosition();
    const frame = requestAnimationFrame(() => {
      updatePosition();
      const firstFocusable = panelRef.current?.querySelector<HTMLElement>(FOCUSABLE_SELECTOR);
      if (firstFocusable) {
        firstFocusable.focus();
      } else {
        panelRef.current?.focus();
      }
    });
    return () => cancelAnimationFrame(frame);
  }, [open, updatePosition]);

  useEffect(() => {
    if (!open) {
      return;
    }
    function handlePointer(event: PointerEvent) {
      const target = event.target as Node;
      if (
        !rootRef.current?.contains(target) &&
        !panelRef.current?.contains(target)
      ) {
        close(false);
      }
    }
    function handleKey(event: KeyboardEvent) {
      if (event.key === 'Escape') {
        event.preventDefault();
        close(true);
      }
    }
    function handleFocusIn(event: FocusEvent) {
      const target = event.target as Node;
      if (
        !rootRef.current?.contains(target) &&
        !panelRef.current?.contains(target)
      ) {
        close(false);
      }
    }
    window.addEventListener('resize', updatePosition);
    window.addEventListener('scroll', updatePosition, true);
    document.addEventListener('pointerdown', handlePointer);
    document.addEventListener('keydown', handleKey);
    document.addEventListener('focusin', handleFocusIn);
    return () => {
      window.removeEventListener('resize', updatePosition);
      window.removeEventListener('scroll', updatePosition, true);
      document.removeEventListener('pointerdown', handlePointer);
      document.removeEventListener('keydown', handleKey);
      document.removeEventListener('focusin', handleFocusIn);
    };
  }, [open, close, updatePosition]);

  const panel =
    open && typeof document !== 'undefined'
      ? createPortal(
          <div
            ref={panelRef}
            id={panelId}
            role="dialog"
            aria-label={label}
            tabIndex={-1}
            style={
              coords
                ? {
                    position: 'fixed',
                    top: coords.top,
                    left: coords.left,
                    transform: coords.transform,
                  }
                : { position: 'fixed', top: -9999, left: -9999 }
            }
            className={cn(
              'pos-animate-enter z-50 w-72 rounded-surface border border-border bg-surface p-4 text-text shadow-[var(--pos-shadow-lg)] focus:outline-none',
              panelClassName,
            )}
          >
            {typeof children === 'function' ? children(() => close(true)) : children}
          </div>,
          document.body,
        )
      : null;

  return (
    <div ref={rootRef} className="relative">
      <button
        ref={triggerRef}
        type="button"
        aria-label={label}
        aria-expanded={open}
        aria-controls={panelId}
        onClick={() => setOpen((value) => !value)}
        className={triggerClassName}
      >
        {trigger}
      </button>
      {panel}
    </div>
  );
}
