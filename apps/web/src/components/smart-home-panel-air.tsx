import type { ReactNode } from 'react';
import type { SmartHomeControl, SmartHomePanel } from '@family/contracts';
import { choiceLayout } from '../lib/smart-home-controls';
import type { PendingCommands } from '../lib/use-pending-commands';
import { ChoiceGroup } from './ui/choice';
import { Slider } from './ui/slider';
import { Switch } from './ui/switch';

type FanControl = Extract<SmartHomeControl, { kind: 'fan' }>;
type HumidifierControl = Extract<SmartHomeControl, { kind: 'humidifier' }>;

const FAN_PRESETS = [25, 50, 75, 100] as const;
const HUMIDITY_PRESETS = [45, 55, 65] as const;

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

export function FanPanel({
  panel,
  commands,
  control,
}: {
  panel: SmartHomePanel;
  commands: PendingCommands;
  control: FanControl;
}) {
  const { entityId, state, name } = panel.primary;
  const pending = commands.isPending(entityId);
  const on = state?.state === 'on';
  const step = control.percentageStep ?? 1;
  const currentPct = state?.fanPercentage ?? (on ? 100 : 50);
  const speedPresets = FAN_PRESETS.map((pct) => Math.min(100, Math.max(step, Math.round(pct / step) * step))).filter(
    (pct, idx, arr) => arr.indexOf(pct) === idx,
  );

  return (
    <>
      <div className={`flex min-h-16 items-center justify-between rounded-[18px] px-4 ${on ? 'bg-accent-soft' : 'bg-muted'}`}>
        <span>
          <span className="block text-[17px] font-semibold">{on ? '开着' : '已关'}</span>
          <span className="block text-[12.5px] text-ink-soft">{on ? '点右边关掉' : '点右边打开'}</span>
        </span>
        <Switch
          size="big"
          label={`${name}电源`}
          checked={on}
          pending={pending}
          onChange={(next) => commands.send(entityId, next ? 'turn_on' : 'turn_off')}
        />
      </div>

      {control.percentageStep ? (
        <Section title="风速档位" aside={on && state?.fanPercentage != null ? `现在 ${state.fanPercentage}%` : '拖动直接调速启动'}>
          {speedPresets.length > 1 ? (
            <div
              className="grid gap-2"
              style={{ gridTemplateColumns: `repeat(${speedPresets.length}, minmax(0, 1fr))` }}
              role="group"
              aria-label="快捷风速"
            >
              {speedPresets.map((pct) => {
                const active = on && state?.fanPercentage != null && Math.abs(state.fanPercentage - pct) <= Math.max(3, Math.floor(step / 2));
                return (
                  <button
                    key={pct}
                    type="button"
                    aria-pressed={active}
                    disabled={pending}
                    onClick={() => commands.send(entityId, 'set_fan_percentage', pct)}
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
          ) : null}
          <Slider
            label="风扇风速"
            value={Math.max(step, Math.round(currentPct / step) * step)}
            min={step}
            max={100}
            step={step}
            pending={pending}
            format={(value) => `${value}%`}
            onCommit={(value) => commands.send(entityId, 'set_fan_percentage', value)}
          />
        </Section>
      ) : null}

      {control.presetModes?.length ? (
        <Section title="风类模式">
          <ChoiceGroup
            label="风类模式"
            options={control.presetModes}
            current={state?.presetMode ?? null}
            pending={pending}
            pendingValue={commands.pendingValue(entityId)}
            layout={choiceLayout(control.presetModes.length)}
            onChoose={(mode) => commands.send(entityId, 'set_preset_mode', mode)}
          />
        </Section>
      ) : null}

      {control.oscillate ? (
        <div className="flex min-h-12 items-center justify-between rounded-[14px] border border-border px-3.5 py-2">
          <span>
            <span className="block text-sm font-medium">左右摇头</span>
            <span className="block text-[12px] text-ink-soft">{state?.oscillating ? '正在摆头送风' : '固定方向送风'}</span>
          </span>
          <Switch
            label="左右摇头"
            checked={Boolean(state?.oscillating)}
            pending={pending}
            onChange={(next) => commands.send(entityId, 'set_oscillating', next ? 'on' : 'off')}
          />
        </div>
      ) : null}
    </>
  );
}

export function HumidifierPanel({
  panel,
  commands,
  control,
}: {
  panel: SmartHomePanel;
  commands: PendingCommands;
  control: HumidifierControl;
}) {
  const { entityId, state, name } = panel.primary;
  const pending = commands.isPending(entityId);
  const on = state?.state === 'on';
  const { minHumidity, maxHumidity } = control;
  const currentTarget = Math.min(
    maxHumidity,
    Math.max(minHumidity, Math.round(state?.targetHumidity ?? Math.round((minHumidity + maxHumidity) / 2))),
  );
  const presets = HUMIDITY_PRESETS.filter((pct) => pct >= minHumidity && pct <= maxHumidity);

  return (
    <>
      <div className={`flex min-h-16 items-center justify-between rounded-[18px] px-4 ${on ? 'bg-accent-soft' : 'bg-muted'}`}>
        <span>
          <span className="block text-[17px] font-semibold">{on ? '开着' : '已关'}</span>
          <span className="block text-[12.5px] text-ink-soft">{on ? '点右边关掉' : '点右边打开'}</span>
        </span>
        <Switch
          size="big"
          label={`${name}电源`}
          checked={on}
          pending={pending}
          onChange={(next) => commands.send(entityId, next ? 'turn_on' : 'turn_off')}
        />
      </div>

      <Section
        title="目标湿度"
        aside={state?.targetHumidity != null ? `设定 ${state.targetHumidity}%` : `${minHumidity}% ~ ${maxHumidity}%`}
      >
        {presets.length > 1 ? (
          <div
            className="grid gap-2"
            style={{ gridTemplateColumns: `repeat(${presets.length}, minmax(0, 1fr))` }}
            role="group"
            aria-label="快捷目标湿度"
          >
            {presets.map((pct) => {
              const active = state?.targetHumidity != null && Math.abs(state.targetHumidity - pct) <= 2;
              return (
                <button
                  key={pct}
                  type="button"
                  aria-pressed={active}
                  disabled={pending}
                  onClick={() => commands.send(entityId, 'set_humidity', pct)}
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
        ) : null}
        <Slider
          label="目标湿度"
          value={currentTarget}
          min={minHumidity}
          max={maxHumidity}
          step={1}
          pending={pending}
          format={(value) => `${value}%`}
          onCommit={(value) => commands.send(entityId, 'set_humidity', value)}
        />
        <div className="flex justify-between text-[12px] text-ink-soft">
          <span>干燥 {minHumidity}%</span>
          <span>湿润 {maxHumidity}%</span>
        </div>
      </Section>

      {control.modes?.length ? (
        <Section title="加湿模式">
          <ChoiceGroup
            label="加湿模式"
            options={control.modes}
            current={state?.presetMode ?? null}
            pending={pending}
            pendingValue={commands.pendingValue(entityId)}
            layout={choiceLayout(control.modes.length)}
            onChoose={(mode) => commands.send(entityId, 'set_preset_mode', mode)}
          />
        </Section>
      ) : null}

      {state?.humidity != null ? (
        <div className="flex flex-col rounded-xl bg-muted px-3 py-2">
          <b className="text-[15px] tabular-nums">{state.humidity}%</b>
          <span className="text-[11.5px] text-ink-soft">当前环境湿度</span>
        </div>
      ) : null}
    </>
  );
}
