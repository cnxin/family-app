import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
  OnModuleInit,
} from '@nestjs/common';
import { DataSource } from 'typeorm';
import {
  DEFAULT_SMART_HOME_RULES,
  formatSmartHomeActionValue,
  isExcludedSmartHomeEntity,
  SMART_HOME_ACTION_LABELS,
  SMART_HOME_BLOCKED_DOMAINS,
  SMART_HOME_DOMAINS,
  smartHomeLinkActionsFor,
  smartHomeRulesSchema,
  type SmartHomeAction,
  type SmartHomeCommandProposalInput,
  type SmartHomeFacade,
} from '@family/contracts';
import { deviceStatusLine } from '@family/shared';
import { JwtUser } from '../auth/jwt.guard';
import { SmartHomeDevice, SmartHomeWebhookSettings } from '../entities';
import { PluginFacadeRegistry } from '../system/plugin-facades.registry';
import { smartHomeActor } from './smart-home-actor';
import { SMART_HOME_ATTENTION } from './smart-home-attention';
import { SmartHomeCommandsService } from './smart-home-commands.service';
import { actionFitsDomain } from './smart-home-controls';
import { domainOf } from './smart-home-devices';
import { canOperate } from './smart-home-panel.service';
import { isReadonlyCover, SmartHomeService } from './smart-home.service';

const isSceneDomain = (domain: string) => domain === 'scene' || domain === 'script';
const ACTIVE_INSPECTION_DOMAINS = new Set([
  'climate',
  'light',
  'switch',
  'fan',
  'humidifier',
  'water_heater',
  'vacuum',
]);
const VALUE_REQUIRED_ACTIONS = new Set<SmartHomeAction>([
  'set_position',
  'set_temperature',
  'set_hvac_mode',
  'set_fan_mode',
  'set_swing_mode',
  'set_fan_speed',
  'clean_area',
  'select_option',
  'set_value',
  'set_brightness',
  'set_color_temp',
  'set_fan_percentage',
  'set_oscillating',
  'set_humidity',
  'set_preset_mode',
]);

function validateProposalValue(
  action: SmartHomeAction,
  value: SmartHomeCommandProposalInput['value'],
) {
  if (!VALUE_REQUIRED_ACTIONS.has(action)) {
    if (value !== undefined) {
      throw new BadRequestException(`动作「${SMART_HOME_ACTION_LABELS[action]}」不需要附带参数值`);
    }
    return;
  }
  if (value === undefined) {
    throw new BadRequestException(`动作「${SMART_HOME_ACTION_LABELS[action]}」需要提供参数值`);
  }
  if (action === 'set_position') {
    if (typeof value !== 'number' || value < 0 || value > 100) {
      throw new BadRequestException('窗帘开合位置需在 0 到 100 之间');
    }
    return;
  }
  if (action === 'set_brightness') {
    if (typeof value !== 'number' || !Number.isInteger(value) || value < 0 || value > 100) {
      throw new BadRequestException('灯光亮度需在 0 到 100 之间');
    }
    return;
  }
  if (action === 'set_color_temp') {
    if (typeof value !== 'number' || !Number.isInteger(value) || value < 1500 || value > 10000) {
      throw new BadRequestException('灯光色温需在 1500K 到 10000K 之间');
    }
    return;
  }
  if (action === 'set_fan_percentage') {
    if (typeof value !== 'number' || !Number.isInteger(value) || value < 0 || value > 100) {
      throw new BadRequestException('风扇风速需在 0 到 100% 之间');
    }
    return;
  }
  if (action === 'set_humidity') {
    if (typeof value !== 'number' || !Number.isInteger(value) || value < 20 || value > 95) {
      throw new BadRequestException('目标湿度需在 20% 到 95% 之间');
    }
    return;
  }
  if (action === 'set_oscillating') {
    if (value !== 'on' && value !== 'off') {
      throw new BadRequestException('摇头开关需设为 on 或 off');
    }
    return;
  }
  if (action === 'set_temperature') {
    if (typeof value !== 'number' || value < 10 || value > 45) {
      throw new BadRequestException('设定温度需在 10°C 到 45°C 之间');
    }
    return;
  }
  if (action === 'clean_area') {
    const valid =
      (Array.isArray(value) && value.length > 0 && value.every((v) => typeof v === 'string' && v.trim())) ||
      (typeof value === 'string' && value.trim().length > 0);
    if (!valid) throw new BadRequestException('分房间清扫需要指定至少一个房间或区域');
    return;
  }
  if (action === 'set_value') {
    if (typeof value !== 'number' || !Number.isFinite(value)) {
      throw new BadRequestException('数值调节需要提供有效数字');
    }
    return;
  }
  if (typeof value !== 'string' || !value.trim()) {
    throw new BadRequestException(`动作「${SMART_HOME_ACTION_LABELS[action]}」需要提供选项值`);
  }
}

export function smartHomeFacade(
  smartHome: SmartHomeService,
  commands: SmartHomeCommandsService,
  dataSource: DataSource,
  facades: PluginFacadeRegistry,
): SmartHomeFacade {
  return {
    async deviceStatuses(filter, actor) {
      const states = await smartHome.states(actor.householdId, actor.role);
      const room = filter.room?.trim().toLocaleLowerCase('zh-CN');
      const includeScenes = filter.includeScenes !== false;
      const devices = states.devices
        .filter((device) => includeScenes || !isSceneDomain(device.primaryDomain))
        .filter((device) => !filter.deviceId || device.id === filter.deviceId)
        .filter((device) => !room || (device.area ?? '').toLocaleLowerCase('zh-CN').includes(room))
        .map((device) => {
          const scene = isSceneDomain(device.primaryDomain);
          const readonlyCover =
            device.primaryDomain === 'cover' &&
            isReadonlyCover(device.primaryDomain, device.primary?.deviceClass ?? null);
          const availableActions =
            !device.canControl || readonlyCover
              ? []
              : scene
                ? (['activate'] as SmartHomeAction[])
                : [...smartHomeLinkActionsFor(device.primaryDomain)];
          return {
            id: device.id,
            name: device.displayName,
            room: device.area,
            kind: scene ? ('scene' as const) : ('device' as const),
            primaryDomain: device.primaryDomain,
            status: scene ? (device.online ? '一键执行' : '离线') : deviceStatusLine(device).text,
            online: device.online,
            canControl: device.canControl && !readonlyCover,
            availableActions,
          };
        });
      return {
        connection: !states.connection.configured
          ? 'not_configured'
          : states.connection.available
            ? 'connected'
            : 'unreachable',
        devices,
      };
    },

    async previewCommand(input, actor) {
      const device = await dataSource.getRepository(SmartHomeDevice).findOne({
        where: { householdId: actor.householdId, id: input.deviceId },
      });
      if (!device) throw new NotFoundException('白名单里没有这台设备');
      if (!device.controllable) throw new ForbiddenException('这台设备没开放在小管家里控制');
      if (!canOperate(device, actor.role)) throw new ForbiddenException('这台设备只有管理员能控制');

      const entityId = input.entityId ?? device.primaryEntityId;
      const domain = domainOf(entityId);
      if (
        !(SMART_HOME_DOMAINS as readonly string[]).includes(domain) ||
        (SMART_HOME_BLOCKED_DOMAINS as readonly string[]).includes(domain)
      ) {
        throw new ForbiddenException('该实体类型不允许在小管家里控制');
      }
      if (entityId !== device.primaryEntityId) {
        if ((device.hiddenEntityIds ?? []).includes(entityId)) {
          throw new NotFoundException('这台设备没有这个实体');
        }
        const known =
          (device.featuredEntityIds ?? []).includes(entityId) ||
          (device.knownEntityIds ?? []).includes(entityId);
        if (!known) {
          throw new ForbiddenException('该子实体尚未在设备详情里确认开放');
        }
      }
      if (!actionFitsDomain(domain, input.action)) {
        throw new BadRequestException('这台设备没有这个动作');
      }
      if (isExcludedSmartHomeEntity(domain, null, [entityId, device.displayName])) {
        throw new ForbiddenException('此操作请在厂商 App 完成');
      }
      if (domain === 'cover') {
        const cached = await smartHome.currentState(actor.householdId, entityId).catch(() => null);
        if (isReadonlyCover(domain, cached?.deviceClass ?? null)) {
          throw new ForbiddenException('车库门、大门这类只读');
        }
      }
      validateProposalValue(input.action, input.value);
      const normalizedValue =
        input.action === 'clean_area' && typeof input.value === 'string'
          ? [input.value.trim()]
          : input.value;

      return {
        deviceId: device.id,
        deviceName: device.displayName,
        room: device.area,
        entityId,
        action: input.action,
        actionLabel: SMART_HOME_ACTION_LABELS[input.action],
        valueLabel: formatSmartHomeActionValue(input.action, normalizedValue),
        targetPath: isSceneDomain(device.primaryDomain)
          ? '/house/smart-home'
          : `/house/smart-home?device=${device.id}`,
      };
    },

    async executeCommand(input, actor) {
      const normalizedValue =
        input.action === 'clean_area' && typeof input.value === 'string'
          ? [input.value.trim()]
          : input.value;
      const result = await commands.execute(
        input.deviceId,
        {
          action: input.action,
          requestId: input.requestId,
          ...(input.entityId ? { entityId: input.entityId } : {}),
          ...(normalizedValue !== undefined ? { value: normalizedValue } : {}),
        },
        actor as JwtUser,
        { source: 'assistant' },
      );
      return { commandId: result.id, message: result.message };
    },

    async nightlyInspection(householdId, timezone, today, _now) {
      const deviceCount = await dataSource
        .getRepository(SmartHomeDevice)
        .countBy({ householdId });
      if (!deviceCount) return [];

      const notes: string[] = [];
      const [laundryEvent]: { receivedAt: Date }[] = await dataSource.query(
        `SELECT "receivedAt" FROM smart_home_events
          WHERE "householdId" = $1 AND event = 'laundry_done' AND status = 'processed'
            AND ("receivedAt" AT TIME ZONE $2)::date = $3::date
          ORDER BY "receivedAt" DESC LIMIT 1`,
        [householdId, timezone, today],
      );
      if (laundryEvent) {
        const actor = await smartHomeActor(dataSource, householdId);
        if (actor) {
          const occurrences = await facades.get('tasks').listOccurrences(today, today, actor);
          if (occurrences.some((item) => item.status === 'pending' && item.task.title === '晾衣服')) {
            notes.push('智能家居：衣服已洗烘完成，「晾衣服」还未打卡。');
          }
        }
      }

      const states = await Promise.race([
        smartHome.states(householdId, 'owner').catch(() => null),
        new Promise<null>((resolve) =>
          setTimeout(() => resolve(null), SMART_HOME_ATTENTION.stateWaitMs).unref?.(),
        ),
      ]);
      if (!states || !states.connection.configured) return notes;
      if (!states.connection.available) {
        notes.push('智能家居：Home Assistant 当前连接断开。');
        return notes;
      }

      const webhookRow = await dataSource
        .getRepository(SmartHomeWebhookSettings)
        .findOne({ where: { householdId } });
      const parsed = smartHomeRulesSchema.safeParse(webhookRow?.rules);
      const rules = parsed.success ? parsed.data : DEFAULT_SMART_HOME_RULES;
      if (rules.filter.enabled && rules.filter.trigger) {
        const filterDevice = states.devices.find((d) => d.id === rules.filter.trigger!.deviceId);
        if (filterDevice) {
          const stateObj =
            filterDevice.primaryEntityId === rules.filter.trigger.entityId
              ? filterDevice.primary
              : filterDevice.featured.find((f) => f.entityId === rules.filter.trigger!.entityId)?.state ?? null;
          const rawVal = stateObj?.state?.trim() ?? '';
          const val = rawVal !== '' && Number.isFinite(Number(rawVal)) ? Number(rawVal) : null;
          if (val !== null && val < rules.filter.threshold) {
            notes.push(`智能家居：「${filterDevice.displayName}」滤芯剩余 ${val}%，低于 ${rules.filter.threshold}% 阈值。`);
          }
        }
      }

      const active = states.devices
        .filter(
          (device) =>
            !isSceneDomain(device.primaryDomain) &&
            device.online &&
            ACTIVE_INSPECTION_DOMAINS.has(device.primaryDomain) &&
            deviceStatusLine(device).tone === 'on',
        )
        .slice(0, 4)
        .map((device) => `${device.displayName}（${deviceStatusLine(device).text}）`);
      if (active.length) {
        notes.push(`智能家居仍在运行：${active.join('、')}。`);
      }
      return notes;
    },
  };
}

@Injectable()
export class SmartHomeFacadeProvider implements OnModuleInit {
  constructor(
    private readonly registry: PluginFacadeRegistry,
    private readonly smartHome: SmartHomeService,
    private readonly commands: SmartHomeCommandsService,
    private readonly dataSource: DataSource,
  ) {}

  onModuleInit() {
    this.registry.register(
      'smart-home',
      smartHomeFacade(this.smartHome, this.commands, this.dataSource, this.registry),
    );
  }
}
