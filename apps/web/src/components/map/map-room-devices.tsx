import { smartHomeActionsFor, type SmartHomeAction, type SmartHomeDeviceWithState } from '@family/contracts';
import { deviceStatusLine } from '@family/shared';
import type { MapRoomCleanTarget, RoomSmartHomeSummary } from '../../lib/map-smart-home';
import { useSmartHomeCommand } from '../../lib/queries';
import { primaryButton } from '../../lib/smart-home-copy';
import { pushToast } from '../../lib/toast';
import { RoomBatchOffButton } from '../smart-home-batch';
import { SmartHomeIcon } from '../smart-home-icon';

// 地图房间抽屉里的智能家居实况与快捷控制：温湿度、一键派扫地机清扫此房间、房间内设备的单键开关与打开详情面板。

const TILE = {
  on: 'bg-accent text-on-accent',
  off: 'bg-muted text-ink-soft',
  warn: 'bg-warm-soft text-warm',
  muted: 'bg-muted text-ink-soft',
} as const;

const STATUS = {
  on: 'text-accent',
  off: 'text-ink-soft',
  warn: 'text-warm',
  muted: 'text-ink-soft',
} as const;

function quickAction(device: SmartHomeDeviceWithState): { action: SmartHomeAction; label: string } | null {
  const primary = primaryButton(device.primaryDomain, device.primary);
  if (primary) return primary;
  const value = device.primary?.state;
  if (!value || value === 'unavailable' || value === 'unknown') return null;
  if (
    device.primaryDomain === 'light' ||
    device.primaryDomain === 'fan' ||
    device.primaryDomain === 'humidifier' ||
    device.primaryDomain === 'input_boolean'
  ) {
    return value === 'off' ? { action: 'turn_on', label: '打开' } : { action: 'turn_off', label: '关掉' };
  }
  return null;
}

function CleanRoomButton({ roomName, target }: { roomName: string; target: MapRoomCleanTarget }) {
  const command = useSmartHomeCommand();
  return (
    <button
      type="button"
      data-map-clean-room={target.areaId}
      aria-label={`让${target.deviceName}清扫${roomName}`}
      aria-busy={command.isPending || undefined}
      disabled={command.isPending}
      onClick={() =>
        command.mutate(
          { deviceId: target.deviceId, action: 'clean_area', value: [target.areaId] },
          {
            onSuccess: () => {
              navigator.vibrate?.(10);
              pushToast(`已让「${target.deviceName}」去清扫${roomName}`);
            },
          },
        )
      }
      className="flex min-h-11 w-full items-center justify-between gap-2 rounded-xl border border-accent/25 bg-accent-soft/60 px-3 text-left text-[13.5px] font-medium text-ink transition-colors duration-150 hover:bg-accent-soft disabled:opacity-60"
    >
      <span className="flex min-w-0 items-center gap-2">
        <span className="shrink-0 text-accent">
          <SmartHomeIcon kind="vacuum" size={18} />
        </span>
        <span className="truncate">让「{target.deviceName}」清扫{roomName}</span>
      </span>
      <span className="shrink-0 text-[12px] font-semibold text-accent">
        {command.isPending ? '发送中…' : target.cleaning ? '清扫中' : '去清扫'}
      </span>
    </button>
  );
}

function RoomDeviceRow({
  device,
  live,
  onOpen,
}: {
  device: SmartHomeDeviceWithState;
  live: boolean;
  onOpen: () => void;
}) {
  const command = useSmartHomeCommand();
  const line = deviceStatusLine(device);
  const candidate = device.canControl && live && device.online ? quickAction(device) : null;
  const usable = candidate && smartHomeActionsFor(device.primaryDomain).includes(candidate.action) ? candidate : null;
  return (
    <li
      data-map-room-device={device.primaryEntityId}
      data-tone={line.tone}
      className={
        'flex items-center gap-1.5 rounded-xl border border-border/60 bg-surface px-2 py-1 ' +
        (live ? (device.online ? '' : 'opacity-60') : 'opacity-55 grayscale')
      }
    >
      <button
        type="button"
        aria-label={`打开${device.displayName}的详情`}
        onClick={onOpen}
        className="flex min-h-11 min-w-0 flex-1 items-center gap-2.5 rounded-lg px-1 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/60"
      >
        <span className={`flex size-8 shrink-0 items-center justify-center rounded-[10px] ${TILE[line.tone]}`}>
          <SmartHomeIcon kind={device.icon} size={18} />
        </span>
        <span className="min-w-0 flex-1">
          <span className="block truncate text-[13.5px] font-medium text-ink">{device.displayName}</span>
          <span className={`block truncate text-[12px] ${STATUS[line.tone]}`}>
            {line.text}
            {device.primary?.assumed && device.primary.state !== 'unavailable' ? ' ≈' : ''}
          </span>
        </span>
      </button>
      {usable ? (
        <button
          type="button"
          data-map-device-action={usable.action}
          aria-label={`${device.displayName}：${usable.label}`}
          aria-busy={command.isPending || undefined}
          disabled={command.isPending}
          onClick={() =>
            command.mutate(
              { deviceId: device.id, action: usable.action },
              { onSuccess: () => navigator.vibrate?.(10) },
            )
          }
          className={
            'min-h-11 min-w-14 shrink-0 rounded-full px-3 text-[12.5px] font-semibold transition-transform duration-150 active:scale-[.96] disabled:opacity-60 ' +
            (line.tone === 'on'
              ? 'bg-accent text-on-accent hover:opacity-95'
              : 'border border-border/75 bg-muted/45 text-ink hover:bg-muted')
          }
        >
          {command.isPending ? '…' : usable.label}
        </button>
      ) : null}
    </li>
  );
}

export function MapRoomDevices({
  roomName,
  summary,
  onOpenDevice,
}: {
  roomName: string;
  summary: RoomSmartHomeSummary;
  onOpenDevice: (device: { id: string; name: string }) => void;
}) {
  return (
    <section data-map-room-devices className="flex flex-col gap-2">
      <div className="flex flex-wrap items-center justify-between gap-2 px-1">
        <h3 className="text-[12px] font-medium text-ink-soft">房间设备与环境</h3>
        <div className="flex items-center gap-2">
          {summary.temperature !== null || summary.humidity !== null ? (
            <div data-map-room-climate className="flex items-center gap-2 text-[12px] font-medium text-ink-soft">
              {summary.temperature !== null ? <span>🌡️ {Math.round(summary.temperature * 10) / 10}°C</span> : null}
              {summary.humidity !== null ? <span>💧 {Math.round(summary.humidity)}%</span> : null}
            </div>
          ) : null}
          {summary.live ? <RoomBatchOffButton roomName={roomName} devices={summary.devices} /> : null}
        </div>
      </div>
      {!summary.live ? (
        <p role="status" className="px-1 text-[12px] text-danger">
          连不上 Home Assistant，暂时按不了
        </p>
      ) : null}
      {summary.cleanTargets.map((target) => (
        <CleanRoomButton key={`${target.deviceId}:${target.areaId}`} roomName={roomName} target={target} />
      ))}
      {summary.devices.length ? (
        <ul className="flex flex-col gap-1.5">
          {summary.devices.map((device) => (
            <RoomDeviceRow
              key={device.id}
              device={device}
              live={summary.live}
              onOpen={() => onOpenDevice({ id: device.id, name: device.displayName })}
            />
          ))}
        </ul>
      ) : null}
    </section>
  );
}
