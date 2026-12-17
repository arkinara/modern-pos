import { Prisma, StockPolicy } from '@prisma/client';
import type { ParsedMenuRow, ParsedMenuSheetResult } from './menu-sheet-parser';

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

function normKey(value: string): string {
  return value.trim().toLowerCase();
}

export async function importParsedMenuCatalog(
  tx: Prisma.TransactionClient,
  params: {
    businessId: string;
    outletId: string;
    parsed: ParsedMenuSheetResult;
    dryRun: boolean;
  },
): Promise<MenuImportResult> {
  const { businessId, outletId, parsed, dryRun } = params;

  const existingCategories = await tx.category.findMany({
    where: { businessId },
    orderBy: [{ sortOrder: 'asc' }, { name: 'asc' }],
  });

  let nextSortOrder =
    existingCategories.reduce((max, item) => Math.max(max, item.sortOrder), 0) + 10;

  const topCategories = new Map<string, { id: string; name: string }>();
  const subCategories = new Map<string, { id: string; name: string; parentId: string }>();

  for (const cat of existingCategories) {
    if (cat.parentId === null) {
      topCategories.set(normKey(cat.name), { id: cat.id, name: cat.name });
    } else {
      subCategories.set(`${cat.parentId}::${normKey(cat.name)}`, {
        id: cat.id,
        name: cat.name,
        parentId: cat.parentId,
      });
    }
  }

  const codes = parsed.rows
    .map((row) => row.code)
    .filter((code): code is string => Boolean(code));

  const existingByCode = new Map<
    string,
    {
      id: string;
      variants: { id: string }[];
    }
  >();

  if (codes.length > 0) {
    const found = await tx.menuItem.findMany({
      where: { businessId, code: { in: codes } },
      select: {
        id: true,
        code: true,
        variants: {
          orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
          select: { id: true },
        },
      },
    });
    for (const item of found) {
      if (item.code) {
        existingByCode.set(item.code, { id: item.id, variants: item.variants });
      }
    }
  }

  let categoriesCreated = 0;
  let subCategoriesCreated = 0;
  let itemsCreated = 0;
  let itemsUpdated = 0;
  const preview: MenuImportPreviewRow[] = [];

  const ensureTopCategory = async (name: string): Promise<string> => {
    const key = normKey(name);
    const existing = topCategories.get(key);
    if (existing) {
      return existing.id;
    }
    categoriesCreated += 1;
    if (dryRun) {
      const syntheticId = `virtual-top:${key}`;
      topCategories.set(key, { id: syntheticId, name });
      return syntheticId;
    }
    const created = await tx.category.create({
      data: {
        businessId,
        parentId: null,
        name,
        sortOrder: nextSortOrder,
      },
    });
    nextSortOrder += 10;
    topCategories.set(key, { id: created.id, name: created.name });
    return created.id;
  };

  const ensureSubCategory = async (parentId: string, name: string): Promise<string> => {
    const key = `${parentId}::${normKey(name)}`;
    const existing = subCategories.get(key);
    if (existing) {
      return existing.id;
    }
    subCategoriesCreated += 1;
    if (dryRun) {
      const syntheticId = `virtual-sub:${key}`;
      subCategories.set(key, { id: syntheticId, name, parentId });
      return syntheticId;
    }
    const created = await tx.category.create({
      data: {
        businessId,
        parentId,
        name,
        sortOrder: nextSortOrder,
      },
    });
    nextSortOrder += 10;
    subCategories.set(key, { id: created.id, name: created.name, parentId });
    return created.id;
  };

  const upsertRow = async (row: ParsedMenuRow): Promise<'create' | 'update'> => {
    const topId = await ensureTopCategory(row.category);
    const targetCategoryId = row.subCategory ? await ensureSubCategory(topId, row.subCategory) : topId;

    const existing = row.code ? existingByCode.get(row.code) : undefined;
    if (existing) {
      itemsUpdated += 1;
      if (!dryRun) {
        await tx.menuItem.update({
          where: { id: existing.id },
          data: {
            categoryId: targetCategoryId,
            name: row.name,
            description: row.description,
            taxable: row.taxable,
            serviceChargeable: row.serviceChargeable,
            archivedAt: row.active ? null : new Date(),
            revision: { increment: 1 },
          },
        });

        const primaryVariant = existing.variants[0];
        if (primaryVariant) {
          await tx.menuVariant.update({
            where: { id: primaryVariant.id },
            data: {
              priceMinor: BigInt(row.priceMinor),
              active: row.active,
              revision: { increment: 1 },
            },
          });
          await tx.outletMenu.upsert({
            where: { outletId_variantId: { outletId, variantId: primaryVariant.id } },
            update: { enabled: row.active },
            create: { outletId, variantId: primaryVariant.id, enabled: row.active },
          });
        } else {
          const createdVariant = await tx.menuVariant.create({
            data: {
              menuItemId: existing.id,
              name: 'Default',
              priceMinor: BigInt(row.priceMinor),
              stockPolicy: StockPolicy.UNTRACKED,
              active: row.active,
            },
          });
          await tx.outletMenu.create({
            data: { outletId, variantId: createdVariant.id, enabled: row.active },
          });
        }
      }
      return 'update';
    }

    itemsCreated += 1;
    if (!dryRun) {
      const createdMenu = await tx.menuItem.create({
        data: {
          businessId,
          categoryId: targetCategoryId,
          code: row.code,
          name: row.name,
          description: row.description,
          taxable: row.taxable,
          serviceChargeable: row.serviceChargeable,
          archivedAt: row.active ? null : new Date(),
        },
      });
      const createdVariant = await tx.menuVariant.create({
        data: {
          menuItemId: createdMenu.id,
          name: 'Default',
          priceMinor: BigInt(row.priceMinor),
          stockPolicy: StockPolicy.UNTRACKED,
          active: row.active,
        },
      });
      await tx.outletMenu.create({
        data: { outletId, variantId: createdVariant.id, enabled: row.active },
      });
      if (row.code) {
        existingByCode.set(row.code, {
          id: createdMenu.id,
          variants: [{ id: createdVariant.id }],
        });
      }
    }
    return 'create';
  };

  for (const row of parsed.rows) {
    const action = await upsertRow(row);
    if (preview.length < 50) {
      preview.push({
        rowNumber: row.rowNumber,
        code: row.code,
        name: row.name,
        category: row.category,
        subCategory: row.subCategory,
        priceMinor: row.priceMinor,
        taxable: row.taxable,
        serviceChargeable: row.serviceChargeable,
        active: row.active,
        action,
      });
    }
  }

  return {
    sheetName: parsed.sheetName,
    availableSheets: parsed.availableSheets,
    dryRun,
    summary: {
      totalRows: parsed.rows.length,
      categoriesCreated,
      subCategoriesCreated,
      itemsCreated,
      itemsUpdated,
      skippedDuplicates: parsed.skippedDuplicates,
      skippedInvalid: parsed.skippedInvalid,
    },
    preview,
    warnings: parsed.warnings.slice(0, 50),
  };
}
