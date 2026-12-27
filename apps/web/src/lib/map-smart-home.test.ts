import { describe, expect, it } from 'vitest';
import type { SmartHomeDeviceWithState, SmartHomeEntityState, SmartHomeStates } from '@family/contracts';
import { matchAreaToRoom, roomBadgesMap, summarizeRoomSmartHome } from './map-smart-home';

function makeState(overrides: Partial<SmartHomeEntityState> = {}): SmartHomeEntityState {
  return {
    state: 'off',
    unit: null,
    deviceClass: null,
    position: null,
    battery: null,
    lastChanged: null,
    lastUpdated: null,
    targetTemperature: null,
    currentTemperature: null,
    hvacModes: null,
    minTemperature: null,
    maxTemperature: null,
    assumed: false,
    fanSpeed: null,
    fanMode: null,
    swingMode: null,
    humidity: null,
    ...overrides,
  };
}

function makeDevice(overrides: Partial<SmartHomeDeviceWithState> & Pick<SmartHomeDeviceWithState, 'id' | 'displayName' | 'primaryEntityId' | 'primaryDomain'>): SmartHomeDeviceWithState {
  return {
    haDeviceId: null,
    featuredEntityIds: [],
    hiddenEntityIds: [],
    area: null,
    icon: 'switch',
    controllable: true,
    minRole: 'member',
    pinnedToToday: false,
    sortOrder: 0,
    legacy: false,
    createdAt: '2026-12-27T00:00:00.000Z',
    updatedAt: '2026-12-27T00:00:00.000Z',
    primary: makeState(),
    featured: [],
    online: true,
    canControl: true,
    ...overrides,
  };
}

function makeStates(devices: SmartHomeDeviceWithState[], available = true): SmartHomeStates {
  return {
    connection: {
      configured: true,
      available,
      checkedAt: '2026-12-27T00:00:00.000Z',
      message: available ? '已连接' : '连接超时',
      version: null,
    },
    stale: !available,
    asOf: '2026-12-27T00:00:00.000Z',
    devices,
  };
}

describe('map-smart-home', () => {
  it('matches exact room names first and refuses ambiguous prefixes', () => {
    const exactRooms = [
      { id: 'r1', name: '客厅' },
      { id: 'r2', name: '客厅阳台' },
    ];
    expect(matchAreaToRoom('客厅', exactRooms[0]!, exactRooms)).toBe(true);
    expect(matchAreaToRoom('客厅', exactRooms[1]!, exactRooms)).toBe(false);

    const suffixed = [
      { id: 'r1', name: '客厅A1' },
      { id: 'r2', name: '主卧A1' },
    ];
    expect(matchAreaToRoom('客厅', suffixed[0]!, suffixed)).toBe(true);
    expect(matchAreaToRoom('客厅', suffixed[1]!, suffixed)).toBe(false);

    const ambiguous = [
      { id: 'r1', name: '卧室1' },
      { id: 'r2', name: '卧室2' },
    ];
    expect(matchAreaToRoom('卧室', ambiguous[0]!, ambiguous)).toBe(false);
    expect(matchAreaToRoom('卧室', ambiguous[1]!, ambiguous)).toBe(false);
  });

  it('extracts climate metrics, running counts, and cross-room vacuum clean targets', () => {
    const rooms = [
      { id: 'living', name: '客厅' },
      { id: 'bedroom', name: '卧室' },
      { id: 'kitchen', name: '厨房' },
    ];
    const states = makeStates([
      makeDevice({
        id: 'vac-1',
        displayName: '石头扫地机',
        primaryEntityId: 'vacuum.roborock_s8',
        primaryDomain: 'vacuum',
        icon: 'vacuum',
        area: '客厅',
        primary: makeState({ state: 'docked', battery: 100 }),
        cleanAreas: [
          { id: 'living_room', name: '客厅' },
          { id: 'kitchen', name: '厨房' },
        ],
      }),
      makeDevice({
        id: 'ac-1',
        displayName: '卧室空调',
        primaryEntityId: 'climate.bedroom_ac',
        primaryDomain: 'climate',
        icon: 'air_conditioner',
        area: '卧室',
        primary: makeState({ state: 'cool', targetTemperature: 26, currentTemperature: 28, humidity: 58, assumed: true }),
      }),
      makeDevice({
        id: 'plug-1',
        displayName: '厨房插座',
        primaryEntityId: 'switch.kitchen_plug',
        primaryDomain: 'switch',
        icon: 'switch',
        area: '厨房',
        primary: makeState({ state: 'off' }),
        featured: [
          {
            entityId: 'sensor.plug_temp',
            domain: 'sensor',
            name: '插头温度',
            state: makeState({ state: '41', unit: '°C', deviceClass: 'temperature' }),
          },
        ],
      }),
    ]);

    const bedroom = summarizeRoomSmartHome(rooms[1]!, rooms, states);
    expect(bedroom?.temperature).toBe(28);
    expect(bedroom?.humidity).toBe(58);
    expect(bedroom?.runningCount).toBe(1);
    expect(bedroom?.badge).toEqual({ text: '28° 58% · 1台运行', tone: 'on' });

    // 厨房只有关闭的插座和插座内部芯片温度（应忽略插头温度），但能匹配全屋扫地机的厨房清扫目标
    const kitchen = summarizeRoomSmartHome(rooms[2]!, rooms, states);
    expect(kitchen?.temperature).toBeNull();
    expect(kitchen?.badge).toBeNull();
    expect(kitchen?.cleanTargets).toEqual([
      {
        deviceId: 'vac-1',
        deviceName: '石头扫地机',
        areaId: 'kitchen',
        areaName: '厨房',
        cleaning: false,
      },
    ]);

    const badges = roomBadgesMap(rooms, states);
    expect(badges.get('bedroom')).toEqual({ text: '28° 58% · 1台运行', tone: 'on' });
    expect(badges.has('kitchen')).toBe(false);
  });

  it('hides live badges and clean targets when Home Assistant is offline while keeping room device list', () => {
    const rooms = [{ id: 'bedroom', name: '卧室' }];
    const states = makeStates(
      [
        makeDevice({
          id: 'ac-1',
          displayName: '卧室空调',
          primaryEntityId: 'climate.bedroom_ac',
          primaryDomain: 'climate',
          icon: 'air_conditioner',
          area: '卧室',
          primary: makeState({ state: 'cool', currentTemperature: 27 }),
        }),
      ],
      false,
    );

    const summary = summarizeRoomSmartHome(rooms[0]!, rooms, states);
    expect(summary?.live).toBe(false);
    expect(summary?.devices).toHaveLength(1);
    expect(summary?.badge).toBeNull();
    expect(roomBadgesMap(rooms, states).size).toBe(0);
  });
});
