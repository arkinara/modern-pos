import ExcelJS from 'exceljs';

export interface ParsedMenuRow {
  rowNumber: number;
  code: string | null;
  name: string;
  category: string;
  subCategory: string | null;
  priceMinor: number;
  taxable: boolean;
  serviceChargeable: boolean;
  menuBook: string | null;
  description: string;
  active: boolean;
}

export interface ParsedMenuSheetResult {
  sheetName: string;
  availableSheets: string[];
  rows: ParsedMenuRow[];
  skippedDuplicates: number;
  skippedInvalid: number;
  warnings: string[];
}

type ColumnKey =
  | 'code'
  | 'name'
  | 'category'
  | 'subCategory'
  | 'price'
  | 'tax'
  | 'serviceCharge'
  | 'menuBook'
  | 'description'
  | 'status';

const HEADER_ALIASES: Record<ColumnKey, string[]> = {
  code: ['kode menu', 'code', 'sku', 'menu code', 'kode'],
  name: ['nama menu', 'menu name', 'name', 'nama', 'product name', 'item name'],
  category: ['kategori', 'category', 'kategori utama'],
  subCategory: ['sub kategori', 'sub category', 'subcategory', 'sub-category'],
  price: ['harga menu', 'harga', 'price', 'price minor', 'unit price'],
  tax: ['pajak', 'tax', 'taxable'],
  serviceCharge: ['service charge', 'service', 'service chargeable'],
  menuBook: ['nama buku menu', 'buku menu', 'menu book', 'channel'],
  description: ['deskripsi', 'description', 'desc', 'keterangan'],
  status: ['status', 'aktif', 'active'],
};

function normalizeHeader(value: string): string {
  return value.trim().toLowerCase().replace(/\s+/g, ' ');
}

function matchHeader(value: string): ColumnKey | null {
  const normalized = normalizeHeader(value);
  for (const [key, aliases] of Object.entries(HEADER_ALIASES) as [ColumnKey, string[]][]) {
    if (aliases.includes(normalized)) {
      return key;
    }
  }
  return null;
}

function cellToString(value: ExcelJS.CellValue | undefined): string {
  if (value === null || value === undefined) {
    return '';
  }
  if (typeof value === 'string') {
    return value.trim();
  }
  if (typeof value === 'number' || typeof value === 'boolean') {
    return String(value).trim();
  }
  if (value instanceof Date) {
    return value.toISOString();
  }
  if (typeof value === 'object') {
    if ('richText' in value && Array.isArray(value.richText)) {
      return value.richText
        .map((part) => part.text ?? '')
        .join('')
        .trim();
    }
    if ('result' in value && value.result !== undefined) {
      return cellToString(value.result as ExcelJS.CellValue);
    }
    if ('text' in value && typeof value.text === 'string') {
      return value.text.trim();
    }
  }
  return '';
}

export function parsePriceToMinor(
  raw: ExcelJS.CellValue | undefined,
  currencyExponent: number,
): number | null {
  if (raw === null || raw === undefined || raw === '') {
    return 0;
  }

  let numeric: number;
  if (typeof raw === 'number') {
    numeric = raw;
  } else if (typeof raw === 'object' && 'result' in raw && typeof raw.result === 'number') {
    numeric = raw.result;
  } else {
    const text = cellToString(raw);
    if (!text) {
      return 0;
    }
    // Strip currency prefix (Rp, IDR, $, etc.) and spaces.
    const cleaned = text.replace(/^(rp\.?|idr|usd|\$)\s*/i, '').replace(/\s+/g, '');
    // Handle standard "35,000.00" vs Indonesian "35.000,00" formatting.
    let normalized = cleaned;
    if (/^\d{1,3}(,\d{3})+(\.\d+)?$/.test(cleaned)) {
      normalized = cleaned.replace(/,/g, '');
    } else if (/^\d{1,3}(\.\d{3})+(,\d+)?$/.test(cleaned)) {
      normalized = cleaned.replace(/\./g, '').replace(',', '.');
    } else if (/^\d+,\d{1,2}$/.test(cleaned)) {
      normalized = cleaned.replace(',', '.');
    } else {
      normalized = cleaned.replace(/,/g, '');
    }
    numeric = Number(normalized);
  }

  if (!Number.isFinite(numeric) || numeric < 0) {
    return null;
  }

  const minor = Math.round(numeric * 10 ** currencyExponent);
  return Number.isSafeInteger(minor) && minor >= 0 ? minor : null;
}

function parseBool(raw: ExcelJS.CellValue | undefined, defaultValue: boolean): boolean {
  if (typeof raw === 'boolean') {
    return raw;
  }
  const text = cellToString(raw).toLowerCase();
  if (!text) {
    return defaultValue;
  }
  if (['yes', 'ya', 'y', 'true', '1', 'aktif', 'active'].includes(text)) {
    return true;
  }
  if (['no', 'tidak', 'n', 'false', '0', 'tidak aktif', 'inactive'].includes(text)) {
    return false;
  }
  return defaultValue;
}

function parseCsvLine(line: string): string[] {
  const result: string[] = [];
  let current = '';
  let inQuotes = false;

  for (let i = 0; i < line.length; i += 1) {
    const ch = line[i]!;
    if (inQuotes) {
      if (ch === '"') {
        if (line[i + 1] === '"') {
          current += '"';
          i += 1;
        } else {
          inQuotes = false;
        }
      } else {
        current += ch;
      }
    } else if (ch === '"') {
      inQuotes = true;
    } else if (ch === ',') {
      result.push(current.trim());
      current = '';
    } else {
      current += ch;
    }
  }
  result.push(current.trim());
  return result;
}

function parseRowsMatrix(
  matrix: ExcelJS.CellValue[][],
  currencyExponent: number,
  sheetName: string,
  availableSheets: string[],
): ParsedMenuSheetResult {
  let headerRowIndex = -1;
  let colMap = new Map<ColumnKey, number>();

  const scanLimit = Math.min(matrix.length, 20);
  for (let r = 0; r < scanLimit; r += 1) {
    const row = matrix[r] ?? [];
    const candidate = new Map<ColumnKey, number>();
    row.forEach((cell, idx) => {
      const key = matchHeader(cellToString(cell));
      if (key && !candidate.has(key)) {
        candidate.set(key, idx);
      }
    });
    if (candidate.has('name') && candidate.has('category')) {
      headerRowIndex = r;
      colMap = candidate;
      break;
    }
  }

  if (headerRowIndex === -1) {
    throw new Error(
      `Could not locate header row with "Nama Menu"/"Name" and "Kategori"/"Category" in sheet "${sheetName}".`,
    );
  }

  const warnings: string[] = [];
  const rawRows: ParsedMenuRow[] = [];
  let skippedInvalid = 0;

  for (let r = headerRowIndex + 1; r < matrix.length; r += 1) {
    const row = matrix[r] ?? [];
    const get = (key: ColumnKey): ExcelJS.CellValue | undefined => {
      const idx = colMap.get(key);
      return idx === undefined ? undefined : row[idx];
    };

    const name = cellToString(get('name'));
    const category = cellToString(get('category'));
    const codeRaw = cellToString(get('code'));

    // Skip completely empty trailing rows.
    if (!name && !category && !codeRaw) {
      continue;
    }

    const rowNumber = r + 1;
    if (!name || !category) {
      skippedInvalid += 1;
      warnings.push(`Row ${rowNumber}: skipped because menu name or category is blank.`);
      continue;
    }

    const priceMinor = parsePriceToMinor(get('price'), currencyExponent);
    if (priceMinor === null) {
      skippedInvalid += 1;
      warnings.push(`Row ${rowNumber} (${name}): skipped because price could not be parsed.`);
      continue;
    }

    const subCategoryRaw = cellToString(get('subCategory'));
    const menuBookRaw = cellToString(get('menuBook'));
    const description = cellToString(get('description')).replace(/\\n/g, '\n');

    rawRows.push({
      rowNumber,
      code: codeRaw ? codeRaw : null,
      name,
      category,
      subCategory: subCategoryRaw ? subCategoryRaw : null,
      priceMinor,
      taxable: parseBool(get('tax'), false),
      serviceChargeable: parseBool(get('serviceCharge'), false),
      menuBook: menuBookRaw ? menuBookRaw : null,
      description,
      active: parseBool(get('status'), true),
    });
  }

  // Deduplicate rows sharing the same Kode Menu (e.g. Main sheet has Online @ 0 + Makan Di Tempat @ 10,000).
  const byCode = new Map<string, ParsedMenuRow>();
  const rowsWithoutCode: ParsedMenuRow[] = [];
  let skippedDuplicates = 0;

  const scoreRow = (row: ParsedMenuRow): number => {
    let score = 0;
    if (row.active) score += 10;
    if (row.menuBook?.toLowerCase().includes('makan di tempat')) score += 5;
    if (row.priceMinor > 0) score += 3;
    return score;
  };

  for (const row of rawRows) {
    if (!row.code) {
      rowsWithoutCode.push(row);
      continue;
    }
    const existing = byCode.get(row.code);
    if (!existing) {
      byCode.set(row.code, row);
      continue;
    }
    skippedDuplicates += 1;
    if (scoreRow(row) > scoreRow(existing)) {
      warnings.push(
        `Duplicate code "${row.code}" (row ${existing.rowNumber} vs ${row.rowNumber}): kept row ${row.rowNumber} (${row.menuBook ?? 'default'}, price ${row.priceMinor}).`,
      );
      byCode.set(row.code, row);
    } else {
      warnings.push(
        `Duplicate code "${row.code}" (row ${existing.rowNumber} vs ${row.rowNumber}): kept row ${existing.rowNumber} (${existing.menuBook ?? 'default'}, price ${existing.priceMinor}).`,
      );
    }
  }

  return {
    sheetName,
    availableSheets,
    rows: [...byCode.values(), ...rowsWithoutCode],
    skippedDuplicates,
    skippedInvalid,
    warnings,
  };
}

export async function parseMenuSpreadsheet(params: {
  buffer: Buffer;
  fileName: string;
  sheetName?: string;
  currencyExponent?: number;
}): Promise<ParsedMenuSheetResult> {
  const currencyExponent = params.currencyExponent ?? 0;
  const lowerName = params.fileName.trim().toLowerCase();

  if (lowerName.endsWith('.csv')) {
    const text = params.buffer.toString('utf8').replace(/^\uFEFF/, '');
    const lines = text.split(/\r?\n/);
    const matrix: ExcelJS.CellValue[][] = lines.map((line) => parseCsvLine(line));
    return parseRowsMatrix(matrix, currencyExponent, 'CSV', ['CSV']);
  }

  const workbook = new ExcelJS.Workbook();
  // ExcelJS expects an ArrayBuffer-backed Buffer; cast cleanly for Node 24/TS 5.9 Buffer<ArrayBufferLike>.
  await workbook.xlsx.load(params.buffer as unknown as Parameters<ExcelJS.Xlsx['load']>[0]);

  const availableSheets = workbook.worksheets.map((ws) => ws.name);
  if (availableSheets.length === 0) {
    throw new Error('Workbook contains no worksheets.');
  }

  let targetWorksheet: ExcelJS.Worksheet | undefined;
  if (params.sheetName?.trim()) {
    const requested = params.sheetName.trim().toLowerCase();
    targetWorksheet = workbook.worksheets.find((ws) => ws.name.toLowerCase() === requested);
    if (!targetWorksheet) {
      throw new Error(
        `Sheet "${params.sheetName}" not found. Available sheets: ${availableSheets.join(', ')}.`,
      );
    }
  } else {
    targetWorksheet =
      workbook.worksheets.find((ws) => ws.name.toLowerCase() === 'test data') ??
      workbook.worksheets[0];
  }

  const matrix: ExcelJS.CellValue[][] = [];
  targetWorksheet!.eachRow({ includeEmpty: true }, (row, rowNumber) => {
    const values: ExcelJS.CellValue[] = [];
    for (let col = 1; col <= row.cellCount; col += 1) {
      values.push(row.getCell(col).value);
    }
    matrix[rowNumber - 1] = values;
  });

  return parseRowsMatrix(matrix, currencyExponent, targetWorksheet!.name, availableSheets);
}
