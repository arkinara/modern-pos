'use client';

import type { ApiSchemas } from '@modern-pos/api-client';
import Link from 'next/link';
import { useInfiniteQuery, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { CircleAlert, ReceiptText, RefreshCw, RotateCcw } from 'lucide-react';
import { useDeferredValue, useEffect, useId, useRef, useState } from 'react';
import { ConfirmDialog } from '@/components/confirm-dialog';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { DatePicker } from '@/components/ui/date-picker';
import { Drawer } from '@/components/ui/drawer';
import { api } from '@/lib/api';
import { describeReversalError, describeReportError } from '@/lib/api-errors';
import { useAuth } from '@/lib/auth';
import { useActiveOutletId } from '@/lib/use-active-outlet';
import {
  formatDateTimeInZone,
  formatMoney,
  formatQuantity,
  minorToDecimalInput,
  parseDecimalToMinor,
  todayInTimeZone,
} from '@/lib/reporting';

type Sale = ApiSchemas['Sale'];
type Reversal = ApiSchemas['Reversal'];
type Restock = ApiSchemas['Restock'];

const FIXED_POINT_PATTERN = /^(0|[1-9][0-9]{0,12})(\.[0-9]{1,6})?$/;

function saleIsReversed(sale: Sale): boolean {
  return sale.state === 'REVERSED' || Boolean(sale.reversal);
}

function quantityText(value: number, scale: number): string {
  const fixed = value.toFixed(Math.min(Math.max(scale, 0), 6));
  return fixed.includes('.') ? fixed.replace(/0+$/, '').replace(/\.$/, '') : fixed;
}

interface IngredientOption {
  stockItemId: string;
  name: string;
  baseUnit: string;
  quantityScale: number;
  consumed: number;
}

const inputClass =
  'h-12 w-full rounded-control border border-control bg-surface px-3 text-sm text-text';

function paymentLabel(kind: Sale['payment']['kind']): string {
  if (kind === 'CASH') {
    return 'Cash';
  }
  if (kind === 'ONLINE') {
    return 'Online provider';
  }
  return 'QRIS / Non-cash';
}

function paymentStatusLabel(status: Sale['payment']['status']): string {
  return status
    .toLowerCase()
    .split('_')
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
    .join(' ');
}

function paymentBadgeTone(
  status: Sale['payment']['status'],
): 'success' | 'warning' | 'danger' | 'neutral' {
  if (status === 'SUCCEEDED' || status === 'RECORDED') {
    return 'success';
  }
  if (status === 'FAILED') {
    return 'danger';
  }
  if (status === 'REFUNDED' || status === 'PARTIALLY_REFUNDED') {
    return 'warning';
  }
  return 'warning';
}

function ReverseSaleForm({
  outletId,
  sale,
  onReversed,
}: {
  outletId: string;
  sale: Sale;
  onReversed: (reversal: Reversal) => void;
}) {
  const queryClient = useQueryClient();
  const fieldId = useId();
  const refundAmountId = `${fieldId}-refund-amount`;
  const refundAmountHintId = `${fieldId}-refund-amount-hint`;
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState('');
  const [ingredients, setIngredients] = useState<IngredientOption[] | null>(null);
  const [ingredientsError, setIngredientsError] = useState<string | null>(null);
  const [selection, setSelection] = useState<
    Record<string, { selected: boolean; quantity: string }>
  >({});
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);
  const [partial, setPartial] = useState(false);
  const [refundAmount, setRefundAmount] = useState(() =>
    minorToDecimalInput(0, sale.currencyExponent),
  );
  const [lineSelection, setLineSelection] = useState<
    Record<string, { selected: boolean; quantity: string }>
  >({});
  const idempotency = useRef<{ signature: string; key: string } | null>(null);

  const refundedByLine = new Map<string, number>();
  for (const refund of sale.refunds ?? []) {
    for (const line of refund.lines ?? []) {
      refundedByLine.set(
        line.saleLineId,
        (refundedByLine.get(line.saleLineId) ?? 0) + line.quantity,
      );
    }
  }

  useEffect(() => {
    if (!open) {
      return;
    }

    let cancelled = false;
    setIngredients(null);
    setIngredientsError(null);

    async function loadIngredients(): Promise<void> {
      try {
        const [stock, recipes] = await Promise.all([
          api.listStock(outletId, { limit: 100 }),
          Promise.all(
            sale.lines.map((line) => api.getRecipe(outletId, line.variantId).catch(() => null)),
          ),
        ]);

        if (cancelled) {
          return;
        }

        const stockById = new Map(stock.items.map((item) => [item.id, item]));
        const merged = new Map<string, IngredientOption>();

        sale.lines.forEach((line, index) => {
          const recipe = recipes[index];

          if (!recipe) {
            return;
          }

          for (const recipeLine of recipe.lines) {
            const stockItem = stockById.get(recipeLine.stockItemId);
            const amount = Number(recipeLine.quantityPerSaleUnit) * line.quantity;
            const existing = merged.get(recipeLine.stockItemId);

            if (existing) {
              existing.consumed += amount;
              continue;
            }

            merged.set(recipeLine.stockItemId, {
              stockItemId: recipeLine.stockItemId,
              name: stockItem?.name ?? recipeLine.stockItemId,
              baseUnit: stockItem?.baseUnit ?? '',
              quantityScale: stockItem?.quantityScale ?? 3,
              consumed: amount,
            });
          }
        });

        const options = [...merged.values()].sort((a, b) => a.name.localeCompare(b.name));
        setIngredients(options);
        setSelection((current) =>
          Object.fromEntries(
            options.map((option) => [
              option.stockItemId,
              current[option.stockItemId] ?? {
                selected: false,
                quantity: quantityText(option.consumed, option.quantityScale),
              },
            ]),
          ),
        );
      } catch (loadError) {
        if (!cancelled) {
          setIngredientsError(
            describeReportError(loadError, 'Could not load restock options for this sale'),
          );
        }
      }
    }

    void loadIngredients();
    return () => {
      cancelled = true;
    };
  }, [open, outletId, sale.lines]);

  const selectedRestock: Restock[] = (ingredients ?? [])
    .filter((option) => selection[option.stockItemId]?.selected)
    .map((option) => ({
      stockItemId: option.stockItemId,
      quantity: selection[option.stockItemId]?.quantity.trim() ?? '',
    }));
  const restockValid = selectedRestock.every(
    (item) => FIXED_POINT_PATTERN.test(item.quantity) && Number(item.quantity) > 0,
  );
  const refundLinePayload = sale.lines
    .map((line) => ({
      saleLineId: line.id,
      quantity: Number(lineSelection[line.id]?.quantity ?? '0'),
    }))
    .filter((line) => lineSelection[line.saleLineId]?.selected);
  const parsedRefundMinor = parseDecimalToMinor(
    refundAmount,
    sale.currencyExponent,
    sale.totals.totalMinor,
  );
  const partialValid =
    !partial ||
    (refundLinePayload.length > 0 &&
      refundLinePayload.every((line) => {
        const sold = sale.lines.find((entry) => entry.id === line.saleLineId)?.quantity ?? 0;
        const alreadyRefunded = refundedByLine.get(line.saleLineId) ?? 0;
        return (
          Number.isInteger(line.quantity) &&
          line.quantity > 0 &&
          line.quantity <= sold - alreadyRefunded
        );
      }) &&
      parsedRefundMinor !== null);
  const [confirmOpen, setConfirmOpen] = useState(false);

  const canSubmit = reason.trim().length >= 3 && restockValid && partialValid && !submitting;

  const suggestedPartialMinor = sale.lines.reduce((sum, line) => {
    const field = lineSelection[line.id];
    if (!field?.selected) {
      return sum;
    }
    const qty = Number(field.quantity);
    if (!Number.isInteger(qty) || qty <= 0) {
      return sum;
    }
    return sum + line.unitPriceMinor * qty;
  }, 0);

  function signature(payload: unknown): string {
    return JSON.stringify(payload);
  }

  function handleSubmit(event: React.FormEvent<HTMLFormElement>): void {
    event.preventDefault();
    setError(null);
    setSuccess(null);

    if (!canSubmit) {
      return;
    }
    setConfirmOpen(true);
  }

  async function executeReversal(): Promise<void> {
    if (!canSubmit) {
      return;
    }

    const payload = partial
      ? {
          reason: reason.trim(),
          restock: selectedRestock,
          refundMinor: parsedRefundMinor ?? 0,
          lines: refundLinePayload,
        }
      : { reason: reason.trim(), restock: selectedRestock };
    const signed = signature(payload);

    if (!idempotency.current || idempotency.current.signature !== signed) {
      idempotency.current = { signature: signed, key: crypto.randomUUID() };
    }

    setSubmitting(true);

    try {
      const reversal = await api.reverseSale(outletId, sale.id, idempotency.current.key, payload);
      setSuccess(
        sale.payment.kind === 'ONLINE'
          ? 'Reversal recorded. The refund has been submitted to the payment provider.'
          : 'Reversal recorded and linked to this receipt. Refund cash or external payment manually.',
      );
      setConfirmOpen(false);
      setOpen(false);
      onReversed(reversal);
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['sale', outletId] }),
        queryClient.invalidateQueries({ queryKey: ['sales', outletId] }),
        queryClient.invalidateQueries({ queryKey: ['daily-report', outletId] }),
      ]);
    } catch (submitError) {
      setConfirmOpen(false);
      setError(describeReversalError(submitError, 'Could not record this reversal'));
    } finally {
      setSubmitting(false);
    }
  }

  if (sale.reversal) {
    const reversal = sale.reversal;
    return (
      <section className="rounded-surface border border-border bg-surface-tint p-4 sm:p-6">
        <div className="flex items-start gap-3">
          <RotateCcw aria-hidden="true" className="mt-0.5 size-5 shrink-0 text-warning" />
          <div className="min-w-0">
            <h3 className="text-base font-semibold text-text">Reversal recorded</h3>
            <p className="mt-1 text-sm text-muted">
              This sale is not deleted. Its receipt totals stay exactly as recorded, and this manual
              correction is linked separately.
            </p>
          </div>
        </div>
        <dl className="mt-4 grid gap-4 text-sm sm:grid-cols-2">
          <div>
            <dt className="text-xs uppercase tracking-[0.12em] text-muted">Reason</dt>
            <dd className="mt-1 text-text">{reversal.reason}</dd>
          </div>
          <div>
            <dt className="text-xs uppercase tracking-[0.12em] text-muted">Recorded</dt>
            <dd className="mt-1 text-text">
              {formatDateTimeInZone(reversal.createdAt, sale.timezone)}
            </dd>
          </div>
          <div className="sm:col-span-2">
            <dt className="text-xs uppercase tracking-[0.12em] text-muted">External refund</dt>
            <dd className="mt-1 text-text">
              {reversal.externalRefundPerformed
                ? `Performed by the configured provider adapter${reversal.providerRefundRef ? ` (${reversal.providerRefundRef})` : ''}.`
                : 'Not performed. This record never claims that a payment provider returned money.'}
            </dd>
          </div>
        </dl>
        <div className="mt-4">
          <h4 className="text-sm font-medium text-text">Restocked stock items</h4>
          {reversal.restock.length === 0 ? (
            <p className="mt-1 text-sm text-muted">
              No stock was restocked. This was a financial-only reversal.
            </p>
          ) : (
            <ul className="mt-2 flex flex-col gap-1 text-sm text-text">
              {reversal.restock.map((item) => (
                <li key={item.stockItemId} className="tabular-nums">
                  Stock item {item.stockItemId} · +{item.quantity}
                </li>
              ))}
            </ul>
          )}
        </div>
      </section>
    );
  }

  return (
    <section className="rounded-surface border border-border bg-surface-tint p-4 sm:p-6">
      {(sale.refunds ?? []).length > 0 ? (
        <div className="mb-4 rounded-control border border-border bg-surface p-3">
          <h4 className="text-sm font-semibold text-text">Recorded refunds</h4>
          <ul className="mt-2 flex flex-col gap-2 text-sm text-text">
            {(sale.refunds ?? []).map((refund) => (
              <li key={refund.id} className="flex flex-wrap justify-between gap-2 tabular-nums">
                <span>
                  {refund.kind === 'PARTIAL' ? 'Partial refund' : 'Full reversal'} ·{' '}
                  {formatMoney(refund.refundMinor ?? 0, sale.currency, sale.currencyExponent)}
                </span>
                <span className="text-muted">
                  {formatDateTimeInZone(refund.createdAt, sale.timezone)}
                </span>
              </li>
            ))}
          </ul>
        </div>
      ) : null}
      <div className="flex flex-col gap-2">
        <h3 className="text-base font-semibold text-text">Reverse this sale</h3>
        <p className="text-sm text-muted">
          The sale record is not deleted. Totals and items stay immutable. Choose a full reversal or
          a partial refund that states money and restock independently.
          {sale.payment.kind === 'ONLINE'
            ? ' Online refunds are sent through the configured provider adapter; the reversal record stays the single correction path.'
            : ' This is a manual correction record; no money is returned by any payment provider.'}
        </p>
      </div>

      {success ? (
        <p className="mt-4 rounded-control bg-success-soft p-3 text-sm text-success" role="status">
          {success}
        </p>
      ) : null}

      {!open ? (
        <div className="mt-4">
          <Button variant="outline" onClick={() => setOpen(true)}>
            <RotateCcw aria-hidden="true" className="size-4" />
            Start a reversal
          </Button>
        </div>
      ) : (
        <form className="mt-4 flex flex-col gap-5" onSubmit={handleSubmit}>
          <label className="flex flex-col gap-1 text-sm font-medium text-text">
            Reason (required, 3 to 500 characters)
            <textarea
              className="min-h-24 w-full rounded-control border border-control bg-surface px-3 py-2 text-sm text-text"
              value={reason}
              minLength={3}
              maxLength={500}
              required
              onChange={(event) => setReason(event.target.value)}
            />
          </label>

          <fieldset className="rounded-control border border-border bg-surface p-3">
            <legend className="px-1 text-sm font-semibold text-text">Refund scope</legend>
            <div className="mt-2 flex flex-col gap-2 text-sm text-text">
              <label className="flex items-center gap-2">
                <input
                  type="radio"
                  name="refund-scope"
                  checked={!partial}
                  onChange={() => setPartial(false)}
                />
                Full reversal
              </label>
              <label className="flex items-center gap-2">
                <input
                  type="radio"
                  name="refund-scope"
                  checked={partial}
                  onChange={() => setPartial(true)}
                />
                Partial refund
              </label>
            </div>

            {partial ? (
              <div className="mt-4 flex flex-col gap-4">
                <div className="flex flex-col gap-1.5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <label htmlFor={refundAmountId} className="text-sm font-medium text-text">
                      Refund amount ({sale.currency}, 0 allowed)
                    </label>
                    {suggestedPartialMinor > 0 ? (
                      <button
                        type="button"
                        onClick={() =>
                          setRefundAmount(
                            minorToDecimalInput(
                              Math.min(suggestedPartialMinor, sale.totals.totalMinor),
                              sale.currencyExponent,
                            ),
                          )
                        }
                        className="cursor-pointer text-xs font-semibold text-brand underline underline-offset-2 hover:opacity-80"
                      >
                        Use selected items (
                        {formatMoney(
                          Math.min(suggestedPartialMinor, sale.totals.totalMinor),
                          sale.currency,
                          sale.currencyExponent,
                        )}
                        )
                      </button>
                    ) : null}
                  </div>
                  <input
                    id={refundAmountId}
                    aria-describedby={refundAmountHintId}
                    aria-invalid={parsedRefundMinor === null || undefined}
                    className={`${inputClass} pos-tabular`}
                    type="text"
                    inputMode={sale.currencyExponent > 0 ? 'decimal' : 'numeric'}
                    placeholder={minorToDecimalInput(0, sale.currencyExponent)}
                    value={refundAmount}
                    onChange={(event) => setRefundAmount(event.target.value)}
                  />
                  <span
                    id={refundAmountHintId}
                    className="pos-tabular text-xs font-medium text-muted"
                  >
                    {parsedRefundMinor !== null
                      ? `Displays as ${formatMoney(parsedRefundMinor, sale.currency, sale.currencyExponent)} · Max ${formatMoney(sale.totals.totalMinor, sale.currency, sale.currencyExponent)}`
                      : `Enter an amount from 0 to ${formatMoney(sale.totals.totalMinor, sale.currency, sale.currencyExponent)}.`}
                  </span>
                </div>

                <div>
                  <h4 className="text-sm font-semibold text-text">Items refunded</h4>
                  <ul className="mt-2 flex flex-col gap-2">
                    {sale.lines.map((line) => {
                      const sold = line.quantity;
                      const already = refundedByLine.get(line.id) ?? 0;
                      const remaining = Math.max(sold - already, 0);
                      const field = lineSelection[line.id] ?? {
                        selected: false,
                        quantity: String(remaining),
                      };
                      return (
                        <li
                          key={line.id}
                          className="rounded-control border border-border bg-surface-tint p-3"
                        >
                          <label className="flex items-start gap-3 text-sm text-text">
                            <input
                              type="checkbox"
                              className="mt-0.5 size-4 shrink-0 rounded border-control"
                              disabled={remaining === 0}
                              checked={field.selected && remaining > 0}
                              onChange={(event) =>
                                setLineSelection((current) => ({
                                  ...current,
                                  [line.id]: {
                                    selected: event.target.checked,
                                    quantity: current[line.id]?.quantity ?? String(remaining),
                                  },
                                }))
                              }
                            />
                            <span>
                              <span className="font-medium">
                                {line.name} · {line.variantName}
                              </span>
                              <span className="block text-xs text-muted">
                                Sold {sold}; already refunded {already}; remaining {remaining}
                              </span>
                            </span>
                          </label>
                          {field.selected && remaining > 0 ? (
                            <label className="mt-2 flex flex-col gap-1 text-sm font-medium text-text">
                              Quantity to refund
                              <input
                                className={inputClass}
                                inputMode="numeric"
                                value={field.quantity}
                                onChange={(event) =>
                                  setLineSelection((current) => ({
                                    ...current,
                                    [line.id]: {
                                      selected: true,
                                      quantity: event.target.value.replace(/[^0-9]/g, ''),
                                    },
                                  }))
                                }
                              />
                            </label>
                          ) : null}
                        </li>
                      );
                    })}
                  </ul>
                </div>
              </div>
            ) : null}
          </fieldset>

          <div>
            <h4 className="text-sm font-semibold text-text">Restock ingredients</h4>
            <p className="mt-1 text-sm text-muted">
              Only selected stock items are added back. Consumed ingredients are not replenished
              automatically.
            </p>

            {ingredientsError ? (
              <p className="mt-3 text-sm text-danger" role="alert">
                {ingredientsError}
              </p>
            ) : ingredients === null ? (
              <p className="mt-3 text-sm text-muted" aria-live="polite">
                Loading restock options…
              </p>
            ) : ingredients.length === 0 ? (
              <p className="mt-3 text-sm text-muted">
                No tracked ingredients were consumed by this sale. Leave everything unselected for a
                financial-only reversal.
              </p>
            ) : (
              <ul className="mt-3 flex flex-col gap-3">
                {ingredients.map((option) => {
                  const field = selection[option.stockItemId];
                  return (
                    <li
                      key={option.stockItemId}
                      className="rounded-control border border-border bg-surface p-3"
                    >
                      <label className="flex items-start gap-3 text-sm text-text">
                        <input
                          type="checkbox"
                          className="mt-0.5 size-4 shrink-0 rounded border-control"
                          checked={field?.selected ?? false}
                          onChange={(event) =>
                            setSelection((current) => ({
                              ...current,
                              [option.stockItemId]: {
                                selected: event.target.checked,
                                quantity:
                                  current[option.stockItemId]?.quantity ??
                                  quantityText(option.consumed, option.quantityScale),
                              },
                            }))
                          }
                        />
                        <span>
                          <span className="font-medium">{option.name}</span>
                          <span className="block text-xs text-muted">
                            Consumed by this sale:{' '}
                            {quantityText(option.consumed, option.quantityScale)} {option.baseUnit}
                          </span>
                        </span>
                      </label>
                      {field?.selected ? (
                        <label className="mt-3 flex flex-col gap-1 text-sm font-medium text-text">
                          Quantity to restock ({option.baseUnit})
                          <input
                            className={inputClass}
                            inputMode="decimal"
                            value={field.quantity}
                            onChange={(event) =>
                              setSelection((current) => ({
                                ...current,
                                [option.stockItemId]: {
                                  selected: true,
                                  quantity: event.target.value,
                                },
                              }))
                            }
                          />
                        </label>
                      ) : null}
                    </li>
                  );
                })}
              </ul>
            )}
          </div>

          {error ? (
            <div className="flex flex-col items-start gap-3" role="alert">
              <p className="text-sm text-danger">{error}</p>
              <span className="text-xs text-muted">
                The same retry key is reused until this form changes, so retrying does not record a
                second reversal.
              </span>
            </div>
          ) : null}

          {!restockValid ? (
            <p className="text-sm text-danger" role="alert">
              Every selected quantity must be a positive fixed-point number.
            </p>
          ) : null}

          <div className="flex flex-wrap gap-3">
            <Button type="submit" variant="destructive" disabled={!canSubmit}>
              {submitting ? 'Recording reversal…' : 'Record reversal'}
            </Button>
            <Button
              type="button"
              variant="outline"
              onClick={() => {
                setOpen(false);
                setError(null);
                setSuccess(null);
              }}
            >
              Cancel
            </Button>
          </div>
          <ConfirmDialog
            open={confirmOpen}
            destructive
            title={partial ? 'Confirm partial refund' : 'Confirm full sale reversal'}
            description={
              partial
                ? `Record a partial refund of ${formatMoney(parsedRefundMinor ?? 0, sale.currency, sale.currencyExponent)} for receipt ${sale.reference}? Reason: "${reason.trim()}". This cannot be undone.`
                : `Reverse the entire sale ${sale.reference} (${formatMoney(sale.totals.totalMinor, sale.currency, sale.currencyExponent)})? Reason: "${reason.trim()}". This cannot be undone.`
            }
            confirmLabel={partial ? 'Confirm refund' : 'Confirm reversal'}
            busyLabel="Recording reversal..."
            busy={submitting}
            onConfirm={() => {
              void executeReversal();
            }}
            onCancel={() => setConfirmOpen(false)}
          />
        </form>
      )}
    </section>
  );
}

function SaleDetail({
  outletId,
  sale,
  loading,
  error,
  canReverse,
  onRetry,
}: {
  outletId: string;
  sale: Sale | undefined;
  loading: boolean;
  error: string | null;
  canReverse: boolean;
  onRetry: () => void;
}) {
  const queryClient = useQueryClient();
  const online = sale?.payment.kind === 'ONLINE';
  const onlinePayment = useQuery({
    queryKey: ['online-payment', outletId, sale?.id],
    queryFn: () => api.getOnlinePayment(outletId, sale?.id as string),
    enabled: Boolean(sale?.id) && online,
    retry: false,
  });
  const action = useMutation({
    mutationFn: () =>
      onlinePayment.data?.status === 'FAILED'
        ? api.createOnlinePayment(outletId, sale?.id as string)
        : api.refreshOnlinePayment(outletId, sale?.id as string),
    onSuccess: async () => {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['online-payment', outletId, sale?.id] }),
        queryClient.invalidateQueries({ queryKey: ['sale', outletId] }),
        queryClient.invalidateQueries({ queryKey: ['sales', outletId] }),
        queryClient.invalidateQueries({ queryKey: ['daily-report', outletId] }),
      ]);
    },
  });

  return (
    <div aria-live="polite" className="flex flex-col gap-5">
      <p className="text-sm text-muted">
        Immutable snapshot read from the sale record. Catalog and settings edits never rewrite a
        completed receipt.
      </p>
      {loading ? (
          <p className="text-sm text-muted">Loading receipt…</p>
        ) : error ? (
          <div className="flex flex-col items-start gap-3" role="alert">
            <p className="text-sm text-danger">{error}</p>
            <Button variant="outline" onClick={onRetry}>
              <RefreshCw aria-hidden="true" className="size-4" />
              Try again
            </Button>
          </div>
        ) : sale ? (
          <div className="flex flex-col gap-6">
            <dl className="grid gap-4 text-sm sm:grid-cols-2 lg:grid-cols-3">
              <div>
                <dt className="text-xs uppercase tracking-[0.12em] text-muted">Reference</dt>
                <dd className="mt-1 font-mono text-text">{sale.reference}</dd>
              </div>
              <div>
                <dt className="text-xs uppercase tracking-[0.12em] text-muted">Recorded</dt>
                <dd className="mt-1 text-text">
                  {formatDateTimeInZone(sale.completedAt, sale.timezone)}
                  <span className="block text-xs text-muted">{sale.timezone}</span>
                </dd>
              </div>
              <div>
                <dt className="text-xs uppercase tracking-[0.12em] text-muted">State</dt>
                <dd className="mt-1">
                  <Badge tone={saleIsReversed(sale) ? 'warning' : 'success'}>
                    {saleIsReversed(sale) ? 'Reversed' : 'Completed'}
                  </Badge>
                </dd>
              </div>
            </dl>

            <div className="overflow-x-auto rounded-surface border border-border">
              <table className="w-full table-auto text-left text-sm">
                <thead className="bg-surface-tint text-xs uppercase tracking-[0.12em] text-muted">
                  <tr>
                    <th scope="col" className="px-4 py-3 font-medium">
                      Item
                    </th>
                    <th scope="col" className="px-4 py-3 text-right font-medium">
                      Qty
                    </th>
                    <th scope="col" className="px-4 py-3 text-right font-medium">
                      Unit price
                    </th>
                    <th scope="col" className="px-4 py-3 text-right font-medium">
                      Line subtotal
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {sale.lines.map((line) => {
                    const mods =
                      (
                        line as typeof line & {
                          modifiers?: {
                            modifierId: string;
                            name: string;
                            quantity: number;
                            priceDeltaMinor: number;
                            lineDeltaMinor: number;
                          }[];
                        }
                      ).modifiers ?? [];
                    return (
                      <tr key={line.id} className="border-t border-border align-top">
                        <td className="px-4 py-3">
                          <span className="font-medium text-text">{line.name}</span>
                          {line.variantName && line.variantName !== 'Default' ? (
                            <span className="block text-xs text-muted">{line.variantName}</span>
                          ) : null}
                          {mods.length > 0 ? (
                            <ul className="mt-1.5 flex flex-col gap-1 border-l-2 border-border pl-2.5 text-xs text-muted">
                              {mods.map((mod) => (
                                <li
                                  key={mod.modifierId}
                                  className="flex items-center justify-between gap-3"
                                >
                                  <span>{mod.name}</span>
                                  {mod.priceDeltaMinor > 0 ? (
                                    <span className="pos-tabular font-medium text-text">
                                      +
                                      {formatMoney(
                                        mod.lineDeltaMinor,
                                        sale.currency,
                                        sale.currencyExponent,
                                      )}
                                    </span>
                                  ) : null}
                                </li>
                              ))}
                            </ul>
                          ) : null}
                        </td>
                        <td className="px-4 py-3 text-right tabular-nums text-text">
                          {formatQuantity(line.quantity)}
                        </td>
                        <td className="px-4 py-3 text-right tabular-nums text-text">
                          {formatMoney(line.unitPriceMinor, sale.currency, sale.currencyExponent)}
                        </td>
                        <td className="px-4 py-3 text-right font-medium tabular-nums text-text">
                          {formatMoney(
                            line.lineSubtotalMinor,
                            sale.currency,
                            sale.currencyExponent,
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            <div className="grid gap-6 md:grid-cols-2">
              <dl className="flex flex-col gap-2 text-sm">
                <div className="flex items-center justify-between gap-4">
                  <dt className="text-muted">Subtotal</dt>
                  <dd className="tabular-nums text-text">
                    {formatMoney(sale.totals.subtotalMinor, sale.currency, sale.currencyExponent)}
                  </dd>
                </div>
                <div className="flex items-center justify-between gap-4">
                  <dt className="text-muted">Service</dt>
                  <dd className="tabular-nums text-text">
                    {formatMoney(sale.totals.serviceMinor, sale.currency, sale.currencyExponent)}
                  </dd>
                </div>
                <div className="flex items-center justify-between gap-4">
                  <dt className="text-muted">Tax</dt>
                  <dd className="tabular-nums text-text">
                    {formatMoney(sale.totals.taxMinor, sale.currency, sale.currencyExponent)}
                  </dd>
                </div>
                <div className="flex items-center justify-between gap-4 border-t border-border pt-2 text-base font-semibold">
                  <dt className="text-text">Total</dt>
                  <dd className="tabular-nums text-text">
                    {formatMoney(sale.totals.totalMinor, sale.currency, sale.currencyExponent)}
                  </dd>
                </div>
              </dl>
              <dl className="flex flex-col gap-2 text-sm">
                <div className="flex items-center justify-between gap-4">
                  <dt className="text-muted">Payment method</dt>
                  <dd className="text-text">{paymentLabel(sale.payment.kind)}</dd>
                </div>
                <div className="flex items-center justify-between gap-4">
                  <dt className="text-muted">Amount received</dt>
                  <dd className="tabular-nums text-text">
                    {formatMoney(sale.payment.amountMinor, sale.currency, sale.currencyExponent)}
                  </dd>
                </div>
                <div className="flex items-center justify-between gap-4">
                  <dt className="text-muted">Payment status</dt>
                  <dd>
                    <Badge tone={paymentBadgeTone(sale.payment.status)}>
                      {paymentStatusLabel(sale.payment.status)}
                    </Badge>
                  </dd>
                </div>
                {sale.payment.tenderedMinor !== undefined ? (
                  <div className="flex items-center justify-between gap-4">
                    <dt className="text-muted">Handed over</dt>
                    <dd className="tabular-nums text-text">
                      {formatMoney(
                        sale.payment.tenderedMinor,
                        sale.currency,
                        sale.currencyExponent,
                      )}
                    </dd>
                  </div>
                ) : null}
                {sale.payment.changeMinor !== undefined ? (
                  <div className="flex items-center justify-between gap-4">
                    <dt className="text-muted">Change</dt>
                    <dd className="tabular-nums text-text">
                      {formatMoney(sale.payment.changeMinor, sale.currency, sale.currencyExponent)}
                    </dd>
                  </div>
                ) : null}
                {sale.payment.reference ? (
                  <div className="flex items-center justify-between gap-4">
                    <dt className="text-muted">Payment reference</dt>
                    <dd className="break-all font-mono text-text">{sale.payment.reference}</dd>
                  </div>
                ) : null}
                {online ? (
                  <div className="flex flex-col gap-2 rounded-surface border border-border bg-surface-tint p-3">
                    <p className="text-xs text-muted">
                      Server-side provider lifecycle. The client only displays the state reported by
                      the server; reconnect and refresh never create a second charge.
                    </p>
                    {onlinePayment.data?.providerRef ? (
                      <p className="break-all font-mono text-xs text-text">
                        {onlinePayment.data.providerRef}
                      </p>
                    ) : null}
                    {onlinePayment.data?.status === 'PENDING' ||
                    onlinePayment.data?.status === 'FAILED' ? (
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        disabled={action.isPending}
                        onClick={() => action.mutate()}
                      >
                        <RefreshCw aria-hidden="true" className="size-4" />
                        {action.isPending
                          ? 'Contacting provider…'
                          : onlinePayment.data?.status === 'FAILED'
                            ? 'Retry online payment'
                            : 'Refresh payment status'}
                      </Button>
                    ) : null}
                    {action.error ? (
                      <p className="text-xs text-danger" role="alert">
                        Provider unreachable. The sale stays recorded; retry later.
                      </p>
                    ) : null}
                    {onlinePayment.error ? (
                      <p className="text-xs text-danger" role="alert">
                        Provider state unavailable. Retry the refresh.
                      </p>
                    ) : null}
                  </div>
                ) : sale.payment.kind === 'MANUAL_EXTERNAL' ? (
                  <p className="text-xs text-muted">
                    QRIS / Non-cash records an externally confirmed payment. Confirm any bank refund
                    in the merchant app before recording the POS reversal.
                  </p>
                ) : null}
              </dl>
            </div>

            {sale.reversal || canReverse ? (
              <ReverseSaleForm outletId={outletId} sale={sale} onReversed={() => undefined} />
            ) : null}
          </div>
        ) : null}
    </div>
  );
}

export function SalesScreen() {
  const outletId = useActiveOutletId();
  const { user } = useAuth();
  const canReverse = Boolean(user);
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [reference, setReference] = useState('');
  const deferredReference = useDeferredValue(reference);
  const [selectedId, setSelectedId] = useState<string | null>(null);

  const settingsQuery = useQuery({
    queryKey: ['settings', outletId],
    queryFn: () => api.getSettings(outletId as string),
    enabled: Boolean(outletId),
  });
  const timezone = settingsQuery.data?.timezone ?? 'UTC';

  useEffect(() => {
    if (!settingsQuery.data || from || to) {
      return;
    }

    const today = todayInTimeZone(settingsQuery.data.timezone);
    setFrom(today);
    setTo(today);
  }, [settingsQuery.data, from, to]);

  const validRange = Boolean(from && to && from <= to);

  const salesQuery = useInfiniteQuery({
    queryKey: ['sales', outletId, from, to, deferredReference],
    initialPageParam: undefined as string | undefined,
    queryFn: ({ pageParam }) =>
      api.listSales(outletId as string, {
        from,
        to,
        limit: 25,
        reference: deferredReference.trim() || undefined,
        ...(pageParam ? { cursor: pageParam } : {}),
      }),
    getNextPageParam: (lastPage) => lastPage.nextCursor ?? undefined,
    enabled: Boolean(outletId) && validRange,
  });

  const detailQuery = useQuery({
    queryKey: ['sale', outletId, selectedId],
    queryFn: () => api.getSale(outletId as string, selectedId as string),
    enabled: Boolean(outletId) && Boolean(selectedId),
  });

  const sales = salesQuery.data?.pages.flatMap((page) => page.items) ?? [];
  const rangeError =
    from && to && from > to ? 'The start date must be on or before the end date.' : null;

  return (
    <div className="flex w-full flex-col gap-6">
      <header>
        <h1 className="text-3xl font-semibold tracking-tight text-text">Sales</h1>
        <p className="mt-2 max-w-3xl text-sm text-muted">
          Read-only history of records created by the Android app, filtered by outlet-local dates.
          This back office cannot create, edit or complete a sale.
        </p>
        <Link
          href="/promotions"
          className="mt-4 inline-flex min-h-11 items-center rounded-control border border-control bg-surface px-4 text-sm font-medium text-text hover:bg-surface-muted"
        >
          Promotions and approvals
        </Link>
      </header>

      <Card>
        <CardHeader>
          <CardTitle>Filter</CardTitle>
          <CardDescription>
            Dates are interpreted in the outlet timezone ({timezone}) and include both start and end
            days.
          </CardDescription>
        </CardHeader>
        <CardContent className="flex flex-col gap-4">
          <div className="grid gap-4 sm:grid-cols-2 lg:max-w-2xl">
            <div className="flex flex-col gap-1.5">
              <label htmlFor="sales-date-from" className="text-sm font-medium text-text">
                From
              </label>
              <DatePicker
                id="sales-date-from"
                value={from}
                max={to || undefined}
                onChange={setFrom}
              />
            </div>
            <div className="flex flex-col gap-1.5">
              <label htmlFor="sales-date-to" className="text-sm font-medium text-text">
                To
              </label>
              <DatePicker
                id="sales-date-to"
                value={to}
                min={from || undefined}
                onChange={setTo}
              />
            </div>
            <label className="flex flex-col gap-1 text-sm font-medium text-text sm:col-span-2">
              Sale reference
              <div className="flex gap-2">
                <input
                  type="search"
                  className={inputClass}
                  value={reference}
                  placeholder="SALE-... or part of a reference"
                  autoComplete="off"
                  onChange={(event) => setReference(event.target.value)}
                />
                {reference ? (
                  <Button
                    type="button"
                    variant="outline"
                    className="shrink-0"
                    onClick={() => setReference('')}
                  >
                    Clear
                  </Button>
                ) : null}
              </div>
            </label>
          </div>
          <p className="text-xs text-muted">
            Reference search runs on the API inside the selected outlet and date range. Partial
            references are matched case-insensitively.
          </p>
          {rangeError ? (
            <p className="text-sm text-danger" role="alert">
              {rangeError}
            </p>
          ) : null}
        </CardContent>
      </Card>

      <Card>
        <CardHeader className="flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <CardTitle>Recorded sales</CardTitle>
            <CardDescription>
              {from && to && validRange
                ? `${from} to ${to} · ${timezone} · ${sales.length} loaded`
                : 'Choose a valid outlet-local date range.'}
            </CardDescription>
          </div>
          <Button variant="outline" size="sm" onClick={() => salesQuery.refetch()}>
            <RefreshCw aria-hidden="true" className="size-4" />
            Refresh
          </Button>
        </CardHeader>
        <CardContent>
          {settingsQuery.isError ? (
            <div className="flex flex-col items-start gap-3" role="alert">
              <p className="text-sm text-danger">
                {describeReportError(settingsQuery.error, 'Could not load outlet settings')}
              </p>
              <Button variant="outline" onClick={() => settingsQuery.refetch()}>
                Try again
              </Button>
            </div>
          ) : salesQuery.isLoading ? (
            <div className="flex flex-col gap-2" aria-busy="true">
              <div className="h-12 animate-pulse rounded-control bg-surface-muted" />
              <div className="h-12 animate-pulse rounded-control bg-surface-muted" />
              <div className="h-12 animate-pulse rounded-control bg-surface-muted" />
              <span className="sr-only">Loading sales</span>
            </div>
          ) : salesQuery.isError ? (
            <div className="flex flex-col items-start gap-3" role="alert">
              <p className="text-sm text-danger">
                {describeReportError(salesQuery.error, 'Could not load sales')}
              </p>
              <Button variant="outline" onClick={() => salesQuery.refetch()}>
                Try again
              </Button>
            </div>
          ) : sales.length === 0 ? (
            <div className="rounded-surface border border-dashed border-control bg-surface-tint p-8 text-center">
              <ReceiptText aria-hidden="true" className="mx-auto size-6 text-muted" />
              <p className="mt-3 text-sm text-muted">
                {deferredReference.trim()
                  ? 'No sales match this reference in the selected outlet-local date range. Clearing the reference restores the normal date-filtered list.'
                  : 'No sales were recorded in this outlet-local date range. The empty state is not an error; choose another range or refresh.'}
              </p>
            </div>
          ) : (
            <div className="overflow-x-auto rounded-surface border border-border">
              <table className="w-full table-auto text-left text-sm">
                <caption className="sr-only">Recorded sales for the selected local dates</caption>
                <thead className="bg-surface-tint text-xs uppercase tracking-[0.12em] text-muted">
                  <tr>
                    <th scope="col" className="px-4 py-3 font-medium">
                      Date and time
                    </th>
                    <th scope="col" className="px-4 py-3 font-medium">
                      Reference
                    </th>
                    <th scope="col" className="px-4 py-3 font-medium">
                      Items
                    </th>
                    <th scope="col" className="px-4 py-3 font-medium">
                      Payment
                    </th>
                    <th scope="col" className="px-4 py-3 text-right font-medium">
                      Service and tax
                    </th>
                    <th scope="col" className="px-4 py-3 text-right font-medium">
                      Total
                    </th>
                    <th scope="col" className="px-4 py-3 font-medium">
                      Receipt
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {sales.map((sale) => (
                    <tr key={sale.id} className="border-t border-border align-top">
                      <td className="px-4 py-3 text-text">
                        {formatDateTimeInZone(sale.completedAt, sale.timezone)}
                        <span className="block text-xs text-muted">{sale.timezone}</span>
                      </td>
                      <td className="px-4 py-3">
                        <span className="break-all font-mono text-xs text-text">
                          {sale.reference}
                        </span>
                        <span className="mt-1 block">
                          <Badge tone={saleIsReversed(sale) ? 'warning' : 'success'}>
                            {saleIsReversed(sale) ? 'Reversed' : 'Completed'}
                          </Badge>
                        </span>
                      </td>
                      <td className="min-w-48 px-4 py-3 text-text">
                        <ul className="flex flex-col gap-1">
                          {sale.lines.map((line) => (
                            <li key={line.id}>
                              {line.name}
                              {line.variantName ? (
                                <span className="text-muted"> · {line.variantName}</span>
                              ) : null}
                              <span className="tabular-nums text-muted">
                                {' '}
                                × {formatQuantity(line.quantity)}
                              </span>
                            </li>
                          ))}
                        </ul>
                      </td>
                      <td className="px-4 py-3 text-text">
                        {paymentLabel(sale.payment.kind)}
                        <span className="block text-xs text-muted">
                          {sale.payment.status === 'RECORDED' ? 'Recorded' : sale.payment.status}
                        </span>
                        {sale.payment.tenderedMinor !== undefined ? (
                          <span className="mt-1 block text-xs text-muted">
                            Received{' '}
                            {formatMoney(
                              sale.payment.tenderedMinor,
                              sale.currency,
                              sale.currencyExponent,
                            )}
                          </span>
                        ) : null}
                      </td>
                      <td className="px-4 py-3 text-right tabular-nums text-text">
                        <span className="block">
                          {formatMoney(
                            sale.totals.serviceMinor,
                            sale.currency,
                            sale.currencyExponent,
                          )}
                        </span>
                        <span className="block text-xs text-muted">
                          tax{' '}
                          {formatMoney(sale.totals.taxMinor, sale.currency, sale.currencyExponent)}
                        </span>
                      </td>
                      <td className="px-4 py-3 text-right font-semibold tabular-nums text-text">
                        {formatMoney(sale.totals.totalMinor, sale.currency, sale.currencyExponent)}
                      </td>
                      <td className="px-4 py-3">
                        <Button
                          variant="outline"
                          size="sm"
                          aria-expanded={selectedId === sale.id}
                          onClick={() =>
                            setSelectedId((current) => (current === sale.id ? null : sale.id))
                          }
                        >
                          {selectedId === sale.id ? 'Hide receipt' : 'View receipt'}
                        </Button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          {salesQuery.hasNextPage ? (
            <div className="mt-4 flex justify-center">
              <Button
                variant="outline"
                onClick={() => salesQuery.fetchNextPage()}
                disabled={salesQuery.isFetchingNextPage}
              >
                {salesQuery.isFetchingNextPage ? 'Loading more…' : 'Load more sales'}
              </Button>
            </div>
          ) : null}

          {salesQuery.isFetching && !salesQuery.isLoading ? (
            <p className="mt-3 text-xs text-muted" aria-live="polite">
              Refreshing sales…
            </p>
          ) : null}
        </CardContent>
      </Card>

      <Drawer
        open={Boolean(selectedId && outletId)}
        title={detailQuery.data ? `Receipt ${detailQuery.data.reference}` : 'Sale receipt'}
        description="Inspect line items, payment details, or record a reversal."
        onClose={() => setSelectedId(null)}
        size="xl"
      >
        {selectedId && outletId ? (
          <SaleDetail
            outletId={outletId}
            sale={detailQuery.data}
            loading={detailQuery.isLoading}
            canReverse={canReverse}
            error={
              detailQuery.isError
                ? describeReportError(detailQuery.error, 'Could not load this receipt')
                : null
            }
            onRetry={() => detailQuery.refetch()}
          />
        ) : null}
      </Drawer>

      <p className="flex items-start gap-2 text-xs text-muted">
        <CircleAlert aria-hidden="true" className="mt-0.5 size-4 shrink-0" />
        Reversed sales are marked as reversed and excluded from completed sales totals.
      </p>
    </div>
  );
}
