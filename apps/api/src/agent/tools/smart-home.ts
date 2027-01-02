import {
  smartHomeAction,
  smartHomeCommandValue,
  smartHomeEntityId,
} from '@family/contracts';
import { z } from 'zod';
import { defineTool, MAX_RESULT_ITEMS, type AgentToolDeps } from './context';

const CONNECTION_TEXT = {
  connected: '已连接',
  unreachable: '连不上 Home Assistant，下面是最近一次读到的状态',
  not_configured: '家里还没连 Home Assistant',
} as const;

/** J4 第四批 + 控制联动增强：读取白名单设备与场景状态、当前成员可控权限及允许动作。只读，不直接发指令。 */
export const getDeviceStatusTool = (deps: AgentToolDeps) =>
  defineTool({
    name: 'get_device_status',
    description:
      '读取智能家居白名单设备与场景的当前状态，每台设备一句话（如「正在清扫 · 80%」「制冷 26°」「滤芯剩 8%」「一键执行」「离线」），并附带当前成员是否可控制（canControl）与可用动作（availableActions）。可用 deviceId 看一台、room 按房间名筛，或 includeScenes=false 只看设备。控制设备前必须先调用本工具确认 deviceId 与可用动作。',
    kind: 'read',
    schema: z.object({
      deviceId: z.string().uuid().optional(),
      room: z.string().min(1).max(40).optional(),
      includeScenes: z.boolean().optional(),
    }),
    async execute({ user }, input) {
      const result = await deps.facades.get('smart-home').deviceStatuses(
        {
          ...(typeof input.deviceId === 'string' ? { deviceId: input.deviceId } : {}),
          ...(typeof input.room === 'string' ? { room: input.room } : {}),
          ...(typeof input.includeScenes === 'boolean' ? { includeScenes: input.includeScenes } : {}),
        },
        user,
      );
      return {
        connection: CONNECTION_TEXT[result.connection],
        devices: result.devices.slice(0, MAX_RESULT_ITEMS).map((device) => ({
          id: device.id,
          name: device.name,
          room: device.room,
          ...(device.kind ? { kind: device.kind } : {}),
          ...(device.primaryDomain ? { primaryDomain: device.primaryDomain } : {}),
          status: device.status,
          online: device.online,
          ...(typeof device.canControl === 'boolean' ? { canControl: device.canControl } : {}),
          ...(Array.isArray(device.availableActions) ? { availableActions: device.availableActions } : {}),
        })),
        targetPath: '/house/smart-home',
      };
    },
  });

/** 确认式智能家居控制提案：模型只生成待确认提案卡，家庭成员明确点确认后才调 HA 并记入审计（source=assistant）。 */
export const proposeSmartHomeCommandTool = (deps: AgentToolDeps) =>
  defineTool({
    name: 'propose_smart_home_command',
    description:
      '为家庭白名单智能家居设备或场景创建一条待成员确认的控制提案（如开关空调/灯/风扇/加湿器、设定温度 set_temperature、调节灯光亮度 set_brightness 或色温 set_color_temp、调节风扇风速百分比 set_fan_percentage 或摇头 set_oscillating、设定加湿器湿度 set_humidity、切换预设模式 set_preset_mode、调节窗帘位置 set_position、扫地机启停/回充/分区清扫 clean_area、执行场景 activate）。本工具不会直接操控硬件，成员确认后才真正发往 Home Assistant；必须单独调用并独立确认，不能放进 propose_plan。调用前请先用 get_device_status 获取准确的 deviceId 与 availableActions。',
    kind: 'propose',
    schema: z.object({
      deviceId: z.string().uuid(),
      action: smartHomeAction,
      entityId: smartHomeEntityId.optional(),
      value: smartHomeCommandValue.optional(),
    }),
    async execute(ctx, input) {
      const presented = await deps.proposals.createFromRun(
        'propose_smart_home_command',
        input,
        ctx.run,
        ctx.user,
      );
      ctx.onProposal?.(presented);
      return ctx.receipt(presented.id);
    },
  });
