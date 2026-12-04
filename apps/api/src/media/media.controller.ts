import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  NotFoundException,
  Param,
  Patch,
  Post,
  Put,
  Req,
  Res,
  UseInterceptors,
} from '@nestjs/common';
import { AnyFilesInterceptor } from '@nestjs/platform-express';
import {
  addMediaExternalRefsBody, type AddMediaExternalRefsBody,
  createMediaBody, type CreateMediaBody,
  createMediaRequestBody, type CreateMediaRequestBody,
  mapPlaybackUserBody, type MapPlaybackUserBody,
  mediaAvailabilityBody, type MediaAvailabilityBody,
  mediaConnectorsQuery, type MediaConnectorsQuery,
  mediaLibraryQuery, type MediaLibraryQuery,
  mediaListQuery, type MediaListQuery,
  mediaPosterQuery, type MediaPosterQuery,
  mediaRequestQuery, type MediaRequestQuery,
  mediaSearchQuery, type MediaSearchQuery,
  rotateWebhookBody, type RotateWebhookBody,
  syncMediaLibraryBody, type SyncMediaLibraryBody,
  updateIntegrationSettingsBody, type UpdateIntegrationSettingsBody,
  updateMediaBody, type UpdateMediaBody,
  updateMediaSourceSettingsBody, type UpdateMediaSourceSettingsBody,
  uuid,
  viewingHistoryQuery, type ViewingHistoryQuery,
} from '@family/contracts';
import { Request as ExpressRequest, Response } from 'express';
import { RequireCapabilities } from '../auth/capabilities';
import { CurrentUser, JwtUser, Public } from '../auth/jwt.guard';
import { multipartLimits } from '../common/multipart';
import { ZodBody, ZodParam, ZodQuery } from '../common/zod';
import { MediaConnectorsService } from './media-connectors.service';
import { IntegrationSettingsService } from './integration-settings.service';
import { MediaMetadataService } from './media-metadata.service';
import { MoviePilotWebhookService } from './moviepilot-webhook.service';
import { MediaUserMappingsService } from './media-user-mappings.service';
import { PlaybackWebhookService } from './playback-webhook.service';
import { ViewingHistoryService } from './viewing-history.service';
import { MediaLibraryService } from './media-library.service';
import { MediaLibrarySyncService } from './media-library-sync.service';
import { MediaSourceSettingsService } from './media-source-settings.service';
import { MediaService } from './media.service';
import { normalizeText } from './media-rules';
import { MediaRequestsService } from './media-requests.service';
import { MediaAvailabilityService } from './media-availability.service';

@Controller('media')
export class MediaController {
  constructor(
    private readonly service: MediaService,
    private readonly requests: MediaRequestsService,
    private readonly metadata: MediaMetadataService,
    private readonly sourceSettings: MediaSourceSettingsService,
    private readonly integrationSettings: IntegrationSettingsService,
    private readonly moviePilotWebhook: MoviePilotWebhookService,
    private readonly playbackWebhook: PlaybackWebhookService,
    private readonly viewingHistory: ViewingHistoryService,
    private readonly userMappings: MediaUserMappingsService,
    private readonly connectorsService: MediaConnectorsService,
    private readonly library: MediaLibraryService,
    private readonly availability: MediaAvailabilityService,
    private readonly librarySync: MediaLibrarySyncService,
  ) {}

  @Get('search')
  search(@ZodQuery(mediaSearchQuery) query: MediaSearchQuery, @CurrentUser() user: JwtUser) {
    return this.metadata.search(
      { query: normalizeText(query.query), type: query.type, year: query.year },
      user.householdId,
    );
  }

  @Get('metadata-sources')
  @RequireCapabilities('manage_integrations')
  metadataSources(@CurrentUser() user: JwtUser) {
    return this.sourceSettings.list(user);
  }

  @Put('metadata-sources/:provider')
  @RequireCapabilities('manage_integrations')
  async updateMetadataSource(
    @Param('provider') providerValue: string,
    @ZodBody(updateMediaSourceSettingsBody) dto: UpdateMediaSourceSettingsBody,
    @CurrentUser() user: JwtUser,
  ) {
    if (!this.sourceSettings.isProvider(providerValue)) {
      throw new NotFoundException('影视数据源不存在');
    }
    const result = await this.sourceSettings.update(providerValue, dto, user);
    this.metadata.clearHouseholdCache(user.householdId);
    return result;
  }

  @Delete('metadata-sources/:provider')
  @RequireCapabilities('manage_integrations')
  async resetMetadataSource(
    @Param('provider') providerValue: string,
    @CurrentUser() user: JwtUser,
  ) {
    if (!this.sourceSettings.isProvider(providerValue)) {
      throw new NotFoundException('影视数据源不存在');
    }
    const result = await this.sourceSettings.reset(providerValue, user);
    this.metadata.clearHouseholdCache(user.householdId);
    return result;
  }

  @Get()
  list(@ZodQuery(mediaListQuery) query: MediaListQuery, @CurrentUser() user: JwtUser) {
    return this.service.list(query, user);
  }

  @Get('connectors')
  connectors(
    @CurrentUser() user: JwtUser,
    @ZodQuery(mediaConnectorsQuery) query: MediaConnectorsQuery,
  ) {
    return this.availability.connectorStatus(user, query.refresh === 'true');
  }

  @Get('connector-settings')
  @RequireCapabilities('manage_integrations')
  connectorSettings(@CurrentUser() user: JwtUser) {
    return this.integrationSettings.list(user);
  }

  @Put('connector-settings/:kind')
  @RequireCapabilities('manage_integrations')
  async updateConnectorSettings(
    @Param('kind') kindValue: string,
    @ZodBody(updateIntegrationSettingsBody) dto: UpdateIntegrationSettingsBody,
    @CurrentUser() user: JwtUser,
  ) {
    if (!this.integrationSettings.isKind(kindValue)) {
      throw new NotFoundException('媒体服务不存在');
    }
    const result = await this.integrationSettings.update(kindValue, dto, user);
    this.connectorsService.clearHouseholdCache(user.householdId);
    return result;
  }

  @Delete('connector-settings/:kind')
  @RequireCapabilities('manage_integrations')
  async resetConnectorSettings(
    @Param('kind') kindValue: string,
    @CurrentUser() user: JwtUser,
  ) {
    if (!this.integrationSettings.isKind(kindValue)) {
      throw new NotFoundException('媒体服务不存在');
    }
    const result = await this.integrationSettings.reset(kindValue, user);
    this.connectorsService.clearHouseholdCache(user.householdId);
    return result;
  }

  @Post('connector-settings/:kind/test')
  @RequireCapabilities('manage_integrations')
  testConnectorSettings(
    @Param('kind') kindValue: string,
    @CurrentUser() user: JwtUser,
  ) {
    if (!this.integrationSettings.isKind(kindValue)) {
      throw new NotFoundException('媒体服务不存在');
    }
    return this.connectorsService.test(user.householdId, kindValue);
  }

  @Post('connector-settings/moviepilot/webhook')
  @RequireCapabilities('manage_integrations')
  rotateMoviePilotWebhook(
    @ZodBody(rotateWebhookBody) dto: RotateWebhookBody,
    @CurrentUser() user: JwtUser,
  ) {
    return this.moviePilotWebhook.rotate(dto.sourceIp, user);
  }

  @Post('connector-settings/:provider/playback-webhook')
  @RequireCapabilities('manage_integrations')
  rotatePlaybackWebhook(
    @Param('provider') providerValue: string,
    @ZodBody(rotateWebhookBody) dto: RotateWebhookBody,
    @CurrentUser() user: JwtUser,
  ) {
    if (!this.playbackWebhook.isProvider(providerValue)) {
      throw new NotFoundException('媒体服务不存在');
    }
    return this.playbackWebhook.rotate(providerValue, dto.sourceIp, user);
  }

  @Get('playback-users')
  @RequireCapabilities('manage_integrations')
  playbackUsers(@CurrentUser() user: JwtUser) {
    return this.userMappings.list(user);
  }

  @Put('playback-users/:provider/:externalUserId/mapping')
  @RequireCapabilities('manage_integrations')
  mapPlaybackUser(
    @Param('provider') providerValue: string,
    @Param('externalUserId') externalUserId: string,
    @ZodBody(mapPlaybackUserBody) dto: MapPlaybackUserBody,
    @CurrentUser() user: JwtUser,
  ) {
    if (providerValue !== 'plex' && providerValue !== 'emby') {
      throw new NotFoundException('媒体服务不存在');
    }
    return this.userMappings.map(providerValue, externalUserId, dto.memberId, user);
  }

  @Delete('playback-user-mappings/:mappingId')
  @RequireCapabilities('manage_integrations')
  unmapPlaybackUser(
    @ZodParam('mappingId', uuid) mappingId: string,
    @CurrentUser() user: JwtUser,
  ) {
    return this.userMappings.unmap(mappingId, user);
  }

  @Public()
  @Post('webhooks/moviepilot/:integrationId/:secret')
  @HttpCode(200)
  receiveMoviePilotWebhook(
    @ZodParam('integrationId', uuid) integrationId: string,
    @Param('secret') secret: string,
    @Req() request: ExpressRequest,
    @Body() body: unknown,
  ) {
    return this.moviePilotWebhook.receive(integrationId, secret, request, body);
  }

  @Public()
  @Post('webhooks/playback/:provider/:integrationId/:secret')
  @HttpCode(200)
  @UseInterceptors(
    AnyFilesInterceptor({
      limits: multipartLimits({
        fields: 12,
        fieldSize: 128 * 1024,
        files: 1,
        fileSize: 2 * 1024 * 1024,
      }),
    }),
  )
  receivePlaybackWebhook(
    @Param('provider') providerValue: string,
    @ZodParam('integrationId', uuid) integrationId: string,
    @Param('secret') secret: string,
    @Req() request: ExpressRequest,
    @Body() body: unknown,
  ) {
    if (!this.playbackWebhook.isProvider(providerValue)) {
      throw new NotFoundException('播放回调不存在');
    }
    return this.playbackWebhook.receive(providerValue, integrationId, secret, request, body);
  }

  @Get('viewing-sessions')
  viewingSessions(
    @ZodQuery(viewingHistoryQuery) query: ViewingHistoryQuery,
    @CurrentUser() user: JwtUser,
  ) {
    return this.viewingHistory.listSessions(user, query.limit ?? 50);
  }

  @Get('viewing-progress')
  viewingProgress(
    @ZodQuery(viewingHistoryQuery) query: ViewingHistoryQuery,
    @CurrentUser() user: JwtUser,
  ) {
    return this.viewingHistory.listProgress(user, query.limit ?? 100);
  }

  @Post('library-availability')
  libraryAvailability(
    @ZodBody(mediaAvailabilityBody) dto: MediaAvailabilityBody,
    @CurrentUser() user: JwtUser,
  ) {
    return this.availability.libraryAvailability(dto.mediaIds, user);
  }

  @Get('library')
  mediaLibrary(
    @ZodQuery(mediaLibraryQuery) query: MediaLibraryQuery,
    @CurrentUser() user: JwtUser,
  ) {
    return this.library.list(query, user);
  }

  @Public()
  @Get('library/:libraryItemId/poster')
  async mediaLibraryPoster(
    @ZodParam('libraryItemId', uuid) libraryItemId: string,
    @ZodQuery(mediaPosterQuery) query: MediaPosterQuery,
    @Res() response: Response,
  ) {
    const poster = await this.library.poster(libraryItemId, query.expires, query.signature);
    response.setHeader('Content-Type', poster.contentType);
    response.setHeader('Content-Length', String(poster.body.length));
    response.setHeader('Cache-Control', 'private, max-age=3600');
    response.setHeader('X-Content-Type-Options', 'nosniff');
    response.status(200).end(poster.body);
  }

  @Post('library/sync')
  @RequireCapabilities('manage_integrations')
  syncMediaLibrary(
    @ZodBody(syncMediaLibraryBody) dto: SyncMediaLibraryBody,
    @CurrentUser() user: JwtUser,
  ) {
    return this.librarySync.sync(dto.connectorKey, user);
  }

  @Post('library/:libraryItemId/add')
  addLibraryItem(
    @ZodParam('libraryItemId', uuid) libraryItemId: string,
    @CurrentUser() user: JwtUser,
  ) {
    return this.library.addToWatchlist(libraryItemId, user);
  }

  @Get('requests')
  mediaRequests(
    @ZodQuery(mediaRequestQuery) query: MediaRequestQuery,
    @CurrentUser() user: JwtUser,
  ) {
    return this.requests.list(query, user);
  }

  @Post(':mediaId/requests')
  createMediaRequest(
    @ZodParam('mediaId', uuid) mediaId: string,
    @ZodBody(createMediaRequestBody) dto: CreateMediaRequestBody,
    @CurrentUser() user: JwtUser,
  ) {
    return this.requests.create(mediaId, dto, user);
  }

  @Post('requests/:requestId/refresh')
  refreshMediaRequest(
    @ZodParam('requestId', uuid) requestId: string,
    @CurrentUser() user: JwtUser,
  ) {
    return this.requests.refresh(requestId, user);
  }

  @Delete('requests/:requestId')
  cancelMediaRequest(
    @ZodParam('requestId', uuid) requestId: string,
    @CurrentUser() user: JwtUser,
  ) {
    return this.requests.cancel(requestId, user);
  }

  @Post()
  create(@ZodBody(createMediaBody) dto: CreateMediaBody, @CurrentUser() user: JwtUser) {
    return this.service.create(dto, user);
  }

  @Patch(':id')
  update(
    @ZodParam('id', uuid) id: string,
    @ZodBody(updateMediaBody) dto: UpdateMediaBody,
    @CurrentUser() user: JwtUser,
  ) {
    return this.service.update(id, dto, user);
  }

  @Post(':id/external-refs')
  addExternalRefs(
    @ZodParam('id', uuid) id: string,
    @ZodBody(addMediaExternalRefsBody) dto: AddMediaExternalRefsBody,
    @CurrentUser() user: JwtUser,
  ) {
    return this.service.addExternalRefs(id, dto, user);
  }

  @Delete(':id')
  remove(@ZodParam('id', uuid) id: string, @CurrentUser() user: JwtUser) {
    return this.service.remove(id, user);
  }
}
