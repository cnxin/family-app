import { useState, type ReactNode } from 'react';
import type { SmartHomeControl, SmartHomePanel, SmartHomePanelEntity } from '@family/contracts';
import { useSmartHomeHistory } from '../lib/queries';
import type { PendingCommands } from '../lib/use-pending-commands';
import { EntityControl } from './smart-home-entity-control';
import { choiceLayout } from '../lib/smart-home-controls';
import { Slider } from './ui/slider';
import { Switch } from './ui/switch';

type LightControl = Extract<SmartHomeControl, { kind: 'light' }>;

const BRIGHTNESS_PRESETS = [25, 50, 75, 100] as const;
const KELVIN_PRESETS = [
  { label: '暖光', kelvin: 3000 },
  { label: '自然光', kelvin: 4000 },
  { label: '冷白光', kelvin: 5700 },
] as const;

function Section({ title, aside, children }: { title?: string; aside?: string; children: ReactNode }) {
  return (
    <section className="flex flex-col gap-2.5">
      {title ? (
        <h3 className="flex items-baseline justify-between text-[13px] font-semibold text-ink-soft">
          {title}
          {aside ? <span className="text-[12px] font-normal">{aside}</span> : null}
        </h3>
      ) : null}
      {children}
    </section>
  );
}

function formatTrendNum(value: number, unit: string | null) {
  const num = Number.isInteger(value) ? String(value) : value.toFixed(1).replace(/\.0$/, '');
  if (!unit) return num;
  return /^[%°]/.test(unit) ? `${num}${unit}` : `${num} ${unit}`;
}

export function isNumericTrendEntity(entity: SmartHomePanelEntity): boolean {
  if (entity.domain !== 'sensor' && entity.domain !== 'number') return false;
  if (!entity.state || entity.state.deviceClass === 'timestamp') return false;
  const raw = entity.state.state.trim();
  return raw !== '' && Number.isFinite(Number(raw));
}

export function Sparkline({
  deviceId,
  entityId,
  unitFallback = null,
}: {
  deviceId: string;
  entityId: string;
  unitFallback?: string | null;
}) {
  const history = useSmartHomeHistory(deviceId, entityId);
  const points = history.data?.points ?? [];
  if (points.length < 2) return null;
  const unit = history.data?.unit ?? unitFallback;
  const values = points.map((point) => point.value);
  const low = Math.min(...values);
  const high = Math.max(...values);
  const span = high - low || 1;
  const path = values
    .map((value, index) => `${((index / (values.length - 1)) * 100).toFixed(2)},${(36 - ((value - low) / span) * 32).toFixed(2)}`)
    .join(' ');
  return (
    <figure data-smart-home-sparkline={entityId} className="flex flex-col gap-1">
      <svg viewBox="0 0 100 40" preserveAspectRatio="none" className="h-12 w-full text-accent" aria-label="最近 24 小时">
        <polyline points={path} fill="none" stroke="currentColor" strokeWidth="1.5" vectorEffect="non-scaling-stroke" />
      </svg>
      <figcaption className="flex justify-between text-[11.5px] text-ink-soft">
        <span>昨天这时</span>
        <span>
          最低 {formatTrendNum(low, unit)} · 最高 {formatTrendNum(high, unit)}
        </span>
        <span>现在</span>
      </figcaption>
    </figure>
  );
}

export function LightPanel({
  panel,
  commands,
  control,
}: {
  panel: SmartHomePanel;
  commands: PendingCommands;
  control: LightControl;
}) {
  const { entityId, state, name } = panel.primary;
  const pending = commands.isPending(entityId);
  const on = state?.state === 'on';
  const currentBri = state?.brightness ?? (on ? 100 : 50);
  const ct = control.colorTemp;
  const defaultKelvin = ct ? Math.round((ct.minKelvin + ct.maxKelvin) / 200) * 100 : 4000;
  const currentKelvin =
    ct && state?.colorTempKelvin != null
      ? Math.min(ct.maxKelvin, Math.max(ct.minKelvin, state.colorTempKelvin))
      : defaultKelvin;
  const kelvinPresets = ct
    ? KELVIN_PRESETS.map((preset) => ({
        label: preset.label,
        kelvin: Math.min(ct.maxKelvin, Math.max(ct.minKelvin, preset.kelvin)),
      })).filter((preset, index, arr) => arr.findIndex((p) => p.kelvin === preset.kelvin) === index)
    : [];

  return (
    <>
      <div className={`flex min-h-16 items-center justify-between rounded-[18px] px-4 ${on ? 'bg-accent-soft' : 'bg-muted'}`}>
        <span>
          <span className="block text-[17px] font-semibold">{on ? '开着' : '已关'}</span>
          <span className="block text-[12.5px] text-ink-soft">{on ? '点右边关灯' : '点右边开灯'}</span>
        </span>
        <Switch
          size="big"
          label={`${name}电源`}
          checked={on}
          pending={pending}
          onChange={(next) => commands.send(entityId, next ? 'turn_on' : 'turn_off')}
        />
      </div>

      {control.brightness ? (
        <Section title="亮度" aside={on && state?.brightness != null ? `现在 ${state.brightness}%` : '拖动直接调亮开灯'}>
          <div className="grid grid-cols-4 gap-2" role="group" aria-label="快捷亮度">
            {BRIGHTNESS_PRESETS.map((pct) => {
              const active = on && state?.brightness != null && Math.abs(state.brightness - pct) <= 3;
              return (
                <button
                  key={pct}
                  type="button"
                  aria-pressed={active}
                  disabled={pending}
                  onClick={() => commands.send(entityId, 'set_brightness', pct)}
                  className={
                    'min-h-10 rounded-xl border text-[13px] font-medium tabular-nums transition-[background-color,transform] duration-150 active:scale-[.97] disabled:opacity-50 ' +
                    (active ? 'border-accent bg-accent-soft text-accent' : 'border-border bg-surface text-ink hover:bg-muted/60')
                  }
                >
                  {pct}%
                </button>
              );
            })}
          </div>
          <Slider
            label="灯光亮度"
            value={Math.max(1, currentBri)}
            min={1}
            max={100}
            step={1}
            pending={pending}
            format={(value) => `${value}%`}
            onCommit={(value) => commands.send(entityId, 'set_brightness', value)}
          />
        </Section>
      ) : null}

      {ct ? (
        <Section title="色温" aside={state?.colorTempKelvin != null ? `现在 ${state.colorTempKelvin}K` : `${ct.minKelvin}K ~ ${ct.maxKelvin}K`}>
          {kelvinPresets.length > 1 ? (
            <div className="grid gap-2" style={{ gridTemplateColumns: `repeat(${kelvinPresets.length}, minmax(0, 1fr))` }} role="group" aria-label="快捷色温">
              {kelvinPresets.map((preset) => {
                const active = on && state?.colorTempKelvin != null && Math.abs(state.colorTempKelvin - preset.kelvin) <= 150;
                return (
                  <button
                    key={preset.label}
                    type="button"
                    aria-pressed={active}
                    disabled={pending}
                    onClick={() => commands.send(entityId, 'set_color_temp', preset.kelvin)}
                    className={
                      'min-h-10 rounded-xl border px-2 text-[13px] font-medium transition-[background-color,transform] duration-150 active:scale-[.97] disabled:opacity-50 ' +
                      (active ? 'border-accent bg-accent-soft text-accent' : 'border-border bg-surface text-ink hover:bg-muted/60')
                    }
                  >
                    {preset.label}
                  </button>
                );
              })}
            </div>
          ) : null}
          <Slider
            label="灯光色温"
            value={currentKelvin}
            min={ct.minKelvin}
            max={ct.maxKelvin}
            step={100}
            pending={pending}
            format={(value) => `${value}K`}
            onCommit={(value) => commands.send(entityId, 'set_color_temp', value)}
          />
          <div className="flex justify-between text-[12px] text-ink-soft">
            <span>暖光 {ct.minKelvin}K</span>
            <span>冷光 {ct.maxKelvin}K</span>
          </div>
        </Section>
      ) : null}
    </>
  );
}

function isWideRow(entity: SmartHomePanelEntity) {
  const { control } = entity;
  if (!control || !entity.state || entity.state.state === 'unavailable') return false;
  if (control.kind === 'select') return choiceLayout(control.options.length) === 'segmented';
  if (control.kind === 'number') return true;
  return false;
}

export function FeaturedTrendRow({
  deviceId,
  entity,
  commands,
  timeZone,
}: {
  deviceId: string;
  entity: SmartHomePanelEntity;
  commands: PendingCommands;
  timeZone?: string;
}) {
  const [showTrend, setShowTrend] = useState(false);
  const canTrend = isNumericTrendEntity(entity);
  const wide = isWideRow(entity);

  return (
    <li
      data-smart-home-entity-row={entity.entityId}
      className="flex flex-col border-t border-border px-3.5 py-2 first:border-t-0"
    >
      <div className={`flex min-h-[36px] gap-2 ${wide ? 'flex-col justify-center' : 'items-center'}`}>
        <span className="min-w-0 flex-1 truncate text-sm">{entity.name}</span>
        {canTrend && !entity.control ? (
          <button
            type="button"
            aria-expanded={showTrend}
            aria-label={`查看${entity.name}最近 24 小时走势`}
            onClick={() => setShowTrend((value) => !value)}
            className={
              'shrink-0 rounded-full border px-2 py-0.5 text-[11px] transition-colors duration-150 ' +
              (showTrend ? 'border-accent bg-accent-soft text-accent' : 'border-border text-ink-soft hover:text-ink')
            }
          >
            24h
          </button>
        ) : null}
        <EntityControl entity={entity} commands={commands} timeZone={timeZone} />
      </div>
      {canTrend && showTrend ? (
        <div className="mt-2 border-t border-border/60 pt-2">
          <Sparkline deviceId={deviceId} entityId={entity.entityId} unitFallback={entity.state?.unit ?? null} />
        </div>
      ) : null}
    </li>
  );
}
