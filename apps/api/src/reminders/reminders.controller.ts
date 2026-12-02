import { Controller, Delete, Get, Patch, Post } from '@nestjs/common';
import {
  createReminderBody,
  reminderListQuery,
  reminderSourceRangeQuery,
  updateReminderBody,
  uuid,
  type CreateReminderBody,
  type ReminderListQuery,
  type ReminderSourceRangeQuery,
  type UpdateReminderBody,
} from '@family/contracts';
import { CurrentUser, JwtUser } from '../auth/jwt.guard';
import { ZodBody, ZodParam, ZodQuery } from '../common/zod';
import { RemindersService } from './reminders.service';

@Controller()
export class RemindersController {
  constructor(private readonly service: RemindersService) {}

  @Get('reminder-sources')
  listSources(
    @ZodQuery(reminderSourceRangeQuery) query: ReminderSourceRangeQuery,
    @CurrentUser() user: JwtUser,
  ) {
    return this.service.listSources(query, user);
  }

  @Get('reminders')
  list(
    @ZodQuery(reminderListQuery) query: ReminderListQuery,
    @CurrentUser() user: JwtUser,
  ) {
    return this.service.list(query, user);
  }

  @Post('reminders')
  create(
    @ZodBody(createReminderBody) dto: CreateReminderBody,
    @CurrentUser() user: JwtUser,
  ) {
    return this.service.create(dto, user);
  }

  @Patch('reminders/:id')
  update(
    @ZodParam('id', uuid) id: string,
    @ZodBody(updateReminderBody) dto: UpdateReminderBody,
    @CurrentUser() user: JwtUser,
  ) {
    return this.service.update(id, dto, user);
  }

  @Delete('reminders/:id')
  cancel(@ZodParam('id', uuid) id: string, @CurrentUser() user: JwtUser) {
    return this.service.cancel(id, user);
  }
}
