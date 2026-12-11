import { Controller, Delete, Get, Post } from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import {
  CreateMenuShareBody,
  MenuShareListQuery,
  PublicMenuShareQuery,
  PublicWithdrawShareQuery,
  ReviewMenuShareRequestBody,
  SubmitMenuShareRequestsBody,
  createMenuShareBody,
  menuShareListQuery,
  menuShareTokenString,
  publicMenuShareQuery,
  publicWithdrawShareQuery,
  reviewMenuShareRequestBody,
  submitMenuShareRequestsBody,
  uuid,
} from '@family/contracts';
import { RequireCapabilities } from '../auth/capabilities';
import { CurrentUser, JwtUser, Public } from '../auth/jwt.guard';
import { ZodBody, ZodParam, ZodQuery } from '../common/zod';
import { MenuSharesService } from './menu-shares.service';
import { MenuSharesPortalService } from './menu-shares-portal.service';

@Controller()
export class MenuSharesController {
  constructor(
    private readonly service: MenuSharesService,
    private readonly portal: MenuSharesPortalService,
  ) {}

  @Post('menus/shares')
  @RequireCapabilities('place_meal_order')
  create(
    @ZodBody(createMenuShareBody) body: CreateMenuShareBody,
    @CurrentUser() user: JwtUser,
  ) {
    return this.service.createShare(body, user);
  }

  @Get('menus/shares')
  list(
    @ZodQuery(menuShareListQuery) query: MenuShareListQuery,
    @CurrentUser() user: JwtUser,
  ) {
    return this.service.listByDate(query.date, user.householdId);
  }

  @Delete('menus/shares/:id')
  @RequireCapabilities('place_meal_order')
  revoke(@ZodParam('id', uuid) id: string, @CurrentUser() user: JwtUser) {
    return this.service.revokeShare(id, user);
  }

  @Post('menu-share-requests/:id/review')
  @RequireCapabilities('place_meal_order')
  reviewRequest(
    @ZodParam('id', uuid) id: string,
    @ZodBody(reviewMenuShareRequestBody) body: ReviewMenuShareRequestBody,
    @CurrentUser() user: JwtUser,
  ) {
    return this.service.reviewRequest(id, body, user);
  }

  @Post('menus/shares/:id/accept-all')
  @RequireCapabilities('place_meal_order')
  acceptAll(@ZodParam('id', uuid) id: string, @CurrentUser() user: JwtUser) {
    return this.service.acceptAll(id, user);
  }

  @Public()
  @Throttle({ default: { limit: 60, ttl: 60_000 } })
  @Get('menu-shares/:token')
  publicGet(
    @ZodParam('token', menuShareTokenString) token: string,
    @ZodQuery(publicMenuShareQuery) query: PublicMenuShareQuery,
  ) {
    return this.portal.publicGet(token, query.clientToken);
  }

  @Public()
  @Throttle({ default: { limit: 20, ttl: 60_000 } })
  @Post('menu-shares/:token/requests')
  publicSubmit(
    @ZodParam('token', menuShareTokenString) token: string,
    @ZodBody(submitMenuShareRequestsBody) body: SubmitMenuShareRequestsBody,
  ) {
    return this.portal.publicSubmit(token, body);
  }

  @Public()
  @Throttle({ default: { limit: 20, ttl: 60_000 } })
  @Delete('menu-shares/:token/requests/:requestId')
  publicWithdraw(
    @ZodParam('token', menuShareTokenString) token: string,
    @ZodParam('requestId', uuid) requestId: string,
    @ZodQuery(publicWithdrawShareQuery) query: PublicWithdrawShareQuery,
  ) {
    return this.portal.publicWithdraw(token, requestId, query.clientToken);
  }
}
