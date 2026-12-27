import type { CalendarFacade } from '@family/contracts';
import { CalendarEvent } from '../entities';
import { fromPluginTransaction } from '../system/plugin-facades.registry';
import { normalizeEventInput, type CalendarService } from './calendar.service';

/**
 * 日历门面的实现（J1b）：提醒、小管家通过 PluginFacadeRegistry 取，不 import 日历目录。
 * 注册在 calendar.module.ts 的 CalendarFacadeProvider 里。
 */
export function calendarFacade(calendar: CalendarService): CalendarFacade {
  return {
    listEntries: (start, end, actor) => calendar.list(start, end, actor),
    async createEventForAgent(tx, input, actor) {
      const manager = fromPluginTransaction(tx);
      const repo = manager.getRepository(CalendarEvent);
      const saved = await repo.save(
        repo.create({
          ...normalizeEventInput(input),
          householdId: actor.householdId,
          createdById: actor.memberId,
        }),
      );
      return { id: saved.id, title: saved.title, date: saved.date };
    },
  };
}
