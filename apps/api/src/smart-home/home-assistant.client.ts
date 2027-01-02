import type { SmartHomeEntityState } from '@family/contracts';
import { homeAssistantCommandTimeoutMs, homeAssistantTimeoutMs } from './home-assistant.config';

/** 一次调用要用的地址和长期访问令牌（已解密）。 */
export interface HomeAssistantTarget {
  baseUrl: string;
  token: string;
}

/** HA /api/states 里的一条（只声明用得到的字段）。 */
export interface HomeAssistantRawState {
  entity_id: string;
  state: string;
  attributes: Record<string, unknown>;
  last_changed?: string;
  last_updated?: string;
}

export class HomeAssistantError extends Error {
  constructor(
    message: string,
    readonly status: number | null = null,
  ) {
    super(message);
  }
}

async function request(
  target: HomeAssistantTarget,
  path: string,
  { method = 'GET', body, timeoutMs = homeAssistantTimeoutMs() }: { method?: string; body?: unknown; timeoutMs?: number } = {},
) {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), timeoutMs);
  let response: Response;
  try {
    response = await fetch(new URL(path, `${target.baseUrl}/`), {
      method,
      headers: {
        Authorization: `Bearer ${target.token}`,
        Accept: 'application/json',
        ...(body === undefined ? {} : { 'Content-Type': 'application/json' }),
      },
      body: body === undefined ? undefined : JSON.stringify(body),
      // 令牌不跟着跳转走到别的主机
      redirect: 'error',
      signal: controller.signal,
    });
  } catch (error) {
    if (error instanceof Error && error.name === 'AbortError') {
      throw new HomeAssistantError(`连接超时（${Math.round(timeoutMs / 1000)} 秒没有回应）`);
    }
    throw new HomeAssistantError('网络不通，Home Assistant 可能没开');
  } finally {
    clearTimeout(timeout);
  }
  if (response.status === 401 || response.status === 403) {
    throw new HomeAssistantError('令牌无效或权限不足', response.status);
  }
  if (!response.ok) {
    throw new HomeAssistantError(`Home Assistant 返回 HTTP ${response.status}`, response.status);
  }
  try {
    return (await response.json()) as unknown;
  } catch {
    throw new HomeAssistantError('Home Assistant 返回了无法识别的数据');
  }
}

/** 连通性：GET /api/ 验令牌，再从 /api/config 取版本号（取不到不算失败）。 */
export async function pingHomeAssistant(target: HomeAssistantTarget) {
  const api = (await request(target, 'api/')) as { message?: unknown } | null;
  if (!api || typeof api.message !== 'string') {
    throw new HomeAssistantError('这个地址不像 Home Assistant');
  }
  const config = (await request(target, 'api/config').catch(() => null)) as { version?: unknown } | null;
  return { version: typeof config?.version === 'string' ? config.version : null };
}

export async function fetchHomeAssistantStates(target: HomeAssistantTarget): Promise<HomeAssistantRawState[]> {
  const body = await request(target, 'api/states');
  if (!Array.isArray(body)) throw new HomeAssistantError('Home Assistant 返回了无法识别的数据');
  return body.filter(
    (entry): entry is HomeAssistantRawState =>
      Boolean(entry) &&
      typeof entry === 'object' &&
      typeof (entry as HomeAssistantRawState).entity_id === 'string' &&
      typeof (entry as HomeAssistantRawState).state === 'string',
  );
}

/**
 * 调 HA 的 service（POST /api/services/<domain>/<service>）。HA 等 service 执行完才回，返回这次变了的实体。
 * 超时不代表没执行：云端设备可能已经收到了，调用方要按「不确定」处理。
 */
export async function callHomeAssistantService(
  target: HomeAssistantTarget,
  domain: string,
  service: string,
  data: Record<string, unknown>,
) {
  const body = await request(target, `api/services/${domain}/${service}`, {
    method: 'POST',
    body: data,
    timeoutMs: homeAssistantCommandTimeoutMs(),
  });
  return { changed: Array.isArray(body) ? body.length : 0 };
}

function numberOrNull(value: unknown) {
  return typeof value === 'number' && Number.isFinite(value) ? value : null;
}

function stringOrNull(value: unknown) {
  return typeof value === 'string' && value ? value : null;
}

/** 只挑页面用得上的几个属性，不把整份 attributes（可能含位置、账号等）透给客户端。 */
export function presentHomeAssistantState(raw: HomeAssistantRawState): SmartHomeEntityState {
  const attributes = raw.attributes && typeof raw.attributes === 'object' ? raw.attributes : {};
  const changed = raw.last_changed ? new Date(raw.last_changed) : null;
  const updated = raw.last_updated ? new Date(raw.last_updated) : changed;
  const rawBri = numberOrNull(attributes.brightness);
  const brightness =
    rawBri !== null ? Math.max(0, Math.min(100, Math.round((rawBri / 255) * 100))) : null;
  const rawKelvin = numberOrNull(attributes.color_temp_kelvin);
  const rawMireds = numberOrNull(attributes.color_temp);
  const colorTempKelvin =
    rawKelvin !== null
      ? Math.round(rawKelvin)
      : rawMireds !== null && rawMireds > 0
        ? Math.round(1_000_000 / rawMireds)
        : null;
  const rawPct = numberOrNull(attributes.percentage);
  const fanPercentage = rawPct !== null ? Math.max(0, Math.min(100, Math.round(rawPct))) : null;
  const oscillating = typeof attributes.oscillating === 'boolean' ? attributes.oscillating : null;
  const presetMode = stringOrNull(attributes.preset_mode) ?? stringOrNull(attributes.mode);
  const targetHumidity = raw.entity_id.startsWith('humidifier.') ? numberOrNull(attributes.humidity) : null;
  return {
    state: raw.state.slice(0, 255),
    unit: stringOrNull(attributes.unit_of_measurement),
    deviceClass: stringOrNull(attributes.device_class),
    position: numberOrNull(attributes.current_position),
    battery: numberOrNull(attributes.battery_level),
    lastChanged: changed && !Number.isNaN(changed.getTime()) ? changed.toISOString() : null,
    lastUpdated: updated && !Number.isNaN(updated.getTime()) ? updated.toISOString() : null,
    targetTemperature: numberOrNull(attributes.temperature),
    currentTemperature: numberOrNull(attributes.current_temperature),
    hvacModes: Array.isArray(attributes.hvac_modes)
      ? attributes.hvac_modes.filter((mode): mode is string => typeof mode === 'string').slice(0, 12)
      : null,
    minTemperature: numberOrNull(attributes.min_temp),
    maxTemperature: numberOrNull(attributes.max_temp),
    assumed: raw.entity_id.startsWith('climate.') || attributes.assumed_state === true,
    fanSpeed: stringOrNull(attributes.fan_speed),
    fanMode: stringOrNull(attributes.fan_mode),
    swingMode: stringOrNull(attributes.swing_mode),
    humidity: numberOrNull(attributes.current_humidity),
    brightness,
    colorTempKelvin,
    fanPercentage,
    oscillating,
    presetMode,
    targetHumidity,
  };
}

/**
 * 一个实体一段时间的历史（GET /api/history/period/<开始>）。
 * 数值实体读 state（minimal_response + no_attributes）；climate 读 attributes.current_temperature（室内温度 24h 曲线）。
 */
export async function fetchHomeAssistantHistory(target: HomeAssistantTarget, entityId: string, start: Date, end: Date) {
  const isClimate = entityId.startsWith('climate.');
  const suffix = isClimate ? '' : '&minimal_response&no_attributes';
  const query = new URLSearchParams({ filter_entity_id: entityId, end_time: end.toISOString() });
  const body = await request(target, `api/history/period/${start.toISOString()}?${query}${suffix}`);
  const series = Array.isArray(body) && Array.isArray(body[0]) ? (body[0] as unknown[]) : [];
  const points: { at: Date; value: number }[] = [];
  for (const entry of series) {
    if (!entry || typeof entry !== 'object') continue;
    const rec = entry as {
      state?: unknown;
      attributes?: Record<string, unknown>;
      last_changed?: unknown;
      last_updated?: unknown;
    };
    const value = isClimate
      ? typeof rec.attributes?.current_temperature === 'number'
        ? rec.attributes.current_temperature
        : Number.NaN
      : typeof rec.state === 'string' && rec.state.trim() !== ''
        ? Number(rec.state)
        : Number.NaN;
    const stamp = isClimate && typeof rec.last_updated === 'string' ? rec.last_updated : rec.last_changed;
    const at = typeof stamp === 'string' ? new Date(stamp) : null;
    if (Number.isFinite(value) && at && !Number.isNaN(at.getTime())) points.push({ at, value });
  }
  return points;
}

export function friendlyName(raw: HomeAssistantRawState) {
  const name = raw.attributes?.friendly_name;
  return typeof name === 'string' && name.trim() ? name.trim().slice(0, 120) : raw.entity_id;
}
