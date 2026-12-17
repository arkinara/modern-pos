'use client';

import { Check, CircleAlert, CornerDownRight, Pencil, Plus, Trash2, X } from 'lucide-react';
import { useId, useState } from 'react';
import { ConfirmDialog } from '@/components/confirm-dialog';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Drawer } from '@/components/ui/drawer';
import {
  createManagedCategory,
  deleteManagedCategory,
  updateManagedCategory,
  type ManagedCategory,
} from '@/lib/api';

export function CategoryManagerDrawer({
  open,
  outletId,
  categories,
  onClose,
  onChanged,
}: {
  open: boolean;
  outletId: string;
  categories: ManagedCategory[];
  onClose: () => void;
  onChanged: (message: string, deletedId?: string) => void;
}) {
  const fieldId = useId();
  const [newName, setNewName] = useState('');
  const [newParentId, setNewParentId] = useState('');
  const [creating, setCreating] = useState(false);

  const [editingId, setEditingId] = useState<string | null>(null);
  const [editingName, setEditingName] = useState('');
  const [savingId, setSavingId] = useState<string | null>(null);

  const [deleteTarget, setDeleteTarget] = useState<ManagedCategory | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const topLevel = categories.filter((cat) => !cat.parentId);
  const childrenByParent = new Map<string, ManagedCategory[]>();
  for (const cat of categories) {
    if (cat.parentId) {
      const list = childrenByParent.get(cat.parentId) ?? [];
      list.push(cat);
      childrenByParent.set(cat.parentId, list);
    }
  }

  async function handleCreate(event: React.FormEvent): Promise<void> {
    event.preventDefault();
    const trimmed = newName.trim();
    if (!trimmed) {
      setError('Category name is required.');
      return;
    }
    setCreating(true);
    setError(null);
    try {
      await createManagedCategory(outletId, {
        name: trimmed,
        ...(newParentId ? { parentId: newParentId } : {}),
      });
      setNewName('');
      setNewParentId('');
      onChanged(newParentId ? `Sub-category "${trimmed}" created.` : `Category "${trimmed}" created.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not create category.');
    } finally {
      setCreating(false);
    }
  }

  async function handleRename(category: ManagedCategory): Promise<void> {
    const trimmed = editingName.trim();
    if (!trimmed) {
      setError('Category name is required.');
      return;
    }
    setSavingId(category.id);
    setError(null);
    try {
      await updateManagedCategory(outletId, category.id, { name: trimmed });
      setEditingId(null);
      setEditingName('');
      onChanged(`Renamed "${category.name}" to "${trimmed}".`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not rename category.');
    } finally {
      setSavingId(null);
    }
  }

  async function handleDelete(): Promise<void> {
    if (!deleteTarget) {
      return;
    }
    setDeleting(true);
    setError(null);
    try {
      await deleteManagedCategory(outletId, deleteTarget.id);
      const removed = deleteTarget;
      setDeleteTarget(null);
      onChanged(`Deleted "${removed.name}".`, removed.id);
    } catch (err) {
      setDeleteTarget(null);
      setError(err instanceof Error ? err.message : 'Could not delete category.');
    } finally {
      setDeleting(false);
    }
  }

  function renderRow(cat: ManagedCategory, isChild: boolean) {
    const childCount = (childrenByParent.get(cat.id) ?? []).length;
    const itemCount = cat.menuCount ?? 0;
    const canDelete = itemCount === 0 && childCount === 0;
    const isEditing = editingId === cat.id;

    return (
      <li
        key={cat.id}
        className={`flex flex-wrap items-center justify-between gap-2 px-3 py-2.5 ${
          isChild ? 'bg-surface-tint pl-8' : 'bg-surface'
        }`}
      >
        <div className="flex min-w-0 flex-1 items-center gap-2">
          {isChild ? (
            <CornerDownRight aria-hidden="true" className="size-3.5 shrink-0 text-muted" />
          ) : null}
          {isEditing ? (
            <input
              aria-label={`Rename ${cat.name}`}
              className="h-9 min-w-0 flex-1 rounded-control border border-control bg-surface px-2.5 text-sm text-text"
              maxLength={200}
              value={editingName}
              onChange={(event) => setEditingName(event.target.value)}
              onKeyDown={(event) => {
                if (event.key === 'Enter') {
                  event.preventDefault();
                  void handleRename(cat);
                } else if (event.key === 'Escape') {
                  setEditingId(null);
                }
              }}
            />
          ) : (
            <span className={`truncate text-sm ${isChild ? 'text-text' : 'font-semibold text-text'}`}>
              {cat.name}
            </span>
          )}
          {!isEditing ? (
            <Badge tone={itemCount === 0 ? 'neutral' : 'accent'}>
              {itemCount} {itemCount === 1 ? 'item' : 'items'}
            </Badge>
          ) : null}
        </div>

        <div className="flex shrink-0 items-center gap-1.5">
          {isEditing ? (
            <>
              <Button
                type="button"
                size="sm"
                disabled={savingId === cat.id}
                onClick={() => void handleRename(cat)}
              >
                <Check aria-hidden="true" className="size-3.5" />
                Save
              </Button>
              <Button
                type="button"
                size="sm"
                variant="outline"
                disabled={savingId === cat.id}
                onClick={() => setEditingId(null)}
              >
                <X aria-hidden="true" className="size-3.5" />
                Cancel
              </Button>
            </>
          ) : (
            <>
              <Button
                type="button"
                size="sm"
                variant="ghost"
                aria-label={`Rename ${cat.name}`}
                onClick={() => {
                  setEditingId(cat.id);
                  setEditingName(cat.name);
                  setError(null);
                }}
              >
                <Pencil aria-hidden="true" className="size-3.5" />
              </Button>
              <Button
                type="button"
                size="sm"
                variant="ghost"
                aria-label={`Delete ${cat.name}`}
                disabled={!canDelete}
                title={
                  canDelete
                    ? `Delete ${cat.name}`
                    : childCount > 0
                      ? 'Delete sub-categories first'
                      : 'Move or delete menu items in this category first'
                }
                onClick={() => {
                  setError(null);
                  setDeleteTarget(cat);
                }}
              >
                <Trash2
                  aria-hidden="true"
                  className={`size-3.5 ${canDelete ? 'text-danger' : 'text-muted opacity-40'}`}
                />
              </Button>
            </>
          )}
        </div>
      </li>
    );
  }

  return (
    <>
      <Drawer
        open={open}
        title="Manage categories"
        description="Create, rename, or delete empty categories and sub-categories."
        onClose={onClose}
        size="lg"
      >
        <div className="flex flex-col gap-5">
          <form
            onSubmit={(event) => void handleCreate(event)}
            className="flex flex-col gap-3 rounded-surface border border-border bg-surface-tint p-4"
          >
            <p className="text-sm font-semibold text-text">Add category or sub-category</p>
            <div className="grid gap-3 sm:grid-cols-2">
              <div className="flex flex-col gap-1.5">
                <label className="text-xs font-medium text-muted" htmlFor={`${fieldId}-name`}>
                  Name
                </label>
                <input
                  id={`${fieldId}-name`}
                  className="h-11 w-full rounded-control border border-control bg-surface px-3 text-sm text-text placeholder:text-muted"
                  placeholder="e.g. Foods or Mie"
                  maxLength={200}
                  value={newName}
                  onChange={(event) => setNewName(event.target.value)}
                />
              </div>
              <div className="flex flex-col gap-1.5">
                <label className="text-xs font-medium text-muted" htmlFor={`${fieldId}-parent`}>
                  Parent category (optional)
                </label>
                <select
                  id={`${fieldId}-parent`}
                  className="h-11 w-full rounded-control border border-control bg-surface px-3 text-sm text-text"
                  value={newParentId}
                  onChange={(event) => setNewParentId(event.target.value)}
                >
                  <option value="">None (top-level category)</option>
                  {topLevel.map((cat) => (
                    <option key={cat.id} value={cat.id}>
                      {cat.name}
                    </option>
                  ))}
                </select>
              </div>
            </div>
            <div>
              <Button type="submit" size="sm" disabled={creating}>
                <Plus aria-hidden="true" className="size-4" />
                {creating ? 'Adding…' : newParentId ? 'Add sub-category' : 'Add category'}
              </Button>
            </div>
          </form>

          {error ? (
            <div
              role="alert"
              className="flex items-start gap-2.5 rounded-control bg-danger-soft px-4 py-3 text-sm text-danger"
            >
              <CircleAlert aria-hidden="true" className="mt-0.5 size-4 shrink-0" />
              <span>{error}</span>
            </div>
          ) : null}

          <div className="flex flex-col gap-2">
            <p className="text-xs text-muted">
              Empty categories and sub-categories (`0 items`, no sub-categories) can be deleted.
            </p>
            {topLevel.length === 0 ? (
              <p className="rounded-surface border border-border bg-surface p-4 text-sm text-muted">
                No categories yet.
              </p>
            ) : (
              <ul className="divide-y divide-border overflow-hidden rounded-surface border border-border">
                {topLevel.map((parent) => (
                  <li key={parent.id} className="list-none">
                    <ul className="divide-y divide-border">
                      {renderRow(parent, false)}
                      {(childrenByParent.get(parent.id) ?? []).map((child) =>
                        renderRow(child, true),
                      )}
                    </ul>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </div>
      </Drawer>

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        destructive
        title={`Delete "${deleteTarget?.name ?? 'category'}"?`}
        description="This permanently removes this empty category. You can recreate it anytime."
        confirmLabel="Delete category"
        busyLabel="Deleting…"
        busy={deleting}
        onConfirm={() => void handleDelete()}
        onCancel={() => {
          if (!deleting) {
            setDeleteTarget(null);
          }
        }}
      />
    </>
  );
}
