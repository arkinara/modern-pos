import { Body, Controller, Delete, Get, HttpCode, Param, Patch, Post, Put, Query } from '@nestjs/common';
import { Role } from '@prisma/client';
import type { AuthenticatedUser } from '../auth/auth.types';
import { CurrentUser } from '../common/decorators/current-user.decorator';
import { Roles } from '../common/decorators/roles.decorator';
import {
  CatalogService,
  type CategoryResponse,
  type DuplicateMenuResponse,
  type MenuPageResponse,
  type MenuResponse,
  type OptionGroupResponse,
  type VariantResponse,
} from './catalog.service';
import { CatalogArchiveDto } from './dto/catalog-archive.dto';
import { CategoryCreateDto } from './dto/category-create.dto';
import { CategoryUpdateDto } from './dto/category-update.dto';
import { MenuCreateDto } from './dto/menu-create.dto';
import { MenuDuplicatesQueryDto } from './dto/menu-duplicates-query.dto';
import { MenuImportDto } from './dto/menu-import.dto';
import { MenuListQueryDto } from './dto/menu-list-query.dto';
import { MenuOptionGroupsSetDto } from './dto/menu-option-groups-set.dto';
import { MenuUpdateDto } from './dto/menu-update.dto';
import { MenuVariantUpdateDto } from './dto/menu-variant-update.dto';
import { OptionGroupCreateDto } from './dto/option-group-create.dto';
import { OptionGroupUpdateDto } from './dto/option-group-update.dto';
import type { MenuImportResult } from './catalog-import';

@Controller('outlets/:outletId')
export class CatalogController {
  constructor(private readonly catalog: CatalogService) {}

  @Get('categories')
  listCategories(
    @Param('outletId') outletId: string,
    @CurrentUser() user: AuthenticatedUser,
  ): Promise<CategoryResponse[]> {
    return this.catalog.listCategories(outletId, user);
  }

  @Roles(Role.OWNER)
  @Post('categories')
  createCategory(
    @Param('outletId') outletId: string,
    @Body() dto: CategoryCreateDto,
    @CurrentUser() user: AuthenticatedUser,
  ): Promise<CategoryResponse> {
    return this.catalog.createCategory(outletId, dto, user);
  }

  @Roles(Role.OWNER)
  @Patch('categories/:categoryId')
  updateCategory(
    @Param('outletId') outletId: string,
    @Param('categoryId') categoryId: string,
    @Body() dto: CategoryUpdateDto,
    @CurrentUser() user: AuthenticatedUser,
  ): Promise<CategoryResponse> {
    return this.catalog.updateCategory(outletId, categoryId, dto, user);
  }

  @Roles(Role.OWNER)
  @Delete('categories/:categoryId')
  @HttpCode(204)
  deleteCategory(
    @Param('outletId') outletId: string,
    @Param('categoryId') categoryId: string,
    @CurrentUser() user: AuthenticatedUser,
  ): Promise<void> {
    return this.catalog.deleteCategory(outletId, categoryId, user);
  }

  @Get('menu')
  listMenu(
    @Param('outletId') outletId: string,
    @Query() query: MenuListQueryDto,
    @CurrentUser() user: AuthenticatedUser,
  ): Promise<MenuPageResponse> {
    return this.catalog.listMenu(outletId, query, user);
  }

  @Get('menu/duplicates')
  listDuplicateMenus(
    @Param('outletId') outletId: string,
    @Query() query: MenuDuplicatesQueryDto,
    @CurrentUser() user: AuthenticatedUser,
  ): Promise<DuplicateMenuResponse> {
    return this.catalog.listDuplicateMenus(outletId, query, user);
  }

  @Roles(Role.OWNER)
  @Post('menu')
  createMenu(
    @Param('outletId') outletId: string,
    @Body() dto: MenuCreateDto,
    @CurrentUser() user: AuthenticatedUser,
  ): Promise<MenuResponse> {
    return this.catalog.createMenu(outletId, dto, user);
  }

  @Roles(Role.OWNER)
  @Post('menu/import')
  @HttpCode(200)
  importMenu(
    @Param('outletId') outletId: string,
    @Body() dto: MenuImportDto,
    @CurrentUser() user: AuthenticatedUser,
  ): Promise<MenuImportResult> {
    return this.catalog.importMenu(outletId, dto, user);
  }

  @Roles(Role.OWNER)
  @Patch('menu/:menuId')
  updateMenu(
    @Param('outletId') outletId: string,
    @Param('menuId') menuId: string,
    @Body() dto: MenuUpdateDto,
    @CurrentUser() user: AuthenticatedUser,
  ): Promise<MenuResponse> {
    return this.catalog.updateMenu(outletId, menuId, dto, user);
  }

  @Roles(Role.OWNER)
  @Post('menu/:menuId/archive')
  @HttpCode(204)
  archiveMenu(
    @Param('outletId') outletId: string,
    @Param('menuId') menuId: string,
    @Body() dto: CatalogArchiveDto,
    @CurrentUser() user: AuthenticatedUser,
  ): Promise<void> {
    return this.catalog.archiveMenu(outletId, menuId, dto, user);
  }

  @Roles(Role.OWNER)
  @Post('menu/:menuId/unarchive')
  @HttpCode(204)
  unarchiveMenu(
    @Param('outletId') outletId: string,
    @Param('menuId') menuId: string,
    @Body() dto: CatalogArchiveDto,
    @CurrentUser() user: AuthenticatedUser,
  ): Promise<void> {
    return this.catalog.unarchiveMenu(outletId, menuId, dto, user);
  }

  @Roles(Role.OWNER)
  @Delete('menu/:menuId')
  @HttpCode(204)
  deleteMenu(
    @Param('outletId') outletId: string,
    @Param('menuId') menuId: string,
    @CurrentUser() user: AuthenticatedUser,
  ): Promise<void> {
    return this.catalog.deleteMenu(outletId, menuId, user);
  }

  @Get('option-groups')
  listOptionGroups(
    @Param('outletId') outletId: string,
    @CurrentUser() user: AuthenticatedUser,
  ): Promise<OptionGroupResponse[]> {
    return this.catalog.listOptionGroups(outletId, user);
  }

  @Roles(Role.OWNER)
  @Post('option-groups')
  createOptionGroup(
    @Param('outletId') outletId: string,
    @Body() dto: OptionGroupCreateDto,
    @CurrentUser() user: AuthenticatedUser,
  ): Promise<OptionGroupResponse> {
    return this.catalog.createOptionGroup(outletId, dto, user);
  }

  @Roles(Role.OWNER)
  @Patch('option-groups/:groupId')
  updateOptionGroup(
    @Param('outletId') outletId: string,
    @Param('groupId') groupId: string,
    @Body() dto: OptionGroupUpdateDto,
    @CurrentUser() user: AuthenticatedUser,
  ): Promise<OptionGroupResponse> {
    return this.catalog.updateOptionGroup(outletId, groupId, dto, user);
  }

  @Roles(Role.OWNER)
  @Delete('option-groups/:groupId')
  @HttpCode(204)
  deleteOptionGroup(
    @Param('outletId') outletId: string,
    @Param('groupId') groupId: string,
    @CurrentUser() user: AuthenticatedUser,
  ): Promise<void> {
    return this.catalog.deleteOptionGroup(outletId, groupId, user);
  }

  @Roles(Role.OWNER)
  @Put('menu/:menuId/option-groups')
  setMenuOptionGroups(
    @Param('outletId') outletId: string,
    @Param('menuId') menuId: string,
    @Body() dto: MenuOptionGroupsSetDto,
    @CurrentUser() user: AuthenticatedUser,
  ): Promise<OptionGroupResponse[]> {
    return this.catalog.setMenuOptionGroups(outletId, menuId, dto, user);
  }

  @Roles(Role.OWNER)
  @Patch('variants/:variantId')
  updateVariant(
    @Param('outletId') outletId: string,
    @Param('variantId') variantId: string,
    @Body() dto: MenuVariantUpdateDto,
    @CurrentUser() user: AuthenticatedUser,
  ): Promise<VariantResponse> {
    return this.catalog.updateVariant(outletId, variantId, dto, user);
  }
}
