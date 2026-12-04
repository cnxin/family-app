import {
  Controller,
  Delete,
  Get,
  Patch,
  Post,
  Put,
} from '@nestjs/common';
import {
  createNotificationChannelBody,
  notificationDeliveryQuery,
  updateNotificationChannelBody,
  updateNotificationPreferenceBody,
  uuid,
  type CreateNotificationChannelBody,
  type NotificationDeliveryQuery,
  type UpdateNotificationChannelBody,
  type UpdateNotificationPreferenceBody,
} from '@family/contracts';
import { RequireCapabilities } from '../auth/capabilities';
import { CurrentUser, JwtUser } from '../auth/jwt.guard';
import { ZodBody, ZodParam, ZodQuery } from '../common/zod';
import { ExternalNotificationsService } from './external-notifications.service';
import { ExternalNotificationDeliveriesService } from './external-notification-deliveries.service';

@Controller()
export class ExternalNotificationsController {
  constructor(
    private readonly service: ExternalNotificationsService,
    private readonly deliveriesService: ExternalNotificationDeliveriesService,
  ) {}

  @Get('notification-channels')
  listChannels(@CurrentUser() user: JwtUser) {
    return this.service.listChannels(user);
  }

  @RequireCapabilities('manage_integrations')
  @Post('notification-channels')
  createChannel(
    @ZodBody(createNotificationChannelBody) dto: CreateNotificationChannelBody,
    @CurrentUser() user: JwtUser,
  ) {
    return this.service.createChannel(dto, user);
  }

  @RequireCapabilities('manage_integrations')
  @Patch('notification-channels/:id')
  updateChannel(
    @ZodParam('id', uuid) id: string,
    @ZodBody(updateNotificationChannelBody) dto: UpdateNotificationChannelBody,
    @CurrentUser() user: JwtUser,
  ) {
    return this.service.updateChannel(id, dto, user);
  }

  @RequireCapabilities('manage_integrations')
  @Delete('notification-channels/:id')
  deleteChannel(
    @ZodParam('id', uuid) id: string,
    @CurrentUser() user: JwtUser,
  ) {
    return this.service.deleteChannel(id, user);
  }

  @RequireCapabilities('manage_integrations')
  @Post('notification-channels/:id/test')
  testChannel(
    @ZodParam('id', uuid) id: string,
    @CurrentUser() user: JwtUser,
  ) {
    return this.service.testChannel(id, user);
  }

  @Put('notification-channels/:id/preference')
  updatePreference(
    @ZodParam('id', uuid) id: string,
    @ZodBody(updateNotificationPreferenceBody)
    dto: UpdateNotificationPreferenceBody,
    @CurrentUser() user: JwtUser,
  ) {
    return this.service.updatePreference(id, dto, user);
  }

  @Get('notification-deliveries')
  listDeliveries(
    @ZodQuery(notificationDeliveryQuery) query: NotificationDeliveryQuery,
    @CurrentUser() user: JwtUser,
  ) {
    return this.deliveriesService.listDeliveries(query.status, user);
  }

  @Post('notification-deliveries/:id/retry')
  retryDelivery(
    @ZodParam('id', uuid) id: string,
    @CurrentUser() user: JwtUser,
  ) {
    return this.deliveriesService.retryDelivery(id, user);
  }
}
