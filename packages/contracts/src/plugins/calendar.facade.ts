// 日历门面（J1b）：实现在 apps/api/src/calendar/calendar.facade.ts，注册到 PluginFacadeRegistry。
// 消费方：提醒（GET /reminder-sources 把日历上的条目列成「可以加提醒的事」）、小管家（今日摘要、日历、家庭日程、每晚汇总、每周回顾）。
import type { CalendarEntry, CreateCalendarEventBody } from '../calendar';
import type { PluginActor, PluginTransaction } from './kernel';

/**
 * 消费方实际用到的日历条目字段；实现返回的就是 GET /calendar 那一套对象。
 * status 写成 string：自建日程（module calendar）的状态在服务里就是数据库里的字符串，比契约的枚举宽。
 */
export type CalendarEntryView = Pick<
  CalendarEntry,
  'id' | 'module' | 'sourceId' | 'title' | 'summary' | 'date' | 'startsAt' | 'targetPath'
> & {
  status: string;
  /** 各来源不同的补充字段（创建人、负责人、东道主……）；小管家的家庭日程从里面取参与人。 */
  metadata: object;
};

export interface CalendarFacade {
  /** 与日历列表同一个实现：一段日子里全家的日历条目（菜单、任务、来访、维护、出行……）。 */
  listEntries(start: string, end: string, actor: PluginActor): Promise<CalendarEntryView[]>;
  /** 小管家确认日程提案后在事务内新建日历事件。 */
  createEventForAgent(
    tx: PluginTransaction,
    input: CreateCalendarEventBody,
    actor: PluginActor,
  ): Promise<{ id: string; title: string; date: string }>;
}
