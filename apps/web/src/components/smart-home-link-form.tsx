import { useState } from 'react';
import {
  smartHomeLinkActionsFor,
  type SmartHomeAction,
  type SmartHomeLink,
  type SmartHomeLinkTrigger,
} from '@family/contracts';
import { useCreateSmartHomeLink, useUpdateSmartHomeLink } from '../lib/queries';
import { SMART_HOME_ACTION_LABELS } from '../lib/smart-home-copy';
import { pushToast } from '../lib/toast';
import { Field } from './media-settings-parts';
import { Button, Input, Segmented, selectClass } from './ui';

export type ControllableDevice = { id: string; displayName: string; primaryDomain: string };

const TRIGGERS: { value: SmartHomeLinkTrigger; label: string }[] = [
  { value: 'task_done', label: '家务打勾' },
  { value: 'meal_done', label: '整餐做完' },
  { value: 'calendar_before', label: '日程开始前' },
  { value: 'daily_time', label: '每天定时' },
];

const DAILY_CYCLES = [
  { value: 0, label: '每天' },
  { value: 1, label: '工作日（周一至周五）' },
  { value: 2, label: '周末（周六至周日）' },
] as const;

export type LinkSeed = Partial<
  Pick<SmartHomeLink, 'name' | 'trigger' | 'keyword' | 'offsetMinutes' | 'targetDeviceId' | 'action' | 'value'>
>;

function initialAreasText(link?: Pick<SmartHomeLink, 'action' | 'value'> | LinkSeed | null) {
  if (link?.action !== 'clean_area') return '';
  if (Array.isArray(link.value)) return link.value.join('、');
  return typeof link.value === 'string' ? link.value : '';
}

export function LinkForm({
  devices,
  editing = null,
  seed = null,
  onClearSeed,
  onDone,
}: {
  devices: ControllableDevice[];
  editing?: SmartHomeLink | null;
  seed?: LinkSeed | null;
  onClearSeed?: () => void;
  onDone?: () => void;
}) {
  const create = useCreateSmartHomeLink();
  const update = useUpdateSmartHomeLink();
  const pending = create.isPending || update.isPending;
  const source = editing ?? seed;
  const [name, setName] = useState(source?.name ?? '');
  const [trigger, setTrigger] = useState<SmartHomeLinkTrigger>(source?.trigger ?? 'task_done');
  const [keyword, setKeyword] = useState(source && source.trigger !== 'daily_time' ? (source.keyword ?? '') : '');
  const [dailyTime, setDailyTime] = useState(
    source?.trigger === 'daily_time' && source.keyword && /^([01]\d|2[0-3]):[0-5]\d$/.test(source.keyword)
      ? source.keyword
      : '23:00',
  );
  const [dailyCycle, setDailyCycle] = useState(
    source?.trigger === 'daily_time' && source.offsetMinutes !== undefined && [0, 1, 2].includes(source.offsetMinutes)
      ? source.offsetMinutes
      : 0,
  );
  const [offset, setOffset] = useState(
    source?.trigger === 'calendar_before' && typeof source.offsetMinutes === 'number' ? source.offsetMinutes : 10,
  );
  const [target, setTarget] = useState(
    (source?.targetDeviceId && devices.some((d) => d.id === source.targetDeviceId)
      ? source.targetDeviceId
      : devices[0]?.id) ?? '',
  );
  const domain = devices.find((device) => device.id === target)?.primaryDomain ?? '';
  const actions = smartHomeLinkActionsFor(domain);
  const [action, setAction] = useState<SmartHomeAction | ''>(source?.action ?? '');
  const chosen = action && actions.includes(action) ? action : actions[0] ?? '';
  const [temperature, setTemperature] = useState(
    source?.action === 'set_temperature' && typeof source.value === 'number' ? source.value : 26,
  );
  const [position, setPosition] = useState(
    source?.action === 'set_position' && typeof source.value === 'number' ? source.value : 20,
  );
  const [brightness, setBrightness] = useState(
    source?.action === 'set_brightness' && typeof source.value === 'number' ? source.value : 80,
  );
  const [colorTemp, setColorTemp] = useState(
    source?.action === 'set_color_temp' && typeof source.value === 'number' ? source.value : 4000,
  );
  const [fanPct, setFanPct] = useState(
    source?.action === 'set_fan_percentage' && typeof source.value === 'number' ? source.value : 50,
  );
  const [humidity, setHumidity] = useState(
    source?.action === 'set_humidity' && typeof source.value === 'number' ? source.value : 55,
  );
  const [oscillating, setOscillating] = useState<'on' | 'off'>(
    source?.action === 'set_oscillating' && source.value === 'off' ? 'off' : 'on',
  );
  const [presetMode, setPresetMode] = useState(
    source?.action === 'set_preset_mode' && typeof source.value === 'string' ? source.value : 'sleep',
  );
  const [areasText, setAreasText] = useState(() => initialAreasText(source));
  const cleanAreas = areasText
    .split(/[,，、;；]+/)
    .map((item) => item.trim())
    .filter(Boolean);

  if (!devices.length) {
    return (
      <p className="px-3.5 py-3 text-[12px] text-ink-soft">
        先在「连接与设备」里给想联动的设备勾上「允许在小管家里控制」，这里才能选它。
      </p>
    );
  }

  const keywordLabel =
    trigger === 'task_done'
      ? '家务标题里有这个词'
      : trigger === 'meal_done'
        ? '哪一餐或哪道菜（晚餐 / 午餐 / 早餐 / 全部 或菜名）'
        : '日程标题里有这个词';
  const keywordPlaceholder =
    trigger === 'task_done' ? '比如：打扫' : trigger === 'meal_done' ? '比如：晚餐' : '比如：电影';
  const effectiveKeyword = trigger === 'daily_time' ? dailyTime.trim() : keyword.trim();
  const effectiveOffset = trigger === 'calendar_before' ? offset : trigger === 'daily_time' ? dailyCycle : 0;

  return (
    <form
      {...(editing ? { 'data-smart-home-link-edit-form': editing.id } : { 'data-smart-home-link-form': true })}
      className="flex flex-col gap-3 border-t border-border px-3.5 py-3"
      onSubmit={(event) => {
        event.preventDefault();
        if (!chosen) return;
        const value =
          chosen === 'set_temperature'
            ? temperature
            : chosen === 'set_position'
              ? position
              : chosen === 'set_brightness'
                ? brightness
                : chosen === 'set_color_temp'
                  ? colorTemp
                  : chosen === 'set_fan_percentage'
                    ? fanPct
                    : chosen === 'set_humidity'
                      ? humidity
                      : chosen === 'set_oscillating'
                        ? oscillating
                        : chosen === 'set_preset_mode'
                          ? presetMode.trim()
                          : chosen === 'clean_area'
                            ? cleanAreas
                            : undefined;
        if (editing) {
          update.mutate(
            {
              id: editing.id,
              body: {
                name: name.trim(),
                trigger,
                keyword: effectiveKeyword,
                offsetMinutes: effectiveOffset,
                targetDeviceId: target,
                action: chosen,
                value: value ?? null,
              },
            },
            {
              onSuccess: () => {
                navigator.vibrate?.(10);
                pushToast(`已保存联动「${name.trim()}」`, undefined, 'success');
                onDone?.();
              },
            },
          );
          return;
        }
        create.mutate(
          {
            name: name.trim(),
            trigger,
            keyword: effectiveKeyword,
            ...(trigger === 'calendar_before' || trigger === 'daily_time' ? { offsetMinutes: effectiveOffset } : {}),
            targetDeviceId: target,
            action: chosen,
            ...(value !== undefined ? { value } : {}),
          },
          {
            onSuccess: () => {
              navigator.vibrate?.(10);
              pushToast(`联动「${name.trim()}」建好了`, undefined, 'success');
              setName('');
              setKeyword('');
              setAreasText('');
              onClearSeed?.();
            },
          },
        );
      }}
    >
      <div className="flex items-center justify-between gap-2">
        <p className="text-[13px] font-medium">
          {editing ? '修改这条联动' : seed?.name ? '复制新建联动' : '新建一条'}
        </p>
        {!editing && seed && onClearSeed ? (
          <button
            type="button"
            onClick={onClearSeed}
            className="text-[12px] text-ink-soft hover:text-ink"
          >
            清除预填
          </button>
        ) : null}
      </div>
      <Segmented<SmartHomeLinkTrigger> value={trigger} options={TRIGGERS} onChange={setTrigger} />
      {trigger === 'daily_time' ? (
        <div className="grid gap-2 sm:grid-cols-3">
          <Field label="名字">
            <Input
              aria-label="联动名字"
              maxLength={40}
              placeholder="比如：夜里自动关灯"
              value={name}
              onChange={(event) => setName(event.target.value)}
            />
          </Field>
          <Field label="定时时刻（家庭时区）">
            <Input
              aria-label="定时时间"
              type="time"
              value={dailyTime}
              onChange={(event) => setDailyTime(event.target.value)}
            />
          </Field>
          <Field label="重复周期">
            <select
              aria-label="重复周期"
              className={`${selectClass} min-h-11 w-full`}
              value={dailyCycle}
              onChange={(event) => setDailyCycle(Number(event.target.value))}
            >
              {DAILY_CYCLES.map((cycle) => (
                <option key={cycle.value} value={cycle.value}>
                  {cycle.label}
                </option>
              ))}
            </select>
          </Field>
        </div>
      ) : (
        <div className="grid gap-2 sm:grid-cols-2">
          <Field label="名字">
            <Input
              aria-label="联动名字"
              maxLength={40}
              placeholder="比如：打扫就扫地"
              value={name}
              onChange={(event) => setName(event.target.value)}
            />
          </Field>
          <Field label={keywordLabel}>
            <Input
              aria-label="标题关键词"
              maxLength={40}
              placeholder={keywordPlaceholder}
              value={keyword}
              onChange={(event) => setKeyword(event.target.value)}
            />
          </Field>
        </div>
      )}
      {trigger === 'calendar_before' ? (
        <Field label="提前几分钟">
          <Input
            aria-label="提前几分钟"
            type="number"
            min={0}
            max={720}
            value={offset}
            onChange={(event) => setOffset(Math.min(720, Math.max(0, Math.round(Number(event.target.value) || 0))))}
          />
        </Field>
      ) : null}
      <div className="grid gap-2 sm:grid-cols-2">
        <Field label="让哪台设备">
          <select
            aria-label="联动目标设备"
            className={`${selectClass} min-h-11 w-full`}
            value={target}
            onChange={(event) => {
              const nextTarget = event.target.value;
              const nextDomain = devices.find((device) => device.id === nextTarget)?.primaryDomain ?? '';
              const nextActions = smartHomeLinkActionsFor(nextDomain);
              setTarget(nextTarget);
              setAction((prev) => {
                const current = prev || chosen;
                return current && nextActions.includes(current) ? current : '';
              });
            }}
          >
            {devices.map((device) => (
              <option key={device.id} value={device.id}>
                {device.displayName}
              </option>
            ))}
          </select>
        </Field>
        <Field label="做什么">
          <select
            aria-label="联动动作"
            className={`${selectClass} min-h-11 w-full`}
            value={chosen}
            onChange={(event) => setAction(event.target.value as SmartHomeAction)}
          >
            {actions.map((one) => (
              <option key={one} value={one}>
                {SMART_HOME_ACTION_LABELS[one]}
              </option>
            ))}
          </select>
        </Field>
      </div>
      {chosen === 'set_temperature' ? (
        <Field label="设定温度（°C，10-45）">
          <Input aria-label="联动参数值" type="number" min={10} max={45} value={temperature} onChange={(event) => setTemperature(Math.min(45, Math.max(10, Math.round(Number(event.target.value) || 26))))} />
        </Field>
      ) : chosen === 'set_position' ? (
        <Field label="开合位置（0-100%）">
          <Input aria-label="联动参数值" type="number" min={0} max={100} value={position} onChange={(event) => setPosition(Math.min(100, Math.max(0, Math.round(Number(event.target.value) || 0))))} />
        </Field>
      ) : chosen === 'set_brightness' ? (
        <Field label="灯光亮度（0-100%）">
          <Input aria-label="联动参数值" type="number" min={0} max={100} value={brightness} onChange={(event) => setBrightness(Math.min(100, Math.max(0, Math.round(Number(event.target.value) || 0))))} />
        </Field>
      ) : chosen === 'set_color_temp' ? (
        <Field label="灯光色温（1500-10000K）">
          <Input aria-label="联动参数值" type="number" min={1500} max={10000} step={100} value={colorTemp} onChange={(event) => setColorTemp(Math.min(10000, Math.max(1500, Math.round(Number(event.target.value) || 4000))))} />
        </Field>
      ) : chosen === 'set_fan_percentage' ? (
        <Field label="风扇风速（0-100%）">
          <Input aria-label="联动参数值" type="number" min={0} max={100} value={fanPct} onChange={(event) => setFanPct(Math.min(100, Math.max(0, Math.round(Number(event.target.value) || 0))))} />
        </Field>
      ) : chosen === 'set_humidity' ? (
        <Field label="目标湿度（20-95%）">
          <Input aria-label="联动参数值" type="number" min={20} max={95} value={humidity} onChange={(event) => setHumidity(Math.min(95, Math.max(20, Math.round(Number(event.target.value) || 55))))} />
        </Field>
      ) : chosen === 'set_oscillating' ? (
        <Field label="摇头状态">
          <select aria-label="联动参数值" className={`${selectClass} min-h-11 w-full`} value={oscillating} onChange={(event) => setOscillating(event.target.value as 'on' | 'off')}>
            <option value="on">开启摇头</option>
            <option value="off">关闭摇头</option>
          </select>
        </Field>
      ) : chosen === 'set_preset_mode' ? (
        <Field label="预设模式标识（如 sleep / eco / natural）">
          <Input aria-label="联动参数值" maxLength={60} value={presetMode} onChange={(event) => setPresetMode(event.target.value)} />
        </Field>
      ) : chosen === 'clean_area' ? (
        <Field label="清扫房间或区域（多个用顿号或逗号隔开）">
          <Input aria-label="联动参数值" maxLength={100} placeholder="比如：餐厅、厨房" value={areasText} onChange={(event) => setAreasText(event.target.value)} />
        </Field>
      ) : null}
      <div className="flex flex-wrap gap-2">
        <Button
          type="submit"
          className="min-h-11"
          disabled={
            pending ||
            !name.trim() ||
            !effectiveKeyword ||
            !chosen ||
            (chosen === 'clean_area' && !cleanAreas.length) ||
            (chosen === 'set_preset_mode' && !presetMode.trim())
          }
        >
          {editing ? '保存修改' : '建这条联动'}
        </Button>
        {editing && onDone ? (
          <Button type="button" variant="ghost" className="min-h-11" disabled={pending} onClick={onDone}>
            取消
          </Button>
        ) : null}
      </div>
    </form>
  );
}
