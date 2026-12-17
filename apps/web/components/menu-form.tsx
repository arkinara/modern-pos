'use client';

import type { ApiSchemas } from '@modern-pos/api-client';
import Link from 'next/link';
import {
  ArrowDown,
  ArrowUp,
  CircleAlert,
  Layers,
  Pencil,
  Plus,
  Save,
  Trash2,
  X,
} from 'lucide-react';
import { useEffect, useId, useMemo, useState } from 'react';
import { OptionGroupEditor } from '@/components/option-group-editor';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import {
  createOptionGroup,
  updateOptionGroup,
  type OptionGroup,
  type OptionGroupCreatePayload,
  type OptionGroupUpdatePayload,
} from '@/lib/api';
import { formatMoney, minorToDecimalInput, parseDecimalToMinor } from '@/lib/reporting';
import { cn } from '@/lib/utils';

export type CatalogFormValues = {
  code: string;
  name: string;
  description: string;
  categoryId: string;
  taxable: boolean;
  serviceChargeable: boolean;
  revision?: number;
  variants: CatalogVariantValues[];
  optionGroupIds: string[];
};

export type CatalogVariantValues = {
  id?: string;
  revision?: number;
  name: string;
  price: string;
  stockPolicy: ApiSchemas['Variant']['stockPolicy'];
  enabled: boolean;
};

const inputClass =
  'h-12 w-full rounded-control border border-control bg-surface px-3 text-sm text-text placeholder:text-muted disabled:cursor-not-allowed disabled:bg-surface-muted';

const MAX_PRICE_MINOR = 9_007_199_254_740_991;

function emptyVariant(exponent: number): CatalogVariantValues {
  return {
    name: 'Default',
    price: minorToDecimalInput(0, exponent),
    stockPolicy: 'UNTRACKED',
    enabled: true,
  };
}

function initialValues(
  categories: ApiSchemas['Category'][],
  exponent: number,
  menu?: ApiSchemas['Menu'],
): CatalogFormValues {
  if (menu) {
    const ext = menu as ApiSchemas['Menu'] & {
      code?: string | null;
      taxable?: boolean;
      serviceChargeable?: boolean;
      optionGroups?: OptionGroup[];
    };
    return {
      code: ext.code ?? '',
      name: menu.name,
      description: menu.description,
      categoryId: menu.categoryId,
      taxable: ext.taxable ?? true,
      serviceChargeable: ext.serviceChargeable ?? true,
      revision: menu.revision,
      variants: menu.variants.map((variant) => ({
        id: variant.id,
        revision: variant.revision,
        name: variant.name,
        price: minorToDecimalInput(variant.priceMinor, exponent),
        stockPolicy: variant.stockPolicy,
        enabled: variant.enabled,
      })),
      optionGroupIds: (ext.optionGroups ?? []).map((group) => group.id),
    };
  }

  return {
    code: '',
    name: '',
    description: '',
    categoryId: categories[0]?.id ?? '',
    taxable: true,
    serviceChargeable: true,
    variants: [emptyVariant(exponent)],
    optionGroupIds: [],
  };
}

export function MenuForm({
  categories,
  menu,
  outletId,
  availableTemplates = [],
  onTemplatesChanged,
  currency = '',
  exponent = 0,
  saving,
  error,
  onDirtyChange,
  onSubmit,
  onCancel,
}: {
  categories: ApiSchemas['Category'][];
  menu?: ApiSchemas['Menu'];
  outletId?: string;
  availableTemplates?: OptionGroup[];
  onTemplatesChanged?: () => void;
  currency?: string;
  exponent?: number;
  saving: boolean;
  error: string | null;
  onDirtyChange?: (dirty: boolean) => void;
  onSubmit: (values: CatalogFormValues) => void;
  onCancel: () => void;
}) {
  const fieldId = useId();
  const isEdit = Boolean(menu);
  const initialMenuGroups = useMemo(
    () => ((menu as (ApiSchemas['Menu'] & { optionGroups?: OptionGroup[] }) | undefined)?.optionGroups ?? []),
    [menu],
  );
  const baseline = useMemo(
    () => initialValues(categories, exponent, menu),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [menu?.id, menu?.revision, exponent],
  );
  const [values, setValues] = useState<CatalogFormValues>(() => baseline);
  const [knownGroups, setKnownGroups] = useState<Map<string, OptionGroup>>(() => {
    const map = new Map<string, OptionGroup>();
    for (const g of initialMenuGroups) {
      map.set(g.id, g);
    }
    for (const t of availableTemplates) {
      map.set(t.id, t);
    }
    return map;
  });
  const [creatingGroup, setCreatingGroup] = useState(false);
  const [editingGroup, setEditingGroup] = useState<OptionGroup | null>(null);
  const [groupBusy, setGroupBusy] = useState(false);
  const [groupError, setGroupError] = useState<string | null>(null);
  const [issues, setIssues] = useState<string[]>([]);

  useEffect(() => {
    setKnownGroups((current) => {
      const next = new Map(current);
      for (const t of availableTemplates) {
        next.set(t.id, t);
      }
      return next;
    });
  }, [availableTemplates]);

  const attachedGroups = values.optionGroupIds
    .map((id) => knownGroups.get(id))
    .filter((group): group is OptionGroup => Boolean(group));
  const attachedSet = new Set(values.optionGroupIds);
  const unattachedTemplates = availableTemplates.filter((t) => !attachedSet.has(t.id));

  function attachTemplate(group: OptionGroup): void {
    setKnownGroups((current) => new Map(current).set(group.id, group));
    setValues((current) =>
      current.optionGroupIds.includes(group.id)
        ? current
        : { ...current, optionGroupIds: [...current.optionGroupIds, group.id] },
    );
  }

  function detachGroup(groupId: string): void {
    setValues((current) => ({
      ...current,
      optionGroupIds: current.optionGroupIds.filter((id) => id !== groupId),
    }));
  }

  function moveGroup(index: number, direction: -1 | 1): void {
    const target = index + direction;
    if (target < 0 || target >= values.optionGroupIds.length) {
      return;
    }
    setValues((current) => {
      const next = [...current.optionGroupIds];
      const [moved] = next.splice(index, 1);
      next.splice(target, 0, moved!);
      return { ...current, optionGroupIds: next };
    });
  }

  async function handleCreateGroup(payload: OptionGroupCreatePayload): Promise<void> {
    if (!outletId) {
      return;
    }
    setGroupBusy(true);
    setGroupError(null);
    try {
      const created = await createOptionGroup(outletId, payload);
      attachTemplate(created);
      setCreatingGroup(false);
      onTemplatesChanged?.();
    } catch (err) {
      setGroupError(err instanceof Error ? err.message : 'Could not create selection group.');
    } finally {
      setGroupBusy(false);
    }
  }

  async function handleUpdateGroup(
    groupId: string,
    payload: OptionGroupUpdatePayload,
  ): Promise<void> {
    if (!outletId) {
      return;
    }
    setGroupBusy(true);
    setGroupError(null);
    try {
      const updated = await updateOptionGroup(outletId, groupId, payload);
      setKnownGroups((current) => new Map(current).set(updated.id, updated));
      if (updated.id !== groupId) {
        // Cloned for THIS_MENU_ONLY: swap the ID in optionGroupIds.
        setValues((current) => ({
          ...current,
          optionGroupIds: current.optionGroupIds.map((id) => (id === groupId ? updated.id : id)),
        }));
      }
      setEditingGroup(null);
      onTemplatesChanged?.();
    } catch (err) {
      setGroupError(err instanceof Error ? err.message : 'Could not update selection group.');
    } finally {
      setGroupBusy(false);
    }
  }

  const isDirty = useMemo(
    () => JSON.stringify(values) !== JSON.stringify(baseline),
    [values, baseline],
  );

  useEffect(() => {
    onDirtyChange?.(isDirty);
  }, [isDirty, onDirtyChange]);

  const archivedCategories = categories.filter((category) => !category.archived);
  const categoriesById = new Map(categories.map((cat) => [cat.id, cat]));
  const categoryLabel = (category: ApiSchemas['Category']): string => {
    const parentId = (category as { parentId?: string | null }).parentId;
    const parent = parentId ? categoriesById.get(parentId) : undefined;
    return parent ? `${parent.name} › ${category.name}` : category.name;
  };

  function updateVariant(index: number, patch: Partial<CatalogVariantValues>): void {
    setValues((current) => ({
      ...current,
      variants: current.variants.map((variant, itemIndex) =>
        itemIndex === index ? { ...variant, ...patch } : variant,
      ),
    }));
  }

  function validate(): string[] {
    const found: string[] = [];

    if (values.name.trim().length === 0) {
      found.push('Product name is required.');
    }

    if (values.name.trim().length > 200) {
      found.push('Product name must be 200 characters or fewer.');
    }

    if (values.description.length > 2000) {
      found.push('Description must be 2000 characters or fewer.');
    }

    if (!values.categoryId) {
      found.push('Choose a category.');
    }

    if (values.variants.length === 0) {
      found.push('Add at least one variant.');
    }

    if (values.variants.length > 50) {
      found.push('A product can have at most 50 variants.');
    }

    for (const [index, variant] of values.variants.entries()) {
      const label = `Variant ${index + 1}`;
      if (variant.name.trim().length === 0) {
        found.push(`${label}: name is required.`);
      }
      const parsedMinor = parseDecimalToMinor(variant.price, exponent, MAX_PRICE_MINOR);
      if (parsedMinor === null) {
        found.push(
          exponent > 0
            ? `${label}: enter a valid price with up to ${exponent} decimal place${exponent === 1 ? '' : 's'} (for example ${minorToDecimalInput(1250, exponent)}).`
            : `${label}: enter a valid whole-number price (0 or greater).`,
        );
      }
    }

    return found;
  }

  function submit(): void {
    const found = validate();
    setIssues(found);
    if (found.length > 0) {
      return;
    }

    onSubmit({
      ...values,
      code: values.code.trim(),
      name: values.name.trim(),
      description: values.description.trim(),
      variants: values.variants.map((variant) => {
        const minor = parseDecimalToMinor(variant.price, exponent, MAX_PRICE_MINOR) ?? 0;
        return {
          ...variant,
          name: variant.name.trim(),
          price: String(minor),
        };
      }),
    });
  }

  return (
    <form
      noValidate
      onSubmit={(event) => {
        event.preventDefault();
        submit();
      }}
      className="flex flex-col gap-5"
    >
      {error ? (
        <div
          role="alert"
          className="flex items-start gap-3 rounded-control bg-danger-soft px-4 py-3 text-sm text-danger"
        >
          <CircleAlert aria-hidden="true" className="mt-0.5 size-5 shrink-0" />
          <span>{error}</span>
        </div>
      ) : null}

      {issues.length > 0 ? (
        <div
          role="alert"
          className="rounded-control bg-danger-soft px-4 py-3 text-sm text-danger"
        >
          <p className="font-medium">Check these fields before saving.</p>
          <ul className="mt-2 list-disc space-y-1 pl-5">
            {issues.map((issue) => (
              <li key={issue}>{issue}</li>
            ))}
          </ul>
        </div>
      ) : null}

      <div className="grid gap-5 md:grid-cols-2">
        <div className="flex flex-col gap-2">
          <label className="text-sm font-medium text-text" htmlFor={`${fieldId}-name`}>
            Product name
          </label>
          <input
            id={`${fieldId}-name`}
            className={inputClass}
            maxLength={200}
            value={values.name}
            onChange={(event) => setValues({ ...values, name: event.target.value })}
          />
        </div>

        <div className="flex flex-col gap-2">
          <label className="text-sm font-medium text-text" htmlFor={`${fieldId}-category`}>
            Category
          </label>
          <select
            id={`${fieldId}-category`}
            className={inputClass}
            value={values.categoryId}
            onChange={(event) => setValues({ ...values, categoryId: event.target.value })}
          >
            <option value="">Select a category</option>
            {archivedCategories.map((category) => (
              <option key={category.id} value={category.id}>
                {categoryLabel(category)}
              </option>
            ))}
          </select>
        </div>

        <div className="flex flex-col gap-2">
          <label className="text-sm font-medium text-text" htmlFor={`${fieldId}-code`}>
            Menu code (optional)
          </label>
          <input
            id={`${fieldId}-code`}
            className={`${inputClass} font-mono`}
            placeholder="e.g. MMK05"
            maxLength={64}
            value={values.code}
            onChange={(event) => setValues({ ...values, code: event.target.value })}
          />
        </div>

        {values.variants.length === 1 ? (
          <>
            <div className="flex flex-col gap-2">
              <label className="text-sm font-medium text-text" htmlFor={`${fieldId}-base-price`}>
                {currency ? `Base price (${currency})` : 'Base price'}
              </label>
              <input
                id={`${fieldId}-base-price`}
                className={`${inputClass} pos-tabular`}
                type="text"
                inputMode={exponent > 0 ? 'decimal' : 'numeric'}
                placeholder={minorToDecimalInput(0, exponent)}
                value={values.variants[0]!.price}
                onChange={(event) => updateVariant(0, { price: event.target.value })}
              />
              {(() => {
                const parsedMinor = parseDecimalToMinor(
                  values.variants[0]!.price,
                  exponent,
                  MAX_PRICE_MINOR,
                );
                const preview =
                  parsedMinor !== null && currency
                    ? formatMoney(parsedMinor, currency, exponent)
                    : null;
                return preview ? (
                  <span className="pos-tabular text-xs font-medium text-muted">
                    Displays as {preview}
                  </span>
                ) : null;
              })()}
            </div>

            <div className="flex flex-col gap-2">
              <label
                className="text-sm font-medium text-text"
                htmlFor={`${fieldId}-stock-policy`}
              >
                Stock policy
              </label>
              <select
                id={`${fieldId}-stock-policy`}
                className={inputClass}
                value={values.variants[0]!.stockPolicy}
                onChange={(event) =>
                  updateVariant(0, {
                    stockPolicy: event.target.value as ApiSchemas['Variant']['stockPolicy'],
                  })
                }
              >
                <option value="UNTRACKED">Untracked</option>
                <option value="TRACKED">Tracked</option>
              </select>
            </div>

            <div className="flex items-end pb-1">
              <label className="flex min-h-12 cursor-pointer items-center gap-3 text-sm font-medium text-text">
                <input
                  type="checkbox"
                  className="size-5 rounded border-control accent-accent"
                  checked={values.variants[0]!.enabled}
                  onChange={(event) => updateVariant(0, { enabled: event.target.checked })}
                />
                Enabled for sale
              </label>
            </div>
          </>
        ) : null}

        <div className="flex flex-col gap-2 md:col-span-2">
          <label className="text-sm font-medium text-text" htmlFor={`${fieldId}-description`}>
            Description
          </label>
          <textarea
            id={`${fieldId}-description`}
            rows={3}
            className="w-full rounded-control border border-control bg-surface px-3 py-2 text-sm text-text placeholder:text-muted"
            maxLength={2000}
            value={values.description}
            onChange={(event) => setValues({ ...values, description: event.target.value })}
          />
          <p className="text-xs text-muted">{values.description.length} of 2000 characters.</p>
        </div>
      </div>

      <section className="flex flex-col gap-4 rounded-surface border border-border bg-surface-tint p-4">
        <h3 className="text-base font-semibold text-text">Tax &amp; Service Charge</h3>
        <div className="flex items-start gap-2.5 rounded-control bg-warning-soft px-3.5 py-2.5 text-xs text-warning">
          <CircleAlert aria-hidden="true" className="mt-0.5 size-4 shrink-0" />
          <p>
            Tax and service charge rates are configured per outlet in{' '}
            <Link href="/settings" className="font-semibold underline underline-offset-2">
              Outlet Settings
            </Link>
            .
          </p>
        </div>

        <div className="divide-y divide-border rounded-control border border-border bg-surface">
          <div className="flex items-center justify-between gap-4 px-4 py-3">
            <span className="text-sm font-medium text-text">Service Charge</span>
            <button
              type="button"
              role="switch"
              aria-checked={values.serviceChargeable}
              onClick={() =>
                setValues((curr) => ({ ...curr, serviceChargeable: !curr.serviceChargeable }))
              }
              className="inline-flex min-h-10 cursor-pointer items-center gap-2.5 text-sm font-medium text-text"
            >
              <span
                aria-hidden="true"
                className={cn(
                  'relative inline-block h-5 w-9 rounded-full transition-colors',
                  values.serviceChargeable ? 'bg-accent' : 'bg-border',
                )}
              >
                <span
                  className={cn(
                    'absolute top-0.5 block size-4 rounded-full bg-surface shadow-xs transition-all',
                    values.serviceChargeable ? 'left-4.5' : 'left-0.5',
                  )}
                />
              </span>
              <span className={values.serviceChargeable ? 'text-text' : 'text-muted'}>
                {values.serviceChargeable ? 'Active' : 'Inactive'}
              </span>
            </button>
          </div>

          <div className="flex items-center justify-between gap-4 px-4 py-3">
            <span className="text-sm font-medium text-text">Tax</span>
            <button
              type="button"
              role="switch"
              aria-checked={values.taxable}
              onClick={() => setValues((curr) => ({ ...curr, taxable: !curr.taxable }))}
              className="inline-flex min-h-10 cursor-pointer items-center gap-2.5 text-sm font-medium text-text"
            >
              <span
                aria-hidden="true"
                className={cn(
                  'relative inline-block h-5 w-9 rounded-full transition-colors',
                  values.taxable ? 'bg-accent' : 'bg-border',
                )}
              >
                <span
                  className={cn(
                    'absolute top-0.5 block size-4 rounded-full bg-surface shadow-xs transition-all',
                    values.taxable ? 'left-4.5' : 'left-0.5',
                  )}
                />
              </span>
              <span className={values.taxable ? 'text-text' : 'text-muted'}>
                {values.taxable ? 'Active' : 'Inactive'}
              </span>
            </button>
          </div>
        </div>
      </section>

      {outletId ? (
        <section className="flex flex-col gap-3 rounded-surface border border-border bg-surface-tint p-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h3 className="flex items-center gap-2 text-base font-semibold text-text">
                <Layers aria-hidden="true" className="size-4 text-accent" />
                Selection groups
              </h3>
              <p className="text-sm text-muted">
                Attach reusable choices like Pilihan Mie or Level Pedas with optional extra pricing.
              </p>
            </div>
            {!creatingGroup && !editingGroup ? (
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => {
                  setGroupError(null);
                  setCreatingGroup(true);
                }}
              >
                <Plus aria-hidden="true" className="size-4" />
                New selection group
              </Button>
            ) : null}
          </div>

          {unattachedTemplates.length > 0 ? (
            <div className="flex flex-col gap-1.5">
              <span className="text-xs font-semibold uppercase tracking-[0.1em] text-muted">
                Quick add from templates
              </span>
              <div className="flex flex-wrap gap-2">
                {unattachedTemplates.map((tpl) => (
                  <button
                    key={tpl.id}
                    type="button"
                    onClick={() => attachTemplate(tpl)}
                    className="inline-flex cursor-pointer items-center gap-1.5 rounded-full border border-border bg-surface px-3 py-1.5 text-xs font-medium text-text transition-colors hover:border-accent hover:bg-accent-soft hover:text-accent"
                  >
                    <Plus aria-hidden="true" className="size-3.5" />
                    <span>{tpl.name}</span>
                    <span className="text-muted">({tpl.options.length})</span>
                  </button>
                ))}
              </div>
            </div>
          ) : null}

          {creatingGroup ? (
            <OptionGroupEditor
              menuId={menu?.id}
              menuName={values.name || menu?.name}
              currency={currency}
              exponent={exponent}
              busy={groupBusy}
              error={groupError}
              onSaveCreate={handleCreateGroup}
              onCancel={() => {
                setCreatingGroup(false);
                setGroupError(null);
              }}
            />
          ) : null}

          {editingGroup ? (
            <OptionGroupEditor
              key={editingGroup.id}
              initial={editingGroup}
              menuId={menu?.id}
              menuName={values.name || menu?.name}
              currency={currency}
              exponent={exponent}
              busy={groupBusy}
              error={groupError}
              onSaveUpdate={handleUpdateGroup}
              onCancel={() => {
                setEditingGroup(null);
                setGroupError(null);
              }}
            />
          ) : null}

          {attachedGroups.length > 0 ? (
            <div className="flex flex-col gap-2">
              {attachedGroups.map((group, idx) => (
                <div
                  key={group.id}
                  className="flex flex-col gap-2.5 rounded-control border border-border bg-surface p-3"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-sm font-semibold text-text">{group.name}</span>
                      <Badge tone="neutral">
                        {group.selectionType === 'SINGLE' ? 'Single' : 'Multiple'}
                      </Badge>
                      {group.required ? <Badge tone="accent">Required</Badge> : null}
                      {group.isTemplate ? (
                        <Badge tone="neutral">Template · {group.linkedMenuCount} menus</Badge>
                      ) : (
                        <Badge tone="neutral">Custom for this menu</Badge>
                      )}
                    </div>
                    <div className="flex items-center gap-1">
                      <Button
                        type="button"
                        variant="ghost"
                        size="sm"
                        aria-label={`Move ${group.name} up`}
                        disabled={idx === 0}
                        onClick={() => moveGroup(idx, -1)}
                      >
                        <ArrowUp aria-hidden="true" className="size-3.5" />
                      </Button>
                      <Button
                        type="button"
                        variant="ghost"
                        size="sm"
                        aria-label={`Move ${group.name} down`}
                        disabled={idx === attachedGroups.length - 1}
                        onClick={() => moveGroup(idx, 1)}
                      >
                        <ArrowDown aria-hidden="true" className="size-3.5" />
                      </Button>
                      <Button
                        type="button"
                        variant="ghost"
                        size="sm"
                        onClick={() => {
                          setCreatingGroup(false);
                          setGroupError(null);
                          setEditingGroup(group);
                        }}
                      >
                        <Pencil aria-hidden="true" className="size-3.5" />
                        Edit
                      </Button>
                      <Button
                        type="button"
                        variant="ghost"
                        size="sm"
                        aria-label={`Remove ${group.name} from this menu`}
                        className="text-muted hover:bg-danger-soft hover:text-danger"
                        onClick={() => detachGroup(group.id)}
                      >
                        <X aria-hidden="true" className="size-3.5" />
                      </Button>
                    </div>
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {group.options.map((opt) => (
                      <span
                        key={opt.id}
                        className="pos-tabular inline-flex items-center gap-1 rounded-full border border-border bg-surface-tint px-2.5 py-0.5 text-xs text-text"
                      >
                        <span>{opt.name}</span>
                        {opt.priceDeltaMinor > 0 ? (
                          <span className="font-semibold text-accent">
                            +{formatMoney(opt.priceDeltaMinor, currency || 'IDR', exponent)}
                          </span>
                        ) : null}
                      </span>
                    ))}
                  </div>
                </div>
              ))}
            </div>
          ) : !creatingGroup && unattachedTemplates.length === 0 ? (
            <p className="text-xs text-muted">
              No selection groups attached yet. Click &ldquo;New selection group&rdquo; to add one
              (e.g. Pilihan Mie or Level Pedas).
            </p>
          ) : null}
        </section>
      ) : null}

      {values.variants.length > 1 ? (
        <div className="flex flex-col gap-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h3 className="text-base font-semibold text-text">Variants</h3>
              <p className="text-sm text-muted">
                Set the price, stock policy, and availability for each sellable option.
              </p>
            </div>
          </div>

          <div className="flex flex-col gap-4">
            {values.variants.map((variant, index) => {
              const parsedMinor = parseDecimalToMinor(variant.price, exponent, MAX_PRICE_MINOR);
              const preview =
                parsedMinor !== null && currency
                  ? formatMoney(parsedMinor, currency, exponent)
                  : null;
              return (
                <fieldset
                  key={variant.id ?? `new-${index}`}
                  className="rounded-surface border border-border bg-surface-tint p-4"
                >
                  <legend className="px-1 text-sm font-medium text-text">
                    {variant.name || `Variant ${index + 1}`}
                  </legend>

                  <div className="mt-3 grid gap-4 md:grid-cols-2 xl:grid-cols-4">
                    <div className="flex flex-col gap-2">
                      <label
                        className="text-sm font-medium text-text"
                        htmlFor={`${fieldId}-variant-${index}-name`}
                      >
                        Variant name
                      </label>
                      <input
                        id={`${fieldId}-variant-${index}-name`}
                        className={inputClass}
                        maxLength={200}
                        value={variant.name}
                        onChange={(event) => updateVariant(index, { name: event.target.value })}
                      />
                    </div>

                    <div className="flex flex-col gap-2">
                      <label
                        className="text-sm font-medium text-text"
                        htmlFor={`${fieldId}-variant-${index}-price`}
                      >
                        {currency ? `Price (${currency})` : 'Price'}
                      </label>
                      <input
                        id={`${fieldId}-variant-${index}-price`}
                        className={`${inputClass} pos-tabular`}
                        type="text"
                        inputMode={exponent > 0 ? 'decimal' : 'numeric'}
                        placeholder={minorToDecimalInput(0, exponent)}
                        value={variant.price}
                        onChange={(event) => updateVariant(index, { price: event.target.value })}
                      />
                      {preview ? (
                        <span className="pos-tabular text-xs font-medium text-muted">
                          Displays as {preview}
                        </span>
                      ) : null}
                    </div>

                    <div className="flex flex-col gap-2">
                      <label
                        className="text-sm font-medium text-text"
                        htmlFor={`${fieldId}-variant-${index}-policy`}
                      >
                        Stock policy
                      </label>
                      <select
                        id={`${fieldId}-variant-${index}-policy`}
                        className={inputClass}
                        value={variant.stockPolicy}
                        onChange={(event) =>
                          updateVariant(index, {
                            stockPolicy: event.target.value as ApiSchemas['Variant']['stockPolicy'],
                          })
                        }
                      >
                        <option value="UNTRACKED">Untracked</option>
                        <option value="TRACKED">Tracked</option>
                      </select>
                    </div>

                    <div className="flex flex-col justify-end gap-3">
                      <label className="flex min-h-12 items-center gap-3 text-sm text-text">
                        <input
                          type="checkbox"
                          className="size-5 rounded border-control text-accent"
                          checked={variant.enabled}
                          onChange={(event) =>
                            updateVariant(index, { enabled: event.target.checked })
                          }
                        />
                        Enabled for sale
                      </label>
                      {!isEdit && values.variants.length > 1 ? (
                        <Button
                          type="button"
                          variant="ghost"
                          size="sm"
                          onClick={() =>
                            setValues({
                              ...values,
                              variants: values.variants.filter(
                                (_item, itemIndex) => itemIndex !== index,
                              ),
                            })
                          }
                        >
                          <Trash2 aria-hidden="true" className="size-4" />
                          Remove variant
                        </Button>
                      ) : null}
                    </div>
                  </div>
                </fieldset>
              );
            })}
          </div>
        </div>
      ) : null}

      <div className="flex flex-wrap items-center gap-3">
        <Button type="submit" disabled={saving || archivedCategories.length === 0}>
          <Save aria-hidden="true" className="size-4" />
          {saving ? 'Saving product' : isEdit ? 'Save product' : 'Create product'}
        </Button>
        <Button type="button" variant="outline" onClick={onCancel} disabled={saving}>
          <X aria-hidden="true" className="size-4" />
          Cancel
        </Button>
        {archivedCategories.length === 0 ? (
          <p className="text-sm text-warning">Create a category before adding a product.</p>
        ) : null}
      </div>
    </form>
  );
}
