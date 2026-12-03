import { Controller, Get, Patch, Post } from '@nestjs/common';
import {
  applyTravelTemplateBody,
  createTravelItemBody,
  createTravelPlanBody,
  createTravelTemplateBody,
  travelPlanListQuery,
  travelTemplateListQuery,
  travelVersionOperationBody,
  updateTravelItemBody,
  updateTravelPlanBody,
  updateTravelTemplateBody,
  uuid,
  type ApplyTravelTemplateBody,
  type CreateTravelItemBody,
  type CreateTravelPlanBody,
  type CreateTravelTemplateBody,
  type TravelPlanListQuery,
  type TravelTemplateListQuery,
  type TravelVersionOperationBody,
  type UpdateTravelItemBody,
  type UpdateTravelPlanBody,
  type UpdateTravelTemplateBody,
} from '@family/contracts';
import { CurrentUser, JwtUser } from '../auth/jwt.guard';
import { ZodBody, ZodParam, ZodQuery } from '../common/zod';
import { TravelService } from './travel.service';
import { TravelItemsService } from './travel-items.service';
import { TravelTemplatesService } from './travel-templates.service';

@Controller()
export class TravelController {
  constructor(
    private readonly service: TravelService,
    private readonly items: TravelItemsService,
    private readonly templatesService: TravelTemplatesService,
  ) {}

  @Get('travel-plans')
  listPlans(
    @ZodQuery(travelPlanListQuery) query: TravelPlanListQuery,
    @CurrentUser() user: JwtUser,
  ) {
    return this.service.listPlans(query, user);
  }

  @Get('travel-plans/:id')
  detail(@ZodParam('id', uuid) id: string, @CurrentUser() user: JwtUser) {
    return this.service.detail(id, user);
  }

  @Post('travel-plans')
  createPlan(
    @ZodBody(createTravelPlanBody) dto: CreateTravelPlanBody,
    @CurrentUser() user: JwtUser,
  ) {
    return this.service.createPlan(dto, user);
  }

  @Patch('travel-plans/:id')
  updatePlan(
    @ZodParam('id', uuid) id: string,
    @ZodBody(updateTravelPlanBody) dto: UpdateTravelPlanBody,
    @CurrentUser() user: JwtUser,
  ) {
    return this.service.updatePlan(id, dto, user);
  }

  @Post('travel-plans/:id/complete')
  completePlan(
    @ZodParam('id', uuid) id: string,
    @ZodBody(travelVersionOperationBody) dto: TravelVersionOperationBody,
    @CurrentUser() user: JwtUser,
  ) {
    return this.service.completePlan(id, dto, user);
  }

  @Post('travel-plans/:id/reopen')
  reopenPlan(
    @ZodParam('id', uuid) id: string,
    @ZodBody(travelVersionOperationBody) dto: TravelVersionOperationBody,
    @CurrentUser() user: JwtUser,
  ) {
    return this.service.reopenPlan(id, dto, user);
  }

  @Post('travel-plans/:id/cancel')
  cancelPlan(
    @ZodParam('id', uuid) id: string,
    @ZodBody(travelVersionOperationBody) dto: TravelVersionOperationBody,
    @CurrentUser() user: JwtUser,
  ) {
    return this.service.cancelPlan(id, dto, user);
  }

  @Post('travel-plans/:id/archive')
  archivePlan(
    @ZodParam('id', uuid) id: string,
    @ZodBody(travelVersionOperationBody) dto: TravelVersionOperationBody,
    @CurrentUser() user: JwtUser,
  ) {
    return this.service.archivePlan(id, dto, user);
  }

  @Post('travel-plans/:id/restore')
  restorePlan(
    @ZodParam('id', uuid) id: string,
    @ZodBody(travelVersionOperationBody) dto: TravelVersionOperationBody,
    @CurrentUser() user: JwtUser,
  ) {
    return this.service.restorePlan(id, dto, user);
  }

  @Post('travel-plans/:planId/items')
  createItem(
    @ZodParam('planId', uuid) planId: string,
    @ZodBody(createTravelItemBody) dto: CreateTravelItemBody,
    @CurrentUser() user: JwtUser,
  ) {
    return this.items.createItem(planId, dto, user);
  }

  @Patch('travel-plans/:planId/items/:itemId')
  updateItem(
    @ZodParam('planId', uuid) planId: string,
    @ZodParam('itemId', uuid) itemId: string,
    @ZodBody(updateTravelItemBody) dto: UpdateTravelItemBody,
    @CurrentUser() user: JwtUser,
  ) {
    return this.items.updateItem(planId, itemId, dto, user);
  }

  @Post('travel-plans/:planId/items/:itemId/complete')
  completeItem(
    @ZodParam('planId', uuid) planId: string,
    @ZodParam('itemId', uuid) itemId: string,
    @ZodBody(travelVersionOperationBody) dto: TravelVersionOperationBody,
    @CurrentUser() user: JwtUser,
  ) {
    return this.items.completeItem(planId, itemId, dto, user);
  }

  @Post('travel-plans/:planId/items/:itemId/restore')
  restoreItem(
    @ZodParam('planId', uuid) planId: string,
    @ZodParam('itemId', uuid) itemId: string,
    @ZodBody(travelVersionOperationBody) dto: TravelVersionOperationBody,
    @CurrentUser() user: JwtUser,
  ) {
    return this.items.restoreItem(planId, itemId, dto, user);
  }

  @Post('travel-plans/:planId/items/:itemId/skip')
  skipItem(
    @ZodParam('planId', uuid) planId: string,
    @ZodParam('itemId', uuid) itemId: string,
    @ZodBody(travelVersionOperationBody) dto: TravelVersionOperationBody,
    @CurrentUser() user: JwtUser,
  ) {
    return this.items.skipItem(planId, itemId, dto, user);
  }

  @Post('travel-plans/:planId/items/:itemId/archive')
  archiveItem(
    @ZodParam('planId', uuid) planId: string,
    @ZodParam('itemId', uuid) itemId: string,
    @ZodBody(travelVersionOperationBody) dto: TravelVersionOperationBody,
    @CurrentUser() user: JwtUser,
  ) {
    return this.items.archiveItem(planId, itemId, dto, user);
  }

  @Get('travel-templates')
  listTemplates(
    @ZodQuery(travelTemplateListQuery) query: TravelTemplateListQuery,
    @CurrentUser() user: JwtUser,
  ) {
    return this.templatesService.listTemplates(query, user);
  }

  @Post('travel-templates')
  createTemplate(
    @ZodBody(createTravelTemplateBody) dto: CreateTravelTemplateBody,
    @CurrentUser() user: JwtUser,
  ) {
    return this.templatesService.createTemplate(dto, user);
  }

  @Patch('travel-templates/:id')
  updateTemplate(
    @ZodParam('id', uuid) id: string,
    @ZodBody(updateTravelTemplateBody) dto: UpdateTravelTemplateBody,
    @CurrentUser() user: JwtUser,
  ) {
    return this.templatesService.updateTemplate(id, dto, user);
  }

  @Post('travel-templates/:id/archive')
  archiveTemplate(
    @ZodParam('id', uuid) id: string,
    @ZodBody(travelVersionOperationBody) dto: TravelVersionOperationBody,
    @CurrentUser() user: JwtUser,
  ) {
    return this.templatesService.archiveTemplate(id, dto, user);
  }

  @Post('travel-templates/:id/restore')
  restoreTemplate(
    @ZodParam('id', uuid) id: string,
    @ZodBody(travelVersionOperationBody) dto: TravelVersionOperationBody,
    @CurrentUser() user: JwtUser,
  ) {
    return this.templatesService.restoreTemplate(id, dto, user);
  }

  @Post('travel-plans/:planId/templates/:templateId/apply')
  applyTemplate(
    @ZodParam('planId', uuid) planId: string,
    @ZodParam('templateId', uuid) templateId: string,
    @ZodBody(applyTravelTemplateBody) dto: ApplyTravelTemplateBody,
    @CurrentUser() user: JwtUser,
  ) {
    return this.templatesService.applyTemplate(planId, templateId, dto, user);
  }
}
