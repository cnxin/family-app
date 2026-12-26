// 智能家居门面（J4 第四批 + 小管家控制提案与每晚巡检）：实现在 apps/api/src/smart-home/smart-home.facade.ts。
// 消费方：小管家（读工具 get_device_status、写提案 propose_smart_home_command、每晚例行汇总巡检）。
import type { SmartHomeAction } from '../smart-home';
import type { PluginActor } from './kernel';

export type SmartHomeProposalCommandValue = string | number | string[];

export interface DeviceStatusView {
  id: string;
  name: string;
  room: string | null;
  kind: 'device' | 'scene';
  primaryDomain: string;
  /** 一句状态，与控制页卡片同一套说法（「正在清扫 · 80%」「制冷 26°」「滤芯剩 8%」「一键执行」「离线」） */
  status: string;
  online: boolean;
  canControl: boolean;
  /** 当前成员在这台设备/场景上此刻允许发起的动作列表 */
  availableActions: SmartHomeAction[];
}

export interface SmartHomeDeviceStatuses {
  /** connected 连着；unreachable 连不上（状态是最近一次读到的）；not_configured 还没连 Home Assistant */
  connection: 'connected' | 'unreachable' | 'not_configured';
  devices: DeviceStatusView[];
}

export interface SmartHomeCommandProposalInput {
  deviceId: string;
  action: SmartHomeAction;
  entityId?: string;
  value?: SmartHomeProposalCommandValue;
}

export interface SmartHomeCommandPreview {
  deviceId: string;
  deviceName: string;
  room: string | null;
  entityId: string;
  action: SmartHomeAction;
  actionLabel: string;
  valueLabel: string | null;
  targetPath: string;
}

export interface SmartHomeFacade {
  /** 只读：白名单设备与场景的一句状态、可控性与允许动作；支持按 deviceId / room / includeScenes 筛选。 */
  deviceStatuses(
    filter: { deviceId?: string; room?: string; includeScenes?: boolean },
    actor: PluginActor,
  ): Promise<SmartHomeDeviceStatuses>;
  /** 提案生成前校验白名单、角色权限、排除名单与动作合法性，返回给人看的确认卡片摘要。 */
  previewCommand(
    input: SmartHomeCommandProposalInput,
    actor: PluginActor,
  ): Promise<SmartHomeCommandPreview>;
  /** 成员明确确认提案后执行：走 E2 同一条控制与审计链路（source = 'assistant'）。 */
  executeCommand(
    input: SmartHomeCommandProposalInput & { requestId: string },
    actor: PluginActor,
  ): Promise<{ commandId: string; message: string | null }>;
  /** 每晚例行汇总巡检：未晾衣服、低滤芯、仍在运行的设备或 HA 断连（无智能家居设备时返回空数组）。 */
  nightlyInspection(
    householdId: string,
    timezone: string,
    today: string,
    now: Date,
  ): Promise<string[]>;
}
