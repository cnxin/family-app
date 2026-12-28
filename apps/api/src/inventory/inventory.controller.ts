import { Controller, Delete, Get, Patch, Post } from '@nestjs/common';
import {
  confirmShoppingReceiptBody,
  createInventoryBatchBody,
  createInventoryItemBody,
  inventoryBatchesQuery,
  inventoryTransactionsQuery,
  setLocationBody,
  shoppingInventoryPreviewQuery,
  updateInventoryBatchBody,
  updateInventoryItemBody,
  uuid,
  type ConfirmShoppingReceiptBody,
  type CreateInventoryBatchBody,
  type CreateInventoryItemBody,
  type InventoryBatchesQuery,
  type InventoryTransactionsQuery,
  type SetLocationBody,
  type ShoppingInventoryPreviewQuery,
  type UpdateInventoryBatchBody,
  type UpdateInventoryItemBody,
} from '@family/contracts';
import { RequireCapabilities } from '../auth/capabilities';
import { CurrentUser, JwtUser } from '../auth/jwt.guard';
import { ZodBody, ZodParam, ZodQuery } from '../common/zod';
import { InventoryBatchesService } from './inventory-batches.service';
import { InventoryTransactionsService } from './inventory-transactions.service';
import { InventoryShoppingReceiptService } from './inventory-shopping-receipt.service';
import { InventoryMenuConsumptionService } from './inventory-menu-consumption.service';
import { InventoryService } from './inventory.service';

@Controller()
export class InventoryController {
  constructor(
    private readonly service: InventoryService,
    private readonly ledger: InventoryTransactionsService,
    private readonly batchesService: InventoryBatchesService,
    private readonly shoppingReceipt: InventoryShoppingReceiptService,
    private readonly menuConsumption: InventoryMenuConsumptionService,
  ) {}

  @Get('inventory')
  list(@CurrentUser() user: JwtUser) {
    return this.service.list(user.householdId);
  }

  @Post('inventory-items')
  @RequireCapabilities('manage_inventory')
  create(
    @ZodBody(createInventoryItemBody) dto: CreateInventoryItemBody,
    @CurrentUser() user: JwtUser,
  ) {
    return this.service.create(dto, user);
  }

  @Patch('inventory-items/:id')
  @RequireCapabilities('manage_inventory')
  update(
    @ZodParam('id', uuid) id: string,
    @ZodBody(updateInventoryItemBody) dto: UpdateInventoryItemBody,
    @CurrentUser() user: JwtUser,
  ) {
    return this.service.update(id, dto, user);
  }

  @Delete('inventory-items/:id')
  @RequireCapabilities('manage_inventory')
  remove(@ZodParam('id', uuid) id: string, @CurrentUser() user: JwtUser) {
    return this.service.remove(id, user.householdId, user);
  }

  @Get('inventory-transactions')
  transactions(
    @ZodQuery(inventoryTransactionsQuery) query: InventoryTransactionsQuery,
    @CurrentUser() user: JwtUser,
  ) {
    return this.ledger.list(
      user.householdId,
      query.inventoryItemId,
      query.limit,
    );
  }

  @Get('inventory-batches')
  batches(
    @ZodQuery(inventoryBatchesQuery) query: InventoryBatchesQuery,
    @CurrentUser() user: JwtUser,
  ) {
    return this.batchesService.list(
      user.householdId,
      query.inventoryItemId,
      query.status,
      query.days,
    );
  }

  @Post('inventory-batches')
  @RequireCapabilities('manage_inventory')
  createBatch(
    @ZodBody(createInventoryBatchBody) dto: CreateInventoryBatchBody,
    @CurrentUser() user: JwtUser,
  ) {
    return this.batchesService.create(dto, user);
  }

  @Patch('inventory-batches/:id')
  @RequireCapabilities('manage_inventory')
  updateBatch(
    @ZodParam('id', uuid) id: string,
    @ZodBody(updateInventoryBatchBody) dto: UpdateInventoryBatchBody,
    @CurrentUser() user: JwtUser,
  ) {
    return this.batchesService.update(id, dto, user);
  }

  @Patch('inventory-batches/:id/location')
  @RequireCapabilities('manage_inventory')
  setBatchLocation(
    @ZodParam('id', uuid) id: string,
    @ZodBody(setLocationBody) dto: SetLocationBody,
    @CurrentUser() user: JwtUser,
  ) {
    return this.batchesService.setLocation(id, dto.locationId, user);
  }

  @Get('shopping-items/:id/inventory-preview')
  shoppingPreview(
    @ZodParam('id', uuid) id: string,
    @ZodQuery(shoppingInventoryPreviewQuery) query: ShoppingInventoryPreviewQuery,
    @CurrentUser() user: JwtUser,
  ) {
    return this.shoppingReceipt.shoppingPreview(
      id,
      user.householdId,
      query.inventoryItemId,
    );
  }

  @Post('shopping-items/:id/confirm-stock')
  @RequireCapabilities('manage_inventory')
  confirmShoppingReceipt(
    @ZodParam('id', uuid) id: string,
    @ZodBody(confirmShoppingReceiptBody) dto: ConfirmShoppingReceiptBody,
    @CurrentUser() user: JwtUser,
  ) {
    return this.shoppingReceipt.confirmShoppingReceipt(
      id,
      dto.inventoryItemId ?? undefined,
      dto.batch ?? undefined,
      user,
      dto.locationId,
    );
  }

  @Get('menus/:id/inventory-preview')
  menuPreview(@ZodParam('id', uuid) id: string, @CurrentUser() user: JwtUser) {
    return this.menuConsumption.menuPreview(id, user.householdId);
  }

  @Post('menus/:id/confirm-consumption')
  @RequireCapabilities('manage_inventory')
  confirmMenuConsumption(
    @ZodParam('id', uuid) id: string,
    @CurrentUser() user: JwtUser,
  ) {
    return this.menuConsumption.confirmMenuConsumption(id, user);
  }

  @Post('inventory-transactions/:id/reverse')
  @RequireCapabilities('manage_inventory')
  reverse(@ZodParam('id', uuid) id: string, @CurrentUser() user: JwtUser) {
    return this.ledger.reverse(id, user);
  }
}
