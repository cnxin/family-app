import { BadRequestException } from '@nestjs/common';
import type { CreateCalendarEventBody, UpdateCalendarEventBody } from '@family/contracts';
import { parseDateOnly } from '@family/shared';
import type { CalendarEvent, MealType } from '../entities';

export interface NormalizedCalendarEventInput {
  date: string;
  startsAt: Date | null;
  endsAt: Date | null;
  title: string;
  note: string | null;
}

export const MEAL_LABELS: Record<MealType, string> = {
  breakfast: '早餐',
  lunch: '午餐',
  dinner: '晚餐',
};

export const MEAL_ORDER: Record<MealType, number> = {
  breakfast: 0,
  lunch: 1,
  dinner: 2,
};

export function normalizeEventInput(
  input: CreateCalendarEventBody | UpdateCalendarEventBody,
  current?: CalendarEvent,
): NormalizedCalendarEventInput {
  const date = input.date ?? current?.date;
  const title = input.title ?? current?.title;
  if (!date || !title?.trim()) {
    throw new BadRequestException('日期和事件名称不能为空');
  }
  parseDateOnly(date, '事件日期');

  const startsAtValue = Object.prototype.hasOwnProperty.call(input, 'startsAt')
    ? input.startsAt
    : current?.startsAt;
  const endsAtValue = Object.prototype.hasOwnProperty.call(input, 'endsAt')
    ? input.endsAt
    : current?.endsAt;
  const startsAt = startsAtValue ? new Date(startsAtValue) : null;
  const endsAt = endsAtValue ? new Date(endsAtValue) : null;
  if (endsAt && !startsAt) {
    throw new BadRequestException('设置结束时间前需要先设置开始时间');
  }
  if (startsAt && endsAt && endsAt.getTime() <= startsAt.getTime()) {
    throw new BadRequestException('结束时间必须晚于开始时间');
  }

  const noteValue = Object.prototype.hasOwnProperty.call(input, 'note')
    ? input.note
    : current?.note;
  return {
    date,
    startsAt,
    endsAt,
    title: title.trim(),
    note: noteValue?.trim() || null,
  };
}
