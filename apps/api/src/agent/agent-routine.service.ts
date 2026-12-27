import {
  BadRequestException,
  ConflictException,
  Inject,
  Injectable,
  OnApplicationBootstrap,
  OnApplicationShutdown,
  Optional,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { DataSource, Repository } from 'typeorm';
import { householdToday, isUniqueViolation } from '@family/shared';
import { JwtUser } from '../auth/jwt.guard';
import {
  AgentRoutine,
  AgentRoutineItem,
  AgentRoutineKind,
  AgentSetting,
} from '../entities';
import {
  assertRoutineKind,
  type ConfigureNightlyDeliveryInput,
  DEFAULT_NIGHTLY_HOUR,
  DEFAULT_SCHEDULE_MINUTE,
  DEFAULT_WEEKLY_HOUR,
  type EnqueueRoutineNotificationInput,
  localTimeParts,
  nextScheduledAt,
  nextWeeklyScheduledAt,
  presentRoutine,
  queryHouseholdTimezone,
  ROUTINE_CALENDAR,
  ROUTINE_INVENTORY,
  ROUTINE_KINDS,
  ROUTINE_SHOPPING,
  ROUTINE_SMART_HOME,
  type RoutineCalendarReader,
  type RoutineInventoryReader,
  type RoutineShoppingReader,
  type RoutineSmartHomeReader,
  type UpdateAgentRoutineInput,
  weekdayForDate,
} from './agent-routine.helpers';
import {
  dispatchDueRoutineRow,
  enqueueRoutineNotificationTx,
} from './agent-routine.reports';

export {
  ROUTINE_CALENDAR,
  ROUTINE_INVENTORY,
  ROUTINE_SHOPPING,
  ROUTINE_SMART_HOME,
  type ConfigureNightlyDeliveryInput,
  type EnqueueRoutineNotificationInput,
  type RoutineCalendarReader,
  type RoutineInventoryReader,
  type RoutineShoppingReader,
  type RoutineSmartHomeReader,
  type UpdateAgentRoutineInput,
};

@Injectable()
export class AgentRoutineService
  implements OnApplicationBootstrap, OnApplicationShutdown
{
  private timer: NodeJS.Timeout | null = null;
  private dispatching = false;

  constructor(
    @InjectRepository(AgentRoutine)
    private readonly routines: Repository<AgentRoutine>,
    @InjectRepository(AgentRoutineItem)
    private readonly items: Repository<AgentRoutineItem>,
    @InjectRepository(AgentSetting)
    private readonly settings: Repository<AgentSetting>,
    @Inject(ROUTINE_CALENDAR) private readonly calendar: RoutineCalendarReader,
    @Inject(ROUTINE_SHOPPING) private readonly shopping: RoutineShoppingReader,
    @Inject(ROUTINE_INVENTORY) private readonly inventory: RoutineInventoryReader,
    private readonly dataSource: DataSource,
    @Optional()
    @Inject(ROUTINE_SMART_HOME)
    private readonly smartHome: RoutineSmartHomeReader = {
      inspect: async () => [],
    },
  ) {}

  onApplicationBootstrap() {
    const configured = Number(
      process.env.AGENT_ROUTINE_POLL_INTERVAL_MS || 15_000,
    );
    const interval = Number.isFinite(configured)
      ? Math.max(100, Math.min(configured, 300_000))
      : 15_000;
    void this.dispatchDue();
    this.timer = setInterval(() => void this.dispatchDue(), interval);
    this.timer.unref();
  }

  onApplicationShutdown() {
    if (this.timer) clearInterval(this.timer);
    this.timer = null;
  }

  async list(user: JwtUser) {
    await Promise.all(ROUTINE_KINDS.map((kind) => this.ensureRoutine(kind, user)));
    const rows = await this.routines.find({
      where: { householdId: user.householdId },
      order: { createdAt: 'ASC' },
    });
    return rows.map((routine) => presentRoutine(routine));
  }

  async update(
    kind: AgentRoutineKind,
    input: UpdateAgentRoutineInput,
    user: JwtUser,
  ) {
    assertRoutineKind(kind);
    const current = await this.ensureRoutine(kind, user);
    if (current.version !== input.expectedVersion) {
      throw new ConflictException('例行任务设置已被其他成员更新，请刷新后重试');
    }
    const timezone = await queryHouseholdTimezone(
      this.routines.manager,
      user.householdId,
    );
    let scheduleHour = input.scheduleHour ?? current.scheduleHour;
    let scheduleMinute = input.scheduleMinute ?? current.scheduleMinute;
    let nextRunAt: Date;
    if (kind === 'weekly_report') {
      if (input.nextRunAt) {
        nextRunAt = new Date(input.nextRunAt);
        if (
          !Number.isFinite(nextRunAt.getTime()) ||
          nextRunAt.getTime() <= Date.now()
        ) {
          throw new BadRequestException('周报下次执行时间必须晚于当前时间');
        }
        const parts = localTimeParts(nextRunAt, timezone);
        if (
          (input.scheduleHour != null && input.scheduleHour !== parts.hour) ||
          (input.scheduleMinute != null && input.scheduleMinute !== parts.minute)
        ) {
          throw new BadRequestException('周报时间与下次执行时间不一致');
        }
        scheduleHour = parts.hour;
        scheduleMinute = parts.minute;
      } else if (
        input.scheduleHour != null ||
        input.scheduleMinute != null ||
        current.nextRunAt.getTime() <= Date.now()
      ) {
        nextRunAt = nextWeeklyScheduledAt(
          scheduleHour,
          scheduleMinute,
          new Date(),
          weekdayForDate(householdToday(timezone, current.nextRunAt)),
          timezone,
        );
      } else {
        nextRunAt = current.nextRunAt;
      }
    } else {
      if (input.nextRunAt) {
        throw new BadRequestException('每晚汇总请使用小时和分钟设置时间');
      }
      nextRunAt = nextScheduledAt(scheduleHour, scheduleMinute, new Date(), timezone);
    }
    const result = await this.routines.update(
      { id: current.id, version: input.expectedVersion },
      {
        enabled: input.enabled ?? current.enabled,
        scheduleHour,
        scheduleMinute,
        nextRunAt,
        version: current.version + 1,
      },
    );
    if (!result.affected) {
      throw new ConflictException('例行任务设置已被其他成员更新，请刷新后重试');
    }
    return presentRoutine((await this.routines.findOneBy({ id: current.id }))!);
  }

  async configureNightlyDelivery(
    input: ConfigureNightlyDeliveryInput,
    user: JwtUser,
  ) {
    await this.ensureRoutine('nightly_digest', user);
    return this.dataSource.transaction(async (manager) => {
      const setting = await manager
        .getRepository(AgentSetting)
        .createQueryBuilder('setting')
        .where('setting.householdId = :householdId', {
          householdId: user.householdId,
        })
        .setLock('pessimistic_write')
        .getOne();
      const routine = await manager
        .getRepository(AgentRoutine)
        .createQueryBuilder('routine')
        .where('routine.householdId = :householdId', {
          householdId: user.householdId,
        })
        .andWhere('routine.kind = :kind', { kind: 'nightly_digest' })
        .setLock('pessimistic_write')
        .getOne();
      if (!setting || !routine) {
        throw new BadRequestException('小管家提醒设置尚未初始化，请刷新后重试');
      }
      if (
        setting.version !== input.expectedSettingsVersion ||
        routine.version !== input.expectedRoutineVersion
      ) {
        throw new ConflictException('提醒设置已被其他成员更新，请刷新后重试');
      }
      const timezone = await queryHouseholdTimezone(manager, user.householdId);
      setting.routineNotificationsEnabled = input.enabled;
      setting.updatedByMemberId = user.memberId;
      setting.version += 1;
      routine.enabled = input.enabled;
      routine.nextRunAt = nextScheduledAt(
        routine.scheduleHour,
        routine.scheduleMinute,
        new Date(),
        timezone,
      );
      routine.version += 1;
      await manager.getRepository(AgentSetting).save(setting);
      await manager.getRepository(AgentRoutine).save(routine);
      return {
        enabled: input.enabled,
        routine: presentRoutine(routine),
        settingsVersion: setting.version,
      };
    });
  }

  async enqueueNotification(input: EnqueueRoutineNotificationInput) {
    assertRoutineKind(input.routineKind);
    void this.items;
    void this.settings;
    return this.dataSource.transaction((manager) =>
      enqueueRoutineNotificationTx(manager, input),
    );
  }

  async dispatchDue() {
    if (this.dispatching) return;
    this.dispatching = true;
    try {
      await this.dataSource.transaction(async (manager) => {
        const now = new Date();
        const due = await manager
          .getRepository(AgentRoutine)
          .createQueryBuilder('routine')
          .where('routine.enabled = :enabled', { enabled: true })
          .andWhere('routine.nextRunAt <= :now', { now })
          .orderBy('routine.nextRunAt', 'ASC')
          .take(25)
          .setLock('pessimistic_write')
          .setOnLocked('skip_locked')
          .getMany();
        for (const routine of due) {
          await dispatchDueRoutineRow(manager, routine, now, {
            calendar: this.calendar,
            shopping: this.shopping,
            inventory: this.inventory,
            smartHome: this.smartHome,
          });
        }
      });
    } catch (error) {
      console.error(
        JSON.stringify({
          event: 'agent_routine_dispatch_failed',
          errorName: error instanceof Error ? error.name : 'UnknownError',
        }),
      );
    } finally {
      this.dispatching = false;
    }
  }

  private async ensureRoutine(kind: AgentRoutineKind, user: JwtUser) {
    assertRoutineKind(kind);
    const existing = await this.routines.findOneBy({
      householdId: user.householdId,
      kind,
    });
    if (existing) return existing;
    const timezone = await queryHouseholdTimezone(
      this.routines.manager,
      user.householdId,
    );
    const scheduleHour =
      kind === 'weekly_report' ? DEFAULT_WEEKLY_HOUR : DEFAULT_NIGHTLY_HOUR;
    const nextRunAt =
      kind === 'weekly_report'
        ? nextWeeklyScheduledAt(scheduleHour, DEFAULT_SCHEDULE_MINUTE, new Date(), undefined, timezone)
        : nextScheduledAt(scheduleHour, DEFAULT_SCHEDULE_MINUTE, new Date(), timezone);
    try {
      return await this.routines.save(
        this.routines.create({
          householdId: user.householdId,
          kind,
          enabled: false,
          scheduleHour,
          scheduleMinute: DEFAULT_SCHEDULE_MINUTE,
          lastRunAt: null,
          nextRunAt,
          version: 1,
        }),
      );
    } catch (error) {
      if (isUniqueViolation(error)) {
        const raced = await this.routines.findOneBy({
          householdId: user.householdId,
          kind,
        });
        if (raced) return raced;
      }
      throw error;
    }
  }
}
