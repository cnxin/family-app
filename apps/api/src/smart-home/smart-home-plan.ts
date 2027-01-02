import type {
  SmartHomeAction,
  SmartHomeChoice,
  SmartHomeControl,
} from '@family/contracts';
import type { HomeAssistantRawState } from './home-assistant.client';

/** 值不对、此刻做不了：带 HTTP 状态，由命令服务转成 400 / 409。 */
export class SmartHomeControlError extends Error {
  constructor(
    readonly status: 400 | 409,
    message: string,
  ) {
    super(message);
  }
}

export interface ServicePlan {
  /** 调哪个 domain 的 service（一般就是实体自己的 domain） */
  domain: string;
  service: string;
  data: Record<string, unknown>;
  /** 审计里记的，比如 select.select_option(high) */
  label: string;
}

const LEGACY_HVAC: Partial<Record<SmartHomeAction, string>> = {
  mode_cool: 'cool',
  mode_heat: 'heat',
  mode_fan_only: 'fan_only',
  mode_auto: 'auto',
};

function aligned(value: number, min: number, step: number) {
  const steps = (value - min) / step;
  return Math.abs(steps - Math.round(steps)) < 1e-6;
}

function choiceOf(value: unknown, list: SmartHomeChoice[] | null, what: string): SmartHomeChoice {
  const found = typeof value === 'string' ? list?.find((choice) => choice.value === value) : undefined;
  if (!found) {
    throw new SmartHomeControlError(400, `这台没有这个${what}`);
  }
  return found;
}

function plan(domain: string, service: string, data: Record<string, unknown> = {}, shown?: string | number): ServicePlan {
  return { domain, service, data, label: `${domain}.${service}${shown === undefined ? '' : `(${shown})`}` };
}

/**
 * 动作 + 值 → 要调的 HA service。值一律按 HA 此刻的属性校验（选项在不在、温度 / 数值在不在范围、对不对得上步长、
 * 区域是不是对应过的）。E2 时代的简单动作（开始清扫、调高 1° 之类）照旧支持，E4 的联动不用改。
 */
export function planCommand(
  domain: string,
  control: SmartHomeControl,
  action: SmartHomeAction,
  value: unknown,
  raw: HomeAssistantRawState | undefined,
): ServicePlan {
  const wrong = () => new SmartHomeControlError(400, '这台设备没有这个动作');
  switch (control.kind) {
    case 'toggle':
      if (action === 'turn_on' || action === 'turn_off') return plan(domain, action);
      throw wrong();
    case 'light': {
      if (action === 'turn_on' || action === 'turn_off') return plan(domain, action);
      if (action === 'set_brightness') {
        if (!control.brightness) throw wrong();
        if (typeof value !== 'number' || !Number.isInteger(value) || value < 0 || value > 100) {
          throw new SmartHomeControlError(400, '亮度要是 0 ~ 100 的整数');
        }
        if (value === 0) return plan(domain, 'turn_off', {}, '0%');
        return plan(domain, 'turn_on', { brightness_pct: value }, `${value}%`);
      }
      if (action === 'set_color_temp') {
        if (!control.colorTemp) throw wrong();
        const { minKelvin, maxKelvin } = control.colorTemp;
        if (typeof value !== 'number' || !Number.isInteger(value) || value < minKelvin || value > maxKelvin) {
          throw new SmartHomeControlError(400, `色温要在 ${minKelvin}K ~ ${maxKelvin}K 之间`);
        }
        return plan(domain, 'turn_on', { color_temp_kelvin: value }, `${value}K`);
      }
      throw wrong();
    }
    case 'fan': {
      if (action === 'turn_on' || action === 'turn_off') return plan(domain, action);
      if (action === 'set_fan_percentage') {
        if (!control.percentageStep) throw wrong();
        if (typeof value !== 'number' || !Number.isInteger(value) || value < 0 || value > 100) {
          throw new SmartHomeControlError(400, '风速百分比要是 0 ~ 100 的整数');
        }
        if (value === 0) return plan(domain, 'turn_off', {}, '0%');
        return plan(domain, 'set_percentage', { percentage: value }, `${value}%`);
      }
      if (action === 'set_oscillating') {
        if (!control.oscillate) throw wrong();
        if (value !== 'on' && value !== 'off') {
          throw new SmartHomeControlError(400, '摇头状态只能是 on 或 off');
        }
        return plan(domain, 'oscillate', { oscillating: value === 'on' }, value === 'on' ? '开启' : '关闭');
      }
      if (action === 'set_preset_mode') {
        const picked = choiceOf(value, control.presetModes, '预设模式');
        return plan(domain, 'set_preset_mode', { preset_mode: picked.value }, picked.label);
      }
      throw wrong();
    }
    case 'humidifier': {
      if (action === 'turn_on' || action === 'turn_off') return plan(domain, action);
      if (action === 'set_humidity') {
        const { minHumidity, maxHumidity } = control;
        if (typeof value !== 'number' || !Number.isInteger(value) || value < minHumidity || value > maxHumidity) {
          throw new SmartHomeControlError(400, `目标湿度要在 ${minHumidity}% ~ ${maxHumidity}% 之间`);
        }
        return plan(domain, 'set_humidity', { humidity: value }, `${value}%`);
      }
      if (action === 'set_preset_mode') {
        const picked = choiceOf(value, control.modes, '模式');
        return plan(domain, 'set_mode', { mode: picked.value }, picked.label);
      }
      throw wrong();
    }
    case 'button':
      if (action === 'press') return plan(domain, 'press');
      throw wrong();
    case 'scene':
      if (action === 'activate') return plan(domain, 'turn_on');
      throw wrong();
    case 'select': {
      if (action !== 'select_option') throw wrong();
      const picked = choiceOf(value, control.options, '选项');
      return plan(domain, 'select_option', { option: picked.value }, picked.label);
    }
    case 'number': {
      if (action !== 'set_value') throw wrong();
      if (typeof value !== 'number' || value < control.min || value > control.max || !aligned(value, control.min, control.step)) {
        throw new SmartHomeControlError(400, `要在 ${control.min} ~ ${control.max} 之间，每次 ${control.step}`);
      }
      return plan(domain, 'set_value', { value }, control.unit ? `${value}${control.unit}` : value);
    }
    case 'cover': {
      const services = { open: 'open_cover', stop: 'stop_cover', close: 'close_cover' } as const;
      if (action === 'open' || action === 'stop' || action === 'close') {
        if (!control.actions.includes(action)) throw wrong();
        return plan(domain, services[action]);
      }
      if (action !== 'set_position' || !control.position) throw wrong();
      if (typeof value !== 'number' || !Number.isInteger(value) || value < 0 || value > 100) {
        throw new SmartHomeControlError(400, '位置要是 0 ~ 100 的整数');
      }
      return plan(domain, 'set_cover_position', { position: value }, `${value}%`);
    }
    case 'vacuum': {
      if (action === 'start' || action === 'pause' || action === 'return_to_base') {
        if (!control.actions.includes(action)) throw wrong();
        return plan(domain, action);
      }
      if (action === 'set_fan_speed') {
        const picked = choiceOf(value, control.fanSpeeds, '吸力档位');
        return plan(domain, 'set_fan_speed', { fan_speed: picked.value }, picked.label);
      }
      if (action !== 'clean_area' || !control.areas) throw wrong();
      const requested = Array.isArray(value) ? value : [];
      if (!requested.length) {
        throw new SmartHomeControlError(400, '只能选 Home Assistant 里对应过的房间');
      }
      const norm = (text: string) => text.trim().toLocaleLowerCase('zh-CN');
      const ids: string[] = [];
      const names: string[] = [];
      for (const item of requested) {
        if (typeof item !== 'string' || !item.trim()) {
          throw new SmartHomeControlError(400, '只能选 Home Assistant 里对应过的房间');
        }
        const matched =
          control.areas.find((area) => area.id === item) ??
          control.areas.find((area) => norm(area.name) === norm(item));
        if (!matched) {
          throw new SmartHomeControlError(400, '只能选 Home Assistant 里对应过的房间');
        }
        if (!ids.includes(matched.id)) {
          ids.push(matched.id);
          names.push(matched.name);
        }
      }
      return plan(domain, 'clean_area', { cleaning_area_id: ids }, names.join('、'));
    }
    case 'climate': {
      if (action === 'turn_on' || action === 'turn_off') return plan(domain, action);
      const legacyMode = LEGACY_HVAC[action];
      if (legacyMode || action === 'set_hvac_mode') {
        const mode = legacyMode ?? value;
        const picked = mode === 'off' ? { value: 'off', label: '关闭' } : choiceOf(mode, control.hvacModes, '模式');
        return plan(domain, 'set_hvac_mode', { hvac_mode: picked.value }, legacyMode ? undefined : picked.label);
      }
      if (action === 'set_fan_mode') {
        const picked = choiceOf(value, control.fanModes, '风速');
        return plan(domain, 'set_fan_mode', { fan_mode: picked.value }, picked.label);
      }
      if (action === 'set_swing_mode') {
        const picked = choiceOf(value, control.swingModes, '摆风');
        return plan(domain, 'set_swing_mode', { swing_mode: picked.value }, picked.label);
      }
      if (action === 'set_temperature') {
        if (typeof value !== 'number' || value < control.min || value > control.max || !aligned(value, control.min, control.step)) {
          throw new SmartHomeControlError(400, `温度要在 ${control.min}° ~ ${control.max}° 之间，每次 ${control.step}°`);
        }
        return plan(domain, 'set_temperature', { temperature: value }, `${value}°C`);
      }
      if (action === 'temperature_up' || action === 'temperature_down') {
        const current = raw?.attributes?.temperature;
        if (typeof current !== 'number') {
          throw new SmartHomeControlError(409, '读不到空调现在的设定温度，先在 Home Assistant 里设一次');
        }
        const next = Math.min(control.max, Math.max(control.min, current + (action === 'temperature_up' ? 1 : -1)));
        if (next === current) {
          throw new SmartHomeControlError(
            409,
            action === 'temperature_up' ? `已经是最高的 ${control.max}° 了` : `已经是最低的 ${control.min}° 了`,
          );
        }
        return plan(domain, 'set_temperature', { temperature: next }, `${next}°C`);
      }
      throw wrong();
    }
  }
}
