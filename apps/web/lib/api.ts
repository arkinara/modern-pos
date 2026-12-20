import { createApiClient } from '@modern-pos/api-client';

export const apiBaseUrl = process.env.NEXT_PUBLIC_API_URL ?? 'http://localhost:4000';

let accessToken: string | null = null;
let unauthorizedHandler: (() => void) | null = null;

export function setAccessToken(token: string | null): void {
  accessToken = token;
}

export function setUnauthorizedHandler(handler: (() => void) | null): void {
  unauthorizedHandler = handler;
}

export const api = createApiClient({
  baseUrl: apiBaseUrl,
  credentials: 'include',
  getAccessToken: () => accessToken,
  onUnauthorized: () => unauthorizedHandler?.(),
});

/** Reads the double-submit CSRF cookie set by the web refresh flow. */
export function readCsrfToken(): string | null {
  if (typeof document === 'undefined') {
    return null;
  }

  const prefix = 'pos_csrf=';
  const match = document.cookie
    .split(';')
    .map((part) => part.trim())
    .find((part) => part.startsWith(prefix));

  if (!match) {
    return null;
  }

  return decodeURIComponent(match.slice(prefix.length));
}

export interface MenuImportPreviewRow {
  rowNumber: number;
  code: string | null;
  name: string;
  category: string;
  subCategory: string | null;
  priceMinor: number;
  taxable: boolean;
  serviceChargeable: boolean;
  active: boolean;
  action: 'create' | 'update';
}

export interface MenuImportSummary {
  totalRows: number;
  categoriesCreated: number;
  subCategoriesCreated: number;
  itemsCreated: number;
  itemsUpdated: number;
  skippedDuplicates: number;
  skippedInvalid: number;
}

export interface MenuImportResult {
  sheetName: string;
  availableSheets: string[];
  dryRun: boolean;
  summary: MenuImportSummary;
  preview: MenuImportPreviewRow[];
  warnings: string[];
}

export async function importMenuSheet(
  outletId: string,
  payload: {
    fileName: string;
    contentBase64: string;
    sheetName?: string;
    dryRun?: boolean;
  },
): Promise<MenuImportResult> {
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
  };
  if (accessToken) {
    headers.Authorization = `Bearer ${accessToken}`;
  }
  const csrf = readCsrfToken();
  if (csrf) {
    headers['X-CSRF-Token'] = csrf;
  }

  const response = await fetch(`${apiBaseUrl}/v1/outlets/${outletId}/menu/import`, {
    method: 'POST',
    credentials: 'include',
    headers,
    body: JSON.stringify(payload),
  });

  if (response.status === 401) {
    unauthorizedHandler?.();
  }

  if (!response.ok) {
    let message = `Import failed (${response.status}).`;
    try {
      const body = (await response.json()) as { error?: { message?: string }; message?: string };
      message = body.error?.message ?? body.message ?? message;
    } catch {
      // keep fallback message
    }
    throw new Error(message);
  }

  return (await response.json()) as MenuImportResult;
}

export interface ManagedCategory {
  id: string;
  name: string;
  parentId?: string | null;
  menuCount?: number;
  version: number;
  archived: boolean;
}

async function authedJsonRequest<T>(
  path: string,
  method: 'GET' | 'POST' | 'PATCH' | 'PUT' | 'DELETE',
  body?: unknown,
): Promise<T> {
  const headers: Record<string, string> = {};
  if (body !== undefined) {
    headers['Content-Type'] = 'application/json';
  }
  if (accessToken) {
    headers.Authorization = `Bearer ${accessToken}`;
  }
  const csrf = readCsrfToken();
  if (csrf) {
    headers['X-CSRF-Token'] = csrf;
  }

  const response = await fetch(`${apiBaseUrl}${path}`, {
    method,
    credentials: 'include',
    headers,
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });

  if (response.status === 401) {
    unauthorizedHandler?.();
  }

  if (!response.ok) {
    let message = `Request failed (${response.status}).`;
    try {
      const payload = (await response.json()) as { error?: { message?: string }; message?: string };
      message = payload.error?.message ?? payload.message ?? message;
    } catch {
      // keep fallback
    }
    throw new Error(message);
  }

  if (response.status === 204) {
    return undefined as T;
  }
  return (await response.json()) as T;
}

export function createManagedCategory(
  outletId: string,
  payload: { name: string; parentId?: string },
): Promise<ManagedCategory> {
  return authedJsonRequest<ManagedCategory>(`/v1/outlets/${outletId}/categories`, 'POST', payload);
}

export function updateManagedCategory(
  outletId: string,
  categoryId: string,
  payload: { name: string; parentId?: string | null },
): Promise<ManagedCategory> {
  return authedJsonRequest<ManagedCategory>(
    `/v1/outlets/${outletId}/categories/${categoryId}`,
    'PATCH',
    payload,
  );
}

export function deleteManagedCategory(outletId: string, categoryId: string): Promise<void> {
  return authedJsonRequest<void>(`/v1/outlets/${outletId}/categories/${categoryId}`, 'DELETE');
}

export function unarchiveMenu(
  outletId: string,
  menuId: string,
  revision: number,
): Promise<void> {
  return authedJsonRequest<void>(`/v1/outlets/${outletId}/menu/${menuId}/unarchive`, 'POST', {
    revision,
  });
}

export function deleteMenu(outletId: string, menuId: string): Promise<void> {
  return authedJsonRequest<void>(`/v1/outlets/${outletId}/menu/${menuId}`, 'DELETE');
}

export interface DuplicateMenuItem {
  id: string;
  code: string | null;
  name: string;
  description: string;
  categoryId: string;
  taxable: boolean;
  serviceChargeable: boolean;
  revision: number;
  archived: boolean;
  variants: {
    id: string;
    name: string;
    priceMinor: number;
    stockPolicy: 'UNTRACKED' | 'TRACKED';
    revision: number;
    enabled: boolean;
    availableUnits: number | null;
  }[];
  optionGroups: OptionGroup[];
}

export interface DuplicateMenuGroup {
  normalizedName: string;
  displayName: string;
  count: number;
  items: DuplicateMenuItem[];
}

export interface DuplicateMenuResponse {
  groups: DuplicateMenuGroup[];
  totalGroups: number;
  totalItems: number;
}

export function listDuplicateMenus(
  outletId: string,
  search?: string,
): Promise<DuplicateMenuResponse> {
  const params = new URLSearchParams();
  if (search?.trim()) {
    params.set('search', search.trim());
  }
  const suffix = params.size > 0 ? `?${params.toString()}` : '';
  return authedJsonRequest<DuplicateMenuResponse>(
    `/v1/outlets/${outletId}/menu/duplicates${suffix}`,
    'GET',
  );
}

export interface OptionGroupOption {
  id: string;
  name: string;
  priceDeltaMinor: number;
  sortOrder: number;
  active: boolean;
}

export interface OptionGroup {
  id: string;
  name: string;
  selectionType: 'SINGLE' | 'MULTIPLE';
  required: boolean;
  minSelect: number;
  maxSelect: number | null;
  isTemplate: boolean;
  linkedMenuCount: number;
  options: OptionGroupOption[];
}

export interface OptionGroupOptionPayload {
  id?: string;
  name: string;
  priceDeltaMinor: number;
  active?: boolean;
}

export interface OptionGroupCreatePayload {
  name: string;
  selectionType: 'SINGLE' | 'MULTIPLE';
  required: boolean;
  isTemplate?: boolean;
  options: OptionGroupOptionPayload[];
}

export interface OptionGroupUpdatePayload {
  name?: string;
  selectionType?: 'SINGLE' | 'MULTIPLE';
  required?: boolean;
  isTemplate?: boolean;
  options?: OptionGroupOptionPayload[];
  scope?: 'ALL_LINKED' | 'THIS_MENU_ONLY';
  menuId?: string;
}

export function listOptionGroups(outletId: string): Promise<OptionGroup[]> {
  return authedJsonRequest<OptionGroup[]>(`/v1/outlets/${outletId}/option-groups`, 'GET');
}

export function createOptionGroup(
  outletId: string,
  payload: OptionGroupCreatePayload,
): Promise<OptionGroup> {
  return authedJsonRequest<OptionGroup>(
    `/v1/outlets/${outletId}/option-groups`,
    'POST',
    payload,
  );
}

export function updateOptionGroup(
  outletId: string,
  groupId: string,
  payload: OptionGroupUpdatePayload,
): Promise<OptionGroup> {
  return authedJsonRequest<OptionGroup>(
    `/v1/outlets/${outletId}/option-groups/${groupId}`,
    'PATCH',
    payload,
  );
}

export function deleteOptionGroup(outletId: string, groupId: string): Promise<void> {
  return authedJsonRequest<void>(`/v1/outlets/${outletId}/option-groups/${groupId}`, 'DELETE');
}

export function setMenuOptionGroups(
  outletId: string,
  menuId: string,
  optionGroupIds: string[],
): Promise<OptionGroup[]> {
  return authedJsonRequest<OptionGroup[]>(
    `/v1/outlets/${outletId}/menu/${menuId}/option-groups`,
    'PUT',
    { optionGroupIds },
  );
}

export interface StockItemSummary {
  id: string;
  name: string;
  baseUnit: 'g' | 'ml' | 'each';
  quantityScale: number;
  reorderThreshold: string;
  quantity: string;
  version: number;
  archived?: boolean;
}

export interface DuplicateStockGroup {
  normalizedName: string;
  displayName: string;
  count: number;
  items: StockItemSummary[];
}

export interface DuplicateStockResponse {
  groups: DuplicateStockGroup[];
  totalGroups: number;
  totalItems: number;
}

export function listDuplicateStock(
  outletId: string,
  search?: string,
): Promise<DuplicateStockResponse> {
  const params = new URLSearchParams();
  if (search?.trim()) {
    params.set('search', search.trim());
  }
  const suffix = params.size > 0 ? `?${params.toString()}` : '';
  return authedJsonRequest<DuplicateStockResponse>(
    `/v1/outlets/${outletId}/stock/duplicates${suffix}`,
    'GET',
  );
}

export function updateStockItem(
  outletId: string,
  stockItemId: string,
  payload: { name: string; reorderThreshold: string },
): Promise<StockItemSummary> {
  return authedJsonRequest<StockItemSummary>(
    `/v1/outlets/${outletId}/stock/${stockItemId}`,
    'PATCH',
    payload,
  );
}

export function archiveStockItem(outletId: string, stockItemId: string): Promise<void> {
  return authedJsonRequest<void>(`/v1/outlets/${outletId}/stock/${stockItemId}/archive`, 'POST');
}

export function unarchiveStockItem(outletId: string, stockItemId: string): Promise<void> {
  return authedJsonRequest<void>(`/v1/outlets/${outletId}/stock/${stockItemId}/unarchive`, 'POST');
}

export function deleteStockItem(outletId: string, stockItemId: string): Promise<void> {
  return authedJsonRequest<void>(`/v1/outlets/${outletId}/stock/${stockItemId}`, 'DELETE');
}
