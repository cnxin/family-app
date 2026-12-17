import { smartHomeActionsFor, type SmartHomeDeviceWithState } from '@family/contracts';
import { useSmartHomeCommand } from '../lib/queries';
import { deviceStatusLine } from '@family/shared';
import { primaryButton } from '../lib/smart-home-copy';
import { SmartHomeIcon } from './smart-home-icon';

// 设备卡（smart-home-redesign §2.1）：图标、中文名、一句状态、至多一个主按钮。开 / 关 / 运行 / 离线靠颜色表达。
// 点主按钮直接执行；点卡片其余任何地方打开详情。卡片不是「按钮里套按钮」：铺满整卡的详情按钮垫底，主按钮叠在上面。

const CARD = {
  on: 'active-device-card surface-card border-accent/15',
  off: 'surface-card bg-surface border-border/55',
  warn: 'surface-card bg-surface border-warm/25',
  muted: 'bg-surface/80 border-border/50 opacity-50',
} as const;
const TILE = {
  on: 'bg-accent text-on-accent',
  off: 'bg-muted text-ink-soft',
  warn: 'bg-warm-soft text-warm',
  muted: 'bg-muted text-ink-soft',
} as const;
const STATUS = { on: 'text-accent', off: 'text-ink-soft', warn: 'text-warm', muted: 'text-ink-soft' } as const;

/** 确认动作已发出：轻触一下；桌面没有振动器就什么都不发生。 */
function confirmHaptic() {
  navigator.vibrate?.(10);
}

function extractPercent(text: string): number | null {
  const match = /(\d{1,3})\s*%/.exec(text);
  if (!match) return null;
  const value = Number(match[1]);
  return value >= 0 && value <= 100 ? value : null;
}

export function DeviceCard({
  device,
  live,
  onOpen,
}: {
  device: SmartHomeDeviceWithState;
  /** HA 连着：断开时卡片保留上次状态、去色、收起主按钮 */
  live: boolean;
  onOpen: () => void;
}) {
  const command = useSmartHomeCommand();
  const line = deviceStatusLine(device);
  const percent = live && (line.tone === 'on' || line.tone === 'warn') ? extractPercent(line.text) : null;
  const button = device.canControl && live && device.online ? primaryButton(device.primaryDomain, device.primary) : null;
  const usable = button && smartHomeActionsFor(device.primaryDomain).includes(button.action) ? button : null;
  const pending = command.isPending;
  return (
    <article
      data-smart-home-device={device.primaryEntityId}
      data-tone={line.tone}
      className={
        'relative flex min-h-[118px] flex-col rounded-[22px] border p-3.5 transition-[transform,background-color] duration-150 ease-[cubic-bezier(0.23,1,0.32,1)] ' +
        'has-[[data-card-open]:active]:scale-[.98] ' +
        CARD[line.tone] +
        (live ? '' : ' grayscale opacity-55')
      }
    >
      <button
        type="button"
        data-card-open
        aria-label={`打开${device.displayName}的详情`}
        className="absolute inset-0 rounded-[22px] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/60"
        onClick={onOpen}
      />
      <div className="pointer-events-none relative mb-3 flex items-start justify-between gap-2">
        <span className={`flex size-10 shrink-0 items-center justify-center rounded-[13px] ${TILE[line.tone]}`}>
          <SmartHomeIcon kind={device.icon} />
        </span>
        {usable ? (
          <button
            type="button"
            aria-label={`${device.displayName}：${usable.label}`}
            aria-busy={pending || undefined}
            disabled={pending}
            className={
              'pointer-events-auto min-h-11 min-w-14 rounded-full px-3.5 text-[13px] font-semibold shadow-2xs transition-transform duration-150 active:scale-[.96] ' +
              'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/60 disabled:opacity-60 ' +
              (line.tone === 'on'
                ? 'bg-surface/90 text-ink backdrop-blur-xs hover:bg-surface'
                : 'border border-border/75 bg-surface text-ink hover:bg-muted/60')
            }
            onClick={() => command.mutate({ deviceId: device.id, action: usable.action }, { onSuccess: confirmHaptic })}
          >
            {pending ? '…' : usable.label}
          </button>
        ) : null}
      </div>
      <p className="pointer-events-none relative truncate text-[14.5px] font-semibold tracking-[-0.01em]">{device.displayName}</p>
      <p className={`pointer-events-none relative mt-0.5 truncate text-[12.5px] ${STATUS[line.tone]}`}>
        {line.text}
        {device.primary?.assumed && device.primary.state !== 'unavailable' ? (
          <span data-smart-home-assumed title="红外遥控：按上次操作显示" className="ml-1 text-ink-soft">
            ≈
          </span>
        ) : null}
      </p>
      {percent !== null ? (
        <div aria-hidden="true" className="pointer-events-none relative mt-auto pt-2.5">
          <div className="h-[3.5px] overflow-hidden rounded-full bg-ink/[0.08]">
            <div
              className={`h-full rounded-full transition-[width] duration-200 ease-out ${line.tone === 'warn' ? 'bg-warm' : 'bg-accent'}`}
              style={{ width: `${Math.max(percent, 4)}%` }}
            />
          </div>
        </div>
      ) : null}
    </article>
  );
}

/** 场景一排里的一个：一键执行（场景、脚本）。断开或没权限时不能点。 */
export function SceneChip({ device, live }: { device: SmartHomeDeviceWithState; live: boolean }) {
  const command = useSmartHomeCommand();
  const usable = device.canControl && live;
  return (
    <button
      type="button"
      data-smart-home-device={device.primaryEntityId}
      aria-label={`${device.displayName}：执行`}
      aria-busy={command.isPending || undefined}
      disabled={!usable || command.isPending}
      className={
        'surface-card flex min-h-11 shrink-0 items-center gap-2 whitespace-nowrap rounded-full border border-border/55 bg-surface py-0 pl-3.5 pr-4 text-[13px] font-semibold ' +
        'transition-[background-color,border-color,transform] duration-150 hover:border-border hover:bg-muted/45 active:scale-[.97] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/60 ' +
        'disabled:opacity-50'
      }
      onClick={() => command.mutate({ deviceId: device.id, action: 'activate' }, { onSuccess: confirmHaptic })}
    >
      <span className="text-accent">
        <SmartHomeIcon kind="scene" size={18} />
      </span>
      {command.isPending ? '…' : device.displayName}
    </button>
  );
}
