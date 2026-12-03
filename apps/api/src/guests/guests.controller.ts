import { Controller, Delete, Get, Param, Patch, Post } from '@nestjs/common';
import {
  createGuestBody,
  createGuestInvitationBody,
  createGuestWifiProfileBody,
  createVisitBody,
  guestMealRequestBody,
  guestPollVoteBody,
  guestResponseBody,
  reviewGuestMealRequestBody,
  updateGuestBody,
  updateGuestWifiProfileBody,
  updateVisitBody,
  uuid,
  visitListQuery,
  type CreateGuestBody,
  type CreateGuestInvitationBody,
  type CreateGuestWifiProfileBody,
  type CreateVisitBody,
  type GuestMealRequestBody,
  type GuestPollVoteBody,
  type GuestResponseBody,
  type ReviewGuestMealRequestBody,
  type UpdateGuestBody,
  type UpdateGuestWifiProfileBody,
  type UpdateVisitBody,
  type VisitListQuery,
} from '@family/contracts';
import { CurrentUser, JwtUser, Public } from '../auth/jwt.guard';
import { RequireCapabilities } from '../auth/capabilities';
import { ZodBody, ZodParam, ZodQuery } from '../common/zod';
import { GuestsService } from './guests.service';
import { GuestPortalService } from './guest-portal.service';
import { GuestWifiProfilesService } from './guest-wifi-profiles.service';
import { GuestInvitationsService } from './guest-invitations.service';

@Controller()
export class GuestsController {
  constructor(
    private readonly service: GuestsService,
    private readonly portal: GuestPortalService,
    private readonly wifiProfiles: GuestWifiProfilesService,
    private readonly invitations: GuestInvitationsService,
  ) {}

  @Get('guests')
  @RequireCapabilities('manage_guests')
  listGuests(@CurrentUser() user: JwtUser) {
    return this.service.listGuests(user);
  }

  @Post('guests')
  @RequireCapabilities('manage_guests')
  createGuest(@ZodBody(createGuestBody) dto: CreateGuestBody, @CurrentUser() user: JwtUser) {
    return this.service.createGuest(dto, user);
  }

  @Patch('guests/:id')
  @RequireCapabilities('manage_guests')
  updateGuest(
    @ZodParam('id', uuid) id: string,
    @ZodBody(updateGuestBody) dto: UpdateGuestBody,
    @CurrentUser() user: JwtUser,
  ) {
    return this.service.updateGuest(id, dto, user);
  }

  @Post('guests/:id/anonymize')
  @RequireCapabilities('manage_guests')
  anonymizeGuest(@ZodParam('id', uuid) id: string, @CurrentUser() user: JwtUser) {
    return this.service.anonymizeGuest(id, user);
  }

  @Get('guest-wifi-profiles')
  @RequireCapabilities('manage_guests')
  listGuestWifiProfiles(@CurrentUser() user: JwtUser) {
    return this.wifiProfiles.listGuestWifiProfiles(user);
  }

  @Post('guest-wifi-profiles')
  @RequireCapabilities('manage_guests')
  createGuestWifiProfile(
    @ZodBody(createGuestWifiProfileBody) dto: CreateGuestWifiProfileBody,
    @CurrentUser() user: JwtUser,
  ) {
    return this.wifiProfiles.createGuestWifiProfile(dto, user);
  }

  @Patch('guest-wifi-profiles/:id')
  @RequireCapabilities('manage_guests')
  updateGuestWifiProfile(
    @ZodParam('id', uuid) id: string,
    @ZodBody(updateGuestWifiProfileBody) dto: UpdateGuestWifiProfileBody,
    @CurrentUser() user: JwtUser,
  ) {
    return this.wifiProfiles.updateGuestWifiProfile(id, dto, user);
  }

  @Get('visits')
  @RequireCapabilities('manage_guests')
  listVisits(@CurrentUser() user: JwtUser, @ZodQuery(visitListQuery) query: VisitListQuery) {
    return this.service.listVisits(user, query.status);
  }

  @Post('visits')
  @RequireCapabilities('manage_guests')
  createVisit(@ZodBody(createVisitBody) dto: CreateVisitBody, @CurrentUser() user: JwtUser) {
    return this.service.createVisit(dto, user);
  }

  @Patch('visits/:id')
  @RequireCapabilities('manage_guests')
  updateVisit(
    @ZodParam('id', uuid) id: string,
    @ZodBody(updateVisitBody) dto: UpdateVisitBody,
    @CurrentUser() user: JwtUser,
  ) {
    return this.service.updateVisit(id, dto, user);
  }

  @Post('visits/:id/invitations')
  @RequireCapabilities('manage_guests')
  createInvitation(
    @ZodParam('id', uuid) id: string,
    @ZodBody(createGuestInvitationBody) dto: CreateGuestInvitationBody,
    @CurrentUser() user: JwtUser,
  ) {
    return this.invitations.createInvitation(id, dto, user);
  }

  @Delete('guest-invitations/:id')
  @RequireCapabilities('manage_guests')
  revokeInvitation(@ZodParam('id', uuid) id: string, @CurrentUser() user: JwtUser) {
    return this.invitations.revokeInvitation(id, user);
  }

  @Public()
  @Get('guest-invitations/:token')
  publicInvitation(@Param('token') token: string) {
    return this.portal.publicInvitation(token);
  }

  @Public()
  @Post('guest-invitations/:token/response')
  respond(@Param('token') token: string, @ZodBody(guestResponseBody) dto: GuestResponseBody) {
    return this.portal.respond(token, dto);
  }

  @Public()
  @Get('guest-invitations/:token/movie-polls')
  publicMoviePolls(@Param('token') token: string) {
    return this.portal.publicMoviePolls(token);
  }

  @Public()
  @Post('guest-invitations/:token/movie-polls/:pollId/votes')
  voteMoviePoll(
    @Param('token') token: string,
    @ZodParam('pollId', uuid) pollId: string,
    @ZodBody(guestPollVoteBody) dto: GuestPollVoteBody,
  ) {
    return this.portal.voteMoviePoll(token, pollId, dto);
  }

  @Public()
  @Get('guest-invitations/:token/meal-requests')
  publicMealRequests(@Param('token') token: string) {
    return this.portal.publicMealRequests(token);
  }

  @Public()
  @Get('guest-invitations/:token/meal-options')
  publicMealOptions(@Param('token') token: string) {
    return this.portal.publicMealOptions(token);
  }

  @Public()
  @Post('guest-invitations/:token/meal-options/:menuItemId/request')
  claimMealOption(
    @Param('token') token: string,
    @ZodParam('menuItemId', uuid) menuItemId: string,
  ) {
    return this.portal.claimMealOption(token, menuItemId);
  }

  @Public()
  @Post('guest-invitations/:token/meal-requests')
  submitMealRequest(
    @Param('token') token: string,
    @ZodBody(guestMealRequestBody) dto: GuestMealRequestBody,
  ) {
    return this.portal.submitMealRequest(token, dto);
  }

  @Patch('guest-meal-requests/:id')
  @RequireCapabilities('manage_guests')
  reviewMealRequest(
    @ZodParam('id', uuid) id: string,
    @ZodBody(reviewGuestMealRequestBody) dto: ReviewGuestMealRequestBody,
    @CurrentUser() user: JwtUser,
  ) {
    return this.service.reviewMealRequest(id, dto, user);
  }
}
