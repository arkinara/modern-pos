'use client';

import type { ApiSchemas } from '@modern-pos/api-client';
import Link from 'next/link';
import { useInfiniteQuery, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  Archive,
  ArchiveRestore,
  ArrowDownUp,
  ArrowUp,
  Boxes,
  CircleAlert,
  CircleCheck,
  ClipboardList,
  Copy,
  History,
  PackagePlus,
  Pencil,
  Plus,
  RefreshCw,
  Search,
  Trash2,
  X,
} from 'lucide-react';
import { Fragment, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { ConfirmDialog } from '@/components/confirm-dialog';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Drawer } from '@/components/ui/drawer';
import {
  api,
  archiveStockItem,
  deleteStockItem,
  listDuplicateStock,
  unarchiveStockItem,
  updateStockItem,
  type StockItemSummary,
} from '@/lib/api';
import {
  describeApiError,
  describeStockError,
  describeStockHistoryError,
  isStockConflict,
} from '@/lib/api-errors';
import { useAuth } from '@/lib/auth';
import { useRegisterUnsavedChanges } from '@/lib/active-outlet';
import { useActiveOutletId } from '@/lib/use-active-outlet';
import { cn } from '@/lib/utils';

type StockItem = StockItemSummary;
type Movement = ApiSchemas['Movement'];
type MenuVariant = ApiSchemas['Variant'];

type ChangeMode = 'OPENING' | 'RECEIPT' | 'ADJUSTMENT';
type ChangeTarget = { item: StockItem; mode: ChangeMode };
type Feedback = { tone: 'success' | 'error'; message: string; reload?: boolean };
type StockStatus = 'OK' | 'BELOW_REORDER' | 'OUT_OF_STOCK';
type StockView = 'ALL' | StockStatus | 'AVAILABILITY' | 'DUPLICATES' | 'ARCHIVED';
type AvailabilityFilter = 'ALL' | 'TRACKED' | 'UNTRACKED';

const STATUS_LABELS: Record<StockStatus, string> = {
  OK: 'OK',
  BELOW_REORDER: 'Below reorder',
  OUT_OF_STOCK: 'Out of stock',
};

function stockStatus(item: StockItem): StockStatus {
  const quantity = Number(item.quantity);
  const threshold = Number(item.reorderThreshold);

  if (quantity <= 0) {
    return 'OUT_OF_STOCK';
  }

  if (quantity <= threshold) {
    return 'BELOW_REORDER';
  }

  return 'OK';
}

function statusTone(status: StockStatus): 'success' | 'warning' | 'danger' {
  if (status === 'OUT_OF_STOCK') {
    return 'danger';
  }

  if (status === 'BELOW_REORDER') {
    return 'warning';
  }

  return 'success';
}

const QUANTITY_PATTERN = /^(0|[1-9][0-9]{0,12})(\.[0-9]{1,6})?$/;
const SIGNED_PATTERN = /^-?(0|[1-9][0-9]{0,12})(\.[0-9]{1,6})?$/;
const ZERO_PATTERN = /^-?0(\.0+)?$/;

const inputClass =
  'h-11 w-full rounded-control border border-control bg-surface px-3 text-sm text-text placeholder:text-muted';

const MODE_LABELS: Record<ChangeMode, string> = {
  OPENING: 'Record opening balance',
  RECEIPT: 'Record receipt',
  ADJUSTMENT: 'Record adjustment',
};

const MODE_HINTS: Record<ChangeMode, string> = {
  OPENING: 'One opening balance per stock item and outlet. Enter the counted base quantity.',
  RECEIPT: 'Positive base quantity received from a supplier or transfer.',
  ADJUSTMENT:
    'Signed base quantity. A negative delta is allowed only while the balance stays at or above zero.',
};

function decimalPlaces(value: string): number {
  const dot = value.indexOf('.');
  return dot === -1 ? 0 : value.length - dot - 1;
}

function isZero(value: string): boolean {
  return ZERO_PATTERN.test(value);
}

function movementTone(type: Movement['type']): 'accent' | 'success' | 'warning' | 'neutral' {
  if (type === 'OPENING') {
    return 'accent';
  }
  if (type === 'RECEIPT') {
    return 'success';
  }
  if (type === 'ADJUSTMENT') {
    return 'warning';
  }
  return 'neutral';
}

function isSaleMovement(type: Movement['type']): boolean {
  return type === 'SALE' || type === 'REVERSAL';
}

function shortId(value: string): string {
  return value.slice(0, 8);
}

function formatTimestamp(value: string): string {
  const parsed = new Date(value);
  return Number.isNaN(parsed.getTime()) ? value : parsed.toLocaleString();
}

function ChangeForm({
  target,
  busy,
  error,
  onCancel,
  onDirtyChange,
  onSubmit,
}: {
  target: ChangeTarget;
  busy: boolean;
  error: string | null;
  onCancel: () => void;
  onDirtyChange?: (dirty: boolean) => void;
  onSubmit: (values: { amount: string; reason: string }) => void;
}) {
  const [amount, setAmount] = useState('');
  const [reason, setReason] = useState('');
  const [localError, setLocalError] = useState<string | null>(null);
  const isAdjustment = target.mode === 'ADJUSTMENT';

  useEffect(() => {
    onDirtyChange?.(amount.trim().length > 0 || reason.trim().length > 0);
  }, [amount, reason, onDirtyChange]);

  function submit(): void {
    const trimmed = amount.trim();
    const trimmedReason = reason.trim();
    const pattern = isAdjustment ? SIGNED_PATTERN : QUANTITY_PATTERN;

    if (!pattern.test(trimmed)) {
      setLocalError('Enter a decimal quantity with up to six decimal places and no leading zeros.');
      return;
    }

    if (decimalPlaces(trimmed) > target.item.quantityScale) {
      setLocalError(
        `This item accepts at most ${target.item.quantityScale} decimal place(s). Increase the precision on the item or round the quantity.`,
      );
      return;
    }

    if (isAdjustment) {
      if (isZero(trimmed)) {
        setLocalError('Enter a non-zero delta.');
        return;
      }
    } else if (isZero(trimmed) || trimmed.startsWith('-')) {
      setLocalError('Enter a positive quantity.');
      return;
    }

    if (trimmedReason.length < 3) {
      setLocalError('A reason of at least three characters is required.');
      return;
    }

    setLocalError(null);
    onSubmit({ amount: trimmed, reason: trimmedReason });
  }

  return (
    <form
      className="flex flex-col gap-4"
      onSubmit={(event) => {
        event.preventDefault();
        submit();
      }}
    >
      <div className="flex flex-wrap items-center justify-between gap-2 text-sm text-muted">
        <p>
          Current balance{' '}
          <span className="pos-tabular font-semibold text-text">
            {target.item.quantity} {target.item.baseUnit}
          </span>
        </p>
        <Badge tone="neutral">Unit: {target.item.baseUnit}</Badge>
      </div>
      <p className="text-sm text-muted">{MODE_HINTS[target.mode]}</p>

      <div className="grid gap-4 md:grid-cols-2">
        <div className="flex flex-col gap-2">
          <label className="text-sm font-medium text-text" htmlFor="stock-change-amount">
            {isAdjustment
              ? `Signed delta (${target.item.baseUnit})`
              : `Quantity (${target.item.baseUnit})`}
          </label>
          <input
            id="stock-change-amount"
            className={inputClass}
            inputMode="decimal"
            placeholder={isAdjustment ? '-2.5' : '25'}
            value={amount}
            maxLength={20}
            onChange={(event) => setAmount(event.target.value)}
            aria-invalid={Boolean(localError)}
          />
        </div>
        <div className="flex flex-col gap-2">
          <label className="text-sm font-medium text-text" htmlFor="stock-change-reason">
            Reason
          </label>
          <input
            id="stock-change-reason"
            className={inputClass}
            placeholder="Stock count correction"
            value={reason}
            maxLength={500}
            onChange={(event) => setReason(event.target.value)}
            aria-invalid={Boolean(localError)}
          />
        </div>
      </div>

      {(localError ?? error) ? (
        <p role="alert" className="mt-1 text-sm text-danger">
          {localError ?? error}
        </p>
      ) : null}

      <div className="mt-2 flex flex-wrap gap-3">
        <Button type="submit" disabled={busy}>
          {busy ? 'Saving…' : MODE_LABELS[target.mode]}
        </Button>
        <Button type="button" variant="outline" onClick={onCancel} disabled={busy}>
          Cancel
        </Button>
      </div>
    </form>
  );
}

export function StockScreen() {
  const { user } = useAuth();
  const outletId = useActiveOutletId();
  const queryClient = useQueryClient();
  const canEdit = user?.role === 'OWNER';
  const canViewHistory = user?.role === 'OWNER';

  const [search, setSearch] = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');
  const [activeView, setActiveView] = useState<StockView>('ALL');
  const [availabilityFilter, setAvailabilityFilter] = useState<AvailabilityFilter>('ALL');

  useEffect(() => {
    const trimmed = search.trim();
    if (trimmed.length === 0) {
      setDebouncedSearch('');
      return;
    }
    if (trimmed.length < 2) {
      return;
    }
    const timer = window.setTimeout(() => {
      setDebouncedSearch(trimmed);
    }, 300);
    return () => window.clearTimeout(timer);
  }, [search]);

  // Create / Edit Drawer state
  const [formOpen, setFormOpen] = useState(false);
  const [editing, setEditing] = useState<StockItem | null>(null);
  const [name, setName] = useState('');
  const [baseUnit, setBaseUnit] = useState<'g' | 'ml' | 'each'>('g');
  const [quantityScale, setQuantityScale] = useState(0);
  const [reorderThreshold, setReorderThreshold] = useState('');
  const [formBusy, setFormBusy] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [discardFormOpen, setDiscardFormOpen] = useState(false);

  const [feedback, setFeedback] = useState<Feedback | null>(null);

  // Movement Drawer state
  const [changeTarget, setChangeTarget] = useState<ChangeTarget | null>(null);
  const [changeDirty, setChangeDirty] = useState(false);
  const [discardChangeOpen, setDiscardChangeOpen] = useState(false);
  const [changeBusy, setChangeBusy] = useState(false);
  const [changeError, setChangeError] = useState<string | null>(null);

  // History Drawer state
  const [historyItem, setHistoryItem] = useState<StockItem | null>(null);

  // Selection & Archive / Delete state
  const [selectedIds, setSelectedIds] = useState<Set<string>>(() => new Set());
  const [lastSelectedId, setLastSelectedId] = useState<string | null>(null);
  const [archiveTarget, setArchiveTarget] = useState<StockItem | null>(null);
  const [archiving, setArchiving] = useState(false);
  const [unarchivingId, setUnarchivingId] = useState<string | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<StockItem | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [bulkBusy, setBulkBusy] = useState(false);
  const [bulkArchiveConfirmOpen, setBulkArchiveConfirmOpen] = useState(false);
  const [bulkDeleteConfirmOpen, setBulkDeleteConfirmOpen] = useState(false);

  const pendingKeyRef = useRef<{ signature: string; key: string } | null>(null);

  const formDirty = editing
    ? name.trim() !== editing.name || reorderThreshold.trim() !== editing.reorderThreshold
    : name.trim().length > 0 || reorderThreshold.trim().length > 0;

  useRegisterUnsavedChanges((formOpen && formDirty) || (Boolean(changeTarget) && changeDirty));

  const stockQuery = useInfiniteQuery({
    queryKey: ['stock', outletId, debouncedSearch],
    queryFn: ({ pageParam }) =>
      api.listStock(outletId as string, {
        limit: 100,
        cursor: pageParam,
        search: debouncedSearch || undefined,
      }),
    enabled: outletId !== null,
    initialPageParam: undefined as string | undefined,
    getNextPageParam: (lastPage) => lastPage.nextCursor ?? undefined,
    placeholderData: (previousData) => previousData,
    retry: 1,
  });

  const duplicatesQuery = useQuery({
    queryKey: ['stock-duplicates', outletId],
    queryFn: () => listDuplicateStock(outletId as string),
    enabled: outletId !== null,
    retry: 1,
  });

  const movementsQuery = useInfiniteQuery({
    queryKey: ['stock-movements', outletId, historyItem?.id],
    queryFn: ({ pageParam }) =>
      api.listStockMovements(outletId as string, historyItem?.id as string, {
        limit: 50,
        cursor: pageParam,
      }),
    enabled: outletId !== null && historyItem !== null,
    initialPageParam: undefined as string | undefined,
    getNextPageParam: (lastPage) => lastPage.nextCursor ?? undefined,
    retry: 1,
  });

  const menuQuery = useQuery({
    queryKey: ['menu-availability', outletId],
    queryFn: () => api.listMenu(outletId as string, { limit: 100 }),
    enabled: outletId !== null,
    retry: 1,
  });

  const isArchivedView = activeView === 'ARCHIVED';
  const isDuplicatesView = activeView === 'DUPLICATES';
  const isAvailabilityView = activeView === 'AVAILABILITY';

  useEffect(() => {
    if (
      selectedIds.size === 0 ||
      formOpen ||
      Boolean(changeTarget) ||
      Boolean(historyItem) ||
      Boolean(archiveTarget) ||
      Boolean(deleteTarget) ||
      bulkArchiveConfirmOpen ||
      bulkDeleteConfirmOpen
    ) {
      return;
    }
    function handleKeyDown(event: KeyboardEvent): void {
      if (event.key === 'Escape') {
        setSelectedIds(new Set());
        setLastSelectedId(null);
      }
    }
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [
    selectedIds.size,
    formOpen,
    changeTarget,
    historyItem,
    archiveTarget,
    deleteTarget,
    bulkArchiveConfirmOpen,
    bulkDeleteConfirmOpen,
  ]);

  if (!outletId) {
    return (
      <div className="w-full">
        <Card>
          <CardHeader>
            <CardTitle>No outlet assigned</CardTitle>
            <CardDescription>
              This account has no outlet scope, so stock cannot be loaded.
            </CardDescription>
          </CardHeader>
        </Card>
      </div>
    );
  }

  const allItems = (stockQuery.data?.pages.flatMap((page) => page.items) ?? []) as StockItem[];
  const activeItems = allItems.filter((item) => !item.archived);
  const archivedItems = allItems.filter((item) => Boolean(item.archived));
  const movements = movementsQuery.data?.pages.flatMap((page) => page.items) ?? [];

  const statusCounts: Record<StockStatus, number> = {
    OK: 0,
    BELOW_REORDER: 0,
    OUT_OF_STOCK: 0,
  };
  for (const item of activeItems) {
    statusCounts[stockStatus(item)] += 1;
  }

  const instantQuery = search.trim().toLowerCase();

  // Duplicate groups
  const allDuplicateGroups = duplicatesQuery.data?.groups ?? [];
  const totalDuplicateGroups = duplicatesQuery.data?.totalGroups ?? 0;
  const totalDuplicateItems = duplicatesQuery.data?.totalItems ?? 0;

  const filteredDuplicateGroups = allDuplicateGroups.filter((group) => {
    if (!instantQuery) {
      return true;
    }
    return group.items.some(
      (item) =>
        item.name.toLowerCase().includes(instantQuery) ||
        item.baseUnit.toLowerCase().includes(instantQuery),
    );
  });

  const duplicateItems: StockItem[] = [];
  const duplicateGroupStartById = new Map<string, { displayName: string; count: number }>();
  for (const group of filteredDuplicateGroups) {
    group.items.forEach((item, index) => {
      duplicateItems.push(item);
      if (index === 0) {
        duplicateGroupStartById.set(item.id, {
          displayName: group.displayName,
          count: group.count,
        });
      }
    });
  }

  // Stock table items for current view
  const filteredItems: StockItem[] = isDuplicatesView
    ? duplicateItems
    : (isArchivedView ? archivedItems : activeItems).filter((item) => {
        if (instantQuery) {
          const inName = item.name.toLowerCase().includes(instantQuery);
          const inUnit = item.baseUnit.toLowerCase().includes(instantQuery);
          if (!inName && !inUnit) {
            return false;
          }
        }
        if (
          activeView === 'OK' ||
          activeView === 'BELOW_REORDER' ||
          activeView === 'OUT_OF_STOCK'
        ) {
          return stockStatus(item) === activeView;
        }
        return true;
      });

  // Menu availability rows
  const menuVariants: { menuName: string; variant: MenuVariant }[] = (
    menuQuery.data?.items ?? []
  )
    .filter((menu) => !menu.archived)
    .flatMap((menu) => menu.variants.map((variant) => ({ menuName: menu.name, variant })));

  const visibleMenuVariants = menuVariants.filter(({ menuName, variant }) => {
    if (availabilityFilter !== 'ALL' && variant.stockPolicy !== availabilityFilter) {
      return false;
    }
    if (instantQuery) {
      return (
        menuName.toLowerCase().includes(instantQuery) ||
        variant.name.toLowerCase().includes(instantQuery)
      );
    }
    return true;
  });

  const activeViewLabel: string =
    activeView === 'ALL'
      ? 'All stock'
      : activeView === 'OK'
        ? 'OK'
        : activeView === 'BELOW_REORDER'
          ? 'Below reorder'
          : activeView === 'OUT_OF_STOCK'
            ? 'Out of stock'
            : activeView === 'AVAILABILITY'
              ? 'Menu availability'
              : activeView === 'DUPLICATES'
                ? 'Duplicate stock'
                : 'Archived';

  function selectView(nextView: StockView): void {
    setActiveView(nextView);
    setSelectedIds(new Set());
    setLastSelectedId(null);
  }

  function reloadStock(): void {
    setFeedback(null);
    void queryClient.invalidateQueries({ queryKey: ['stock', outletId] });
    void queryClient.invalidateQueries({ queryKey: ['stock-duplicates', outletId] });
    void queryClient.invalidateQueries({ queryKey: ['stock-movements', outletId] });
    void queryClient.invalidateQueries({ queryKey: ['menu-availability', outletId] });
  }

  function invalidateStockQueries(): Promise<void[]> {
    return Promise.all([
      queryClient.invalidateQueries({ queryKey: ['stock', outletId] }),
      queryClient.invalidateQueries({ queryKey: ['stock-duplicates', outletId] }),
      queryClient.invalidateQueries({ queryKey: ['menu-availability', outletId] }),
    ]);
  }

  function idempotencyKey(signature: string): string {
    const current = pendingKeyRef.current;
    if (current && current.signature === signature) {
      return current.key;
    }

    const key = globalThis.crypto.randomUUID();
    pendingKeyRef.current = { signature, key };
    return key;
  }

  function clearPendingKey(): void {
    pendingKeyRef.current = null;
  }

  function openCreateDrawer(): void {
    setEditing(null);
    setName('');
    setBaseUnit('g');
    setQuantityScale(0);
    setReorderThreshold('');
    setFormError(null);
    setFeedback(null);
    setFormOpen(true);
  }

  function openEditDrawer(item: StockItem): void {
    setEditing(item);
    setName(item.name);
    setBaseUnit(item.baseUnit);
    setQuantityScale(item.quantityScale);
    setReorderThreshold(item.reorderThreshold);
    setFormError(null);
    setFeedback(null);
    setFormOpen(true);
  }

  function forceCloseForm(): void {
    setFormOpen(false);
    setDiscardFormOpen(false);
    setEditing(null);
    setName('');
    setReorderThreshold('');
    setQuantityScale(0);
    setFormError(null);
  }

  function closeForm(): void {
    if (formBusy) {
      return;
    }
    if (formDirty) {
      setDiscardFormOpen(true);
      return;
    }
    forceCloseForm();
  }

  async function submitStockForm(): Promise<void> {
    if (!outletId) {
      return;
    }

    const trimmedName = name.trim();
    if (trimmedName.length === 0) {
      setFormError('A stock item name is required.');
      return;
    }

    const threshold = reorderThreshold.trim();
    if (!QUANTITY_PATTERN.test(threshold)) {
      setFormError('Reorder threshold must be a nonnegative decimal with up to six places.');
      return;
    }

    const targetScale = editing ? editing.quantityScale : quantityScale;
    if (decimalPlaces(threshold) > targetScale) {
      setFormError(
        `Reorder threshold has more decimals than the ${editing ? 'item' : 'selected'} precision (${targetScale}) allows.`,
      );
      return;
    }

    setFormBusy(true);
    setFormError(null);
    try {
      if (editing) {
        await updateStockItem(outletId, editing.id, {
          name: trimmedName,
          reorderThreshold: threshold,
        });
        await invalidateStockQueries();
        setFeedback({ tone: 'success', message: `Saved "${trimmedName}".` });
      } else {
        await api.createStock(outletId, {
          name: trimmedName,
          baseUnit,
          quantityScale,
          reorderThreshold: threshold,
        });
        await invalidateStockQueries();
        setFeedback({ tone: 'success', message: `Stock item "${trimmedName}" created.` });
      }
      forceCloseForm();
    } catch (error) {
      setFormError(
        describeStockError(
          error,
          editing
            ? 'Could not update the stock item. Nothing was changed.'
            : 'Could not create the stock item. Nothing was changed.',
        ),
      );
    } finally {
      setFormBusy(false);
    }
  }

  async function submitChange(values: { amount: string; reason: string }): Promise<void> {
    if (!outletId || !changeTarget) {
      return;
    }

    const item = changeTarget.item;
    const body =
      changeTarget.mode === 'ADJUSTMENT'
        ? {
            stockItemId: item.id,
            delta: values.amount,
            reason: values.reason,
            expectedBalanceVersion: item.version,
          }
        : {
            stockItemId: item.id,
            quantity: values.amount,
            reason: values.reason,
          };

    const signature = JSON.stringify({ mode: changeTarget.mode, outletId, body });
    const key = idempotencyKey(signature);

    setChangeBusy(true);
    setChangeError(null);
    try {
      if (changeTarget.mode === 'OPENING') {
        await api.recordOpeningBalance(outletId, key, body as ApiSchemas['StockChange']);
      } else if (changeTarget.mode === 'RECEIPT') {
        await api.recordStockReceipt(outletId, key, body as ApiSchemas['StockChange']);
      } else {
        await api.recordStockAdjustment(outletId, key, body as ApiSchemas['Adjustment']);
      }

      clearPendingKey();
      await invalidateStockQueries();
      await queryClient.invalidateQueries({ queryKey: ['stock-movements', outletId, item.id] });
      setFeedback({
        tone: 'success',
        message: `${MODE_LABELS[changeTarget.mode]} saved for ${item.name}.`,
      });
      setChangeDirty(false);
      setChangeTarget(null);
    } catch (error) {
      setChangeError(
        describeStockError(error, 'Could not save the stock movement. Nothing was changed.'),
      );
      if (isStockConflict(error)) {
        setFeedback({
          tone: 'error',
          message:
            'The server kept the ledger authoritative. Reload the latest balances, then retry with the fresh version.',
          reload: true,
        });
      }
    } finally {
      setChangeBusy(false);
    }
  }

  async function confirmArchiveSingle(): Promise<void> {
    if (!outletId || !archiveTarget) {
      return;
    }
    setArchiving(true);
    setFeedback(null);
    try {
      const targetName = archiveTarget.name;
      await archiveStockItem(outletId, archiveTarget.id);
      await invalidateStockQueries();
      setSelectedIds((curr) => {
        const next = new Set(curr);
        next.delete(archiveTarget.id);
        return next;
      });
      setArchiveTarget(null);
      setFeedback({
        tone: 'success',
        message: `"${targetName}" archived. Its balance and ledger history stay readable.`,
      });
    } catch (error) {
      setArchiveTarget(null);
      setFeedback({
        tone: 'error',
        message: error instanceof Error ? error.message : 'Could not archive the stock item.',
      });
    } finally {
      setArchiving(false);
    }
  }

  async function handleUnarchiveSingle(item: StockItem): Promise<void> {
    if (!outletId || !canEdit) {
      return;
    }
    setUnarchivingId(item.id);
    setFeedback(null);
    try {
      await unarchiveStockItem(outletId, item.id);
      await invalidateStockQueries();
      setFeedback({
        tone: 'success',
        message: `Restored "${item.name}" to active stock.`,
      });
    } catch (error) {
      setFeedback({
        tone: 'error',
        message: error instanceof Error ? error.message : 'Could not unarchive the stock item.',
      });
    } finally {
      setUnarchivingId(null);
    }
  }

  async function confirmDeleteSingle(): Promise<void> {
    if (!outletId || !deleteTarget) {
      return;
    }
    setDeleting(true);
    setFeedback(null);
    try {
      const targetName = deleteTarget.name;
      await deleteStockItem(outletId, deleteTarget.id);
      await invalidateStockQueries();
      setSelectedIds((curr) => {
        const next = new Set(curr);
        next.delete(deleteTarget.id);
        return next;
      });
      setDeleteTarget(null);
      setFeedback({
        tone: 'success',
        message: `Permanently deleted "${targetName}".`,
      });
    } catch (error) {
      setDeleteTarget(null);
      setFeedback({
        tone: 'error',
        message:
          error instanceof Error ? error.message : 'Could not permanently delete the stock item.',
      });
    } finally {
      setDeleting(false);
    }
  }

  async function runBulkArchive(): Promise<void> {
    if (!outletId || !canEdit || selectedIds.size === 0) {
      return;
    }
    const sourceItems = isDuplicatesView ? duplicateItems : activeItems;
    const targets = sourceItems.filter((item) => selectedIds.has(item.id) && !item.archived);
    if (targets.length === 0) {
      setBulkArchiveConfirmOpen(false);
      return;
    }
    setBulkBusy(true);
    setFeedback(null);
    let doneCount = 0;
    try {
      for (const item of targets) {
        await archiveStockItem(outletId, item.id);
        doneCount += 1;
      }
      await invalidateStockQueries();
      setSelectedIds(new Set());
      setLastSelectedId(null);
      setBulkArchiveConfirmOpen(false);
      setFeedback({
        tone: 'success',
        message: `Archived ${doneCount} stock ${doneCount === 1 ? 'item' : 'items'}. You can restore or delete them from Archived.`,
      });
    } catch (error) {
      await invalidateStockQueries();
      setBulkArchiveConfirmOpen(false);
      setFeedback({
        tone: 'error',
        message:
          error instanceof Error
            ? error.message
            : 'Bulk archive stopped early. Reload to verify changes.',
      });
    } finally {
      setBulkBusy(false);
    }
  }

  async function runBulkUnarchive(): Promise<void> {
    if (!outletId || !canEdit || selectedIds.size === 0) {
      return;
    }
    const targets = archivedItems.filter((item) => selectedIds.has(item.id));
    if (targets.length === 0) {
      return;
    }
    setBulkBusy(true);
    setFeedback(null);
    try {
      for (const item of targets) {
        await unarchiveStockItem(outletId, item.id);
      }
      await invalidateStockQueries();
      setSelectedIds(new Set());
      setLastSelectedId(null);
      setFeedback({
        tone: 'success',
        message: `Restored ${targets.length} stock ${targets.length === 1 ? 'item' : 'items'} to active stock.`,
      });
    } catch (error) {
      setFeedback({
        tone: 'error',
        message:
          error instanceof Error ? error.message : 'Could not unarchive selected stock items.',
      });
    } finally {
      setBulkBusy(false);
    }
  }

  async function runBulkDelete(): Promise<void> {
    if (!outletId || !canEdit || selectedIds.size === 0) {
      return;
    }
    const targets = archivedItems.filter((item) => selectedIds.has(item.id));
    if (targets.length === 0) {
      setBulkDeleteConfirmOpen(false);
      return;
    }
    setBulkBusy(true);
    setFeedback(null);
    let deletedCount = 0;
    const errors: string[] = [];
    try {
      for (const item of targets) {
        try {
          await deleteStockItem(outletId, item.id);
          deletedCount += 1;
        } catch (error) {
          errors.push(
            error instanceof Error ? error.message : `Could not delete "${item.name}".`,
          );
        }
      }
      await invalidateStockQueries();
      setSelectedIds(new Set());
      setLastSelectedId(null);
      setBulkDeleteConfirmOpen(false);
      if (errors.length > 0) {
        setFeedback({
          tone: 'error',
          message:
            deletedCount > 0
              ? `Deleted ${deletedCount} item(s), but ${errors.length} could not be deleted: ${errors[0]}`
              : errors[0]!,
        });
      } else {
        setFeedback({
          tone: 'success',
          message: `Permanently deleted ${deletedCount} stock ${deletedCount === 1 ? 'item' : 'items'}.`,
        });
      }
    } finally {
      setBulkBusy(false);
    }
  }

  function toggleSelectItem(itemId: string, checked: boolean, shiftKey = false): void {
    setSelectedIds((current) => {
      const next = new Set(current);
      if (shiftKey && lastSelectedId) {
        const startIdx = filteredItems.findIndex((i) => i.id === lastSelectedId);
        const endIdx = filteredItems.findIndex((i) => i.id === itemId);
        if (startIdx !== -1 && endIdx !== -1) {
          const [fromIdx, toIdx] = startIdx < endIdx ? [startIdx, endIdx] : [endIdx, startIdx];
          for (let i = fromIdx; i <= toIdx; i++) {
            const targetId = filteredItems[i]!.id;
            if (checked) {
              next.add(targetId);
            } else {
              next.delete(targetId);
            }
          }
          return next;
        }
      }
      if (checked) {
        next.add(itemId);
      } else {
        next.delete(itemId);
      }
      return next;
    });
    setLastSelectedId(itemId);
  }

  const allVisibleSelected =
    filteredItems.length > 0 && filteredItems.every((item) => selectedIds.has(item.id));

  function toggleSelectAllVisible(checked: boolean): void {
    if (!checked) {
      setSelectedIds(new Set());
      return;
    }
    setSelectedIds(new Set(filteredItems.map((item) => item.id)));
  }

  if (stockQuery.isPending) {
    return (
      <div className="flex w-full flex-col gap-6" aria-busy="true" role="status">
        <div className="h-9 w-40 animate-pulse rounded-control bg-surface-muted" />
        <div className="grid gap-4 rounded-surface border border-border bg-surface p-4 md:grid-cols-[240px_1fr]">
          <div className="space-y-2">
            <div className="h-8 animate-pulse rounded-control bg-surface-muted" />
            <div className="h-8 animate-pulse rounded-control bg-surface-muted" />
            <div className="h-8 animate-pulse rounded-control bg-surface-muted" />
          </div>
          <div className="space-y-3">
            <div className="h-11 animate-pulse rounded-control bg-surface-muted" />
            <div className="h-11 animate-pulse rounded-control bg-surface-muted" />
            <div className="h-11 animate-pulse rounded-control bg-surface-muted" />
          </div>
        </div>
      </div>
    );
  }

  if (stockQuery.isError || (isDuplicatesView && duplicatesQuery.isError)) {
    const error = stockQuery.error ?? duplicatesQuery.error;
    return (
      <div className="flex w-full flex-col gap-6">
        <header>
          <h1 className="text-3xl font-semibold tracking-tight text-text">Stock</h1>
        </header>
        <Card role="alert">
          <CardHeader>
            <CardTitle>Could not load stock</CardTitle>
            <CardDescription className="text-danger">
              {describeApiError(
                error,
                'The stock request failed. Check the API connection and try again.',
              )}
            </CardDescription>
          </CardHeader>
          <CardContent>
            <Button type="button" variant="outline" onClick={reloadStock}>
              <RefreshCw aria-hidden="true" className="size-4" />
              Try again
            </Button>
          </CardContent>
        </Card>
      </div>
    );
  }

  return (
    <div className="flex w-full flex-col gap-5">
      <header className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-3xl font-semibold tracking-tight text-text">Stock</h1>
          <p className="mt-1 max-w-3xl text-sm text-muted">
            Track raw inventory balances, record openings, receipts, or adjustments, and monitor
            menu availability.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {stockQuery.isFetching ? (
            <p className="flex items-center gap-2 text-sm text-muted" role="status">
              <RefreshCw aria-hidden="true" className="size-4 animate-spin" />
              Refreshing
            </p>
          ) : null}
          <Button type="button" variant="outline" onClick={reloadStock}>
            <RefreshCw aria-hidden="true" className="size-4" />
            Reload
          </Button>
          <Button asChild variant="outline">
            <Link href="/purchasing">
              <ClipboardList aria-hidden="true" className="size-4" />
              Purchasing
            </Link>
          </Button>
          {canEdit ? (
            <Button type="button" onClick={openCreateDrawer}>
              <Plus aria-hidden="true" className="size-4" />
              New stock item
            </Button>
          ) : null}
        </div>
      </header>

      {feedback ? (
        <div
          role={feedback.tone === 'error' ? 'alert' : 'status'}
          className={
            feedback.tone === 'success'
              ? 'flex flex-wrap items-center gap-3 rounded-control bg-success-soft px-4 py-3 text-sm text-success'
              : 'flex flex-wrap items-center gap-3 rounded-control bg-danger-soft px-4 py-3 text-sm text-danger'
          }
        >
          {feedback.tone === 'success' ? (
            <CircleCheck aria-hidden="true" className="size-5 shrink-0" />
          ) : (
            <CircleAlert aria-hidden="true" className="size-5 shrink-0" />
          )}
          <span className="min-w-0 flex-1">{feedback.message}</span>
          {feedback.reload ? (
            <Button type="button" variant="outline" size="sm" onClick={reloadStock}>
              <RefreshCw aria-hidden="true" className="size-4" />
              Reload stock
            </Button>
          ) : null}
        </div>
      ) : null}

      {!canEdit ? (
        <div className="rounded-control bg-warning-soft px-4 py-3 text-sm text-warning">
          This is a read-only stock view. Only an owner can create items, edit thresholds, or record
          movements.
        </div>
      ) : null}

      {/* Main Two-Pane Stock Workspace */}
      <div className="overflow-hidden rounded-surface border border-border bg-surface shadow-[var(--pos-shadow-xs)]">
        {/* Search & Filter Toolbar */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border px-4 py-3">
          <div className="flex min-w-0 flex-1 flex-wrap items-center gap-3">
            <div className="relative min-w-[220px] max-w-md flex-1">
              <Search
                aria-hidden="true"
                className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted"
              />
              <input
                id="stock-search"
                aria-label="Search stock items by name or unit"
                className="h-11 w-full rounded-control border border-control bg-surface pl-9 pr-9 text-sm text-text placeholder:text-muted"
                placeholder={
                  isAvailabilityView
                    ? 'Search menu or variant name…'
                    : 'Search stock item name or unit…'
                }
                maxLength={100}
                value={search}
                onChange={(event) => setSearch(event.target.value)}
                onKeyDown={(event) => {
                  if (event.key === 'Enter') {
                    event.preventDefault();
                    setDebouncedSearch(search.trim());
                  } else if (event.key === 'Escape' && search) {
                    event.preventDefault();
                    setSearch('');
                    setDebouncedSearch('');
                  }
                }}
              />
              {search ? (
                <button
                  type="button"
                  aria-label="Clear search"
                  onClick={() => {
                    setSearch('');
                    setDebouncedSearch('');
                  }}
                  className="absolute right-1.5 top-1/2 flex size-8 -translate-y-1/2 cursor-pointer items-center justify-center rounded-control text-muted hover:bg-surface-muted hover:text-text"
                >
                  <X aria-hidden="true" className="size-4" />
                </button>
              ) : null}
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <Button
                type="button"
                variant={isDuplicatesView ? 'primary' : 'outline'}
                size="sm"
                aria-pressed={isDuplicatesView}
                onClick={() => selectView(isDuplicatesView ? 'ALL' : 'DUPLICATES')}
              >
                <Copy aria-hidden="true" className="size-3.5" />
                <span>Find duplicates</span>
                {totalDuplicateGroups > 0 ? (
                  <span
                    className={cn(
                      'pos-tabular rounded-full px-1.5 py-0.25 text-[0.7rem] font-semibold',
                      isDuplicatesView
                        ? 'bg-surface/20 text-current'
                        : 'bg-warning-soft text-warning',
                    )}
                  >
                    {totalDuplicateGroups}
                  </span>
                ) : null}
              </Button>
              <p className="pos-tabular text-xs font-medium text-muted" data-testid="stock-count">
                {isDuplicatesView ? (
                  <>
                    {filteredDuplicateGroups.length} duplicate{' '}
                    {filteredDuplicateGroups.length === 1 ? 'group' : 'groups'} (
                    {filteredItems.length} {filteredItems.length === 1 ? 'item' : 'items'})
                  </>
                ) : isAvailabilityView ? (
                  <>
                    {visibleMenuVariants.length}{' '}
                    {visibleMenuVariants.length === 1 ? 'variant' : 'variants'} in{' '}
                    <span className="text-text">{activeViewLabel}</span>
                  </>
                ) : (
                  <>
                    {filteredItems.length} {filteredItems.length === 1 ? 'item' : 'items'} in{' '}
                    <span className="text-text">{activeViewLabel}</span>
                  </>
                )}
              </p>
              {activeView !== 'ALL' ? (
                <button
                  type="button"
                  onClick={() => selectView('ALL')}
                  className="inline-flex cursor-pointer items-center gap-1 rounded-full bg-accent-soft px-2.5 py-1 text-xs font-medium text-accent transition-opacity hover:opacity-85"
                >
                  <span>{activeViewLabel}</span>
                  <X aria-hidden="true" className="size-3.5" />
                  <span className="sr-only">Clear stock filter</span>
                </button>
              ) : null}
            </div>
          </div>

          {/* Mobile-only view selector */}
          <div className="flex w-full flex-wrap gap-2 md:hidden">
            <select
              aria-label="Stock view filter"
              className="h-11 min-w-[160px] flex-1 rounded-control border border-control bg-surface px-3 text-sm text-text"
              value={activeView}
              onChange={(event) => selectView(event.target.value as StockView)}
            >
              <option value="ALL">All stock ({activeItems.length})</option>
              <option value="OK">OK ({statusCounts.OK})</option>
              <option value="BELOW_REORDER">Below reorder ({statusCounts.BELOW_REORDER})</option>
              <option value="OUT_OF_STOCK">Out of stock ({statusCounts.OUT_OF_STOCK})</option>
              <option value="AVAILABILITY">Menu availability ({menuVariants.length})</option>
              <option value="DUPLICATES">Duplicates ({totalDuplicateItems})</option>
              <option value="ARCHIVED">Archived ({archivedItems.length})</option>
            </select>
          </div>
        </div>

        <div className="grid items-start md:grid-cols-[240px_1fr]">
          {/* Left Sticky Filter Rail (Desktop/Tablet) */}
          <aside
            aria-label="Stock views"
            className="hidden border-r border-border bg-surface-tint p-3 md:sticky md:top-4 md:flex md:max-h-[calc(100dvh-11rem)] md:flex-col md:gap-2 md:overflow-y-auto"
          >
            <div className="flex items-center justify-between px-2 py-1">
              <span className="text-[0.7rem] font-semibold uppercase tracking-[0.12em] text-muted">
                Stock status
              </span>
              {activeView !== 'ALL' ? (
                <button
                  type="button"
                  onClick={() => selectView('ALL')}
                  className="cursor-pointer text-xs font-medium text-muted hover:text-text hover:underline"
                >
                  Clear
                </button>
              ) : null}
            </div>

            <nav aria-label="Stock filter navigation" className="flex flex-col gap-0.5">
              <button
                type="button"
                onClick={() => selectView('ALL')}
                aria-current={activeView === 'ALL' ? 'true' : undefined}
                className={cn(
                  'flex min-h-10 w-full cursor-pointer items-center justify-between rounded-control px-2.5 text-left text-sm transition-colors',
                  activeView === 'ALL'
                    ? 'bg-accent-soft font-semibold text-accent'
                    : 'text-text hover:bg-surface-muted',
                )}
              >
                <span>All stock</span>
                <span className="pos-tabular text-xs text-muted">{activeItems.length}</span>
              </button>

              {(
                [
                  { id: 'OK', label: 'OK', dot: 'bg-success', count: statusCounts.OK },
                  {
                    id: 'BELOW_REORDER',
                    label: 'Below reorder',
                    dot: 'bg-warning',
                    count: statusCounts.BELOW_REORDER,
                  },
                  {
                    id: 'OUT_OF_STOCK',
                    label: 'Out of stock',
                    dot: 'bg-danger',
                    count: statusCounts.OUT_OF_STOCK,
                  },
                ] as const
              ).map((entry) => {
                const active = activeView === entry.id;
                return (
                  <button
                    key={entry.id}
                    type="button"
                    onClick={() => selectView(active ? 'ALL' : entry.id)}
                    aria-current={active ? 'true' : undefined}
                    className={cn(
                      'flex min-h-9 w-full cursor-pointer items-center justify-between gap-2 rounded-control px-2.5 text-left text-sm transition-colors',
                      active
                        ? 'bg-accent-soft font-semibold text-accent'
                        : 'text-text hover:bg-surface-muted',
                    )}
                  >
                    <span className="flex items-center gap-2 truncate">
                      <span
                        aria-hidden="true"
                        className={cn('size-2 shrink-0 rounded-full', entry.dot)}
                      />
                      <span className="truncate">{entry.label}</span>
                    </span>
                    <span className="pos-tabular shrink-0 text-xs text-muted">{entry.count}</span>
                  </button>
                );
              })}

              <div className="mt-2 flex flex-col gap-0.5 border-t border-border pt-2">
                <button
                  type="button"
                  onClick={() => selectView(isAvailabilityView ? 'ALL' : 'AVAILABILITY')}
                  aria-current={isAvailabilityView ? 'true' : undefined}
                  className={cn(
                    'flex min-h-10 w-full cursor-pointer items-center justify-between gap-2 rounded-control px-2.5 text-left text-sm transition-colors',
                    isAvailabilityView
                      ? 'bg-accent-soft font-semibold text-accent'
                      : 'text-muted hover:bg-surface-muted hover:text-text',
                  )}
                >
                  <span className="flex items-center gap-2">
                    <Boxes aria-hidden="true" className="size-3.5 shrink-0" />
                    <span>Menu availability</span>
                  </span>
                  <span className="pos-tabular shrink-0 text-xs">{menuVariants.length}</span>
                </button>
              </div>

              <div className="mt-2 flex flex-col gap-0.5 border-t border-border pt-2">
                <button
                  type="button"
                  onClick={() => selectView(isDuplicatesView ? 'ALL' : 'DUPLICATES')}
                  aria-current={isDuplicatesView ? 'true' : undefined}
                  className={cn(
                    'flex min-h-10 w-full cursor-pointer items-center justify-between gap-2 rounded-control px-2.5 text-left text-sm transition-colors',
                    isDuplicatesView
                      ? 'bg-warning-soft font-semibold text-warning'
                      : 'text-muted hover:bg-surface-muted hover:text-text',
                  )}
                >
                  <span className="flex items-center gap-2">
                    <Copy aria-hidden="true" className="size-3.5 shrink-0" />
                    <span>Duplicates</span>
                  </span>
                  <span className="pos-tabular shrink-0 text-xs">{totalDuplicateItems}</span>
                </button>
                <button
                  type="button"
                  onClick={() => selectView(isArchivedView ? 'ALL' : 'ARCHIVED')}
                  aria-current={isArchivedView ? 'true' : undefined}
                  className={cn(
                    'flex min-h-10 w-full cursor-pointer items-center justify-between gap-2 rounded-control px-2.5 text-left text-sm transition-colors',
                    isArchivedView
                      ? 'bg-warning-soft font-semibold text-warning'
                      : 'text-muted hover:bg-surface-muted hover:text-text',
                  )}
                >
                  <span className="flex items-center gap-2">
                    <Archive aria-hidden="true" className="size-3.5 shrink-0" />
                    <span>Archived</span>
                  </span>
                  <span className="pos-tabular shrink-0 text-xs">{archivedItems.length}</span>
                </button>
              </div>
            </nav>
          </aside>

          {/* Right Modern Dense List */}
          <div className="flex min-w-0 flex-col">
            {isAvailabilityView ? (
              <div className="flex flex-col">
                <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border bg-surface-tint/60 px-4 py-2.5">
                  <div className="flex flex-wrap items-center gap-1.5">
                    {(
                      [
                        { id: 'ALL', label: 'All variants' },
                        { id: 'TRACKED', label: 'Tracked' },
                        { id: 'UNTRACKED', label: 'Untracked' },
                      ] as const
                    ).map((tab) => (
                      <Button
                        key={tab.id}
                        type="button"
                        size="sm"
                        variant={availabilityFilter === tab.id ? 'primary' : 'outline'}
                        onClick={() => setAvailabilityFilter(tab.id)}
                      >
                        {tab.label}
                      </Button>
                    ))}
                  </div>
                  <p className="text-xs text-muted">
                    Advisory sellable units derived from latest recipes and raw ledger balances.
                  </p>
                </div>

                {menuQuery.isPending ? (
                  <div className="space-y-3 p-4" aria-busy="true" role="status">
                    <div className="h-11 animate-pulse rounded-control bg-surface-muted" />
                    <div className="h-11 animate-pulse rounded-control bg-surface-muted" />
                    <div className="h-11 animate-pulse rounded-control bg-surface-muted" />
                  </div>
                ) : menuQuery.isError ? (
                  <div className="flex flex-col items-start gap-3 p-6">
                    <p role="alert" className="text-sm text-danger">
                      {describeApiError(
                        menuQuery.error,
                        'Could not load the menu availability estimate.',
                      )}
                    </p>
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      onClick={() => void menuQuery.refetch()}
                    >
                      <RefreshCw aria-hidden="true" className="size-4" />
                      Try again
                    </Button>
                  </div>
                ) : visibleMenuVariants.length === 0 ? (
                  <div className="flex flex-col items-center justify-center gap-3 px-6 py-14 text-center">
                    <p className="text-base font-semibold text-text">
                      No matching menu variants
                    </p>
                    <p className="max-w-sm text-sm text-muted">
                      {menuVariants.length === 0
                        ? 'No menu variants are configured for this outlet yet.'
                        : 'Try a different availability filter or search term.'}
                    </p>
                    {availabilityFilter !== 'ALL' || search.trim() ? (
                      <Button
                        type="button"
                        variant="outline"
                        onClick={() => {
                          setAvailabilityFilter('ALL');
                          setSearch('');
                          setDebouncedSearch('');
                        }}
                      >
                        Clear filters
                      </Button>
                    ) : null}
                  </div>
                ) : (
                  <div className="overflow-x-auto">
                    <table className="w-full border-collapse text-left text-sm">
                      <caption className="sr-only">
                        Menu availability estimates ({visibleMenuVariants.length} variants)
                      </caption>
                      <thead className="border-b border-border bg-surface-tint text-xs text-muted">
                        <tr>
                          <th scope="col" className="px-4 py-3 font-medium">
                            Menu
                          </th>
                          <th scope="col" className="px-3 py-3 font-medium">
                            Variant
                          </th>
                          <th scope="col" className="px-3 py-3 font-medium">
                            Stock policy
                          </th>
                          <th scope="col" className="px-4 py-3 text-right font-medium">
                            Estimated units
                          </th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-border">
                        {visibleMenuVariants.map(({ menuName, variant }) => (
                          <tr key={variant.id} className="transition-colors hover:bg-surface-tint/70">
                            <td className="max-w-[260px] break-words px-4 py-3 font-medium text-text">
                              {menuName}
                            </td>
                            <td className="max-w-[220px] break-words px-3 py-3 text-muted">
                              {variant.name}
                            </td>
                            <td className="px-3 py-3">
                              <Badge tone={variant.stockPolicy === 'TRACKED' ? 'accent' : 'neutral'}>
                                {variant.stockPolicy === 'TRACKED' ? 'Tracked' : 'Untracked'}
                              </Badge>
                            </td>
                            <td className="pos-tabular whitespace-nowrap px-4 py-3 text-right">
                              {variant.stockPolicy === 'UNTRACKED' ? (
                                <span className="text-muted">Not tracked</span>
                              ) : (
                                <span
                                  className="font-semibold text-text"
                                  data-testid="availability-estimate"
                                >
                                  ~{variant.availableUnits ?? 0}{' '}
                                  {variant.availableUnits === 1 ? 'unit' : 'units'}
                                </span>
                              )}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            ) : isDuplicatesView && duplicatesQuery.isPending ? (
              <div className="space-y-3 p-4" aria-busy="true" role="status">
                <div className="h-11 animate-pulse rounded-control bg-surface-muted" />
                <div className="h-11 animate-pulse rounded-control bg-surface-muted" />
                <div className="h-11 animate-pulse rounded-control bg-surface-muted" />
              </div>
            ) : filteredItems.length === 0 ? (
              <div className="flex flex-col items-center justify-center gap-3 px-6 py-14 text-center">
                <p className="text-base font-semibold text-text">
                  {isDuplicatesView
                    ? search.trim()
                      ? 'No matching duplicate stock items'
                      : 'No duplicate stock items found'
                    : isArchivedView
                      ? 'No archived stock items'
                      : search.trim() || activeView !== 'ALL'
                        ? 'No matching stock items'
                        : 'No stock items yet'}
                </p>
                <p className="max-w-sm text-sm text-muted">
                  {isDuplicatesView
                    ? search.trim()
                      ? 'Try a different search term or clear the search to view all duplicates.'
                      : 'All active stock items in this outlet have unique names.'
                    : isArchivedView
                      ? 'Archived stock items appear here and can be restored or permanently deleted.'
                      : search.trim() || activeView !== 'ALL'
                        ? 'Try a different search term or pick another status filter.'
                        : canEdit
                          ? 'Create a stock item, then record its opening balance to start tracking.'
                          : 'No stock items are available for this outlet.'}
                </p>
                <div className="mt-1 flex flex-wrap justify-center gap-2">
                  {search.trim() || activeView !== 'ALL' ? (
                    <Button
                      type="button"
                      variant="outline"
                      onClick={() => {
                        setSearch('');
                        setDebouncedSearch('');
                        selectView('ALL');
                      }}
                    >
                      Clear filters
                    </Button>
                  ) : null}
                  {canEdit && !isArchivedView && !isDuplicatesView ? (
                    <Button type="button" onClick={openCreateDrawer}>
                      <Plus aria-hidden="true" className="size-4" />
                      New stock item
                    </Button>
                  ) : null}
                </div>
              </div>
            ) : (
              <div className="overflow-x-auto">
                {isDuplicatesView ? (
                  <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border bg-warning-soft/50 px-4 py-2.5 text-xs text-text">
                    <span>
                      Comparing{' '}
                      <strong className="font-semibold">
                        {filteredDuplicateGroups.length} duplicate{' '}
                        {filteredDuplicateGroups.length === 1 ? 'name' : 'names'}
                      </strong>{' '}
                      across {filteredItems.length} active stock items. Archive extra copies
                      individually or select multiple rows to bulk archive.
                    </span>
                  </div>
                ) : null}
                <table className="w-full border-collapse text-left text-sm">
                  <caption className="sr-only">
                    Stock items in {activeViewLabel} ({filteredItems.length} items)
                  </caption>
                  <thead className="border-b border-border bg-surface-tint text-xs text-muted">
                    <tr>
                      {canEdit ? (
                        <th scope="col" className="w-11 px-4 py-3">
                          <input
                            type="checkbox"
                            aria-label="Select all visible stock items"
                            checked={allVisibleSelected}
                            onChange={(event) => toggleSelectAllVisible(event.target.checked)}
                            className="size-4 cursor-pointer rounded border-control accent-[var(--pos-accent)]"
                          />
                        </th>
                      ) : null}
                      <th scope="col" className="px-3 py-3 font-medium">
                        Stock item
                      </th>
                      <th scope="col" className="px-3 py-3 text-right font-medium">
                        Raw balance
                      </th>
                      <th scope="col" className="hidden px-3 py-3 font-medium sm:table-cell">
                        Status
                      </th>
                      <th
                        scope="col"
                        className="w-[1%] whitespace-nowrap px-4 py-3 text-right font-medium"
                      >
                        Actions
                      </th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border">
                    {filteredItems.map((item) => {
                      const status = stockStatus(item);
                      const groupHeader = isDuplicatesView
                        ? duplicateGroupStartById.get(item.id)
                        : undefined;

                      return (
                        <Fragment key={item.id}>
                          {groupHeader ? (
                            <tr className="bg-surface-tint/90">
                              <td
                                colSpan={canEdit ? 5 : 4}
                                className="px-4 py-2 text-xs font-semibold text-text"
                              >
                                <div className="flex items-center gap-2">
                                  <Copy aria-hidden="true" className="size-3.5 text-warning" />
                                  <span>{groupHeader.displayName}</span>
                                  <Badge tone="warning">{groupHeader.count} duplicates</Badge>
                                </div>
                              </td>
                            </tr>
                          ) : null}
                          <tr className="group transition-colors hover:bg-surface-tint/70">
                            {canEdit ? (
                              <td className="px-4 py-3 align-middle">
                                <input
                                  type="checkbox"
                                  aria-label={`Select ${item.name}`}
                                  checked={selectedIds.has(item.id)}
                                  onClick={(event) => {
                                    event.stopPropagation();
                                    toggleSelectItem(
                                      item.id,
                                      !selectedIds.has(item.id),
                                      event.shiftKey,
                                    );
                                  }}
                                  onChange={() => {}}
                                  className="size-4 cursor-pointer rounded border-control accent-[var(--pos-accent)]"
                                />
                              </td>
                            ) : null}

                            <td className="px-3 py-3 align-middle">
                              <div className="flex flex-wrap items-center gap-2">
                                <span className="font-medium text-text">{item.name}</span>
                                <span className="rounded-md border border-border bg-surface-tint px-1.5 py-0.5 font-mono text-[0.7rem] text-muted">
                                  {item.baseUnit}
                                </span>
                                {item.archived ? <Badge tone="warning">Archived</Badge> : null}
                              </div>
                              <p className="mt-0.5 text-xs text-muted">
                                Reorder at {item.reorderThreshold} {item.baseUnit} · Precision{' '}
                                {item.quantityScale} · v{item.version}
                              </p>
                            </td>

                            <td className="pos-tabular whitespace-nowrap px-3 py-3 text-right align-middle">
                              <span
                                className={cn(
                                  'font-semibold',
                                  status === 'OUT_OF_STOCK'
                                    ? 'text-danger'
                                    : status === 'BELOW_REORDER'
                                      ? 'text-warning'
                                      : 'text-text',
                                )}
                              >
                                {item.quantity}
                              </span>{' '}
                              <span className="text-xs text-muted">{item.baseUnit}</span>
                            </td>

                            <td className="hidden whitespace-nowrap px-3 py-3 align-middle sm:table-cell">
                              <Badge tone={statusTone(status)} data-testid="stock-status-badge">
                                {STATUS_LABELS[status]}
                              </Badge>
                            </td>

                            <td className="whitespace-nowrap px-4 py-3 text-right align-middle">
                              <div className="inline-flex items-center justify-end gap-1">
                                {canViewHistory ? (
                                  <Button
                                    type="button"
                                    variant="ghost"
                                    size="sm"
                                    aria-label={`History for ${item.name}`}
                                    title="History"
                                    onClick={() => setHistoryItem(item)}
                                  >
                                    <History aria-hidden="true" className="size-4" />
                                    <span className="hidden xl:inline">History</span>
                                  </Button>
                                ) : null}
                                {canEdit ? (
                                  item.archived ? (
                                    <>
                                      <Button
                                        type="button"
                                        variant="outline"
                                        size="sm"
                                        onClick={() => openEditDrawer(item)}
                                      >
                                        <Pencil aria-hidden="true" className="size-3.5" />
                                        Edit
                                      </Button>
                                      <Button
                                        type="button"
                                        variant="outline"
                                        size="sm"
                                        disabled={unarchivingId === item.id || deleting}
                                        onClick={() => void handleUnarchiveSingle(item)}
                                      >
                                        <ArchiveRestore aria-hidden="true" className="size-3.5" />
                                        {unarchivingId === item.id ? 'Restoring…' : 'Unarchive'}
                                      </Button>
                                      <Button
                                        type="button"
                                        variant="ghost"
                                        size="sm"
                                        aria-label={`Delete ${item.name} permanently`}
                                        title="Delete permanently"
                                        className="text-danger hover:bg-danger-soft hover:text-danger"
                                        disabled={unarchivingId === item.id || deleting}
                                        onClick={() => setDeleteTarget(item)}
                                      >
                                        <Trash2 aria-hidden="true" className="size-4" />
                                      </Button>
                                    </>
                                  ) : (
                                    <>
                                      <Button
                                        type="button"
                                        variant="ghost"
                                        size="sm"
                                        title="Record opening balance"
                                        onClick={() => {
                                          setChangeError(null);
                                          setChangeTarget({ item, mode: 'OPENING' });
                                        }}
                                      >
                                        <ClipboardList aria-hidden="true" className="size-3.5" />
                                        <span className="hidden 2xl:inline">Opening</span>
                                      </Button>
                                      <Button
                                        type="button"
                                        variant="ghost"
                                        size="sm"
                                        title="Record receipt"
                                        onClick={() => {
                                          setChangeError(null);
                                          setChangeTarget({ item, mode: 'RECEIPT' });
                                        }}
                                      >
                                        <PackagePlus aria-hidden="true" className="size-3.5" />
                                        <span className="hidden lg:inline">Receipt</span>
                                      </Button>
                                      <Button
                                        type="button"
                                        variant="outline"
                                        size="sm"
                                        title="Adjust balance"
                                        onClick={() => {
                                          setChangeError(null);
                                          setChangeTarget({ item, mode: 'ADJUSTMENT' });
                                        }}
                                      >
                                        <ArrowDownUp aria-hidden="true" className="size-3.5" />
                                        Adjust
                                      </Button>
                                      <Button
                                        type="button"
                                        variant="outline"
                                        size="sm"
                                        onClick={() => openEditDrawer(item)}
                                      >
                                        <Pencil aria-hidden="true" className="size-3.5" />
                                        Edit
                                      </Button>
                                      <Button
                                        type="button"
                                        variant="ghost"
                                        size="sm"
                                        aria-label={`Archive ${item.name}`}
                                        title="Archive"
                                        onClick={() => setArchiveTarget(item)}
                                      >
                                        <Archive aria-hidden="true" className="size-4 text-muted" />
                                      </Button>
                                    </>
                                  )
                                ) : null}
                              </div>
                            </td>
                          </tr>
                        </Fragment>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}

            {/* Floating Bottom Action Pill */}
            {canEdit &&
            !isAvailabilityView &&
            selectedIds.size > 0 &&
            typeof document !== 'undefined'
              ? createPortal(
                  <div
                    role="region"
                    aria-label="Bulk stock actions"
                    className="pos-animate-enter fixed bottom-5 left-1/2 z-50 flex max-w-[calc(100vw-1.5rem)] -translate-x-1/2 flex-wrap items-center justify-center gap-2.5 rounded-full border border-border bg-surface/95 px-4 py-2.5 text-xs shadow-[var(--pos-shadow-lg)] backdrop-blur-md"
                  >
                    <span className="pos-tabular whitespace-nowrap px-1 font-semibold text-text">
                      {selectedIds.size} selected
                    </span>
                    <span
                      aria-hidden="true"
                      className="hidden h-4 w-px bg-border sm:inline-block"
                    />
                    <div className="flex flex-wrap items-center gap-1.5">
                      {isArchivedView ? (
                        <>
                          <Button
                            type="button"
                            size="sm"
                            disabled={bulkBusy}
                            onClick={() => void runBulkUnarchive()}
                          >
                            <ArchiveRestore aria-hidden="true" className="size-3.5" />
                            {bulkBusy ? 'Restoring…' : 'Unarchive'}
                          </Button>
                          <Button
                            type="button"
                            size="sm"
                            variant="destructive"
                            disabled={bulkBusy}
                            onClick={() => setBulkDeleteConfirmOpen(true)}
                          >
                            <Trash2 aria-hidden="true" className="size-3.5" />
                            Delete
                          </Button>
                        </>
                      ) : (
                        <Button
                          type="button"
                          size="sm"
                          variant="destructive"
                          disabled={bulkBusy}
                          onClick={() => setBulkArchiveConfirmOpen(true)}
                        >
                          <Archive aria-hidden="true" className="size-3.5" />
                          Archive
                        </Button>
                      )}
                      <Button
                        type="button"
                        size="sm"
                        variant="ghost"
                        disabled={bulkBusy}
                        onClick={() => {
                          setSelectedIds(new Set());
                          setLastSelectedId(null);
                        }}
                      >
                        <X aria-hidden="true" className="size-3.5" />
                        Clear
                      </Button>
                    </div>
                  </div>,
                  document.body,
                )
              : null}

            {/* List footer: Load more + Back to top */}
            {(!isAvailabilityView && !isDuplicatesView && stockQuery.hasNextPage) ||
            (isAvailabilityView ? visibleMenuVariants.length > 0 : filteredItems.length > 0) ? (
              <div className="flex flex-wrap items-center justify-between gap-3 border-t border-border px-4 py-3">
                <span className="pos-tabular text-xs text-muted">
                  {isAvailabilityView
                    ? `Showing ${visibleMenuVariants.length} ${visibleMenuVariants.length === 1 ? 'variant' : 'variants'}`
                    : `Showing ${filteredItems.length} ${filteredItems.length === 1 ? 'item' : 'items'}`}
                </span>
                <div className="flex flex-wrap items-center gap-2">
                  {!isAvailabilityView && !isDuplicatesView && stockQuery.hasNextPage ? (
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      onClick={() => void stockQuery.fetchNextPage()}
                      disabled={stockQuery.isFetchingNextPage}
                    >
                      {stockQuery.isFetchingNextPage ? 'Loading more…' : 'Load more items'}
                    </Button>
                  ) : null}
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    onClick={() => window.scrollTo({ top: 0, behavior: 'smooth' })}
                  >
                    <ArrowUp aria-hidden="true" className="size-3.5" />
                    Back to top
                  </Button>
                </div>
              </div>
            ) : null}
          </div>
        </div>
      </div>

      {archivedItems.length > 0 ? (
        <p className="text-xs text-muted">
          {archivedItems.length} archived stock{' '}
          {archivedItems.length === 1 ? 'item is' : 'items are'} stored in Archived for owner
          reference.
        </p>
      ) : null}

      {/* Create / Edit Stock Item Drawer */}
      <Drawer
        open={formOpen && canEdit}
        title={editing ? `Edit ${editing.name}` : 'New stock item'}
        description={
          editing
            ? 'Update the stock item name or reorder threshold.'
            : 'Add a raw inventory item, then record its opening balance.'
        }
        onClose={closeForm}
        size="md"
      >
        <form
          className="flex flex-col gap-4"
          onSubmit={(event) => {
            event.preventDefault();
            void submitStockForm();
          }}
        >
          <div className="flex flex-col gap-2">
            <label className="text-sm font-medium text-text" htmlFor="stock-name">
              Item name
            </label>
            <input
              id="stock-name"
              className={inputClass}
              placeholder="Coffee Beans"
              maxLength={200}
              value={name}
              onChange={(event) => setName(event.target.value)}
              aria-invalid={Boolean(formError)}
            />
          </div>

          {editing ? (
            <div className="flex flex-wrap items-center gap-2 rounded-control border border-border bg-surface-tint px-3 py-2.5 text-xs text-muted">
              <span>Unit:</span>
              <Badge tone="accent">{editing.baseUnit}</Badge>
              <span>Precision:</span>
              <Badge tone="neutral">{editing.quantityScale} decimals</Badge>
              <span className="ml-auto">Unit & precision are fixed after creation.</span>
            </div>
          ) : (
            <div className="grid gap-4 sm:grid-cols-2">
              <div className="flex flex-col gap-2">
                <label className="text-sm font-medium text-text" htmlFor="stock-base-unit">
                  Base unit
                </label>
                <select
                  id="stock-base-unit"
                  className={inputClass}
                  value={baseUnit}
                  onChange={(event) => setBaseUnit(event.target.value as 'g' | 'ml' | 'each')}
                >
                  <option value="g">g (grams)</option>
                  <option value="ml">ml (millilitres)</option>
                  <option value="each">each (count)</option>
                </select>
              </div>
              <div className="flex flex-col gap-2">
                <label className="text-sm font-medium text-text" htmlFor="stock-scale">
                  Quantity precision
                </label>
                <select
                  id="stock-scale"
                  className={inputClass}
                  value={quantityScale}
                  onChange={(event) => setQuantityScale(Number(event.target.value))}
                >
                  {[0, 1, 2, 3, 4, 5, 6].map((scale) => (
                    <option key={scale} value={scale}>
                      {scale} decimal{scale === 1 ? '' : 's'}
                    </option>
                  ))}
                </select>
              </div>
            </div>
          )}

          <div className="flex flex-col gap-2">
            <label className="text-sm font-medium text-text" htmlFor="stock-threshold">
              Reorder threshold ({editing ? editing.baseUnit : baseUnit})
            </label>
            <input
              id="stock-threshold"
              className={inputClass}
              inputMode="decimal"
              placeholder="5000"
              maxLength={20}
              value={reorderThreshold}
              onChange={(event) => setReorderThreshold(event.target.value)}
              aria-invalid={Boolean(formError)}
            />
          </div>

          {formError ? (
            <p role="alert" className="text-sm text-danger">
              {formError}
            </p>
          ) : null}

          <div className="mt-2 flex flex-wrap gap-3">
            <Button type="submit" disabled={formBusy}>
              {formBusy
                ? editing
                  ? 'Saving…'
                  : 'Creating…'
                : editing
                  ? 'Save changes'
                  : 'Create stock item'}
            </Button>
            <Button type="button" variant="outline" disabled={formBusy} onClick={closeForm}>
              Cancel
            </Button>
          </div>
        </form>
      </Drawer>

      {/* Movement Drawer */}
      <Drawer
        open={Boolean(changeTarget && canEdit)}
        title={
          changeTarget
            ? `${changeTarget.mode === 'OPENING' ? 'Opening balance' : changeTarget.mode === 'RECEIPT' ? 'Receive stock' : 'Adjust stock'} · ${changeTarget.item.name}`
            : 'Update stock'
        }
        onClose={() => {
          if (changeBusy) {
            return;
          }
          if (changeDirty) {
            setDiscardChangeOpen(true);
            return;
          }
          setChangeDirty(false);
          setChangeTarget(null);
          setChangeError(null);
        }}
        size="md"
      >
        {changeTarget && canEdit ? (
          <ChangeForm
            key={`${changeTarget.item.id}-${changeTarget.mode}`}
            target={changeTarget}
            busy={changeBusy}
            error={changeError}
            onDirtyChange={setChangeDirty}
            onCancel={() => {
              if (changeBusy) {
                return;
              }
              if (changeDirty) {
                setDiscardChangeOpen(true);
                return;
              }
              setChangeDirty(false);
              setChangeTarget(null);
              setChangeError(null);
            }}
            onSubmit={(values) => void submitChange(values)}
          />
        ) : null}
      </Drawer>

      {/* Movement History Drawer */}
      <Drawer
        open={Boolean(historyItem)}
        title={historyItem ? `Movement history · ${historyItem.name}` : 'Movement history'}
        description={
          historyItem
            ? `Recorded stock movements in ${historyItem.baseUnit}, newest first.`
            : undefined
        }
        onClose={() => setHistoryItem(null)}
        size="xl"
      >
        {historyItem ? (
          <div>
            {movementsQuery.isPending ? (
              <p className="flex items-center gap-2 text-sm text-muted" role="status">
                <span className="size-5 animate-spin rounded-full border-2 border-border border-t-accent" />
                Loading movements
              </p>
            ) : movementsQuery.isError ? (
              <div>
                <p role="alert" className="text-sm text-danger">
                  {describeStockHistoryError(
                    movementsQuery.error,
                    'Could not load the movement history.',
                  )}
                </p>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  className="mt-3"
                  onClick={() => void movementsQuery.refetch()}
                >
                  <RefreshCw aria-hidden="true" className="size-4" />
                  Try again
                </Button>
              </div>
            ) : movements.length === 0 ? (
              <p className="text-sm text-muted">
                No movements yet. Record an opening balance to start the ledger.
              </p>
            ) : (
              <>
                <div className="overflow-x-auto rounded-surface border border-border">
                  <table className="w-full min-w-[640px] text-left text-sm">
                    <thead className="bg-surface-muted text-xs uppercase tracking-wide text-muted">
                      <tr>
                        <th scope="col" className="px-4 py-3 font-medium">
                          Type
                        </th>
                        <th scope="col" className="px-4 py-3 font-medium">
                          Delta
                        </th>
                        <th scope="col" className="px-4 py-3 font-medium">
                          Reason
                        </th>
                        <th scope="col" className="px-4 py-3 font-medium">
                          Reference
                        </th>
                        <th scope="col" className="px-4 py-3 font-medium">
                          Recorded
                        </th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-border">
                      {movements.map((movement) => (
                        <tr key={movement.id}>
                          <td className="px-4 py-3">
                            <Badge tone={movementTone(movement.type)}>{movement.type}</Badge>
                          </td>
                          <td className="pos-tabular px-4 py-3 font-semibold text-text">
                            {movement.delta} {historyItem.baseUnit}
                          </td>
                          <td className="max-w-[280px] break-words px-4 py-3 text-muted">
                            {movement.reason}
                          </td>
                          <td className="px-4 py-3 text-muted">
                            {movement.sourceReference ? (
                              <span
                                className="block font-medium text-text"
                                data-testid="sale-reference"
                              >
                                {movement.sourceReference}
                              </span>
                            ) : isSaleMovement(movement.type) ? (
                              <span className="block text-warning">Reference unavailable</span>
                            ) : (
                              <span className="block">Ref {shortId(movement.sourceId)}</span>
                            )}
                            <span className="block">Outlet {shortId(movement.outletId)}</span>
                            <span className="block">Actor {shortId(movement.actorId)}</span>
                          </td>
                          <td className="px-4 py-3 text-muted">
                            {formatTimestamp(movement.createdAt)}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
                {movementsQuery.hasNextPage ? (
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    className="mt-4"
                    onClick={() => void movementsQuery.fetchNextPage()}
                    disabled={movementsQuery.isFetchingNextPage}
                  >
                    {movementsQuery.isFetchingNextPage
                      ? 'Loading more movements'
                      : 'Load more movements'}
                  </Button>
                ) : null}
              </>
            )}
          </div>
        ) : null}
      </Drawer>

      {/* Confirm Dialogs */}
      <ConfirmDialog
        open={discardFormOpen}
        destructive
        title="Discard unsaved stock item changes?"
        description="Your edits to this stock item have not been saved yet."
        confirmLabel="Discard changes"
        cancelLabel="Keep editing"
        onConfirm={forceCloseForm}
        onCancel={() => setDiscardFormOpen(false)}
      />

      <ConfirmDialog
        open={discardChangeOpen}
        destructive
        title="Discard unsaved stock update?"
        description="Your entered quantity and reason have not been saved yet."
        confirmLabel="Discard update"
        cancelLabel="Keep editing"
        onConfirm={() => {
          setDiscardChangeOpen(false);
          setChangeDirty(false);
          setChangeTarget(null);
          setChangeError(null);
        }}
        onCancel={() => setDiscardChangeOpen(false)}
      />

      <ConfirmDialog
        open={Boolean(archiveTarget)}
        destructive
        title={`Archive "${archiveTarget?.name ?? 'stock item'}"?`}
        description="Archived stock items are moved to Archived, while past ledger movements and recipes stay intact."
        confirmLabel="Archive stock item"
        busyLabel="Archiving…"
        busy={archiving}
        onConfirm={() => void confirmArchiveSingle()}
        onCancel={() => {
          if (!archiving) {
            setArchiveTarget(null);
          }
        }}
      />

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        destructive
        title={`Delete "${deleteTarget?.name ?? 'stock item'}" permanently?`}
        description="This action cannot be undone. Stock items with recorded movement or recipe history cannot be permanently deleted."
        confirmLabel="Delete permanently"
        busyLabel="Deleting…"
        busy={deleting}
        onConfirm={() => void confirmDeleteSingle()}
        onCancel={() => {
          if (!deleting) {
            setDeleteTarget(null);
          }
        }}
      />

      <ConfirmDialog
        open={bulkArchiveConfirmOpen}
        destructive
        title={`Archive ${selectedIds.size} stock ${selectedIds.size === 1 ? 'item' : 'items'}?`}
        description="Selected items will be moved to Archived, where you can unarchive or permanently delete them later."
        confirmLabel="Archive selected"
        busyLabel="Archiving…"
        busy={bulkBusy}
        onConfirm={() => void runBulkArchive()}
        onCancel={() => {
          if (!bulkBusy) {
            setBulkArchiveConfirmOpen(false);
          }
        }}
      />

      <ConfirmDialog
        open={bulkDeleteConfirmOpen}
        destructive
        title={`Delete ${selectedIds.size} archived stock ${selectedIds.size === 1 ? 'item' : 'items'} permanently?`}
        description="This action cannot be undone. Items with recorded movement or recipe history will be skipped."
        confirmLabel="Delete permanently"
        busyLabel="Deleting…"
        busy={bulkBusy}
        onConfirm={() => void runBulkDelete()}
        onCancel={() => {
          if (!bulkBusy) {
            setBulkDeleteConfirmOpen(false);
          }
        }}
      />
    </div>
  );
}
