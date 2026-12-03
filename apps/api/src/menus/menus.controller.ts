import { Controller, Get, Patch, Post } from '@nestjs/common';
import {
  addMenuItemsBody,
  assignChefBody,
  menuDateRangeQuery,
  menuQuery,
  updateMenuItemBody,
  uuid,
  type AddMenuItemsBody,
  type AssignChefBody,
  type MenuDateRangeQuery,
  type MenuQuery,
  type UpdateMenuItemBody,
} from '@family/contracts';
import { RequireCapabilities } from '../auth/capabilities';
import { CurrentUser, JwtUser } from '../auth/jwt.guard';
import { ZodBody, ZodParam, ZodQuery } from '../common/zod';
import { MenusService } from './menus.service';
import { MenuKitchenService } from './menu-kitchen.service';

@Controller()
export class MenusController {
  constructor(
    private readonly service: MenusService,
    private readonly kitchen: MenuKitchenService,
  ) {}

  @Get('menu-dates')
  dateCounts(
    @ZodQuery(menuDateRangeQuery) query: MenuDateRangeQuery,
    @CurrentUser() user: JwtUser,
  ) {
    return this.service.listDateCounts(user.householdId, query.start, query.end);
  }

  @Get('menus')
  async get(
    @CurrentUser() user: JwtUser,
    @ZodQuery(menuQuery) query: MenuQuery,
  ) {
    if (query.mealType) {
      return this.service.findOrCreate(
        user.householdId,
        query.date,
        query.mealType,
      );
    }
    return this.service.listByDate(user.householdId, query.date);
  }

  @Post('menus/:id/items')
  @RequireCapabilities('place_meal_order')
  addItems(
    @ZodParam('id', uuid) id: string,
    @ZodBody(addMenuItemsBody) dto: AddMenuItemsBody,
    @CurrentUser() user: JwtUser,
  ) {
    return this.service.addItems(id, dto, user.householdId, user.memberId);
  }

  @Patch('menu-items/:id')
  updateItem(
    @ZodParam('id', uuid) id: string,
    @ZodBody(updateMenuItemBody) dto: UpdateMenuItemBody,
    @CurrentUser() user: JwtUser,
  ) {
    return this.kitchen.updateItem(id, dto, user);
  }

  @Patch('menus/:id/chef')
  @RequireCapabilities('update_meal_status')
  assignChef(
    @ZodParam('id', uuid) id: string,
    @ZodBody(assignChefBody) dto: AssignChefBody,
    @CurrentUser() user: JwtUser,
  ) {
    return this.kitchen.assignChef(id, dto.chefId, user);
  }

  @Post('menus/:id/complete')
  @RequireCapabilities('update_meal_status')
  complete(@ZodParam('id', uuid) id: string, @CurrentUser() user: JwtUser) {
    return this.kitchen.complete(id, user);
  }

  @Get('menus/:id/events')
  events(@ZodParam('id', uuid) id: string, @CurrentUser() user: JwtUser) {
    return this.service.listEvents(id, user.householdId);
  }
}
