import type { SmartHomeDeviceWithState, SmartHomeEntityState, SmartHomeStates } from '@family/contracts';
import { deviceStatusLine } from '@family/shared';

// 家庭平面地图（/house/map）× 智能家居房间实况汇总：
// 把收纳位置里的「房间（kind === 'room'）」和白名单设备的 area、以及全屋扫地机已映射的 cleanAreas 对上。
// 只做纯数据匹配与传感器提取，不耦合任何画布或 React 状态。

export interface MapRoomRef {
  id: string;
  name: string;
}

export interface MapRoomBadge {
  text: string;
  tone: 'on' | 'warn' | 'neutral';
}

export interface MapRoomCleanTarget {
  deviceId: string;
  deviceName: string;
  areaId: string;
  areaName: string;
  cleaning: boolean;
}

export interface RoomSmartHomeSummary {
  live: boolean;
  devices: SmartHomeDeviceWithState[];
  temperature: number | null;
  humidity: number | null;
  runningCount: number;
  warnCount: number;
  vacuumCleaning: boolean;
  cleanTargets: MapRoomCleanTarget[];
  badge: MapRoomBadge | null;
}

const norm = (value: string) => value.trim().toLocaleLowerCase('zh-CN');
const isScene = (domain: string) => domain === 'scene' || domain === 'script';
const INTERNAL_TEMP_NAME = /插头|芯片|机身|主板|电池|cpu/i;

/**
 * 判断 Home Assistant 的区域名是否对应地图上的某个房间：
 * 1. 若地图里存在名字完全一致的房间，只认精确匹配；
 * 2. 否则仅在双方长度 >= 2 且地图中唯一一个房间构成前缀包含时才算匹配，绝不跨多房间重复归属。
 */
export function matchAreaToRoom(
  areaName: string | null | undefined,
  room: MapRoomRef,
  allRooms: readonly MapRoomRef[],
): boolean {
  if (!areaName) return false;
  const target = norm(areaName);
  if (!target) return false;
  const exact = allRooms.some((one) => norm(one.name) === target);
  if (exact) return norm(room.name) === target;
  if (target.length < 2) return false;
  const prefixMatches = allRooms.filter((one) => {
    const name = norm(one.name);
    return name.length >= 2 && (name.startsWith(target) || target.startsWith(name));
  });
  return prefixMatches.length === 1 && prefixMatches[0]?.id === room.id;
}

function parseSensorNumber(state: SmartHomeEntityState | null, min: number, max: number): number | null {
  if (!state || state.state === 'unavailable' || state.state === 'unknown') return null;
  const num = Number(state.state);
  return Number.isFinite(num) && num >= min && num <= max ? num : null;
}

function extractTemperature(devices: readonly SmartHomeDeviceWithState[]): number | null {
  for (const device of devices) {
    if (!device.online) continue;
    if (device.primaryDomain === 'climate') {
      const current = device.primary?.currentTemperature;
      if (typeof current === 'number' && Number.isFinite(current) && current > -40 && current < 70) {
        return current;
      }
    }
  }
  for (const device of devices) {
    if (!device.online) continue;
    const candidates: { name: string; state: SmartHomeEntityState | null }[] = [];
    if (device.primaryDomain === 'sensor') {
      candidates.push({ name: device.displayName, state: device.primary });
    }
    for (const item of device.featured) {
      if (item.domain === 'sensor') candidates.push({ name: item.name, state: item.state });
    }
    for (const candidate of candidates) {
      if (INTERNAL_TEMP_NAME.test(candidate.name)) continue;
      const s = candidate.state;
      if (!s) continue;
      if (s.deviceClass === 'temperature' || s.unit === '°C' || s.unit === '℃') {
        const parsed = parseSensorNumber(s, -40, 70);
        if (parsed !== null) return parsed;
      }
    }
  }
  return null;
}

function extractHumidity(devices: readonly SmartHomeDeviceWithState[]): number | null {
  for (const device of devices) {
    if (!device.online) continue;
    if (device.primaryDomain === 'climate') {
      const current = device.primary?.humidity;
      if (typeof current === 'number' && Number.isFinite(current) && current >= 0 && current <= 100) {
        return current;
      }
    }
  }
  for (const device of devices) {
    if (!device.online) continue;
    const candidates: { name: string; state: SmartHomeEntityState | null }[] = [];
    if (device.primaryDomain === 'sensor') {
      candidates.push({ name: device.displayName, state: device.primary });
    }
    for (const item of device.featured) {
      if (item.domain === 'sensor') candidates.push({ name: item.name, state: item.state });
    }
    for (const candidate of candidates) {
      const s = candidate.state;
      if (!s) continue;
      if (s.deviceClass === 'humidity' || (s.unit === '%' && candidate.name.includes('湿度'))) {
        const parsed = parseSensorNumber(s, 0, 100);
        if (parsed !== null) return parsed;
      }
    }
  }
  return null;
}

export function summarizeRoomSmartHome(
  room: MapRoomRef,
  allRooms: readonly MapRoomRef[],
  states: SmartHomeStates | undefined,
): RoomSmartHomeSummary | null {
  if (!states?.connection.configured || !states.devices.length) return null;
  const live = states.connection.available;
  const devices = states.devices
    .filter((device) => !isScene(device.primaryDomain) && matchAreaToRoom(device.area, room, allRooms))
    .sort((a, b) => Number(b.online) - Number(a.online));

  const cleanTargets: MapRoomCleanTarget[] = [];
  if (live) {
    for (const device of states.devices) {
      if (device.primaryDomain !== 'vacuum' || !device.online || !device.canControl || !device.cleanAreas?.length) {
        continue;
      }
      const matchedArea = device.cleanAreas.find((area) => matchAreaToRoom(area.name, room, allRooms));
      if (matchedArea) {
        cleanTargets.push({
          deviceId: device.id,
          deviceName: device.displayName,
          areaId: matchedArea.id,
          areaName: matchedArea.name,
          cleaning: device.primary?.state === 'cleaning',
        });
      }
    }
  }

  if (!devices.length && !cleanTargets.length) return null;

  const temperature = live ? extractTemperature(devices) : null;
  const humidity = live ? extractHumidity(devices) : null;
  const runningCount = live
    ? devices.filter((device) => device.online && deviceStatusLine(device).tone === 'on').length
    : 0;
  const warnCount = live
    ? devices.filter((device) => device.online && deviceStatusLine(device).tone === 'warn').length
    : 0;
  const vacuumCleaning =
    live &&
    devices.some(
      (device) =>
        device.online &&
        device.primaryDomain === 'vacuum' &&
        (device.primary?.state === 'cleaning' || device.primary?.state === 'returning'),
    );

  let badge: MapRoomBadge | null = null;
  if (live) {
    const env = [
      temperature !== null ? `${Math.round(temperature)}°` : '',
      humidity !== null ? `${Math.round(humidity)}%` : '',
    ]
      .filter(Boolean)
      .join(' ');
    const activity = vacuumCleaning
      ? '清扫中'
      : runningCount > 0
        ? `${runningCount}台运行`
        : warnCount > 0
          ? '需留意'
          : '';
    const text = [env, activity].filter(Boolean).join(' · ');
    if (text) {
      const tone: MapRoomBadge['tone'] =
        warnCount > 0 ? 'warn' : runningCount > 0 || vacuumCleaning ? 'on' : 'neutral';
      badge = { text, tone };
    }
  }

  return {
    live,
    devices,
    temperature,
    humidity,
    runningCount,
    warnCount,
    vacuumCleaning,
    cleanTargets,
    badge,
  };
}

export function roomBadgesMap(
  rooms: readonly MapRoomRef[],
  states: SmartHomeStates | undefined,
): Map<string, MapRoomBadge> {
  const badges = new Map<string, MapRoomBadge>();
  if (!states?.connection.configured || !states.connection.available || !rooms.length) return badges;
  for (const room of rooms) {
    const summary = summarizeRoomSmartHome(room, rooms, states);
    if (summary?.badge) badges.set(room.id, summary.badge);
  }
  return badges;
}
