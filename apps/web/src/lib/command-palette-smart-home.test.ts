import { describe, expect, it } from 'vitest';
import type { SmartHomeDeviceWithState, SmartHomeEntityState, SmartHomeStates } from '@family/contracts';
import { matchSmartHomePaletteEntries, parseSmartHomeVoiceIntent } from './command-palette-smart-home';

function makeState(value: string, extra: Partial<SmartHomeEntityState> = {}): SmartHomeEntityState {
  return {
    state: value,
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
    brightness: null,
    colorTempKelvin: null,
    ...extra,
  };
}

function makeDevice(
  id: string,
  displayName: string,
  extra: Partial<SmartHomeDeviceWithState>,
): SmartHomeDeviceWithState {
  return {
    id,
    haDeviceId: `ha_${id}`,
    displayName,
    area: '客厅',
    sortOrder: 0,
    icon: 'light',
    primaryEntityId: `light.${id}`,
    primaryDomain: 'light',
    featuredEntityIds: [],
    hiddenEntityIds: [],
    controllable: true,
    minRole: 'member',
    pinnedToToday: false,
    legacy: false,
    createdAt: '2027-01-02T00:00:00.000Z',
    updatedAt: '2027-01-02T00:00:00.000Z',
    primary: makeState('off'),
    featured: [],
    online: true,
    canControl: true,
    ...extra,
  };
}

const SAMPLE_STATES: SmartHomeStates = {
  connection: {
    configured: true,
    available: true,
    checkedAt: '2027-01-02T00:00:00.000Z',
    message: '已连接',
    version: '2026.9.4',
  },
  stale: false,
  asOf: '2027-01-02T00:00:00.000Z',
  devices: [
    makeDevice('d_light', '吸顶灯', {
      area: '客厅',
      icon: 'light',
      primaryEntityId: 'light.ceiling',
      primaryDomain: 'light',
      primary: makeState('on', { brightness: 80 }),
    }),
    makeDevice('d_ac', '主卧空调', {
      area: '主卧',
      icon: 'air_conditioner',
      primaryEntityId: 'climate.master_ac',
      primaryDomain: 'climate',
      primary: makeState('cool', { targetTemperature: 26 }),
    }),
    makeDevice('d_vac', '扫地机', {
      area: '客厅',
      icon: 'vacuum',
      primaryEntityId: 'vacuum.s8',
      primaryDomain: 'vacuum',
      primary: makeState('docked', { battery: 100 }),
    }),
    makeDevice('d_scene', '电影之夜', {
      haDeviceId: null,
      area: null,
      icon: 'scene',
      primaryEntityId: 'scene.movie_night',
      primaryDomain: 'scene',
      primary: makeState('scening'),
    }),
    makeDevice('d_purifier', '厨下净水', {
      area: '厨房',
      icon: 'water_purifier',
      primaryEntityId: 'sensor.ro_life',
      primaryDomain: 'sensor',
      controllable: false,
      canControl: false,
      primary: makeState('85', { unit: '%' }),
    }),
  ],
};

describe('command-palette-smart-home', () => {
  it('解析常见口语控制短语', () => {
    expect(parseSmartHomeVoiceIntent('打开客厅灯')).toEqual({ verb: 'on', target: '客厅灯' });
    expect(parseSmartHomeVoiceIntent('把主卧空调关掉')).toEqual({ verb: 'off', target: '主卧空调' });
    expect(parseSmartHomeVoiceIntent('让扫地机回充')).toEqual({ verb: 'dock', target: '扫地机' });
    expect(parseSmartHomeVoiceIntent('暂停扫地机')).toEqual({ verb: 'pause', target: '扫地机' });
  });

  it('自然语言直控命中可控在线设备时置顶一键动作', () => {
    const offLight = matchSmartHomePaletteEntries('把客厅灯关了', SAMPLE_STATES);
    expect(offLight.direct[0]).toMatchObject({
      kind: 'command',
      deviceId: 'd_light',
      action: 'turn_off',
      label: '客厅吸顶灯：关掉',
    });

    const vacStart = matchSmartHomePaletteEntries('启动扫地机', SAMPLE_STATES);
    expect(vacStart.direct[0]).toMatchObject({
      kind: 'command',
      deviceId: 'd_vac',
      action: 'start',
    });

    const runScene = matchSmartHomePaletteEntries('执行电影之夜', SAMPLE_STATES);
    expect(runScene.direct[0]).toMatchObject({
      kind: 'command',
      deviceId: 'd_scene',
      action: 'activate',
    });
  });

  it('按设备名或房间检索时展示实时状态、面板入口及主控制动作，只读设备不出控制动作', () => {
    const purifier = matchSmartHomePaletteEntries('净水', SAMPLE_STATES);
    expect(purifier.direct).toHaveLength(0);
    expect(purifier.devices).toEqual([
      expect.objectContaining({
        kind: 'open',
        deviceId: 'd_purifier',
        hint: '厨房 · 滤芯剩 85%',
      }),
    ]);

    const vac = matchSmartHomePaletteEntries('扫地机', SAMPLE_STATES);
    expect(vac.devices.map((item) => item.kind)).toEqual(['open', 'command']);
  });
});
