'use client';

import type { ApiSchemas } from '@modern-pos/api-client';
import { useInfiniteQuery, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  Archive,
  ArchiveRestore,
  ArrowUp,
  ChevronDown,
  ChevronRight,
  CircleAlert,
  CircleCheck,
  Copy,
  FolderTree,
  Layers,
  Link2,
  Pencil,
  Plus,
  RefreshCw,
  Search,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import { Fragment, useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { CategoryManagerDrawer } from '@/components/category-manager-drawer';
import { ConfirmDialog } from '@/components/confirm-dialog';
import { MenuForm, type CatalogFormValues } from '@/components/menu-form';
import { MenuImportDrawer } from '@/components/menu-import-drawer';
import { OptionTemplatesDrawer } from '@/components/option-templates-drawer';
import { RecipeDialog } from '@/components/recipe-dialog';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Drawer } from '@/components/ui/drawer';
import {
  api,
  deleteMenu,
  listDuplicateMenus,
  listOptionGroups,
  setMenuOptionGroups,
  unarchiveMenu,
  type OptionGroup,
} from '@/lib/api';
import { describeCatalogError, describeApiError, isVersionConflict } from '@/lib/api-errors';
import { useAuth } from '@/lib/auth';
import { useRegisterUnsavedChanges } from '@/lib/active-outlet';
import { formatMoney } from '@/lib/reporting';
import { useActiveOutletId } from '@/lib/use-active-outlet';
import { cn } from '@/lib/utils';

type Feedback = { tone: 'success' | 'error'; message: string; reload?: boolean };

type ExtendedMenu = ApiSchemas['Menu'] & {
  code?: string | null;
  taxable?: boolean;
  serviceChargeable?: boolean;
  optionGroups?: OptionGroup[];
};

type ExtendedCategory = ApiSchemas['Category'] & {
  parentId?: string | null;
  menuCount?: number;
};

function variantChanges(
  menu: ApiSchemas['Menu'],
  values: CatalogFormValues,
): { variantId: string; update: ApiSchemas['VariantUpdate'] }[] {
  const changes: { variantId: string; update: ApiSchemas['VariantUpdate'] }[] = [];

  for (const draft of values.variants) {
    const original = menu.variants.find((variant) => variant.id === draft.id);
    if (!original) {
      continue;
    }

    const priceMinor = Number(draft.price);
    if (
      original.name !== draft.name ||
      original.priceMinor !== priceMinor ||
      original.stockPolicy !== draft.stockPolicy ||
      original.enabled !== draft.enabled
    ) {
      changes.push({
        variantId: original.id,
        update: {
          name: draft.name,
          priceMinor,
          stockPolicy: draft.stockPolicy,
          enabled: draft.enabled,
          revision: original.revision,
        },
      });
    }
  }

  return changes;
}

function priceRangeLabel(
  variants: ApiSchemas['Variant'][],
  currency: string,
  exponent: number,
): string {
  if (variants.length === 0) {
    return '—';
  }
  const prices = variants.map((v) => v.priceMinor);
  const min = Math.min(...prices);
  const max = Math.max(...prices);
  const code = currency || 'IDR';
  if (min === max) {
    return formatMoney(min, code, exponent);
  }
  return `${formatMoney(min, code, exponent)} – ${formatMoney(max, code, exponent)}`;
}

export function MenuScreen() {
  const { user } = useAuth();
  const outletId = useActiveOutletId();
  const queryClient = useQueryClient();
  const canEdit = user?.role === 'OWNER';

  const [search, setSearch] = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');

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
  const [categoryFilter, setCategoryFilter] = useState('ALL');
  const [subCategoryFilter, setSubCategoryFilter] = useState('ALL');
  const [treeSearch, setTreeSearch] = useState('');
  const [expandedParents, setExpandedParents] = useState<Set<string>>(() => new Set());
  const [expandedItems, setExpandedItems] = useState<Set<string>>(() => new Set());
  const [selectedIds, setSelectedIds] = useState<Set<string>>(() => new Set());
  const [togglingId, setTogglingId] = useState<string | null>(null);
  const [bulkBusy, setBulkBusy] = useState(false);

  const [formOpen, setFormOpen] = useState(false);
  const [importOpen, setImportOpen] = useState(false);
  const [categoryManagerOpen, setCategoryManagerOpen] = useState(false);
  const [optionTemplatesOpen, setOptionTemplatesOpen] = useState(false);
  const [formDirty, setFormDirty] = useState(false);
  const [discardConfirmOpen, setDiscardConfirmOpen] = useState(false);
  const [editing, setEditing] = useState<ApiSchemas['Menu'] | null>(null);
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<Feedback | null>(null);
  const [archiveTarget, setArchiveTarget] = useState<ApiSchemas['Menu'] | null>(null);
  const [archiving, setArchiving] = useState(false);
  const [unarchivingId, setUnarchivingId] = useState<string | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<ExtendedMenu | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [bulkArchiveConfirmOpen, setBulkArchiveConfirmOpen] = useState(false);
  const [bulkDeleteConfirmOpen, setBulkDeleteConfirmOpen] = useState(false);
  const [lastSelectedId, setLastSelectedId] = useState<string | null>(null);
  const [recipeTarget, setRecipeTarget] = useState<ApiSchemas['Variant'] | null>(null);

  const settingsQuery = useQuery({
    queryKey: ['settings', outletId],
    queryFn: () => api.getSettings(outletId as string),
    enabled: outletId !== null,
    retry: 1,
  });

  const categoriesQuery = useQuery({
    queryKey: ['catalog-categories', outletId],
    queryFn: () => api.getCategories(outletId as string),
    enabled: outletId !== null,
    retry: 1,
  });

  const optionGroupsQuery = useQuery({
    queryKey: ['option-groups', outletId],
    queryFn: () => listOptionGroups(outletId as string),
    enabled: outletId !== null,
    retry: 1,
  });

  const duplicatesQuery = useQuery({
    queryKey: ['catalog-menu-duplicates', outletId],
    queryFn: () => listDuplicateMenus(outletId as string),
    enabled: outletId !== null,
    retry: 1,
  });

  const activeCategoryId =
    subCategoryFilter !== 'ALL'
      ? subCategoryFilter
      : categoryFilter !== 'ALL' &&
          categoryFilter !== 'ARCHIVED' &&
          categoryFilter !== 'DUPLICATES'
        ? categoryFilter
        : undefined;

  const menuQuery = useInfiniteQuery({
    queryKey: ['catalog-menu', outletId, debouncedSearch, activeCategoryId],
    queryFn: ({ pageParam }) =>
      api.listMenu(outletId as string, {
        limit: 100,
        cursor: pageParam,
        search: debouncedSearch || undefined,
        categoryId: activeCategoryId,
      }),
    enabled: outletId !== null,
    initialPageParam: undefined as string | undefined,
    getNextPageParam: (lastPage) => lastPage.nextCursor ?? undefined,
    placeholderData: (previousData) => previousData,
    retry: 1,
  });

  useRegisterUnsavedChanges(formOpen && formDirty);

  const currency = settingsQuery.data?.currency ?? '';
  const exponent = settingsQuery.data?.currencyExponent ?? 0;

  if (!outletId) {
    return (
      <div className="w-full">
        <Card>
          <CardHeader>
            <CardTitle>No outlet assigned</CardTitle>
            <CardDescription>
              This account has no outlet scope, so the menu cannot be loaded.
            </CardDescription>
          </CardHeader>
        </Card>
      </div>
    );
  }

  const categories = (categoriesQuery.data ?? []) as ExtendedCategory[];
  const categoriesById = new Map(categories.map((category) => [category.id, category]));
  const topLevelCategories = categories.filter((category) => !category.parentId);
  const childrenByParent = new Map<string, ExtendedCategory[]>();
  for (const cat of categories) {
    if (cat.parentId) {
      const list = childrenByParent.get(cat.parentId) ?? [];
      list.push(cat);
      childrenByParent.set(cat.parentId, list);
    }
  }

  const subCategoriesForMobile = categories.filter((category) => {
    if (!category.parentId) {
      return false;
    }
    return categoryFilter === 'ALL' ? true : category.parentId === categoryFilter;
  });

  const categoryNames = new Map(
    categories.map((category) => {
      const parent = category.parentId ? categoriesById.get(category.parentId) : undefined;
      return [category.id, parent ? `${parent.name} › ${category.name}` : category.name];
    }),
  );

  const menuItems = (menuQuery.data?.pages.flatMap((page) => page.items) ?? []) as ExtendedMenu[];

  // Live counts per category/sub-category based on loaded items (or server menuCount when unfiltered).
  const loadedCountByCategory = new Map<string, number>();
  for (const item of menuItems) {
    loadedCountByCategory.set(item.categoryId, (loadedCountByCategory.get(item.categoryId) ?? 0) + 1);
  }

  function countForTopCategory(parent: ExtendedCategory): number {
    const children = childrenByParent.get(parent.id) ?? [];
    if (!debouncedSearch && !search.trim() && parent.menuCount !== undefined) {
      const childSum = children.reduce((sum, child) => sum + (child.menuCount ?? 0), 0);
      return parent.menuCount + childSum;
    }
    const direct = loadedCountByCategory.get(parent.id) ?? 0;
    const childSum = children.reduce(
      (sum, child) => sum + (loadedCountByCategory.get(child.id) ?? 0),
      0,
    );
    return direct + childSum;
  }

  function countForSubCategory(sub: ExtendedCategory): number {
    if (!debouncedSearch && !search.trim() && sub.menuCount !== undefined) {
      return sub.menuCount;
    }
    return loadedCountByCategory.get(sub.id) ?? 0;
  }

  const isArchivedView = categoryFilter === 'ARCHIVED';
  const isDuplicatesView = categoryFilter === 'DUPLICATES';
  const instantQuery = search.trim().toLowerCase();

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
        (item.code?.toLowerCase().includes(instantQuery) ?? false) ||
        item.description.toLowerCase().includes(instantQuery),
    );
  });

  const duplicateItems: ExtendedMenu[] = [];
  const duplicateGroupStartById = new Map<string, { displayName: string; count: number }>();
  for (const group of filteredDuplicateGroups) {
    group.items.forEach((item, index) => {
      duplicateItems.push(item as ExtendedMenu);
      if (index === 0) {
        duplicateGroupStartById.set(item.id, {
          displayName: group.displayName,
          count: group.count,
        });
      }
    });
  }

  const filteredItems = isDuplicatesView
    ? duplicateItems
    : menuItems.filter((item) => {
        if (isArchivedView) {
          if (!item.archived) {
            return false;
          }
        } else if (item.archived) {
          return false;
        }
        if (instantQuery) {
          const inName = item.name.toLowerCase().includes(instantQuery);
          const inCode = item.code?.toLowerCase().includes(instantQuery) ?? false;
          const inDesc = item.description.toLowerCase().includes(instantQuery);
          if (!inName && !inCode && !inDesc) {
            return false;
          }
        }
        if (isArchivedView) {
          return true;
        }
        if (subCategoryFilter !== 'ALL') {
          return item.categoryId === subCategoryFilter;
        }
        if (categoryFilter === 'ALL') {
          return true;
        }
        if (item.categoryId === categoryFilter) {
          return true;
        }
        const cat = categoriesById.get(item.categoryId);
        return cat ? cat.parentId === categoryFilter : false;
      });

  const archivedCount = menuItems.filter((item) => item.archived).length;
  const activeMenuCount = menuItems.length - archivedCount;
  const totalMenuCount =
    !debouncedSearch && !search.trim() && categories.some((c) => c.menuCount !== undefined)
      ? Math.max(
          0,
          categories.reduce((sum, cat) => sum + (cat.menuCount ?? 0), 0) - archivedCount,
        )
      : activeMenuCount;
  const initialLoading = categoriesQuery.isPending || menuQuery.isPending;
  const loadError =
    categoriesQuery.isError || menuQuery.isError || (isDuplicatesView && duplicatesQuery.isError);

  const activeFilterLabel = isArchivedView
    ? 'Archived'
    : isDuplicatesView
      ? 'Duplicate menu'
      : subCategoryFilter !== 'ALL'
        ? (categoryNames.get(subCategoryFilter) ?? 'Selected sub-category')
        : categoryFilter !== 'ALL'
          ? (categoriesById.get(categoryFilter)?.name ?? 'Selected category')
          : 'All menu';

  function reloadCatalog(): void {
    setFeedback(null);
    void queryClient.invalidateQueries({ queryKey: ['catalog-categories', outletId] });
    void queryClient.invalidateQueries({ queryKey: ['catalog-menu', outletId] });
    void queryClient.invalidateQueries({ queryKey: ['catalog-menu-duplicates', outletId] });
  }

  function openCreateForm(): void {
    setEditing(null);
    setFormError(null);
    setFeedback(null);
    setFormOpen(true);
  }

  function openEditForm(menu: ApiSchemas['Menu']): void {
    setEditing(menu);
    setFormError(null);
    setFeedback(null);
    setFormOpen(true);
  }

  function forceCloseForm(): void {
    setFormOpen(false);
    setFormDirty(false);
    setDiscardConfirmOpen(false);
    setEditing(null);
    setFormError(null);
  }

  function closeForm(): void {
    if (saving) {
      return;
    }
    if (formDirty) {
      setDiscardConfirmOpen(true);
      return;
    }
    forceCloseForm();
  }

  async function submitProduct(values: CatalogFormValues): Promise<void> {
    if (!outletId) {
      return;
    }

    setSaving(true);
    setFormError(null);
    setFeedback(null);
    let wroteAny = false;

    try {
      let savedMenuId: string;
      if (editing) {
        await api.updateMenu(outletId, editing.id, {
          name: values.name,
          description: values.description,
          categoryId: values.categoryId,
          revision: editing.revision,
          code: values.code || undefined,
          taxable: values.taxable,
          serviceChargeable: values.serviceChargeable,
        } as Parameters<typeof api.updateMenu>[2]);
        savedMenuId = editing.id;
        wroteAny = true;

        for (const change of variantChanges(editing, values)) {
          await api.updateVariant(outletId, change.variantId, change.update);
        }
      } else {
        const created = await api.createMenu(outletId, {
          name: values.name,
          description: values.description,
          categoryId: values.categoryId,
          code: values.code || undefined,
          taxable: values.taxable,
          serviceChargeable: values.serviceChargeable,
          variants: values.variants.map((variant) => ({
            name: variant.name,
            priceMinor: Number(variant.price),
            stockPolicy: variant.stockPolicy,
          })),
        } as Parameters<typeof api.createMenu>[1]);
        savedMenuId = created.id;
        wroteAny = true;
      }

      await setMenuOptionGroups(outletId, savedMenuId, values.optionGroupIds);

      await queryClient.invalidateQueries({ queryKey: ['catalog-menu', outletId] });
      await queryClient.invalidateQueries({ queryKey: ['catalog-menu-duplicates', outletId] });
      await queryClient.invalidateQueries({ queryKey: ['catalog-categories', outletId] });
      await queryClient.invalidateQueries({ queryKey: ['option-groups', outletId] });
      setFeedback({
        tone: 'success',
        message: editing ? `Saved "${values.name}".` : `Created "${values.name}".`,
      });
      setFormOpen(false);
      setFormDirty(false);
      setEditing(null);
    } catch (error) {
      const conflict = isVersionConflict(error);
      if (wroteAny) {
        void queryClient.invalidateQueries({ queryKey: ['catalog-menu', outletId] });
        setFormError(
          'Product details saved, but updating one of its variants failed. Reload the catalog to review the saved state.',
        );
      } else {
        setFormError(describeCatalogError(error, 'Could not save the product. Nothing was changed.'));
      }
      if (conflict) {
        setFeedback({
          tone: 'error',
          message:
            'Another change saved first. Reload the latest catalog, then reopen this product and reapply your edits.',
          reload: true,
        });
      }
    } finally {
      setSaving(false);
    }
  }

  async function archiveMenu(): Promise<void> {
    if (!outletId || !archiveTarget) {
      return;
    }

    setArchiving(true);
    setFeedback(null);
    try {
      await api.archiveMenu(outletId, archiveTarget.id, archiveTarget.revision);
      await queryClient.invalidateQueries({ queryKey: ['catalog-menu', outletId] });
      await queryClient.invalidateQueries({ queryKey: ['catalog-menu-duplicates', outletId] });
      setFeedback({
        tone: 'success',
        message: `"${archiveTarget.name}" archived. Its record and sales history stay readable.`,
      });
      setArchiveTarget(null);
    } catch (error) {
      setFeedback({
        tone: 'error',
        message: describeCatalogError(error, 'Could not archive the product.'),
        reload: isVersionConflict(error),
      });
      setArchiveTarget(null);
    } finally {
      setArchiving(false);
    }
  }

  async function unarchiveItem(item: ExtendedMenu): Promise<void> {
    if (!outletId || !canEdit) {
      return;
    }
    setUnarchivingId(item.id);
    setFeedback(null);
    try {
      await unarchiveMenu(outletId, item.id, item.revision);
      await queryClient.invalidateQueries({ queryKey: ['catalog-menu', outletId] });
      await queryClient.invalidateQueries({ queryKey: ['catalog-menu-duplicates', outletId] });
      setFeedback({
        tone: 'success',
        message: `Restored "${item.name}" to the active menu.`,
      });
    } catch (error) {
      setFeedback({
        tone: 'error',
        message: describeCatalogError(error, 'Could not unarchive the product.'),
        reload: isVersionConflict(error),
      });
    } finally {
      setUnarchivingId(null);
    }
  }

  async function runBulkArchive(): Promise<void> {
    if (!outletId || !canEdit || selectedIds.size === 0) {
      return;
    }
    const sourceItems = isDuplicatesView ? duplicateItems : menuItems;
    const targets = sourceItems.filter((item) => selectedIds.has(item.id) && !item.archived);
    if (targets.length === 0) {
      setBulkArchiveConfirmOpen(false);
      return;
    }
    setBulkBusy(true);
    setFeedback(null);
    let archivedCountDone = 0;
    try {
      for (const item of targets) {
        await api.archiveMenu(outletId, item.id, item.revision);
        archivedCountDone += 1;
      }
      await queryClient.invalidateQueries({ queryKey: ['catalog-menu', outletId] });
      await queryClient.invalidateQueries({ queryKey: ['catalog-menu-duplicates', outletId] });
      await queryClient.invalidateQueries({ queryKey: ['catalog-categories', outletId] });
      setSelectedIds(new Set());
      setBulkArchiveConfirmOpen(false);
      setFeedback({
        tone: 'success',
        message: `Archived ${archivedCountDone} ${archivedCountDone === 1 ? 'item' : 'items'}. You can restore or delete them from Archived.`,
      });
    } catch (error) {
      await queryClient.invalidateQueries({ queryKey: ['catalog-menu', outletId] });
      await queryClient.invalidateQueries({ queryKey: ['catalog-menu-duplicates', outletId] });
      setBulkArchiveConfirmOpen(false);
      setFeedback({
        tone: 'error',
        message: describeCatalogError(error, 'Bulk archive stopped early. Reload to verify changes.'),
        reload: isVersionConflict(error),
      });
    } finally {
      setBulkBusy(false);
    }
  }

  async function runBulkUnarchive(): Promise<void> {
    if (!outletId || !canEdit || selectedIds.size === 0) {
      return;
    }
    const targets = menuItems.filter((item) => selectedIds.has(item.id) && item.archived);
    if (targets.length === 0) {
      return;
    }
    setBulkBusy(true);
    setFeedback(null);
    try {
      for (const item of targets) {
        await unarchiveMenu(outletId, item.id, item.revision);
      }
      await queryClient.invalidateQueries({ queryKey: ['catalog-menu', outletId] });
      await queryClient.invalidateQueries({ queryKey: ['catalog-menu-duplicates', outletId] });
      setSelectedIds(new Set());
      setFeedback({
        tone: 'success',
        message: `Restored ${targets.length} ${targets.length === 1 ? 'item' : 'items'} to the active menu.`,
      });
    } catch (error) {
      setFeedback({
        tone: 'error',
        message: describeCatalogError(error, 'Could not unarchive selected items.'),
        reload: isVersionConflict(error),
      });
    } finally {
      setBulkBusy(false);
    }
  }

  async function deleteItemPermanently(): Promise<void> {
    if (!outletId || !deleteTarget) {
      return;
    }
    setDeleting(true);
    setFeedback(null);
    try {
      const targetName = deleteTarget.name;
      await deleteMenu(outletId, deleteTarget.id);
      await queryClient.invalidateQueries({ queryKey: ['catalog-menu', outletId] });
      await queryClient.invalidateQueries({ queryKey: ['catalog-menu-duplicates', outletId] });
      await queryClient.invalidateQueries({ queryKey: ['catalog-categories', outletId] });
      await queryClient.invalidateQueries({ queryKey: ['option-groups', outletId] });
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
          error instanceof Error ? error.message : 'Could not permanently delete the product.',
      });
    } finally {
      setDeleting(false);
    }
  }

  async function runBulkDelete(): Promise<void> {
    if (!outletId || !canEdit || selectedIds.size === 0) {
      return;
    }
    const targets = menuItems.filter((item) => selectedIds.has(item.id) && item.archived);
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
          await deleteMenu(outletId, item.id);
          deletedCount += 1;
        } catch (error) {
          errors.push(
            error instanceof Error ? error.message : `Could not delete "${item.name}".`,
          );
        }
      }
      await queryClient.invalidateQueries({ queryKey: ['catalog-menu', outletId] });
      await queryClient.invalidateQueries({ queryKey: ['catalog-menu-duplicates', outletId] });
      await queryClient.invalidateQueries({ queryKey: ['catalog-categories', outletId] });
      await queryClient.invalidateQueries({ queryKey: ['option-groups', outletId] });
      setSelectedIds(new Set());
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
          message: `Permanently deleted ${deletedCount} ${deletedCount === 1 ? 'item' : 'items'}.`,
        });
      }
    } finally {
      setBulkBusy(false);
    }
  }

  async function toggleVariantEnabled(variant: ApiSchemas['Variant'], nextEnabled: boolean): Promise<void> {
    if (!outletId || !canEdit) {
      return;
    }
    setTogglingId(variant.id);
    setFeedback(null);
    try {
      await api.updateVariant(outletId, variant.id, {
        name: variant.name,
        priceMinor: variant.priceMinor,
        stockPolicy: variant.stockPolicy,
        enabled: nextEnabled,
        revision: variant.revision,
      });
      await queryClient.invalidateQueries({ queryKey: ['catalog-menu', outletId] });
      await queryClient.invalidateQueries({ queryKey: ['catalog-menu-duplicates', outletId] });
    } catch (error) {
      setFeedback({
        tone: 'error',
        message: describeCatalogError(error, 'Could not update item availability.'),
        reload: isVersionConflict(error),
      });
    } finally {
      setTogglingId(null);
    }
  }

  async function toggleItemEnabled(item: ExtendedMenu): Promise<void> {
    if (!outletId || !canEdit || item.variants.length === 0) {
      return;
    }
    const anyEnabled = item.variants.some((v) => v.enabled);
    const nextEnabled = !anyEnabled;
    setTogglingId(item.id);
    setFeedback(null);
    try {
      for (const variant of item.variants) {
        if (variant.enabled !== nextEnabled) {
          await api.updateVariant(outletId, variant.id, {
            name: variant.name,
            priceMinor: variant.priceMinor,
            stockPolicy: variant.stockPolicy,
            enabled: nextEnabled,
            revision: variant.revision,
          });
        }
      }
      await queryClient.invalidateQueries({ queryKey: ['catalog-menu', outletId] });
      await queryClient.invalidateQueries({ queryKey: ['catalog-menu-duplicates', outletId] });
    } catch (error) {
      setFeedback({
        tone: 'error',
        message: describeCatalogError(error, `Could not update "${item.name}".`),
        reload: isVersionConflict(error),
      });
    } finally {
      setTogglingId(null);
    }
  }

  async function runBulkToggle(nextEnabled: boolean): Promise<void> {
    if (!outletId || !canEdit || selectedIds.size === 0) {
      return;
    }
    setBulkBusy(true);
    setFeedback(null);
    let updatedCount = 0;
    try {
      const sourceItems = isDuplicatesView ? duplicateItems : menuItems;
      const targets = sourceItems.filter((item) => selectedIds.has(item.id));
      for (const item of targets) {
        for (const variant of item.variants) {
          if (variant.enabled !== nextEnabled) {
            await api.updateVariant(outletId, variant.id, {
              name: variant.name,
              priceMinor: variant.priceMinor,
              stockPolicy: variant.stockPolicy,
              enabled: nextEnabled,
              revision: variant.revision,
            });
          }
        }
        updatedCount += 1;
      }
      await queryClient.invalidateQueries({ queryKey: ['catalog-menu', outletId] });
      await queryClient.invalidateQueries({ queryKey: ['catalog-menu-duplicates', outletId] });
      setSelectedIds(new Set());
      setFeedback({
        tone: 'success',
        message: `${nextEnabled ? 'Enabled' : 'Disabled'} ${updatedCount} menu item${updatedCount === 1 ? '' : 's'}.`,
      });
    } catch (error) {
      void queryClient.invalidateQueries({ queryKey: ['catalog-menu', outletId] });
      setFeedback({
        tone: 'error',
        message: describeCatalogError(error, 'Bulk update stopped early. Reload to verify changes.'),
        reload: true,
      });
    } finally {
      setBulkBusy(false);
    }
  }

  function toggleParentExpand(parentId: string): void {
    setExpandedParents((current) => {
      const next = new Set(current);
      if (next.has(parentId)) {
        next.delete(parentId);
      } else {
        next.add(parentId);
      }
      return next;
    });
  }

  function clearCategorySelection(): void {
    if (categoryFilter === 'DUPLICATES' || categoryFilter === 'ARCHIVED') {
      setSelectedIds(new Set());
      setLastSelectedId(null);
    }
    setCategoryFilter('ALL');
    setSubCategoryFilter('ALL');
  }

  function toggleExpandItem(itemId: string): void {
    setExpandedItems((current) => {
      const next = new Set(current);
      if (next.has(itemId)) {
        next.delete(itemId);
      } else {
        next.add(itemId);
      }
      return next;
    });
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

  useEffect(() => {
    if (
      selectedIds.size === 0 ||
      formOpen ||
      importOpen ||
      categoryManagerOpen ||
      optionTemplatesOpen ||
      Boolean(archiveTarget) ||
      Boolean(deleteTarget) ||
      bulkArchiveConfirmOpen ||
      bulkDeleteConfirmOpen ||
      Boolean(recipeTarget)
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
    importOpen,
    categoryManagerOpen,
    optionTemplatesOpen,
    archiveTarget,
    deleteTarget,
    bulkArchiveConfirmOpen,
    bulkDeleteConfirmOpen,
    recipeTarget,
  ]);

  const allVisibleSelected =
    filteredItems.length > 0 && filteredItems.every((item) => selectedIds.has(item.id));

  function toggleSelectAllVisible(checked: boolean): void {
    if (!checked) {
      setSelectedIds(new Set());
      return;
    }
    setSelectedIds(new Set(filteredItems.map((item) => item.id)));
  }

  if (initialLoading) {
    return (
      <div className="flex w-full flex-col gap-6" aria-busy="true" role="status">
        <div className="h-9 w-40 animate-pulse rounded-control bg-surface-muted" />
        <div className="grid gap-4 rounded-surface border border-border bg-surface p-4 md:grid-cols-[230px_1fr]">
          <div className="space-y-2">
            <div className="h-8 animate-pulse rounded-control bg-surface-muted" />
            <div className="h-8 animate-pulse rounded-control bg-surface-muted" />
            <div className="h-8 animate-pulse rounded-control bg-surface-muted" />
          </div>
          <div className="space-y-3">
            <div className="h-11 animate-pulse rounded-control bg-surface-muted" />
            <div className="h-11 animate-pulse rounded-control bg-surface-muted" />
            <div className="h-11 animate-pulse rounded-control bg-surface-muted" />
            <div className="h-11 animate-pulse rounded-control bg-surface-muted" />
          </div>
        </div>
      </div>
    );
  }

  if (loadError) {
    const error = categoriesQuery.error ?? menuQuery.error ?? duplicatesQuery.error;
    return (
      <div className="flex w-full flex-col gap-6">
        <header>
          <h1 className="text-3xl font-semibold tracking-tight text-text">Menu</h1>
        </header>
        <Card role="alert">
          <CardHeader>
            <CardTitle>Could not load menu</CardTitle>
            <CardDescription>{describeApiError(error, 'Check the API connection.')}</CardDescription>
          </CardHeader>
          <CardContent>
            <Button type="button" onClick={reloadCatalog}>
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
          <h1 className="text-3xl font-semibold tracking-tight text-text">Menu</h1>
          <p className="mt-1 max-w-3xl text-sm text-muted">
            Browse by category, toggle availability, or edit prices and recipes.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {menuQuery.isFetching ? (
            <p className="flex items-center gap-2 text-sm text-muted" role="status">
              <RefreshCw aria-hidden="true" className="size-4 animate-spin" />
              Refreshing
            </p>
          ) : null}
          <Button type="button" variant="outline" onClick={reloadCatalog}>
            <RefreshCw aria-hidden="true" className="size-4" />
            Reload
          </Button>
          {canEdit ? (
            <>
              <Button
                type="button"
                variant="outline"
                onClick={() => setOptionTemplatesOpen(true)}
              >
                <Layers aria-hidden="true" className="size-4" />
                Selection templates
              </Button>
              <Button type="button" variant="outline" onClick={() => setImportOpen(true)}>
                <Upload aria-hidden="true" className="size-4" />
                Import sheet
              </Button>
              <Button type="button" onClick={openCreateForm} disabled={categories.length === 0}>
                <Plus aria-hidden="true" className="size-4" />
                New product
              </Button>
            </>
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
            <Button type="button" variant="outline" size="sm" onClick={reloadCatalog}>
              <RefreshCw aria-hidden="true" className="size-4" />
              Reload catalog
            </Button>
          ) : null}
        </div>
      ) : null}

      {!canEdit ? (
        <div className="rounded-control bg-warning-soft px-4 py-3 text-sm text-warning">
          This is a read-only catalog view. Only an owner can create or change products.
        </div>
      ) : null}

      {/* Main Two-Pane Catalog Workspace */}
      <div className="overflow-hidden rounded-surface border border-border bg-surface shadow-[var(--pos-shadow-xs)]">
        {/* Search & Filter Toolbar */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border px-4 py-3">
          <div className="flex min-w-0 flex-1 flex-wrap items-center gap-3">
            <div className="relative min-w-[220px] flex-1 max-w-md">
              <Search
                aria-hidden="true"
                className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted"
              />
              <input
                id="catalog-search"
                aria-label="Search menu by name, code, or description"
                className="h-11 w-full rounded-control border border-control bg-surface pl-9 pr-9 text-sm text-text placeholder:text-muted"
                placeholder="Search name, code, or description…"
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
                onClick={() => {
                  if (isDuplicatesView) {
                    clearCategorySelection();
                  } else {
                    setCategoryFilter('DUPLICATES');
                    setSubCategoryFilter('ALL');
                    setSelectedIds(new Set());
                    setLastSelectedId(null);
                  }
                }}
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
              <p className="pos-tabular text-xs font-medium text-muted">
                {isDuplicatesView
                  ? `${filteredDuplicateGroups.length} duplicate ${filteredDuplicateGroups.length === 1 ? 'group' : 'groups'} (${filteredItems.length} ${filteredItems.length === 1 ? 'item' : 'items'})`
                  : (
                      <>
                        {filteredItems.length} {filteredItems.length === 1 ? 'item' : 'items'} in{' '}
                        <span className="text-text">{activeFilterLabel}</span>
                      </>
                    )}
              </p>
              {categoryFilter !== 'ALL' || subCategoryFilter !== 'ALL' ? (
                <button
                  type="button"
                  onClick={clearCategorySelection}
                  className="inline-flex cursor-pointer items-center gap-1 rounded-full bg-accent-soft px-2.5 py-1 text-xs font-medium text-accent transition-opacity hover:opacity-85"
                >
                  <span>{activeFilterLabel}</span>
                  <X aria-hidden="true" className="size-3.5" />
                  <span className="sr-only">Clear category selection</span>
                </button>
              ) : null}
            </div>
          </div>

          {/* Mobile-only category / sub-category selects */}
          <div className="flex w-full flex-wrap gap-2 md:hidden">
            <select
              aria-label="Category filter"
              className="h-11 min-w-[140px] flex-1 rounded-control border border-control bg-surface px-3 text-sm text-text"
              value={categoryFilter}
              onChange={(event) => {
                setCategoryFilter(event.target.value);
                setSubCategoryFilter('ALL');
              }}
            >
              <option value="ALL">All categories</option>
              {topLevelCategories.map((cat) => (
                <option key={cat.id} value={cat.id}>
                  {cat.name}
                </option>
              ))}
              <option value="DUPLICATES">Duplicates ({totalDuplicateItems})</option>
              <option value="ARCHIVED">Archived ({archivedCount})</option>
            </select>
            <select
              aria-label="Sub-category filter"
              className="h-11 min-w-[140px] flex-1 rounded-control border border-control bg-surface px-3 text-sm text-text disabled:bg-surface-muted"
              value={subCategoryFilter}
              disabled={subCategoriesForMobile.length === 0}
              onChange={(event) => setSubCategoryFilter(event.target.value)}
            >
              <option value="ALL">
                {subCategoriesForMobile.length === 0 ? 'No sub-categories' : 'All sub-categories'}
              </option>
              {subCategoriesForMobile.map((sub) => (
                <option key={sub.id} value={sub.id}>
                  {categoryFilter === 'ALL' ? (categoryNames.get(sub.id) ?? sub.name) : sub.name}
                </option>
              ))}
            </select>
            {canEdit ? (
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => setCategoryManagerOpen(true)}
              >
                <FolderTree aria-hidden="true" className="size-4" />
                Manage
              </Button>
            ) : null}
          </div>
        </div>

        <div className="grid items-start md:grid-cols-[240px_1fr]">
          {/* Left Sticky Category Tree Rail (Desktop/Tablet) */}
          <aside
            aria-label="Menu categories"
            className="hidden border-r border-border bg-surface-tint p-3 md:sticky md:top-4 md:flex md:max-h-[calc(100dvh-11rem)] md:flex-col md:gap-2 md:overflow-y-auto"
          >
            <div className="flex items-center justify-between px-2 py-1">
              <span className="text-[0.7rem] font-semibold uppercase tracking-[0.12em] text-muted">
                Categories
              </span>
              <div className="flex items-center gap-2.5">
                {categoryFilter !== 'ALL' || subCategoryFilter !== 'ALL' ? (
                  <button
                    type="button"
                    onClick={clearCategorySelection}
                    className="cursor-pointer text-xs font-medium text-muted hover:text-text hover:underline"
                  >
                    Clear
                  </button>
                ) : null}
                {canEdit ? (
                  <button
                    type="button"
                    onClick={() => setCategoryManagerOpen(true)}
                    className="cursor-pointer text-xs font-semibold text-accent hover:underline"
                  >
                    Manage
                  </button>
                ) : null}
              </div>
            </div>

            {categories.length > 8 ? (
              <div className="relative px-1">
                <Search
                  aria-hidden="true"
                  className="pointer-events-none absolute left-3.5 top-1/2 size-3.5 -translate-y-1/2 text-muted"
                />
                <input
                  type="text"
                  aria-label="Filter categories"
                  placeholder="Filter categories…"
                  value={treeSearch}
                  onChange={(event) => setTreeSearch(event.target.value)}
                  className="h-9 w-full rounded-control border border-control bg-surface pl-8 pr-7 text-xs text-text placeholder:text-muted"
                />
                {treeSearch ? (
                  <button
                    type="button"
                    aria-label="Clear category filter"
                    onClick={() => setTreeSearch('')}
                    className="absolute right-2 top-1/2 flex size-6 -translate-y-1/2 cursor-pointer items-center justify-center rounded text-muted hover:text-text"
                  >
                    <X aria-hidden="true" className="size-3.5" />
                  </button>
                ) : null}
              </div>
            ) : null}

            <nav aria-label="Category tree" className="flex flex-col gap-0.5">
              <button
                type="button"
                onClick={clearCategorySelection}
                aria-current={categoryFilter === 'ALL' && subCategoryFilter === 'ALL' ? 'true' : undefined}
                className={cn(
                  'flex min-h-10 w-full cursor-pointer items-center justify-between rounded-control px-2.5 text-left text-sm transition-colors',
                  categoryFilter === 'ALL' && subCategoryFilter === 'ALL'
                    ? 'bg-accent-soft font-semibold text-accent'
                    : 'text-text hover:bg-surface-muted',
                )}
              >
                <span>All menu</span>
                <span className="pos-tabular text-xs text-muted">{totalMenuCount}</span>
              </button>

              {topLevelCategories.map((parent) => {
                const q = treeSearch.trim().toLowerCase();
                const allChildren = childrenByParent.get(parent.id) ?? [];
                const parentMatches = !q || parent.name.toLowerCase().includes(q);
                const matchingChildren = q
                  ? allChildren.filter((sub) => sub.name.toLowerCase().includes(q))
                  : allChildren;
                if (q && !parentMatches && matchingChildren.length === 0) {
                  return null;
                }
                const visibleChildren = parentMatches ? allChildren : matchingChildren;
                const isParentActive = categoryFilter === parent.id && subCategoryFilter === 'ALL';
                const isExpanded =
                  Boolean(q && matchingChildren.length > 0) ||
                  expandedParents.has(parent.id) ||
                  categoryFilter === parent.id;

                return (
                  <div key={parent.id} className="pt-1">
                    <div className="flex items-center gap-0.5">
                      {visibleChildren.length > 0 ? (
                        <button
                          type="button"
                          aria-label={isExpanded ? `Collapse ${parent.name}` : `Expand ${parent.name}`}
                          onClick={() => toggleParentExpand(parent.id)}
                          className="flex size-8 shrink-0 cursor-pointer items-center justify-center rounded-control text-muted hover:bg-surface-muted hover:text-text"
                        >
                          {isExpanded ? (
                            <ChevronDown aria-hidden="true" className="size-3.5" />
                          ) : (
                            <ChevronRight aria-hidden="true" className="size-3.5" />
                          )}
                        </button>
                      ) : (
                        <span className="w-8 shrink-0" aria-hidden="true" />
                      )}
                      <button
                        type="button"
                        onClick={() => {
                          if (isParentActive) {
                            clearCategorySelection();
                          } else {
                            setCategoryFilter(parent.id);
                            setSubCategoryFilter('ALL');
                            setExpandedParents((curr) => new Set(curr).add(parent.id));
                          }
                        }}
                        aria-current={isParentActive ? 'true' : undefined}
                        className={cn(
                          'flex min-h-9 min-w-0 flex-1 cursor-pointer items-center justify-between gap-2 rounded-control px-2 text-left text-sm transition-colors',
                          isParentActive
                            ? 'bg-accent-soft font-semibold text-accent'
                            : 'font-medium text-text hover:bg-surface-muted',
                        )}
                      >
                        <span className="truncate">{parent.name}</span>
                        <span className="pos-tabular shrink-0 text-xs text-muted">
                          {countForTopCategory(parent)}
                        </span>
                      </button>
                    </div>

                    {visibleChildren.length > 0 && isExpanded ? (
                      <div className="ml-4 mt-0.5 flex flex-col gap-0.5 border-l border-border pl-2.5">
                        {visibleChildren.map((sub) => {
                          const isSubActive = subCategoryFilter === sub.id;
                          return (
                            <button
                              key={sub.id}
                              type="button"
                              onClick={() => {
                                if (isSubActive) {
                                  setSubCategoryFilter('ALL');
                                } else {
                                  setCategoryFilter(parent.id);
                                  setSubCategoryFilter(sub.id);
                                }
                              }}
                              aria-current={isSubActive ? 'true' : undefined}
                              className={cn(
                                'flex min-h-8 w-full cursor-pointer items-center justify-between gap-2 rounded-control px-2 text-left text-xs transition-colors',
                                isSubActive
                                  ? 'bg-accent-soft font-semibold text-accent'
                                  : 'text-muted hover:bg-surface-muted hover:text-text',
                              )}
                            >
                              <span className="truncate">{sub.name}</span>
                              <span className="pos-tabular shrink-0">{countForSubCategory(sub)}</span>
                            </button>
                          );
                        })}
                      </div>
                    ) : null}
                  </div>
                );
              })}

              <div className="mt-2 flex flex-col gap-0.5 border-t border-border pt-2">
                <button
                  type="button"
                  onClick={() => {
                    if (isDuplicatesView) {
                      clearCategorySelection();
                    } else {
                      setCategoryFilter('DUPLICATES');
                      setSubCategoryFilter('ALL');
                      setSelectedIds(new Set());
                      setLastSelectedId(null);
                    }
                  }}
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
                  onClick={() => {
                    if (isArchivedView) {
                      clearCategorySelection();
                    } else {
                      setCategoryFilter('ARCHIVED');
                      setSubCategoryFilter('ALL');
                      setSelectedIds(new Set());
                      setLastSelectedId(null);
                    }
                  }}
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
                  <span className="pos-tabular shrink-0 text-xs">{archivedCount}</span>
                </button>
              </div>
            </nav>
          </aside>

          {/* Right Modern Dense List */}
          <div className="flex min-w-0 flex-col">
            {isDuplicatesView && duplicatesQuery.isPending ? (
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
                      ? 'No matching duplicate products'
                      : 'No duplicate products found'
                    : search.trim() || categoryFilter !== 'ALL' || subCategoryFilter !== 'ALL'
                      ? 'No matching products'
                      : 'No products yet'}
                </p>
                <p className="max-w-sm text-sm text-muted">
                  {isDuplicatesView
                    ? search.trim()
                      ? 'Try a different search term or clear the search to view all duplicates.'
                      : 'All active menu items in this outlet have unique names.'
                    : search.trim() || categoryFilter !== 'ALL' || subCategoryFilter !== 'ALL'
                      ? 'Try a different search term or pick another category.'
                      : canEdit
                        ? 'Add your first product or import a menu spreadsheet.'
                        : 'No menu products are available for this outlet.'}
                </p>
                <div className="mt-1 flex flex-wrap justify-center gap-2">
                  {search.trim() || categoryFilter !== 'ALL' || subCategoryFilter !== 'ALL' ? (
                    <Button
                      type="button"
                      variant="outline"
                      onClick={() => {
                        setSearch('');
                        setCategoryFilter('ALL');
                        setSubCategoryFilter('ALL');
                      }}
                    >
                      Clear filters
                    </Button>
                  ) : null}
                  {canEdit ? (
                    <Button type="button" onClick={openCreateForm} disabled={categories.length === 0}>
                      <Plus aria-hidden="true" className="size-4" />
                      New product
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
                      across {filteredItems.length} active items. Archive extra copies individually
                      or select multiple rows to bulk archive.
                    </span>
                  </div>
                ) : null}
                <table className="w-full border-collapse text-left text-sm">
                  <caption className="sr-only">
                    Menu items in {activeFilterLabel} ({filteredItems.length} items)
                  </caption>
                  <thead className="border-b border-border bg-surface-tint text-xs text-muted">
                    <tr>
                      {canEdit ? (
                        <th scope="col" className="w-11 px-4 py-3">
                          <input
                            type="checkbox"
                            aria-label="Select all visible products"
                            checked={allVisibleSelected}
                            onChange={(event) => toggleSelectAllVisible(event.target.checked)}
                            className="size-4 cursor-pointer rounded border-control accent-[var(--pos-accent)]"
                          />
                        </th>
                      ) : null}
                      <th scope="col" className="px-3 py-3 font-medium">
                        Menu
                      </th>
                      <th scope="col" className="px-3 py-3 text-right font-medium">
                        Price
                      </th>
                      <th scope="col" className="hidden px-3 py-3 font-medium sm:table-cell">
                        Stock
                      </th>
                      <th scope="col" className="px-3 py-3 font-medium">
                        Active
                      </th>
                      <th scope="col" className="w-[1%] whitespace-nowrap px-4 py-3 text-right font-medium">
                        Actions
                      </th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border">
                    {filteredItems.map((item) => {
                      const multi = item.variants.length > 1;
                      const expanded = expandedItems.has(item.id);
                      const anyEnabled = item.variants.some((v) => v.enabled);
                      const anyTracked = item.variants.some((v) => v.stockPolicy === 'TRACKED');
                      const isToggling = togglingId === item.id;
                      const primaryVariant = item.variants[0];
                      const groupHeader = isDuplicatesView
                        ? duplicateGroupStartById.get(item.id)
                        : undefined;

                      return (
                        <Fragment key={item.id}>
                          {groupHeader ? (
                            <tr className="bg-surface-tint/90">
                              <td
                                colSpan={canEdit ? 6 : 5}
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
                                {(item.optionGroups?.length ?? 0) > 0 ? (
                                  <span
                                    title={`Selections: ${item.optionGroups!.map((g) => g.name).join(', ')}`}
                                    aria-label={`Has ${item.optionGroups!.length} selection ${item.optionGroups!.length === 1 ? 'group' : 'groups'}`}
                                    className="inline-flex items-center gap-1 rounded-full bg-accent-soft px-1.5 py-0.5 text-[0.7rem] font-semibold text-accent"
                                  >
                                    <Layers aria-hidden="true" className="size-3" />
                                    <span>{item.optionGroups!.length}</span>
                                  </span>
                                ) : null}
                                {item.code ? (
                                  <span className="rounded-md border border-border bg-surface-tint px-1.5 py-0.5 font-mono text-[0.7rem] text-muted">
                                    {item.code}
                                  </span>
                                ) : null}
                                {multi ? (
                                  <button
                                    type="button"
                                    onClick={() => toggleExpandItem(item.id)}
                                    aria-expanded={expanded}
                                    className="inline-flex cursor-pointer items-center gap-1 rounded-full bg-accent-soft px-2 py-0.5 text-xs font-medium text-accent hover:opacity-85"
                                  >
                                    {item.variants.length} variants
                                    {expanded ? (
                                      <ChevronDown aria-hidden="true" className="size-3" />
                                    ) : (
                                      <ChevronRight aria-hidden="true" className="size-3" />
                                    )}
                                  </button>
                                ) : null}
                                {item.archived ? <Badge tone="warning">Archived</Badge> : null}
                              </div>
                              <p className="mt-0.5 text-xs text-muted">
                                {categoryNames.get(item.categoryId) ?? 'Uncategorized'}
                                {item.description ? ` · ${item.description}` : ''}
                              </p>
                            </td>

                            <td className="pos-tabular whitespace-nowrap px-3 py-3 text-right align-middle font-semibold text-text">
                              {priceRangeLabel(item.variants, currency, exponent)}
                            </td>

                            <td className="hidden whitespace-nowrap px-3 py-3 align-middle sm:table-cell">
                              <Badge tone={anyTracked ? 'accent' : 'neutral'}>
                                {anyTracked ? 'Tracked' : 'Untracked'}
                              </Badge>
                            </td>

                            <td className="whitespace-nowrap px-3 py-3 align-middle">
                              <button
                                type="button"
                                role="switch"
                                aria-checked={anyEnabled}
                                aria-label={`Toggle ${item.name} availability`}
                                disabled={!canEdit || isToggling || item.archived}
                                onClick={() => void toggleItemEnabled(item)}
                                className={cn(
                                  'inline-flex min-h-11 items-center gap-2 text-xs font-medium transition-opacity disabled:cursor-not-allowed disabled:opacity-50',
                                  canEdit && !item.archived ? 'cursor-pointer' : '',
                                  anyEnabled ? 'text-success' : 'text-muted',
                                )}
                              >
                                <span
                                  aria-hidden="true"
                                  className={cn(
                                    'relative inline-block h-5 w-9 rounded-full transition-colors',
                                    anyEnabled ? 'bg-success' : 'bg-border',
                                  )}
                                >
                                  <span
                                    className={cn(
                                      'absolute top-0.5 block size-4 rounded-full bg-surface shadow-xs transition-all',
                                      anyEnabled ? 'left-4.5' : 'left-0.5',
                                    )}
                                  />
                                </span>
                                <span className="hidden lg:inline">
                                  {anyEnabled ? 'On' : 'Off'}
                                </span>
                              </button>
                            </td>

                            <td className="whitespace-nowrap px-4 py-3 text-right align-middle">
                              <div className="inline-flex items-center justify-end gap-1">
                                {!multi && primaryVariant ? (
                                  <Button
                                    type="button"
                                    variant="ghost"
                                    size="sm"
                                    aria-label={`Recipe for ${item.name}`}
                                    title="Recipe"
                                    onClick={() => setRecipeTarget(primaryVariant)}
                                  >
                                    <Link2 aria-hidden="true" className="size-4" />
                                    <span className="hidden xl:inline">Recipe</span>
                                  </Button>
                                ) : null}
                                {canEdit ? (
                                  <>
                                    <Button
                                      type="button"
                                      variant="outline"
                                      size="sm"
                                      onClick={() => openEditForm(item)}
                                    >
                                      <Pencil aria-hidden="true" className="size-3.5" />
                                      Edit
                                    </Button>
                                    {item.archived ? (
                                      <>
                                        <Button
                                          type="button"
                                          variant="outline"
                                          size="sm"
                                          disabled={unarchivingId === item.id || deleting}
                                          onClick={() => void unarchiveItem(item)}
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
                                    )}
                                  </>
                                ) : null}
                              </div>
                            </td>
                          </tr>

                          {multi && expanded
                            ? item.variants.map((variant) => (
                                <tr
                                  key={variant.id}
                                  className="bg-surface-tint/60 text-xs text-muted"
                                >
                                  {canEdit ? <td /> : null}
                                  <td className="px-3 py-2 pl-7">
                                    <span className="font-medium text-text">{variant.name}</span>
                                    {variant.stockPolicy === 'TRACKED' &&
                                    variant.availableUnits !== null ? (
                                      <span className="ml-2">
                                        · {variant.availableUnits} available
                                      </span>
                                    ) : null}
                                  </td>
                                  <td className="pos-tabular whitespace-nowrap px-3 py-2 text-right font-semibold text-text">
                                    {formatMoney(variant.priceMinor, currency || 'IDR', exponent)}
                                  </td>
                                  <td className="hidden px-3 py-2 sm:table-cell">
                                    {variant.stockPolicy === 'TRACKED' ? 'Tracked' : 'Untracked'}
                                  </td>
                                  <td className="px-3 py-2">
                                    <button
                                      type="button"
                                      disabled={!canEdit || togglingId === variant.id}
                                      onClick={() =>
                                        void toggleVariantEnabled(variant, !variant.enabled)
                                      }
                                      className={cn(
                                        'cursor-pointer font-medium hover:underline disabled:cursor-not-allowed disabled:opacity-50',
                                        variant.enabled ? 'text-success' : 'text-muted',
                                      )}
                                    >
                                      {variant.enabled ? 'Enabled' : 'Disabled'}
                                    </button>
                                  </td>
                                  <td className="px-4 py-2 text-right">
                                    <Button
                                      type="button"
                                      variant="ghost"
                                      size="sm"
                                      onClick={() => setRecipeTarget(variant)}
                                    >
                                      <Link2 aria-hidden="true" className="size-3.5" />
                                      Recipe
                                    </Button>
                                  </td>
                                </tr>
                              ))
                            : null}
                        </Fragment>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}

            {/* Floating Bottom Action Pill portaled to document.body so ancestor transforms never trap position:fixed */}
            {canEdit && selectedIds.size > 0 && typeof document !== 'undefined'
              ? createPortal(
                  <div
                    role="region"
                    aria-label="Bulk actions"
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
                        <>
                          <Button
                            type="button"
                            size="sm"
                            variant="outline"
                            disabled={bulkBusy}
                            onClick={() => void runBulkToggle(true)}
                          >
                            Enable
                          </Button>
                          <Button
                            type="button"
                            size="sm"
                            variant="outline"
                            disabled={bulkBusy}
                            onClick={() => void runBulkToggle(false)}
                          >
                            Disable
                          </Button>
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
                        </>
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
            {(!isDuplicatesView && menuQuery.hasNextPage) || filteredItems.length > 0 ? (
              <div className="flex flex-wrap items-center justify-between gap-3 border-t border-border px-4 py-3">
                <span className="pos-tabular text-xs text-muted">
                  Showing {filteredItems.length}{' '}
                  {filteredItems.length === 1 ? 'item' : 'items'}
                </span>
                <div className="flex flex-wrap items-center gap-2">
                  {!isDuplicatesView && menuQuery.hasNextPage ? (
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      onClick={() => void menuQuery.fetchNextPage()}
                      disabled={menuQuery.isFetchingNextPage}
                    >
                      {menuQuery.isFetchingNextPage ? 'Loading more…' : 'Load more products'}
                    </Button>
                  ) : null}
                  {filteredItems.length > 0 ? (
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      onClick={() => window.scrollTo({ top: 0, behavior: 'smooth' })}
                    >
                      <ArrowUp aria-hidden="true" className="size-3.5" />
                      Back to top
                    </Button>
                  ) : null}
                </div>
              </div>
            ) : null}
          </div>
        </div>
      </div>

      {archivedCount > 0 ? (
        <p className="text-xs text-muted">
          {archivedCount} archived {archivedCount === 1 ? 'product is' : 'products are'} shown here
          for owner reference and hidden from cashiers.
        </p>
      ) : null}

      <Drawer
        open={formOpen}
        title={editing ? `Edit ${editing.name}` : 'New product'}
        description={
          editing
            ? 'Update product details, pricing, and variant availability.'
            : 'Add a new item with at least one variant.'
        }
        onClose={closeForm}
        size="xl"
      >
        <MenuForm
          key={editing?.id ?? 'create'}
          categories={categories}
          menu={editing ?? undefined}
          outletId={outletId}
          availableTemplates={optionGroupsQuery.data ?? []}
          onTemplatesChanged={() => {
            void queryClient.invalidateQueries({ queryKey: ['option-groups', outletId] });
            void queryClient.invalidateQueries({ queryKey: ['catalog-menu', outletId] });
          }}
          currency={currency}
          exponent={exponent}
          saving={saving}
          error={formError}
          onDirtyChange={setFormDirty}
          onSubmit={(values) => void submitProduct(values)}
          onCancel={closeForm}
        />
      </Drawer>

      <OptionTemplatesDrawer
        open={optionTemplatesOpen}
        outletId={outletId}
        templates={optionGroupsQuery.data ?? []}
        currency={currency}
        exponent={exponent}
        onClose={() => setOptionTemplatesOpen(false)}
        onChanged={(message) => {
          setFeedback({ tone: 'success', message });
          void queryClient.invalidateQueries({ queryKey: ['option-groups', outletId] });
          void queryClient.invalidateQueries({ queryKey: ['catalog-menu', outletId] });
        }}
      />

      <ConfirmDialog
        open={discardConfirmOpen}
        destructive
        title="Discard unsaved product changes?"
        description="Your edits to this product have not been saved yet."
        confirmLabel="Discard changes"
        cancelLabel="Keep editing"
        onConfirm={forceCloseForm}
        onCancel={() => setDiscardConfirmOpen(false)}
      />

      <CategoryManagerDrawer
        open={categoryManagerOpen}
        outletId={outletId}
        categories={categories}
        onClose={() => setCategoryManagerOpen(false)}
        onChanged={(message, deletedId) => {
          if (deletedId && categoryFilter === deletedId) {
            setCategoryFilter('ALL');
            setSubCategoryFilter('ALL');
          }
          if (deletedId && subCategoryFilter === deletedId) {
            setSubCategoryFilter('ALL');
          }
          setFeedback({ tone: 'success', message });
          void queryClient.invalidateQueries({ queryKey: ['catalog-categories', outletId] });
        }}
      />

      <MenuImportDrawer
        open={importOpen}
        outletId={outletId}
        currency={currency}
        exponent={exponent}
        onClose={() => setImportOpen(false)}
        onImported={(result) => {
          setImportOpen(false);
          setFeedback({
            tone: 'success',
            message: `Imported "${result.sheetName}": ${result.summary.itemsCreated} created, ${result.summary.itemsUpdated} updated (${result.summary.categoriesCreated} categories, ${result.summary.subCategoriesCreated} sub-categories).`,
          });
          void queryClient.invalidateQueries({ queryKey: ['catalog-categories', outletId] });
          void queryClient.invalidateQueries({ queryKey: ['catalog-menu', outletId] });
          void queryClient.invalidateQueries({ queryKey: ['catalog-menu-duplicates', outletId] });
        }}
      />

      <ConfirmDialog
        open={Boolean(archiveTarget)}
        destructive
        title={`Archive "${archiveTarget?.name ?? 'product'}"?`}
        description="Archived products are hidden from cashiers, while past receipts and sales history remain intact."
        confirmLabel="Archive product"
        busyLabel="Archiving…"
        busy={archiving}
        onConfirm={() => void archiveMenu()}
        onCancel={() => {
          if (!archiving) {
            setArchiveTarget(null);
          }
        }}
      />

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        destructive
        title={`Delete "${deleteTarget?.name ?? 'product'}" permanently?`}
        description="This action cannot be undone. The product, its pricing, and its linked selection groups will be permanently removed."
        confirmLabel="Delete permanently"
        busyLabel="Deleting…"
        busy={deleting}
        onConfirm={() => void deleteItemPermanently()}
        onCancel={() => {
          if (!deleting) {
            setDeleteTarget(null);
          }
        }}
      />

      <ConfirmDialog
        open={bulkArchiveConfirmOpen}
        destructive
        title={`Archive ${selectedIds.size} ${selectedIds.size === 1 ? 'item' : 'items'}?`}
        description="Selected items will be hidden from cashiers and moved to Archived, where you can unarchive or permanently delete them later."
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
        title={`Delete ${selectedIds.size} archived ${selectedIds.size === 1 ? 'item' : 'items'} permanently?`}
        description="This action cannot be undone. Selected archived items will be permanently removed. Items with past order history will be skipped."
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

      {recipeTarget ? (
        <RecipeDialog
          open={Boolean(recipeTarget)}
          outletId={outletId}
          variant={recipeTarget}
          onClose={() => setRecipeTarget(null)}
          onSaved={(message) => {
            setFeedback({ tone: 'success', message });
            void queryClient.invalidateQueries({ queryKey: ['catalog-menu', outletId] });
          }}
        />
      ) : null}
    </div>
  );
}
