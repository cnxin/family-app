import { BadRequestException } from '@nestjs/common';
import { addDays } from '@family/shared';
import { z } from 'zod';
import { contextClock, dateOnly, defineTool, MAX_RESULT_ITEMS, type AgentToolDeps } from './context';

export const getCalendarTool = (deps: AgentToolDeps) =>
  defineTool({
    name: 'get_calendar',
    description: '读取最多 32 天的家庭日历',
    kind: 'read',
    schema: z.object({
      start: z.string().optional(),
      end: z.string().optional(),
    }),
    async execute(ctx, input) {
      const { user } = ctx;
      const { today } = contextClock(ctx);
      const start = dateOnly(input.start, today);
      const end = dateOnly(input.end, addDays(start, 6));
      const days = Math.round(
        (Date.parse(`${end}T00:00:00Z`) - Date.parse(`${start}T00:00:00Z`)) /
          86_400_000,
      );
      if (days < 0 || days > 31) {
        throw new BadRequestException('智能体日历单次最多查询 32 天');
      }
      const entries = await deps.facades.get('calendar').listEntries(start, end, user);
      return entries.slice(0, MAX_RESULT_ITEMS).map((entry) => ({
        module: entry.module,
        date: entry.date,
        title: entry.title,
        status: entry.status,
        summary: entry.summary ? String(entry.summary).slice(0, 200) : null,
        targetPath: entry.targetPath,
      }));
    },
  });

export const proposeCalendarEventTool = (deps: AgentToolDeps) =>
  defineTool({
    name: 'propose_calendar_event',
    description:
      '为家庭共享日历生成一条待成员确认的新日程提案（如打疫苗、家长会、家庭聚餐、体检预约等）。不传 startsAt 表示全天日程；传 startsAt / endsAt 请使用带时区偏移的 ISO 8601 时间（如 2026-12-28T15:00:00+08:00）。成员确认前不会写入日历；本工具必须单独调用并独立确认，不能放进 propose_plan。',
    kind: 'propose',
    schema: z.object({
      date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
      title: z.string().min(1).max(120),
      startsAt: z.string().datetime({ offset: true }).nullable().optional(),
      endsAt: z.string().datetime({ offset: true }).nullable().optional(),
      note: z.string().max(1000).nullable().optional(),
    }),
    async execute(ctx, input) {
      const presented = await deps.proposals.createFromRun(
        'propose_calendar_event',
        input,
        ctx.run,
        ctx.user,
      );
      ctx.onProposal?.(presented);
      return ctx.receipt(presented.id);
    },
  });
