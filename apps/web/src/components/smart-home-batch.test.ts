import { describe, expect, it } from 'vitest';
import type { SmartHomeDeviceWithState } from '@family/contracts';
import { powerOffTargets } from './smart-home-batch';

function makeDevice(
  overrides: Partial<SmartHomeDeviceWithState> & {
    id: string;
    primaryDomain: SmartHomeDeviceWithState['primaryDomain'];
    state: string;
  },
): SmartHomeDeviceWithState {
  const { state, ...rest } = overrides;
  return {
    haDeviceId: rest.id,
    displayName: rest.id,
    area: '客厅',
    sortOrder: 0,
    icon: rest.primaryDomain === 'light' ? 'light' : 'switch',
    primaryEntityId: `${rest.primaryDomain}.${rest.id}`,
    featuredEntityIds: [],
    hiddenEntityIds: [],
    controllable: true,
    minRole: 'member',
    pinnedToToday: false,
    legacy: false,
    createdAt: '2027-01-01T00:00:00.000Z',
    updatedAt: '2027-01-01T00:00:00.000Z',
    featured: [],
    online: true,
    canControl: true,
    primary: {
      state,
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
    },
    ...rest,
  };
}

describe('powerOffTargets 群控目标筛选', () => {
  it('只纳入在线、当前成员可控且处于开启状态的设备，并区分仅灯光与全部可关设备', () => {
    const devices: SmartHomeDeviceWithState[] = [
      makeDevice({ id: 'l1', primaryDomain: 'light', state: 'on' }),
      makeDevice({ id: 'l2', primaryDomain: 'light', state: 'off' }),
      makeDevice({ id: 'l3', primaryDomain: 'light', state: 'on', canControl: false }),
      makeDevice({ id: 'l4', primaryDomain: 'light', state: 'on', online: false }),
      makeDevice({ id: 'f1', primaryDomain: 'fan', state: 'on' }),
      makeDevice({ id: 'c1', primaryDomain: 'climate', state: 'cool' }),
      makeDevice({ id: 'v1', primaryDomain: 'vacuum', state: 'cleaning' }),
    ];

    expect(powerOffTargets(devices, true).map((d) => d.id)).toEqual(['l1']);
    expect(powerOffTargets(devices, false).map((d) => d.id)).toEqual(['l1', 'f1', 'c1']);
  });
});
