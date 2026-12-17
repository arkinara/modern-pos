'use client';

import { CircleAlert, FileSpreadsheet, Upload } from 'lucide-react';
import { useId, useState } from 'react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Drawer } from '@/components/ui/drawer';
import { importMenuSheet, type MenuImportResult } from '@/lib/api';
import { formatMoney } from '@/lib/reporting';

function arrayBufferToBase64(buffer: ArrayBuffer): string {
  const bytes = new Uint8Array(buffer);
  let binary = '';
  const chunkSize = 0x8000;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunkSize));
  }
  return btoa(binary);
}

export function MenuImportDrawer({
  open,
  outletId,
  currency,
  exponent,
  onClose,
  onImported,
}: {
  open: boolean;
  outletId: string;
  currency: string;
  exponent: number;
  onClose: () => void;
  onImported: (result: MenuImportResult) => void;
}) {
  const fieldId = useId();
  const [fileName, setFileName] = useState<string>('');
  const [contentBase64, setContentBase64] = useState<string>('');
  const [sheetName, setSheetName] = useState<string>('');
  const [preview, setPreview] = useState<MenuImportResult | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  function reset(): void {
    setFileName('');
    setContentBase64('');
    setSheetName('');
    setPreview(null);
    setError(null);
  }

  function handleClose(): void {
    if (busy) {
      return;
    }
    reset();
    onClose();
  }

  async function runPreview(name: string, base64: string, requestedSheet?: string): Promise<void> {
    setBusy(true);
    setError(null);
    try {
      const result = await importMenuSheet(outletId, {
        fileName: name,
        contentBase64: base64,
        sheetName: requestedSheet || undefined,
        dryRun: true,
      });
      setPreview(result);
      setSheetName(result.sheetName);
    } catch (err) {
      setPreview(null);
      setError(err instanceof Error ? err.message : 'Could not read spreadsheet.');
    } finally {
      setBusy(false);
    }
  }

  async function handleFileChange(event: React.ChangeEvent<HTMLInputElement>): Promise<void> {
    const file = event.target.files?.[0];
    if (!file) {
      return;
    }
    setFileName(file.name);
    const buffer = await file.arrayBuffer();
    const base64 = arrayBufferToBase64(buffer);
    setContentBase64(base64);
    await runPreview(file.name, base64);
  }

  async function handleCommit(): Promise<void> {
    if (!fileName || !contentBase64) {
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const result = await importMenuSheet(outletId, {
        fileName,
        contentBase64,
        sheetName: sheetName || undefined,
        dryRun: false,
      });
      reset();
      onImported(result);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not import spreadsheet.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <Drawer
      open={open}
      title="Import menu sheet"
      description="Upload an Excel (.xlsx) or CSV sheet to import categories, sub-categories, and menu items."
      onClose={handleClose}
      size="xl"
    >
      <div className="flex flex-col gap-5">
        <div className="flex flex-col gap-2">
          <label className="text-sm font-medium text-text" htmlFor={`${fieldId}-file`}>
            Spreadsheet file (.xlsx or .csv)
          </label>
          <input
            id={`${fieldId}-file`}
            type="file"
            accept=".xlsx,.csv,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet,text/csv"
            disabled={busy}
            onChange={(event) => void handleFileChange(event)}
            className="block w-full cursor-pointer rounded-control border border-control bg-surface px-3 py-2.5 text-sm text-text file:mr-3 file:cursor-pointer file:rounded-control file:border-0 file:bg-surface-muted file:px-3 file:py-1.5 file:text-xs file:font-semibold file:text-text"
          />
          <p className="text-xs text-muted">
            Supports Master Menu workbooks (Category → Sub Category → Menu, Code, Price, Tax,
            Service Charge). Defaults to the &ldquo;Test Data&rdquo; sheet when present.
          </p>
        </div>

        {preview && preview.availableSheets.length > 1 ? (
          <div className="flex flex-col gap-2">
            <label className="text-sm font-medium text-text" htmlFor={`${fieldId}-sheet`}>
              Worksheet
            </label>
            <select
              id={`${fieldId}-sheet`}
              className="h-11 w-full max-w-xs rounded-control border border-control bg-surface px-3 text-sm text-text"
              value={sheetName}
              disabled={busy}
              onChange={(event) => {
                const nextSheet = event.target.value;
                setSheetName(nextSheet);
                void runPreview(fileName, contentBase64, nextSheet);
              }}
            >
              {preview.availableSheets.map((name) => (
                <option key={name} value={name}>
                  {name}
                </option>
              ))}
            </select>
          </div>
        ) : null}

        {error ? (
          <div
            role="alert"
            className="flex items-start gap-3 rounded-control bg-danger-soft px-4 py-3 text-sm text-danger"
          >
            <CircleAlert aria-hidden="true" className="mt-0.5 size-5 shrink-0" />
            <span>{error}</span>
          </div>
        ) : null}

        {preview ? (
          <>
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
              <div className="rounded-surface border border-border bg-surface p-3">
                <p className="text-xs text-muted">Rows ready</p>
                <p className="pos-tabular mt-1 text-xl font-semibold text-text">
                  {preview.summary.totalRows}
                </p>
              </div>
              <div className="rounded-surface border border-border bg-surface p-3">
                <p className="text-xs text-muted">New categories / sub</p>
                <p className="pos-tabular mt-1 text-xl font-semibold text-text">
                  {preview.summary.categoriesCreated} / {preview.summary.subCategoriesCreated}
                </p>
              </div>
              <div className="rounded-surface border border-border bg-surface p-3">
                <p className="text-xs text-muted">Create / Update items</p>
                <p className="pos-tabular mt-1 text-xl font-semibold text-text">
                  {preview.summary.itemsCreated} / {preview.summary.itemsUpdated}
                </p>
              </div>
              <div className="rounded-surface border border-border bg-surface p-3">
                <p className="text-xs text-muted">Skipped (dup / invalid)</p>
                <p className="pos-tabular mt-1 text-xl font-semibold text-text">
                  {preview.summary.skippedDuplicates} / {preview.summary.skippedInvalid}
                </p>
              </div>
            </div>

            {preview.warnings.length > 0 ? (
              <div className="rounded-control bg-warning-soft px-4 py-3 text-xs text-warning">
                <p className="font-semibold">
                  Notes ({preview.warnings.length}
                  {preview.warnings.length >= 50 ? '+' : ''})
                </p>
                <ul className="mt-1 list-disc space-y-0.5 pl-4">
                  {preview.warnings.slice(0, 6).map((warning) => (
                    <li key={warning}>{warning}</li>
                  ))}
                </ul>
              </div>
            ) : null}

            <div className="overflow-x-auto rounded-surface border border-border bg-surface">
              <table className="w-full border-collapse text-left text-xs">
                <caption className="sr-only">
                  Preview of first {preview.preview.length} rows from {preview.sheetName}
                </caption>
                <thead className="border-b border-border bg-surface-tint text-muted">
                  <tr>
                    <th scope="col" className="px-3 py-2 font-medium">
                      Code
                    </th>
                    <th scope="col" className="px-3 py-2 font-medium">
                      Category › Sub-category › Menu
                    </th>
                    <th scope="col" className="px-3 py-2 text-right font-medium">
                      Price
                    </th>
                    <th scope="col" className="px-3 py-2 font-medium">
                      Tax / Service
                    </th>
                    <th scope="col" className="px-3 py-2 font-medium">
                      Action
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border">
                  {preview.preview.map((row) => (
                    <tr key={`${row.rowNumber}-${row.code ?? row.name}`}>
                      <td className="px-3 py-2 font-mono text-muted">{row.code ?? '—'}</td>
                      <td className="px-3 py-2 text-text">
                        <span className="text-muted">
                          {row.category}
                          {row.subCategory ? ` › ${row.subCategory}` : ''} ›{' '}
                        </span>
                        <span className="font-medium">{row.name}</span>
                      </td>
                      <td className="pos-tabular px-3 py-2 text-right font-medium text-text">
                        {formatMoney(row.priceMinor, currency || 'IDR', exponent)}
                      </td>
                      <td className="px-3 py-2 text-muted">
                        {row.taxable ? 'Tax' : 'No tax'} · {row.serviceChargeable ? 'Svc' : 'No svc'}
                      </td>
                      <td className="px-3 py-2">
                        <Badge tone={row.action === 'create' ? 'success' : 'accent'}>
                          {row.action === 'create' ? 'Create' : 'Update'}
                        </Badge>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            {preview.summary.totalRows > preview.preview.length ? (
              <p className="text-xs text-muted">
                Showing first {preview.preview.length} of {preview.summary.totalRows} rows.
              </p>
            ) : null}
          </>
        ) : (
          <div className="flex flex-col items-center justify-center gap-2 rounded-surface border border-dashed border-border bg-surface-tint px-6 py-10 text-center text-sm text-muted">
            <FileSpreadsheet aria-hidden="true" className="size-8 text-muted" />
            <p>Choose an Excel (.xlsx) or CSV file to preview the import before saving.</p>
          </div>
        )}

        <div className="flex flex-wrap items-center gap-3 border-t border-border pt-4">
          <Button
            type="button"
            disabled={!preview || preview.summary.totalRows === 0 || busy}
            onClick={() => void handleCommit()}
          >
            <Upload aria-hidden="true" className="size-4" />
            {busy
              ? 'Importing…'
              : preview
                ? `Import ${preview.summary.totalRows} items`
                : 'Import items'}
          </Button>
          <Button type="button" variant="outline" disabled={busy} onClick={handleClose}>
            Cancel
          </Button>
        </div>
      </div>
    </Drawer>
  );
}
