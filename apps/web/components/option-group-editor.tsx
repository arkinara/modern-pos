'use client';

import { CircleAlert, Plus, Save, Trash2, X } from 'lucide-react';
import { useId, useState } from 'react';
import { Button } from '@/components/ui/button';
import type {
  OptionGroup,
  OptionGroupCreatePayload,
  OptionGroupUpdatePayload,
} from '@/lib/api';
import { formatMoney, minorToDecimalInput, parseDecimalToMinor } from '@/lib/reporting';
import { cn } from '@/lib/utils';

type DraftOption = {
  id?: string;
  name: string;
  priceDelta: string;
};

const MAX_PRICE_MINOR = 9_007_199_254_740_991;

const inputClass =
  'h-11 w-full rounded-control border border-control bg-surface px-3 text-sm text-text placeholder:text-muted';

export function OptionGroupEditor({
  initial,
  menuId,
  menuName,
  currency = '',
  exponent = 0,
  busy = false,
  error = null,
  onSaveCreate,
  onSaveUpdate,
  onCancel,
}: {
  initial?: OptionGroup;
  menuId?: string;
  menuName?: string;
  currency?: string;
  exponent?: number;
  busy?: boolean;
  error?: string | null;
  onSaveCreate?: (payload: OptionGroupCreatePayload) => void | Promise<void>;
  onSaveUpdate?: (groupId: string, payload: OptionGroupUpdatePayload) => void | Promise<void>;
  onCancel: () => void;
}) {
  const fieldId = useId();
  const isEdit = Boolean(initial);
  const canChooseScope = Boolean(isEdit && initial?.isTemplate && menuId);

  const [name, setName] = useState(initial?.name ?? '');
  const [selectionType, setSelectionType] = useState<'SINGLE' | 'MULTIPLE'>(
    initial?.selectionType ?? 'SINGLE',
  );
  const [required, setRequired] = useState(initial?.required ?? true);
  const [saveAsTemplate, setSaveAsTemplate] = useState(initial?.isTemplate ?? true);
  const [scope, setScope] = useState<'ALL_LINKED' | 'THIS_MENU_ONLY'>('ALL_LINKED');
  const [options, setOptions] = useState<DraftOption[]>(() =>
    initial && initial.options.length > 0
      ? initial.options.map((opt) => ({
          id: opt.id,
          name: opt.name,
          priceDelta: minorToDecimalInput(opt.priceDeltaMinor, exponent),
        }))
      : [
          { name: '', priceDelta: minorToDecimalInput(0, exponent) },
          { name: '', priceDelta: minorToDecimalInput(0, exponent) },
        ],
  );
  const [validationError, setValidationError] = useState<string | null>(null);

  function updateOption(index: number, patch: Partial<DraftOption>): void {
    setOptions((current) =>
      current.map((item, idx) => (idx === index ? { ...item, ...patch } : item)),
    );
    setValidationError(null);
  }

  function addOption(): void {
    setOptions((current) => [
      ...current,
      { name: '', priceDelta: minorToDecimalInput(0, exponent) },
    ]);
  }

  function removeOption(index: number): void {
    if (options.length <= 1) {
      return;
    }
    setOptions((current) => current.filter((_, idx) => idx !== index));
  }

  function handleSave(): void {
    const trimmedName = name.trim();
    if (!trimmedName) {
      setValidationError('Enter a selection group name (e.g. Pilihan Mie or Level Pedas).');
      return;
    }

    const parsedOptions: { id?: string; name: string; priceDeltaMinor: number }[] = [];
    for (const [idx, opt] of options.entries()) {
      const optName = opt.name.trim();
      if (!optName) {
        setValidationError(`Option ${idx + 1} needs a name.`);
        return;
      }
      const deltaMinor = parseDecimalToMinor(
        opt.priceDelta.trim() || '0',
        exponent,
        MAX_PRICE_MINOR,
      );
      if (deltaMinor === null) {
        setValidationError(`Option "${optName}" has an invalid extra price.`);
        return;
      }
      parsedOptions.push({
        ...(opt.id ? { id: opt.id } : {}),
        name: optName,
        priceDeltaMinor: deltaMinor,
      });
    }

    setValidationError(null);

    if (isEdit && initial && onSaveUpdate) {
      void onSaveUpdate(initial.id, {
        name: trimmedName,
        selectionType,
        required,
        options: parsedOptions,
        ...(canChooseScope ? { scope, menuId } : {}),
      });
    } else if (onSaveCreate) {
      void onSaveCreate({
        name: trimmedName,
        selectionType,
        required,
        isTemplate: saveAsTemplate,
        options: parsedOptions,
      });
    }
  }

  const displayError = validationError ?? error;

  return (
    <div className="flex flex-col gap-4 rounded-surface border border-accent/40 bg-surface p-4 shadow-[var(--pos-shadow-sm)]">
      <div className="flex items-center justify-between gap-3">
        <h4 className="text-sm font-semibold text-text">
          {isEdit ? `Edit "${initial?.name}"` : 'New selection group'}
        </h4>
        <Button type="button" variant="ghost" size="sm" onClick={onCancel} disabled={busy}>
          <X aria-hidden="true" className="size-4" />
          Cancel
        </Button>
      </div>

      {displayError ? (
        <div
          role="alert"
          className="flex items-start gap-2 rounded-control bg-danger-soft px-3 py-2.5 text-sm text-danger"
        >
          <CircleAlert aria-hidden="true" className="mt-0.5 size-4 shrink-0" />
          <span>{displayError}</span>
        </div>
      ) : null}

      <div className="grid gap-4 sm:grid-cols-2">
        <div className="flex flex-col gap-1.5">
          <label className="text-xs font-semibold text-text" htmlFor={`${fieldId}-name`}>
            Selection name
          </label>
          <input
            id={`${fieldId}-name`}
            className={inputClass}
            placeholder="e.g. Pilihan Mie, Level Pedas"
            maxLength={120}
            value={name}
            onChange={(event) => {
              setName(event.target.value);
              setValidationError(null);
            }}
          />
        </div>

        <div className="flex flex-col gap-1.5">
          <span className="text-xs font-semibold text-text">Selection rule</span>
          <div className="flex gap-1 rounded-control bg-surface-muted p-1">
            {(
              [
                { value: 'SINGLE', label: 'Single choice' },
                { value: 'MULTIPLE', label: 'Multiple choice' },
              ] as const
            ).map((item) => (
              <button
                key={item.value}
                type="button"
                aria-pressed={selectionType === item.value}
                onClick={() => setSelectionType(item.value)}
                className={cn(
                  'flex h-9 flex-1 cursor-pointer items-center justify-center rounded-[8px] px-2 text-xs font-semibold transition-colors',
                  selectionType === item.value
                    ? 'bg-surface text-text shadow-[var(--pos-shadow-xs)]'
                    : 'text-muted hover:text-text',
                )}
              >
                {item.label}
              </button>
            ))}
          </div>
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-5">
        <label className="flex cursor-pointer items-center gap-2.5 text-sm text-text">
          <input
            type="checkbox"
            className="size-4 rounded border-control accent-accent"
            checked={required}
            onChange={(event) => setRequired(event.target.checked)}
          />
          Required choice
        </label>

        {!isEdit ? (
          <label className="flex cursor-pointer items-center gap-2.5 text-sm text-text">
            <input
              type="checkbox"
              className="size-4 rounded border-control accent-accent"
              checked={saveAsTemplate}
              onChange={(event) => setSaveAsTemplate(event.target.checked)}
            />
            Save as reusable template for other menus
          </label>
        ) : null}
      </div>

      <div className="flex flex-col gap-2.5">
        <div className="flex items-center justify-between gap-2">
          <span className="text-xs font-semibold uppercase tracking-[0.1em] text-muted">
            Options &amp; extra price
          </span>
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={addOption}
            disabled={options.length >= 50}
          >
            <Plus aria-hidden="true" className="size-3.5" />
            Add option
          </Button>
        </div>

        <div className="flex flex-col gap-2">
          {options.map((opt, idx) => {
            const parsed = parseDecimalToMinor(
              opt.priceDelta.trim() || '0',
              exponent,
              MAX_PRICE_MINOR,
            );
            const preview =
              parsed !== null && currency
                ? parsed === 0
                  ? 'No extra charge'
                  : `+${formatMoney(parsed, currency, exponent)}`
                : null;
            return (
              <div
                key={opt.id ?? `opt-${idx}`}
                className="grid items-start gap-2 rounded-control border border-border bg-surface-tint p-2.5 sm:grid-cols-[minmax(0,1fr)_9.5rem_auto]"
              >
                <input
                  className={inputClass}
                  placeholder={`Option ${idx + 1} (e.g. Misoa)`}
                  maxLength={120}
                  value={opt.name}
                  onChange={(event) => updateOption(idx, { name: event.target.value })}
                />
                <div className="flex flex-col gap-1">
                  <input
                    className={`${inputClass} pos-tabular`}
                    inputMode={exponent > 0 ? 'decimal' : 'numeric'}
                    placeholder={currency ? `+0 (${currency})` : '+0'}
                    value={opt.priceDelta}
                    onChange={(event) => updateOption(idx, { priceDelta: event.target.value })}
                  />
                  {preview ? (
                    <span className="pos-tabular px-1 text-[0.7rem] text-muted">{preview}</span>
                  ) : null}
                </div>
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  aria-label={`Remove option ${idx + 1}`}
                  disabled={options.length <= 1}
                  onClick={() => removeOption(idx)}
                  className="h-11 text-muted hover:bg-danger-soft hover:text-danger"
                >
                  <Trash2 aria-hidden="true" className="size-4" />
                </Button>
              </div>
            );
          })}
        </div>
      </div>

      {canChooseScope ? (
        <fieldset className="rounded-control border border-border bg-surface-tint p-3">
          <legend className="px-1 text-xs font-semibold uppercase tracking-[0.1em] text-muted">
            Apply changes to
          </legend>
          <div className="mt-2 flex flex-col gap-2 text-sm text-text">
            <label className="flex cursor-pointer items-start gap-2.5">
              <input
                type="radio"
                name={`${fieldId}-scope`}
                checked={scope === 'ALL_LINKED'}
                onChange={() => setScope('ALL_LINKED')}
                className="mt-1 accent-accent"
              />
              <span>
                <span className="font-medium">All menus using this template</span>
                <span className="block text-xs text-muted">
                  Updates this selection everywhere ({initial?.linkedMenuCount ?? 1}{' '}
                  {(initial?.linkedMenuCount ?? 1) === 1 ? 'menu' : 'menus'}).
                </span>
              </span>
            </label>
            <label className="flex cursor-pointer items-start gap-2.5">
              <input
                type="radio"
                name={`${fieldId}-scope`}
                checked={scope === 'THIS_MENU_ONLY'}
                onChange={() => setScope('THIS_MENU_ONLY')}
                className="mt-1 accent-accent"
              />
              <span>
                <span className="font-medium">
                  Only {menuName ? `"${menuName}"` : 'this menu'}
                </span>
                <span className="block text-xs text-muted">
                  Creates a custom copy for this menu only; other menus keep the original template.
                </span>
              </span>
            </label>
          </div>
        </fieldset>
      ) : null}

      <div className="flex flex-wrap justify-end gap-2 pt-1">
        <Button type="button" variant="outline" size="sm" onClick={onCancel} disabled={busy}>
          Cancel
        </Button>
        <Button type="button" size="sm" onClick={handleSave} disabled={busy}>
          <Save aria-hidden="true" className="size-4" />
          {busy ? 'Saving...' : isEdit ? 'Save selection' : 'Create & attach'}
        </Button>
      </div>
    </div>
  );
}
