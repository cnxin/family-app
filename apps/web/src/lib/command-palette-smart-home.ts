import {
  SMART_HOME_ACTION_LABELS,
  smartHomeActionsFor,
  type SmartHomeAction,
  type SmartHomeDeviceWithState,
  type SmartHomeIcon,
  type SmartHomeStates,
} from '@family/contracts';
import { deviceStatusLine } from '@family/shared';
import { primaryButton } from './smart-home-copy';

export interface SmartHomePaletteHit {
  id: string;
  label: string;
  hint: string;
  kind: 'open' | 'command';
  deviceId: string;
  deviceName: string;
  action?: SmartHomeAction;
}

const ICON_KEYWORDS: Record<SmartHomeIcon, readonly string[]> = {
  vacuum: ['扫地机', '扫地机器人', '机器人', '吸尘'],
  curtain: ['窗帘', '纱帘', '遮光帘'],
  air_conditioner: ['空调', '冷气', '暖气'],
  washer: ['洗衣机'],
  dryer: ['烘干机', '干衣机'],
  water_purifier: ['净水器', '净水', '滤芯'],
  fridge: ['冰箱'],
  switch: ['开关', '插座'],
  light: ['灯', '吸顶灯', '台灯', '灯带', '照明'],
  fan: ['风扇', '电扇', '新风'],
  sensor: ['传感器', '温湿度', '温度计'],
  scene: ['场景', '模式'],
  other: [],
};

const isScene = (device: SmartHomeDeviceWithState) =>
  device.primaryDomain === 'scene' || device.primaryDomain === 'script';

const norm = (value: string) => value.trim().toLocaleLowerCase('zh-CN').replace(/\s+/g, '');

type IntentVerb = 'on' | 'off' | 'pause' | 'dock';

interface ParsedDeviceIntent {
  verb: IntentVerb;
  target: string;
}

const INTENT_PATTERNS: readonly [RegExp, IntentVerb, number][] = [
  [/^(?:请|帮我)?(?:让|把)?(.+?)(?:回去充电|回充电座|回底座|回充)(?:吧|一下)?$/, 'dock', 1],
  [/^(?:请|帮我)?(?:回充)(.+?)(?:吧|一下)?$/, 'dock', 1],
  [/^(?:请|帮我|把)?(?:暂停|停下|停止)(.+?)(?:吧|一下|了)?$/, 'pause', 1],
  [/^(?:请|帮我)?(?:把)?(.+?)(?:暂停|停下|停止)(?:吧|一下)?$/, 'pause', 1],
  [/^(?:请|帮我)?(?:把)?(?:打开|开启|开一下|启动|开始清扫|开始扫|继续清扫|执行场景|执行|运行)(.+?)(?:吧|一下|了)?$/, 'on', 1],
  [/^(?:请|帮我)?(?:把)?(.+?)(?:打开|开启|开一下|启动|开始清扫|继续|执行)(?:吧|一下)?$/, 'on', 1],
  [/^(?:请|帮我)?(?:把)?(?:关掉|关闭|关上|关了)(.+?)(?:吧|一下|了)?$/, 'off', 1],
  [/^(?:请|帮我)?(?:把)?(.+?)(?:关掉|关闭|关上|关了)(?:吧|一下)?$/, 'off', 1],
];

export function parseSmartHomeVoiceIntent(rawQuery: string): ParsedDeviceIntent | null {
  const cleaned = rawQuery.trim();
  if (cleaned.length < 3) return null;
  for (const [pattern, verb, groupIndex] of INTENT_PATTERNS) {
    const match = pattern.exec(cleaned);
    const target = match?.[groupIndex]?.trim().replace(/^的+/, '');
    if (target && target.length >= 1) {
      return { verb, target };
    }
  }
  return null;
}

function actionForIntent(device: SmartHomeDeviceWithState, verb: IntentVerb): SmartHomeAction | null {
  if (isScene(device)) return verb === 'on' ? 'activate' : null;
  const supported = smartHomeActionsFor(device.primaryDomain);
  let desired: SmartHomeAction | null;
  switch (device.primaryDomain) {
    case 'vacuum':
      desired = verb === 'on' ? 'start' : verb === 'pause' ? 'pause' : verb === 'dock' ? 'return_to_base' : 'return_to_base';
      break;
    case 'cover':
      desired = verb === 'on' ? 'open' : verb === 'pause' ? 'stop' : verb === 'off' ? 'close' : null;
      break;
    default:
      desired = verb === 'on' ? 'turn_on' : verb === 'off' ? 'turn_off' : null;
      break;
  }
  return desired && supported.includes(desired) ? desired : null;
}

function scoreDeviceTarget(device: SmartHomeDeviceWithState, target: string): number {
  const q = norm(target);
  if (!q) return 0;
  const name = norm(device.displayName);
  const area = norm(device.area ?? '');
  const full = `${area}${name}`;
  const kindWords = ICON_KEYWORDS[device.icon] ?? [];

  if (name === q || full === q) return 100;
  if (full.includes(q) || q.includes(full)) return area && q.includes(area) ? 90 : 80;
  if (name.includes(q) || q.includes(name)) return 75;
  if (area && q.includes(area) && kindWords.some((kw) => q.includes(norm(kw)))) return 85;
  if (!area && kindWords.some((kw) => q === norm(kw) || q.includes(norm(kw)))) return 65;
  if (kindWords.some((kw) => q === norm(kw))) return 60;
  return 0;
}

function matchesSearchKeyword(device: SmartHomeDeviceWithState, rawKeyword: string): boolean {
  const q = norm(rawKeyword);
  if (!q || q === '智能家居' || q === '设备') return false;
  const name = norm(device.displayName);
  const area = norm(device.area ?? '');
  const full = `${area}${name}`;
  if (name.includes(q) || (area && area.includes(q)) || full.includes(q)) return true;
  return (ICON_KEYWORDS[device.icon] ?? []).some((kw) => norm(kw).includes(q) || q.includes(norm(kw)));
}

export function matchSmartHomePaletteEntries(
  query: string,
  states: SmartHomeStates | undefined,
): { direct: SmartHomePaletteHit[]; devices: SmartHomePaletteHit[] } {
  const trimmed = query.trim();
  if (!trimmed || !states?.connection.configured || !states.devices.length) {
    return { direct: [], devices: [] };
  }
  const live = states.connection.available;
  const direct: SmartHomePaletteHit[] = [];
  const promotedCommandKeys = new Set<string>();

  // 1. 自然语言直控（「打开客厅灯」「关掉主卧空调」「开始扫地」「执行电影之夜」）
  const intent = live ? parseSmartHomeVoiceIntent(trimmed) : null;
  if (intent) {
    const scored = states.devices
      .map((device) => ({ device, score: scoreDeviceTarget(device, intent.target) }))
      .filter((item) => item.score >= 60 && (isScene(item.device) || item.device.online) && item.device.canControl)
      .sort((a, b) => b.score - a.score);
    for (const { device } of scored.slice(0, 2)) {
      const action = actionForIntent(device, intent.verb);
      if (!action) continue;
      const statusText = isScene(device) ? '场景' : deviceStatusLine(device).text;
      const actionLabel =
        device.primaryDomain === 'vacuum' && action === 'start' && device.primary?.state === 'paused'
          ? '继续清扫'
          : SMART_HOME_ACTION_LABELS[action];
      const key = `${device.id}:${action}`;
      promotedCommandKeys.add(key);
      direct.push({
        id: `smart-home.exec:${device.id}:${action}`,
        label: `${device.area && !device.displayName.includes(device.area) ? `${device.area}` : ''}${device.displayName}：${actionLabel}`,
        hint: `一键控制 · 当前${statusText}`,
        kind: 'command',
        deviceId: device.id,
        deviceName: device.displayName,
        action,
      });
    }
  }

  // 2. 按设备名 / 房间 / 品类词检索（展示实时状态，支持进面板或一键切换主动作）
  const devices: SmartHomePaletteHit[] = [];
  for (const device of states.devices) {
    if (!matchesSearchKeyword(device, trimmed)) continue;
    if (isScene(device)) {
      if (live && device.canControl) {
        const key = `${device.id}:activate`;
        if (!promotedCommandKeys.has(key)) {
          devices.push({
            id: `smart-home.exec:${device.id}:activate`,
            label: `执行场景：${device.displayName}`,
            hint: '场景 · 一键执行',
            kind: 'command',
            deviceId: device.id,
            deviceName: device.displayName,
            action: 'activate',
          });
        }
      } else {
        devices.push({
          id: `smart-home.device:${device.id}`,
          label: device.displayName,
          hint: live ? '场景' : '智能家居离线',
          kind: 'open',
          deviceId: device.id,
          deviceName: device.displayName,
        });
      }
      continue;
    }

    const status = live ? deviceStatusLine(device).text : '暂未连通';
    const roomPrefix = device.area ? `${device.area} · ` : '';
    devices.push({
      id: `smart-home.device:${device.id}`,
      label: device.displayName,
      hint: `${roomPrefix}${status}`,
      kind: 'open',
      deviceId: device.id,
      deviceName: device.displayName,
    });

    if (live && device.online && device.canControl) {
      const btn = primaryButton(device.primaryDomain, device.primary);
      if (btn && smartHomeActionsFor(device.primaryDomain).includes(btn.action)) {
        const key = `${device.id}:${btn.action}`;
        if (!promotedCommandKeys.has(key)) {
          devices.push({
            id: `smart-home.exec:${device.id}:${btn.action}`,
            label: `${device.displayName}：${btn.label}`,
            hint: `${roomPrefix}一键控制`,
            kind: 'command',
            deviceId: device.id,
            deviceName: device.displayName,
            action: btn.action,
          });
        }
      }
    }
    if (devices.length >= 8) break;
  }

  return { direct, devices: devices.slice(0, 8) };
}
