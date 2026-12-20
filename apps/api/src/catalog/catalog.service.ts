import { Injectable } from '@nestjs/common';
import { OptionSelectionType, Prisma, Role, StockPolicy } from '@prisma/client';
import type { AuthenticatedUser } from '../auth/auth.types';
import { apiError } from '../common/api-error';
import { PrismaService } from '../prisma/prisma.service';
import { CategoryCreateDto } from './dto/category-create.dto';
import { CategoryUpdateDto } from './dto/category-update.dto';
import { CatalogArchiveDto } from './dto/catalog-archive.dto';
import { MenuCreateDto } from './dto/menu-create.dto';
import { MenuDuplicatesQueryDto } from './dto/menu-duplicates-query.dto';
import { MenuImportDto } from './dto/menu-import.dto';
import { MenuListQueryDto } from './dto/menu-list-query.dto';
import { MenuOptionGroupsSetDto } from './dto/menu-option-groups-set.dto';
import { MenuUpdateDto } from './dto/menu-update.dto';
import { MenuVariantUpdateDto } from './dto/menu-variant-update.dto';
import { OptionGroupCreateDto } from './dto/option-group-create.dto';
import { OptionGroupUpdateDto } from './dto/option-group-update.dto';
import { importParsedMenuCatalog, type MenuImportResult } from './catalog-import';
import { parseMenuSpreadsheet } from './menu-sheet-parser';

export interface CategoryResponse {
  id: string;
  name: string;
  parentId: string | null;
  menuCount: number;
  version: number;
  archived: boolean;
}

export interface VariantResponse {
  id: string;
  name: string;
  priceMinor: number;
  stockPolicy: StockPolicy;
  revision: number;
  enabled: boolean;
  availableUnits: number | null;
}

export interface OptionGroupOptionResponse {
  id: string;
  name: string;
  priceDeltaMinor: number;
  sortOrder: number;
  active: boolean;
}

export interface OptionGroupResponse {
  id: string;
  name: string;
  selectionType: 'SINGLE' | 'MULTIPLE';
  required: boolean;
  minSelect: number;
  maxSelect: number | null;
  isTemplate: boolean;
  linkedMenuCount: number;
  options: OptionGroupOptionResponse[];
}

export interface MenuResponse {
  id: string;
  code: string | null;
  name: string;
  description: string;
  categoryId: string;
  taxable: boolean;
  serviceChargeable: boolean;
  revision: number;
  archived: boolean;
  variants: VariantResponse[];
  optionGroups: OptionGroupResponse[];
}

export interface MenuPageResponse {
  items: MenuResponse[];
  nextCursor: string | null;
}

export interface DuplicateMenuGroupResponse {
  normalizedName: string;
  displayName: string;
  count: number;
  items: MenuResponse[];
}

export interface DuplicateMenuResponse {
  groups: DuplicateMenuGroupResponse[];
  totalGroups: number;
  totalItems: number;
}

type MenuRecord = Prisma.MenuItemGetPayload<{
  include: {
    variants: {
      include: { outletMenus: { select: { outletId: true; enabled: true } } };
    };
  };
}>;

type VariantRecord = Prisma.MenuVariantGetPayload<{
  include: { outletMenus: { select: { outletId: true; enabled: true } } };
}>;

@Injectable()
export class CatalogService {
  constructor(private readonly prisma: PrismaService) {}

  async listCategories(outletId: string, user: AuthenticatedUser): Promise<CategoryResponse[]> {
    await this.requireOutlet(outletId, user.businessId);

    const categories = await this.prisma.category.findMany({
      where: { businessId: user.businessId },
      orderBy: [{ sortOrder: 'asc' }, { name: 'asc' }],
      include: {
        _count: {
          select: { menuItems: true },
        },
      },
    });

    return categories.map((category) => ({
      id: category.id,
      name: category.name,
      parentId: category.parentId,
      menuCount: category._count.menuItems,
      version: 1,
      archived: category.archivedAt !== null,
    }));
  }

  async createCategory(
    outletId: string,
    dto: CategoryCreateDto,
    user: AuthenticatedUser,
  ): Promise<CategoryResponse> {
    await this.requireOutlet(outletId, user.businessId);

    if (dto.parentId) {
      await this.requireCategory(this.prisma, dto.parentId, user.businessId);
    }

    const last = await this.prisma.category.findFirst({
      where: { businessId: user.businessId },
      orderBy: { sortOrder: 'desc' },
      select: { sortOrder: true },
    });

    const category = await this.prisma.category.create({
      data: {
        businessId: user.businessId,
        parentId: dto.parentId ?? null,
        name: dto.name,
        sortOrder: (last?.sortOrder ?? 0) + 10,
      },
    });

    return {
      id: category.id,
      name: category.name,
      parentId: category.parentId,
      menuCount: 0,
      version: 1,
      archived: category.archivedAt !== null,
    };
  }

  async updateCategory(
    outletId: string,
    categoryId: string,
    dto: CategoryUpdateDto,
    user: AuthenticatedUser,
  ): Promise<CategoryResponse> {
    await this.requireOutlet(outletId, user.businessId);

    const existing = await this.prisma.category.findFirst({
      where: { id: categoryId, businessId: user.businessId },
    });
    if (!existing) {
      throw apiError(404, 'NOT_FOUND', 'Category not found');
    }

    if (dto.parentId !== undefined && dto.parentId !== null) {
      if (dto.parentId === categoryId) {
        throw apiError(400, 'INVALID_PARENT', 'A category cannot be its own parent');
      }
      const parent = await this.prisma.category.findFirst({
        where: { id: dto.parentId, businessId: user.businessId },
        select: { id: true, parentId: true },
      });
      if (!parent) {
        throw apiError(404, 'NOT_FOUND', 'Parent category not found');
      }
      if (parent.parentId !== null) {
        throw apiError(400, 'INVALID_PARENT', 'Sub-categories cannot be nested more than two levels deep');
      }
    }

    const updated = await this.prisma.category.update({
      where: { id: categoryId },
      data: {
        name: dto.name,
        ...(dto.parentId !== undefined ? { parentId: dto.parentId } : {}),
      },
      include: {
        _count: { select: { menuItems: true } },
      },
    });

    return {
      id: updated.id,
      name: updated.name,
      parentId: updated.parentId,
      menuCount: updated._count.menuItems,
      version: 1,
      archived: updated.archivedAt !== null,
    };
  }

  async deleteCategory(
    outletId: string,
    categoryId: string,
    user: AuthenticatedUser,
  ): Promise<void> {
    await this.requireOutlet(outletId, user.businessId);

    const existing = await this.prisma.category.findFirst({
      where: { id: categoryId, businessId: user.businessId },
      include: {
        _count: {
          select: { menuItems: true, children: true },
        },
      },
    });
    if (!existing) {
      throw apiError(404, 'NOT_FOUND', 'Category not found');
    }

    if (existing._count.children > 0) {
      throw apiError(
        409,
        'CATEGORY_HAS_CHILDREN',
        `Delete or move the ${existing._count.children} sub-categor${existing._count.children === 1 ? 'y' : 'ies'} under "${existing.name}" first.`,
      );
    }

    if (existing._count.menuItems > 0) {
      throw apiError(
        409,
        'CATEGORY_IN_USE',
        `Move or remove the ${existing._count.menuItems} menu item${existing._count.menuItems === 1 ? '' : 's'} in "${existing.name}" before deleting it.`,
      );
    }

    await this.prisma.category.delete({ where: { id: categoryId } });
  }

  async listMenu(
    outletId: string,
    query: MenuListQueryDto,
    user: AuthenticatedUser,
  ): Promise<MenuPageResponse> {
    await this.requireOutlet(outletId, user.businessId);

    const isOwner = user.role === Role.OWNER;
    const limit = query.limit ?? 25;
    const search = query.search?.trim();

    const variantScope = isOwner
      ? { outletMenus: { some: { outletId } } }
      : { active: true, outletMenus: { some: { outletId, enabled: true } } };

    const where: Prisma.MenuItemWhereInput = {
      businessId: user.businessId,
      variants: { some: variantScope },
      ...(isOwner
        ? {}
        : {
            archivedAt: null,
            category: { archivedAt: null },
          }),
      ...(query.categoryId
        ? {
            category: {
              ...(isOwner ? {} : { archivedAt: null }),
              OR: [{ id: query.categoryId }, { parentId: query.categoryId }],
            },
          }
        : {}),
      ...(search
        ? {
            OR: [
              { name: { contains: search, mode: 'insensitive' as const } },
              { code: { contains: search, mode: 'insensitive' as const } },
              { description: { contains: search, mode: 'insensitive' as const } },
            ],
          }
        : {}),
    };

    const rows = await this.prisma.menuItem.findMany({
      where,
      orderBy: [{ id: 'asc' }],
      take: limit + 1,
      ...(query.cursor ? { cursor: { id: query.cursor }, skip: 1 } : {}),
      include: {
        variants: {
          where: variantScope,
          orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
          include: {
            outletMenus: { where: { outletId }, select: { outletId: true, enabled: true } },
          },
        },
      },
    });

    const hasMore = rows.length > limit;
    const page = hasMore ? rows.slice(0, limit) : rows;

    const availability = await this.loadAvailability(
      outletId,
      page.flatMap((row) => row.variants),
    );
    const optionGroupsByMenu = await this.loadOptionGroupsForMenus(
      page.map((row) => row.id),
      isOwner,
    );

    return {
      items: page.map((row) =>
        this.toMenu(row, availability, optionGroupsByMenu.get(row.id) ?? []),
      ),
      nextCursor: hasMore ? (page[page.length - 1]?.id ?? null) : null,
    };
  }

  async listDuplicateMenus(
    outletId: string,
    query: MenuDuplicatesQueryDto,
    user: AuthenticatedUser,
  ): Promise<DuplicateMenuResponse> {
    await this.requireOutlet(outletId, user.businessId);

    const isOwner = user.role === Role.OWNER;
    const search = query.search?.trim().toLowerCase() ?? '';

    const variantScope = isOwner
      ? { outletMenus: { some: { outletId } } }
      : { active: true, outletMenus: { some: { outletId, enabled: true } } };

    const rows = await this.prisma.menuItem.findMany({
      where: {
        businessId: user.businessId,
        archivedAt: null,
        variants: { some: variantScope },
        ...(isOwner ? {} : { category: { archivedAt: null } }),
      },
      orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
      include: {
        variants: {
          where: variantScope,
          orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
          include: {
            outletMenus: { where: { outletId }, select: { outletId: true, enabled: true } },
          },
        },
      },
    });

    const grouped = new Map<string, MenuRecord[]>();
    for (const row of rows) {
      const normalized = row.name.trim().replace(/\s+/g, ' ').toLowerCase();
      if (!normalized) {
        continue;
      }
      const list = grouped.get(normalized) ?? [];
      list.push(row);
      grouped.set(normalized, list);
    }

    const duplicateEntries: [string, MenuRecord[]][] = [];
    for (const [normalizedName, groupRows] of grouped.entries()) {
      if (groupRows.length < 2) {
        continue;
      }
      if (search) {
        const matchesGroup = groupRows.some(
          (row) =>
            row.name.toLowerCase().includes(search) ||
            (row.code?.toLowerCase().includes(search) ?? false) ||
            row.description.toLowerCase().includes(search),
        );
        if (!matchesGroup) {
          continue;
        }
      }
      groupRows.sort((a, b) => {
        const codeA = a.code ?? '\uffff';
        const codeB = b.code ?? '\uffff';
        const byCode = codeA.localeCompare(codeB);
        if (byCode !== 0) {
          return byCode;
        }
        const byCreated = a.createdAt.getTime() - b.createdAt.getTime();
        if (byCreated !== 0) {
          return byCreated;
        }
        return a.id.localeCompare(b.id);
      });
      duplicateEntries.push([normalizedName, groupRows]);
    }

    duplicateEntries.sort(([a], [b]) => a.localeCompare(b));

    const allDuplicateRows = duplicateEntries.flatMap(([, groupRows]) => groupRows);
    const availability = await this.loadAvailability(
      outletId,
      allDuplicateRows.flatMap((row) => row.variants),
    );
    const optionGroupsByMenu = await this.loadOptionGroupsForMenus(
      allDuplicateRows.map((row) => row.id),
      isOwner,
    );

    const groups: DuplicateMenuGroupResponse[] = duplicateEntries.map(
      ([normalizedName, groupRows]) => ({
        normalizedName,
        displayName: groupRows[0]!.name.trim(),
        count: groupRows.length,
        items: groupRows.map((row) =>
          this.toMenu(row, availability, optionGroupsByMenu.get(row.id) ?? []),
        ),
      }),
    );

    return {
      groups,
      totalGroups: groups.length,
      totalItems: allDuplicateRows.length,
    };
  }

  async createMenu(
    outletId: string,
    dto: MenuCreateDto,
    user: AuthenticatedUser,
  ): Promise<MenuResponse> {
    await this.requireOutlet(outletId, user.businessId);

    const menuId = await this.prisma.$transaction(async (tx) => {
      await this.requireCategory(tx, dto.categoryId, user.businessId);

      const menu = await tx.menuItem.create({
        data: {
          businessId: user.businessId,
          categoryId: dto.categoryId,
          code: dto.code || null,
          name: dto.name,
          description: dto.description,
          taxable: dto.taxable ?? true,
          serviceChargeable: dto.serviceChargeable ?? true,
        },
      });

      for (const variant of dto.variants) {
        const created = await tx.menuVariant.create({
          data: {
            menuItemId: menu.id,
            name: variant.name,
            priceMinor: BigInt(variant.priceMinor),
            stockPolicy: variant.stockPolicy,
          },
        });

        await tx.outletMenu.create({
          data: { outletId, variantId: created.id, enabled: true },
        });
      }

      return menu.id;
    });

    return this.menuByIdOrThrow(outletId, menuId, user);
  }

  async updateMenu(
    outletId: string,
    menuId: string,
    dto: MenuUpdateDto,
    user: AuthenticatedUser,
  ): Promise<MenuResponse> {
    await this.requireOutlet(outletId, user.businessId);

    await this.prisma.$transaction(async (tx) => {
      const existing = await this.findMenuInOutlet(tx, outletId, menuId, user.businessId);

      if (existing.revision !== dto.revision) {
        throw apiError(409, 'VERSION_CONFLICT', 'Menu was changed by another request');
      }

      await this.requireCategory(tx, dto.categoryId, user.businessId);

      const updated = await tx.menuItem.updateMany({
        where: { id: menuId, businessId: user.businessId, revision: dto.revision },
        data: {
          name: dto.name,
          ...(dto.code !== undefined ? { code: dto.code || null } : {}),
          description: dto.description,
          categoryId: dto.categoryId,
          ...(dto.taxable !== undefined ? { taxable: dto.taxable } : {}),
          ...(dto.serviceChargeable !== undefined
            ? { serviceChargeable: dto.serviceChargeable }
            : {}),
          revision: { increment: 1 },
        },
      });

      if (updated.count !== 1) {
        throw apiError(409, 'VERSION_CONFLICT', 'Menu was changed by another request');
      }
    });

    return this.menuByIdOrThrow(outletId, menuId, user);
  }

  async archiveMenu(
    outletId: string,
    menuId: string,
    dto: CatalogArchiveDto,
    user: AuthenticatedUser,
  ): Promise<void> {
    await this.requireOutlet(outletId, user.businessId);

    await this.prisma.$transaction(async (tx) => {
      const existing = await this.findMenuInOutlet(tx, outletId, menuId, user.businessId);

      if (existing.revision !== dto.revision) {
        throw apiError(409, 'VERSION_CONFLICT', 'Menu was changed by another request');
      }

      if (existing.archivedAt !== null) {
        return;
      }

      const updated = await tx.menuItem.updateMany({
        where: {
          id: menuId,
          businessId: user.businessId,
          revision: dto.revision,
          archivedAt: null,
        },
        data: { archivedAt: new Date(), revision: { increment: 1 } },
      });

      if (updated.count !== 1) {
        throw apiError(409, 'VERSION_CONFLICT', 'Menu was changed by another request');
      }
    });
  }

  async unarchiveMenu(
    outletId: string,
    menuId: string,
    dto: CatalogArchiveDto,
    user: AuthenticatedUser,
  ): Promise<void> {
    await this.requireOutlet(outletId, user.businessId);

    await this.prisma.$transaction(async (tx) => {
      const existing = await this.findMenuInOutlet(tx, outletId, menuId, user.businessId);

      if (existing.revision !== dto.revision) {
        throw apiError(409, 'VERSION_CONFLICT', 'Menu was changed by another request');
      }

      if (existing.archivedAt === null) {
        return;
      }

      const updated = await tx.menuItem.updateMany({
        where: {
          id: menuId,
          businessId: user.businessId,
          revision: dto.revision,
          archivedAt: { not: null },
        },
        data: { archivedAt: null, revision: { increment: 1 } },
      });

      if (updated.count !== 1) {
        throw apiError(409, 'VERSION_CONFLICT', 'Menu was changed by another request');
      }
    });
  }

  async deleteMenu(
    outletId: string,
    menuId: string,
    user: AuthenticatedUser,
  ): Promise<void> {
    await this.requireOutlet(outletId, user.businessId);

    await this.prisma.$transaction(async (tx) => {
      const existing = await this.findMenuInOutlet(tx, outletId, menuId, user.businessId);

      if (existing.archivedAt === null) {
        throw apiError(
          409,
          'MENU_NOT_ARCHIVED',
          'Archive this menu item before deleting it permanently.',
        );
      }

      const orderLineCount = await tx.orderLine.count({
        where: { variant: { menuItemId: menuId } },
      });

      if (orderLineCount > 0) {
        throw apiError(
          409,
          'MENU_IN_USE',
          'This menu item has recorded order history and cannot be permanently deleted. Keep it archived instead.',
        );
      }

      await tx.menuItem.delete({
        where: { id: menuId },
      });
    });
  }

  async updateVariant(
    outletId: string,
    variantId: string,
    dto: MenuVariantUpdateDto,
    user: AuthenticatedUser,
  ): Promise<VariantResponse> {
    await this.requireOutlet(outletId, user.businessId);

    await this.prisma.$transaction(async (tx) => {
      const existing = await tx.menuVariant.findFirst({
        where: {
          id: variantId,
          menuItem: { businessId: user.businessId },
          outletMenus: { some: { outletId } },
        },
        select: { id: true, revision: true },
      });

      if (!existing) {
        throw apiError(404, 'NOT_FOUND', 'Variant not found');
      }

      if (existing.revision !== dto.revision) {
        throw apiError(409, 'VERSION_CONFLICT', 'Variant was changed by another request');
      }

      const updated = await tx.menuVariant.updateMany({
        where: { id: variantId, revision: dto.revision },
        data: {
          name: dto.name,
          priceMinor: BigInt(dto.priceMinor),
          stockPolicy: dto.stockPolicy,
          active: dto.enabled,
          revision: { increment: 1 },
        },
      });

      if (updated.count !== 1) {
        throw apiError(409, 'VERSION_CONFLICT', 'Variant was changed by another request');
      }
    });

    const variant = await this.prisma.menuVariant.findFirst({
      where: {
        id: variantId,
        menuItem: { businessId: user.businessId },
        outletMenus: { some: { outletId } },
      },
      include: { outletMenus: { where: { outletId }, select: { outletId: true, enabled: true } } },
    });

    if (!variant) {
      throw apiError(404, 'NOT_FOUND', 'Variant not found');
    }

    const availability = await this.loadAvailability(outletId, [variant]);
    return this.toVariant(variant, availability.get(variant.id) ?? null);
  }

  private async requireOutlet(outletId: string, businessId: string): Promise<void> {
    const outlet = await this.prisma.outlet.findFirst({
      where: { id: outletId, businessId },
      select: { id: true },
    });

    if (!outlet) {
      throw apiError(404, 'NOT_FOUND', 'Outlet not found');
    }
  }

  private async requireCategory(
    tx: Prisma.TransactionClient,
    categoryId: string,
    businessId: string,
  ): Promise<void> {
    const category = await tx.category.findFirst({
      where: { id: categoryId, businessId, archivedAt: null },
      select: { id: true },
    });

    if (!category) {
      throw apiError(404, 'NOT_FOUND', 'Category not found');
    }
  }

  private async findMenuInOutlet(
    tx: Prisma.TransactionClient,
    outletId: string,
    menuId: string,
    businessId: string,
  ): Promise<{ id: string; revision: number; archivedAt: Date | null }> {
    const menu = await tx.menuItem.findFirst({
      where: {
        id: menuId,
        businessId,
        variants: { some: { outletMenus: { some: { outletId } } } },
      },
      select: { id: true, revision: true, archivedAt: true },
    });

    if (!menu) {
      throw apiError(404, 'NOT_FOUND', 'Menu not found');
    }

    return menu;
  }

  private async menuByIdOrThrow(
    outletId: string,
    menuId: string,
    user: AuthenticatedUser,
  ): Promise<MenuResponse> {
    const menu = await this.prisma.menuItem.findFirst({
      where: {
        id: menuId,
        businessId: user.businessId,
        variants: { some: { outletMenus: { some: { outletId } } } },
      },
      include: {
        variants: {
          where: { outletMenus: { some: { outletId } } },
          orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
          include: {
            outletMenus: { where: { outletId }, select: { outletId: true, enabled: true } },
          },
        },
      },
    });

    if (!menu) {
      throw apiError(404, 'NOT_FOUND', 'Menu not found');
    }

    const availability = await this.loadAvailability(outletId, menu.variants);
    return this.toMenu(menu, availability);
  }

  async importMenu(
    outletId: string,
    dto: MenuImportDto,
    user: AuthenticatedUser,
  ): Promise<MenuImportResult> {
    await this.requireOutlet(outletId, user.businessId);
    const outlet = await this.prisma.outlet.findFirst({
      where: { id: outletId, businessId: user.businessId },
      select: { currencyExponent: true },
    });
    if (!outlet) {
      throw apiError(404, 'NOT_FOUND', 'Outlet not found');
    }

    const buffer = Buffer.from(dto.contentBase64, 'base64');
    if (buffer.length === 0) {
      throw apiError(400, 'INVALID_IMPORT', 'Uploaded file is empty');
    }

    let parsed;
    try {
      parsed = await parseMenuSpreadsheet({
        buffer,
        fileName: dto.fileName,
        sheetName: dto.sheetName,
        currencyExponent: outlet.currencyExponent,
      });
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Could not parse spreadsheet';
      throw apiError(400, 'INVALID_IMPORT', message);
    }

    const dryRun = dto.dryRun ?? false;
    if (dryRun) {
      return importParsedMenuCatalog(this.prisma, {
        businessId: user.businessId,
        outletId,
        parsed,
        dryRun: true,
      });
    }

    return this.prisma.$transaction(
      (tx) =>
        importParsedMenuCatalog(tx, {
          businessId: user.businessId,
          outletId,
          parsed,
          dryRun: false,
        }),
      { timeout: 60_000 },
    );
  }

  async listOptionGroups(
    outletId: string,
    user: AuthenticatedUser,
  ): Promise<OptionGroupResponse[]> {
    await this.requireOutlet(outletId, user.businessId);

    const groups = await this.prisma.optionGroup.findMany({
      where: {
        businessId: user.businessId,
        isTemplate: true,
        archivedAt: null,
      },
      orderBy: [{ name: 'asc' }, { createdAt: 'asc' }],
      include: {
        options: { orderBy: [{ sortOrder: 'asc' }, { createdAt: 'asc' }] },
        _count: { select: { menuLinks: true } },
      },
    });

    return groups.map((group) => this.toOptionGroup(group));
  }

  async createOptionGroup(
    outletId: string,
    dto: OptionGroupCreateDto,
    user: AuthenticatedUser,
  ): Promise<OptionGroupResponse> {
    await this.requireOutlet(outletId, user.businessId);

    const selectionType =
      dto.selectionType === 'MULTIPLE'
        ? OptionSelectionType.MULTIPLE
        : OptionSelectionType.SINGLE;
    const required = dto.required ?? false;
    const minSelect = dto.minSelect ?? (required ? 1 : 0);
    const maxSelect = selectionType === OptionSelectionType.SINGLE ? 1 : (dto.maxSelect ?? null);

    const created = await this.prisma.optionGroup.create({
      data: {
        businessId: user.businessId,
        name: dto.name,
        selectionType,
        required,
        minSelect,
        maxSelect,
        isTemplate: dto.isTemplate ?? true,
        options: {
          create: dto.options.map((opt, index) => ({
            name: opt.name,
            priceDeltaMinor: BigInt(opt.priceDeltaMinor),
            sortOrder: index * 10,
            active: opt.active ?? true,
          })),
        },
      },
      include: {
        options: { orderBy: [{ sortOrder: 'asc' }, { createdAt: 'asc' }] },
        _count: { select: { menuLinks: true } },
      },
    });

    return this.toOptionGroup(created);
  }

  async updateOptionGroup(
    outletId: string,
    groupId: string,
    dto: OptionGroupUpdateDto,
    user: AuthenticatedUser,
  ): Promise<OptionGroupResponse> {
    await this.requireOutlet(outletId, user.businessId);

    const existing = await this.prisma.optionGroup.findFirst({
      where: { id: groupId, businessId: user.businessId, archivedAt: null },
      include: {
        options: { orderBy: [{ sortOrder: 'asc' }, { createdAt: 'asc' }] },
        _count: { select: { menuLinks: true } },
      },
    });
    if (!existing) {
      throw apiError(404, 'NOT_FOUND', 'Option group not found');
    }

    const nextName = dto.name ?? existing.name;
    const nextSelectionType =
      dto.selectionType === 'MULTIPLE'
        ? OptionSelectionType.MULTIPLE
        : dto.selectionType === 'SINGLE'
          ? OptionSelectionType.SINGLE
          : existing.selectionType;
    const nextRequired = dto.required ?? existing.required;
    const nextMinSelect = dto.minSelect ?? (nextRequired ? 1 : 0);
    const nextMaxSelect =
      nextSelectionType === OptionSelectionType.SINGLE
        ? 1
        : dto.maxSelect !== undefined
          ? dto.maxSelect
          : existing.maxSelect;
    const nextOptions = dto.options
      ? dto.options.map((opt, index) => ({
          id: opt.id,
          name: opt.name,
          priceDeltaMinor: BigInt(opt.priceDeltaMinor),
          sortOrder: index * 10,
          active: opt.active ?? true,
        }))
      : existing.options.map((opt, index) => ({
          id: opt.id,
          name: opt.name,
          priceDeltaMinor: opt.priceDeltaMinor,
          sortOrder: index * 10,
          active: opt.active,
        }));

    // When editing only for one menu on a shared template, clone into a menu-local group and relink.
    if (dto.scope === 'THIS_MENU_ONLY' && dto.menuId) {
      const cloned = await this.prisma.$transaction(async (tx) => {
        const link = await tx.menuItemOptionGroup.findUnique({
          where: {
            menuItemId_optionGroupId: {
              menuItemId: dto.menuId!,
              optionGroupId: existing.id,
            },
          },
        });
        if (!link) {
          throw apiError(404, 'NOT_FOUND', 'Option group is not linked to this menu');
        }

        const localGroup = await tx.optionGroup.create({
          data: {
            businessId: user.businessId,
            name: nextName,
            selectionType: nextSelectionType,
            required: nextRequired,
            minSelect: nextMinSelect,
            maxSelect: nextMaxSelect,
            isTemplate: false,
            options: {
              create: nextOptions.map((opt) => ({
                name: opt.name,
                priceDeltaMinor: opt.priceDeltaMinor,
                sortOrder: opt.sortOrder,
                active: opt.active,
              })),
            },
          },
          include: {
            options: { orderBy: [{ sortOrder: 'asc' }, { createdAt: 'asc' }] },
            _count: { select: { menuLinks: true } },
          },
        });

        await tx.menuItemOptionGroup.delete({
          where: {
            menuItemId_optionGroupId: {
              menuItemId: dto.menuId!,
              optionGroupId: existing.id,
            },
          },
        });

        await tx.menuItemOptionGroup.create({
          data: {
            menuItemId: dto.menuId!,
            optionGroupId: localGroup.id,
            sortOrder: link.sortOrder,
          },
        });

        return tx.optionGroup.findUniqueOrThrow({
          where: { id: localGroup.id },
          include: {
            options: { orderBy: [{ sortOrder: 'asc' }, { createdAt: 'asc' }] },
            _count: { select: { menuLinks: true } },
          },
        });
      });

      return this.toOptionGroup(cloned);
    }

    // Default: update in place (applies to all menus linked to this group).
    const updated = await this.prisma.$transaction(async (tx) => {
      await tx.optionGroup.update({
        where: { id: existing.id },
        data: {
          name: nextName,
          selectionType: nextSelectionType,
          required: nextRequired,
          minSelect: nextMinSelect,
          maxSelect: nextMaxSelect,
          ...(dto.isTemplate !== undefined ? { isTemplate: dto.isTemplate } : {}),
        },
      });

      if (dto.options) {
        const keepIds = new Set(
          dto.options.map((opt) => opt.id).filter((id): id is string => Boolean(id)),
        );
        const existingIds = new Set(existing.options.map((opt) => opt.id));

        const toDelete = existing.options
          .filter((opt) => !keepIds.has(opt.id))
          .map((opt) => opt.id);
        if (toDelete.length > 0) {
          await tx.optionGroupOption.deleteMany({
            where: { id: { in: toDelete }, optionGroupId: existing.id },
          });
        }

        for (const [index, opt] of dto.options.entries()) {
          if (opt.id && existingIds.has(opt.id)) {
            await tx.optionGroupOption.update({
              where: { id: opt.id },
              data: {
                name: opt.name,
                priceDeltaMinor: BigInt(opt.priceDeltaMinor),
                sortOrder: index * 10,
                active: opt.active ?? true,
              },
            });
          } else {
            await tx.optionGroupOption.create({
              data: {
                optionGroupId: existing.id,
                name: opt.name,
                priceDeltaMinor: BigInt(opt.priceDeltaMinor),
                sortOrder: index * 10,
                active: opt.active ?? true,
              },
            });
          }
        }
      }

      return tx.optionGroup.findUniqueOrThrow({
        where: { id: existing.id },
        include: {
          options: { orderBy: [{ sortOrder: 'asc' }, { createdAt: 'asc' }] },
          _count: { select: { menuLinks: true } },
        },
      });
    });

    return this.toOptionGroup(updated);
  }

  async deleteOptionGroup(
    outletId: string,
    groupId: string,
    user: AuthenticatedUser,
  ): Promise<void> {
    await this.requireOutlet(outletId, user.businessId);

    const existing = await this.prisma.optionGroup.findFirst({
      where: { id: groupId, businessId: user.businessId, archivedAt: null },
    });
    if (!existing) {
      throw apiError(404, 'NOT_FOUND', 'Option group not found');
    }

    await this.prisma.$transaction(async (tx) => {
      await tx.menuItemOptionGroup.deleteMany({ where: { optionGroupId: groupId } });
      await tx.optionGroup.update({
        where: { id: groupId },
        data: { archivedAt: new Date() },
      });
    });
  }

  async setMenuOptionGroups(
    outletId: string,
    menuId: string,
    dto: MenuOptionGroupsSetDto,
    user: AuthenticatedUser,
  ): Promise<OptionGroupResponse[]> {
    await this.requireOutlet(outletId, user.businessId);

    const menu = await this.prisma.menuItem.findFirst({
      where: { id: menuId, businessId: user.businessId },
      select: { id: true },
    });
    if (!menu) {
      throw apiError(404, 'NOT_FOUND', 'Menu item not found');
    }

    const uniqueIds = [...new Set(dto.optionGroupIds)];
    if (uniqueIds.length > 0) {
      const found = await this.prisma.optionGroup.findMany({
        where: { id: { in: uniqueIds }, businessId: user.businessId, archivedAt: null },
        select: { id: true },
      });
      if (found.length !== uniqueIds.length) {
        throw apiError(404, 'NOT_FOUND', 'One or more option groups were not found');
      }
    }

    await this.prisma.$transaction(async (tx) => {
      await tx.menuItemOptionGroup.deleteMany({ where: { menuItemId: menuId } });
      if (uniqueIds.length > 0) {
        await tx.menuItemOptionGroup.createMany({
          data: uniqueIds.map((optionGroupId, index) => ({
            menuItemId: menuId,
            optionGroupId,
            sortOrder: index * 10,
          })),
        });
      }
    });

    const loaded = await this.loadOptionGroupsForMenus([menuId], true);
    return loaded.get(menuId) ?? [];
  }

  private toOptionGroup(
    group: {
      id: string;
      name: string;
      selectionType: OptionSelectionType;
      required: boolean;
      minSelect: number;
      maxSelect: number | null;
      isTemplate: boolean;
      options: {
        id: string;
        name: string;
        priceDeltaMinor: bigint;
        sortOrder: number;
        active: boolean;
      }[];
      _count?: { menuLinks: number };
    },
    activeOnly = false,
  ): OptionGroupResponse {
    return {
      id: group.id,
      name: group.name,
      selectionType: group.selectionType,
      required: group.required,
      minSelect: group.minSelect,
      maxSelect: group.maxSelect,
      isTemplate: group.isTemplate,
      linkedMenuCount: group._count?.menuLinks ?? 0,
      options: group.options
        .filter((opt) => (activeOnly ? opt.active : true))
        .map((opt) => ({
          id: opt.id,
          name: opt.name,
          priceDeltaMinor: Number(opt.priceDeltaMinor),
          sortOrder: opt.sortOrder,
          active: opt.active,
        })),
    };
  }

  private async loadOptionGroupsForMenus(
    menuIds: string[],
    includeInactive: boolean,
  ): Promise<Map<string, OptionGroupResponse[]>> {
    const result = new Map<string, OptionGroupResponse[]>();
    if (menuIds.length === 0 || !this.prisma.menuItemOptionGroup) {
      return result;
    }

    const links = await this.prisma.menuItemOptionGroup.findMany({
      where: {
        menuItemId: { in: menuIds },
        optionGroup: { archivedAt: null },
      },
      orderBy: [{ sortOrder: 'asc' }, { createdAt: 'asc' }],
      include: {
        optionGroup: {
          include: {
            options: { orderBy: [{ sortOrder: 'asc' }, { createdAt: 'asc' }] },
            _count: { select: { menuLinks: true } },
          },
        },
      },
    });

    for (const link of links) {
      const list = result.get(link.menuItemId) ?? [];
      list.push(this.toOptionGroup(link.optionGroup, !includeInactive));
      result.set(link.menuItemId, list);
    }

    return result;
  }

  private toMenu(
    menu: MenuRecord,
    availability: Map<string, number | null>,
    optionGroups: OptionGroupResponse[] = [],
  ): MenuResponse {
    return {
      id: menu.id,
      code: menu.code ?? null,
      name: menu.name,
      description: menu.description,
      categoryId: menu.categoryId,
      taxable: menu.taxable ?? true,
      serviceChargeable: menu.serviceChargeable ?? true,
      revision: menu.revision,
      archived: menu.archivedAt !== null,
      variants: menu.variants.map((variant) =>
        this.toVariant(variant, availability.get(variant.id) ?? null),
      ),
      optionGroups,
    };
  }

  private toVariant(variant: VariantRecord, availableUnits: number | null): VariantResponse {
    return {
      id: variant.id,
      name: variant.name,
      priceMinor: Number(variant.priceMinor),
      stockPolicy: variant.stockPolicy,
      revision: variant.revision,
      enabled: variant.active,
      availableUnits,
    };
  }

  private async loadAvailability(
    outletId: string,
    variants: { id: string; stockPolicy: StockPolicy }[],
  ): Promise<Map<string, number | null>> {
    const availability = new Map<string, number | null>();
    const trackedIds = [
      ...new Set(
        variants
          .filter((variant) => variant.stockPolicy === StockPolicy.TRACKED)
          .map((variant) => variant.id),
      ),
    ];

    for (const variant of variants) {
      if (variant.stockPolicy !== StockPolicy.TRACKED) {
        availability.set(variant.id, null);
      }
    }

    if (trackedIds.length === 0) {
      return availability;
    }

    const recipes = await this.prisma.recipeVersion.findMany({
      where: { outletId, variantId: { in: trackedIds } },
      orderBy: [{ variantId: 'asc' }, { version: 'asc' }],
      select: {
        variantId: true,
        version: true,
        lines: {
          select: { stockItemId: true, quantityPerSaleUnit: true },
        },
      },
    });
    const latest = new Map<string, (typeof recipes)[number]>();

    for (const recipe of recipes) {
      latest.set(recipe.variantId, recipe);
    }

    const stockItemIds = [
      ...new Set(
        [...latest.values()].flatMap((recipe) => recipe.lines.map((line) => line.stockItemId)),
      ),
    ];
    const balances =
      stockItemIds.length === 0
        ? []
        : await this.prisma.stockBalance.findMany({
            where: { outletId, stockItemId: { in: stockItemIds } },
            select: { stockItemId: true, quantity: true },
          });
    const quantities = new Map(
      balances.map((balance) => [balance.stockItemId, new Prisma.Decimal(balance.quantity)]),
    );

    for (const variant of variants) {
      if (variant.stockPolicy !== StockPolicy.TRACKED) {
        continue;
      }

      const recipe = latest.get(variant.id);

      if (!recipe || recipe.lines.length === 0) {
        availability.set(variant.id, 0);
        continue;
      }

      let minimum: number | null = null;

      for (const line of recipe.lines) {
        const perSaleUnit = new Prisma.Decimal(line.quantityPerSaleUnit);
        const available = quantities.get(line.stockItemId) ?? new Prisma.Decimal(0);

        if (perSaleUnit.lessThanOrEqualTo(0)) {
          minimum = 0;
          break;
        }

        const units = Math.max(0, available.div(perSaleUnit).floor().toNumber());
        minimum = minimum === null ? units : Math.min(minimum, units);
      }

      availability.set(variant.id, minimum ?? 0);
    }

    return availability;
  }
}
