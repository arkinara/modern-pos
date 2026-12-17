'use client';

import { Layers, Pencil, Plus, Trash2 } from 'lucide-react';
import { useState } from 'react';
import { ConfirmDialog } from '@/components/confirm-dialog';
import { OptionGroupEditor } from '@/components/option-group-editor';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Drawer } from '@/components/ui/drawer';
import {
  createOptionGroup,
  deleteOptionGroup,
  updateOptionGroup,
  type OptionGroup,
  type OptionGroupCreatePayload,
  type OptionGroupUpdatePayload,
} from '@/lib/api';
import { formatMoney } from '@/lib/reporting';

export function OptionTemplatesDrawer({
  open,
  outletId,
  templates,
  currency = '',
  exponent = 0,
  onClose,
  onChanged,
}: {
  open: boolean;
  outletId: string;
  templates: OptionGroup[];
  currency?: string;
  exponent?: number;
  onClose: () => void;
  onChanged: (message: string) => void;
}) {
  const [creating, setCreating] = useState(false);
  const [editing, setEditing] = useState<OptionGroup | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<OptionGroup | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleCreate(payload: OptionGroupCreatePayload): Promise<void> {
    setBusy(true);
    setError(null);
    try {
      const created = await createOptionGroup(outletId, { ...payload, isTemplate: true });
      setCreating(false);
      onChanged(`Created template "${created.name}".`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not create selection template.');
    } finally {
      setBusy(false);
    }
  }

  async function handleUpdate(groupId: string, payload: OptionGroupUpdatePayload): Promise<void> {
    setBusy(true);
    setError(null);
    try {
      const updated = await updateOptionGroup(outletId, groupId, {
        ...payload,
        scope: 'ALL_LINKED',
      });
      setEditing(null);
      onChanged(`Updated template "${updated.name}".`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not update selection template.');
    } finally {
      setBusy(false);
    }
  }

  async function handleDelete(): Promise<void> {
    if (!deleteTarget) {
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const targetName = deleteTarget.name;
      await deleteOptionGroup(outletId, deleteTarget.id);
      setDeleteTarget(null);
      onChanged(`Deleted template "${targetName}".`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not delete selection template.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <Drawer
        open={open}
        title="Selection templates"
        description="Reusable option groups (e.g. Pilihan Mie, Level Pedas) that can be attached to any menu."
        onClose={() => {
          if (!busy) {
            setCreating(false);
            setEditing(null);
            setError(null);
            onClose();
          }
        }}
        size="lg"
      >
        <div className="flex flex-col gap-4">
          {!creating && !editing ? (
            <div className="flex items-center justify-between gap-3">
              <p className="text-sm text-muted">
                {templates.length} reusable {templates.length === 1 ? 'template' : 'templates'}
              </p>
              <Button
                type="button"
                size="sm"
                onClick={() => {
                  setError(null);
                  setCreating(true);
                }}
              >
                <Plus aria-hidden="true" className="size-4" />
                New template
              </Button>
            </div>
          ) : null}

          {creating ? (
            <OptionGroupEditor
              currency={currency}
              exponent={exponent}
              busy={busy}
              error={error}
              onSaveCreate={handleCreate}
              onCancel={() => {
                setCreating(false);
                setError(null);
              }}
            />
          ) : null}

          {editing ? (
            <OptionGroupEditor
              key={editing.id}
              initial={editing}
              currency={currency}
              exponent={exponent}
              busy={busy}
              error={error}
              onSaveUpdate={handleUpdate}
              onCancel={() => {
                setEditing(null);
                setError(null);
              }}
            />
          ) : null}

          {templates.length === 0 && !creating ? (
            <div className="flex flex-col items-center gap-3 rounded-surface border border-dashed border-border bg-surface p-8 text-center">
              <Layers aria-hidden="true" className="size-8 text-muted" strokeWidth={1.5} />
              <div>
                <p className="text-sm font-semibold text-text">No selection templates yet</p>
                <p className="mt-1 text-xs text-muted">
                  Create groups like &ldquo;Pilihan Mie&rdquo; or &ldquo;Level Pedas&rdquo; once and
                  reuse them across your menu.
                </p>
              </div>
              <Button type="button" size="sm" onClick={() => setCreating(true)}>
                <Plus aria-hidden="true" className="size-4" />
                Create first template
              </Button>
            </div>
          ) : (
            <div className="flex flex-col gap-3">
              {templates.map((group) => (
                <div
                  key={group.id}
                  className="flex flex-col gap-3 rounded-surface border border-border bg-surface p-4"
                >
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div>
                      <div className="flex flex-wrap items-center gap-2">
                        <h3 className="text-sm font-semibold text-text">{group.name}</h3>
                        <Badge tone="neutral">
                          {group.selectionType === 'SINGLE' ? 'Single choice' : 'Multiple choice'}
                        </Badge>
                        {group.required ? <Badge tone="accent">Required</Badge> : null}
                      </div>
                      <p className="mt-1 text-xs text-muted">
                        Used by {group.linkedMenuCount}{' '}
                        {group.linkedMenuCount === 1 ? 'menu' : 'menus'}
                      </p>
                    </div>
                    <div className="flex items-center gap-1">
                      <Button
                        type="button"
                        variant="ghost"
                        size="sm"
                        onClick={() => {
                          setCreating(false);
                          setError(null);
                          setEditing(group);
                        }}
                      >
                        <Pencil aria-hidden="true" className="size-3.5" />
                        Edit
                      </Button>
                      <Button
                        type="button"
                        variant="ghost"
                        size="sm"
                        className="text-muted hover:bg-danger-soft hover:text-danger"
                        onClick={() => setDeleteTarget(group)}
                      >
                        <Trash2 aria-hidden="true" className="size-3.5" />
                      </Button>
                    </div>
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {group.options.map((opt) => (
                      <span
                        key={opt.id}
                        className="pos-tabular inline-flex items-center gap-1 rounded-full border border-border bg-surface-tint px-2.5 py-1 text-xs text-text"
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
          )}
        </div>
      </Drawer>

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        destructive
        title={`Delete "${deleteTarget?.name ?? 'template'}"?`}
        description={
          deleteTarget && deleteTarget.linkedMenuCount > 0
            ? `This will remove "${deleteTarget.name}" from ${deleteTarget.linkedMenuCount} linked ${deleteTarget.linkedMenuCount === 1 ? 'menu' : 'menus'}. Past receipts stay unchanged.`
            : 'This selection template will be removed.'
        }
        confirmLabel="Delete template"
        busyLabel="Deleting..."
        busy={busy}
        onConfirm={() => void handleDelete()}
        onCancel={() => {
          if (!busy) {
            setDeleteTarget(null);
          }
        }}
      />
    </>
  );
}
