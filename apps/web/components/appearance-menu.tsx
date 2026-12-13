'use client';

import { Check, Moon, PanelLeft, PanelTop, Palette, Sun } from 'lucide-react';
import { Popover } from '@/components/ui/popover';
import { ACCENTS, useTheme } from '@/lib/theme';
import { cn } from '@/lib/utils';

const segmentClass =
  'flex min-h-11 flex-1 cursor-pointer items-center justify-center gap-2 rounded-[10px] px-3 text-sm font-semibold transition-colors duration-150';

export function AppearanceMenu({
  side = 'bottom',
  align = 'end',
}: {
  side?: 'bottom' | 'top';
  align?: 'start' | 'end';
}) {
  const { theme, setTheme, accent, setAccent, navPosition, setNavPosition } = useTheme();

  return (
    <Popover
      label="Appearance"
      side={side}
      align={align}
      trigger={<Palette aria-hidden="true" className="size-4" strokeWidth={1.9} />}
      triggerClassName="flex size-10 cursor-pointer items-center justify-center rounded-full border border-border bg-surface text-muted transition-colors duration-150 hover:border-control hover:text-text"
    >
      <div className="flex flex-col gap-4">
        <fieldset className="flex flex-col gap-2">
          <legend className="pb-2 text-xs font-semibold uppercase tracking-[0.1em] text-muted">
            Menu position
          </legend>
          <div className="flex gap-1 rounded-control bg-surface-muted p-1">
            {(
              [
                { value: 'top', label: 'Top', Icon: PanelTop },
                { value: 'left', label: 'Left', Icon: PanelLeft },
              ] as const
            ).map(({ value, label, Icon }) => (
              <button
                key={value}
                type="button"
                aria-pressed={navPosition === value}
                onClick={() => setNavPosition(value)}
                className={cn(
                  segmentClass,
                  navPosition === value
                    ? 'bg-surface text-text shadow-[var(--pos-shadow-xs)]'
                    : 'text-muted hover:text-text',
                )}
              >
                <Icon aria-hidden="true" className="size-4" strokeWidth={1.9} />
                {label}
              </button>
            ))}
          </div>
        </fieldset>

        <fieldset className="flex flex-col gap-2">
          <legend className="pb-2 text-xs font-semibold uppercase tracking-[0.1em] text-muted">
            Theme
          </legend>
          <div className="flex gap-1 rounded-control bg-surface-muted p-1">
            {(
              [
                { value: 'light', label: 'Light', Icon: Sun },
                { value: 'dark', label: 'Dark', Icon: Moon },
              ] as const
            ).map(({ value, label, Icon }) => (
              <button
                key={value}
                type="button"
                aria-pressed={theme === value}
                onClick={() => setTheme(value)}
                className={cn(
                  segmentClass,
                  theme === value
                    ? 'bg-surface text-text shadow-[var(--pos-shadow-xs)]'
                    : 'text-muted hover:text-text',
                )}
              >
                <Icon aria-hidden="true" className="size-4" strokeWidth={1.9} />
                {label}
              </button>
            ))}
          </div>
        </fieldset>

        <fieldset className="flex flex-col gap-2">
          <legend className="pb-2 text-xs font-semibold uppercase tracking-[0.1em] text-muted">
            Accent
          </legend>
          <div className="grid grid-cols-4 gap-2">
            {ACCENTS.map((option) => {
              const selected = accent === option.name;
              return (
                <button
                  key={option.name}
                  type="button"
                  aria-pressed={selected}
                  onClick={() => setAccent(option.name)}
                  className={cn(
                    'flex min-h-11 cursor-pointer flex-col items-center gap-1.5 rounded-control border px-1 py-2 text-xs font-semibold transition-colors duration-150',
                    selected
                      ? 'border-text text-text'
                      : 'border-border text-muted hover:border-control hover:text-text',
                  )}
                >
                  <span
                    aria-hidden="true"
                    className="flex size-6 items-center justify-center rounded-full text-white"
                    style={{ backgroundColor: option.swatch }}
                  >
                    {selected ? <Check className="size-3.5" strokeWidth={2.5} /> : null}
                  </span>
                  {option.label}
                </button>
              );
            })}
          </div>
        </fieldset>
      </div>
    </Popover>
  );
}
