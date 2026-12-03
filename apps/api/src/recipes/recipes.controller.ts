import { Controller, Delete, Get, Patch, Post } from '@nestjs/common';
import {
  createRecipeVariantBody,
  updateRecipeVariantBody,
  upsertDishSkillBody,
  uuid,
  type CreateRecipeVariantBody,
  type UpdateRecipeVariantBody,
  type UpsertDishSkillBody,
} from '@family/contracts';
import { CurrentUser, JwtUser } from '../auth/jwt.guard';
import { ZodBody, ZodParam } from '../common/zod';
import { RecipesService } from './recipes.service';

@Controller()
export class RecipesController {
  constructor(private readonly service: RecipesService) {}

  @Get('recipes')
  list(@CurrentUser() user: JwtUser) {
    return this.service.list(user);
  }

  @Get('recipes/:dishId')
  get(@ZodParam('dishId', uuid) dishId: string, @CurrentUser() user: JwtUser) {
    return this.service.get(dishId, user);
  }

  @Post('dishes/:dishId/recipe-variants')
  createVariant(
    @ZodParam('dishId', uuid) dishId: string,
    @ZodBody(createRecipeVariantBody) dto: CreateRecipeVariantBody,
    @CurrentUser() user: JwtUser,
  ) {
    return this.service.createVariant(dishId, dto, user);
  }

  @Patch('recipe-variants/:id')
  updateVariant(
    @ZodParam('id', uuid) id: string,
    @ZodBody(updateRecipeVariantBody) dto: UpdateRecipeVariantBody,
    @CurrentUser() user: JwtUser,
  ) {
    return this.service.updateVariant(id, dto, user);
  }

  @Delete('recipe-variants/:id')
  archiveVariant(@ZodParam('id', uuid) id: string, @CurrentUser() user: JwtUser) {
    return this.service.archiveVariant(id, user);
  }

  @Post('member-dish-skills')
  upsertSkill(
    @ZodBody(upsertDishSkillBody) dto: UpsertDishSkillBody,
    @CurrentUser() user: JwtUser,
  ) {
    return this.service.upsertSkill(dto, user);
  }

  @Delete('members/:memberId/dish-skills/:dishId')
  removeSkill(
    @ZodParam('memberId', uuid) memberId: string,
    @ZodParam('dishId', uuid) dishId: string,
    @CurrentUser() user: JwtUser,
  ) {
    return this.service.removeSkill(memberId, dishId, user);
  }
}
