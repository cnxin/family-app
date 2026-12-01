import { Controller, Delete, Get, Patch, Post } from '@nestjs/common';
import {
  calendarRangeQuery,
  createCalendarEventBody,
  updateCalendarEventBody,
  uuid,
  type CalendarRangeQuery,
  type CreateCalendarEventBody,
  type UpdateCalendarEventBody,
} from '@family/contracts';
import { CurrentUser, JwtUser } from '../auth/jwt.guard';
import { ZodBody, ZodParam, ZodQuery } from '../common/zod';
import { CalendarService } from './calendar.service';

@Controller()
export class CalendarController {
  constructor(private readonly service: CalendarService) {}

  @Get('calendar')
  list(@ZodQuery(calendarRangeQuery) query: CalendarRangeQuery, @CurrentUser() user: JwtUser) {
    return this.service.list(query.start, query.end, user);
  }

  @Post('calendar-events')
  create(@ZodBody(createCalendarEventBody) dto: CreateCalendarEventBody, @CurrentUser() user: JwtUser) {
    return this.service.create(dto, user);
  }

  @Patch('calendar-events/:id')
  update(
    @ZodParam('id', uuid) id: string,
    @ZodBody(updateCalendarEventBody) dto: UpdateCalendarEventBody,
    @CurrentUser() user: JwtUser,
  ) {
    return this.service.update(id, dto, user);
  }

  @Delete('calendar-events/:id')
  remove(@ZodParam('id', uuid) id: string, @CurrentUser() user: JwtUser) {
    return this.service.remove(id, user);
  }
}
