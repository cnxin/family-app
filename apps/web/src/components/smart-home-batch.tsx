import { useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { smartHomeActionsFor, type SmartHomeCommand, type SmartHomeDeviceWithState } from '@family/contracts';
import { api } from '../lib/api';
import { newId } from '../lib/ids';
import { smartHomeKeys } from '../lib/queries';
import { pushToast } from '../lib/toast';

function isLightDevice(device: SmartHomeDeviceWithState) {
  return device.primaryDomain === 'light' || device.icon === 'light';
}

export function powerOffTargets(devices: SmartHomeDeviceWithState[], onlyLights = false) {
  return devices.filter((device) => {
    if (!device.online || !device.canControl) return false;
    if (onlyLights && !isLightDevice(device)) return false;
    if (!smartHomeActionsFor(device.primaryDomain).includes('turn_off')) return false;
    const value = device.primary?.state;
    return Boolean(value && value !== 'off' && value !== 'unavailable' && value !== 'unknown');
  });
}

export function useBatchTurnOff() {
  const client = useQueryClient();
  const [busy, setBusy] = useState(false);

  const run = async (targets: SmartHomeDeviceWithState[], unitLabel: string) => {
    if (!targets.length || busy) return;
    setBusy(true);
    try {
      const results = await Promise.allSettled(
        targets.map((device) =>
          api<SmartHomeCommand>(`/smart-home/devices/${device.id}/command`, {
            method: 'POST',
            body: { action: 'turn_off', requestId: newId() },
          }),
        ),
      );
      void client.invalidateQueries({ queryKey: smartHomeKeys.states });
      void client.invalidateQueries({ queryKey: smartHomeKeys.commands });
      const ok = results.filter((one) => one.status === 'fulfilled').length;
      const failed = results.length - ok;
      navigator.vibrate?.(10);
      if (failed === 0) {
        pushToast(`已关闭 ${ok} ${unitLabel}`, undefined, 'success');
      } else if (ok > 0) {
        pushToast(`已关闭 ${ok} ${unitLabel}，${failed} 台未响应`, undefined, 'info');
      } else {
        pushToast('批量关闭未成功，请稍后再试', undefined, 'error');
      }
    } finally {
      setBusy(false);
    }
  };

  return { busy, run };
}

/** 智能家居页全屋快捷群控：有灯亮着时出「全屋关灯」，还有其他运行中电器时再出「全屋全关」。 */
export function WholeHomeBatchBar({ devices }: { devices: SmartHomeDeviceWithState[] }) {
  const { busy, run } = useBatchTurnOff();
  const lights = powerOffTargets(devices, true);
  const all = powerOffTargets(devices, false);
  const showAll = all.length >= 2 && all.length > lights.length;
  if (!lights.length && !showAll) return null;

  return (
    <div role="group" aria-label="快捷群控" className="flex flex-wrap items-center gap-2">
      {lights.length ? (
        <button
          type="button"
          data-smart-home-batch="all-lights-off"
          aria-busy={busy || undefined}
          disabled={busy}
          onClick={() => void run(lights, '盏灯')}
          className="min-h-8 rounded-full border border-border bg-surface px-3 text-[12.5px] font-medium tabular-nums text-ink transition-colors duration-150 hover:bg-muted/60 active:scale-[.97] disabled:opacity-50"
        >
          {busy ? '关闭中…' : `全屋关灯 ${lights.length}`}
        </button>
      ) : null}
      {showAll ? (
        <button
          type="button"
          data-smart-home-batch="all-off"
          aria-busy={busy || undefined}
          disabled={busy}
          onClick={() => void run(all, '台设备')}
          className="min-h-8 rounded-full border border-border bg-surface px-3 text-[12.5px] font-medium tabular-nums text-ink transition-colors duration-150 hover:bg-muted/60 active:scale-[.97] disabled:opacity-50"
        >
          {busy ? '关闭中…' : `全屋全关 ${all.length}`}
        </button>
      ) : null}
    </div>
  );
}

/** 房间标题栏或地图房间抽屉的一键全关按钮（房间内有 2 台以上可关运行设备时出现）。 */
export function RoomBatchOffButton({
  roomName,
  devices,
}: {
  roomName: string;
  devices: SmartHomeDeviceWithState[];
}) {
  const { busy, run } = useBatchTurnOff();
  const targets = powerOffTargets(devices, false);
  if (targets.length < 2) return null;
  const allLights = targets.every(isLightDevice);
  const label = allLights ? `关灯 ${targets.length}` : `全关 ${targets.length}`;
  return (
    <button
      type="button"
      data-room-batch-off={roomName}
      aria-label={`${roomName}一键${allLights ? '关灯' : '全关'}`}
      aria-busy={busy || undefined}
      disabled={busy}
      onClick={() => void run(targets, allLights ? '盏灯' : '台设备')}
      className="ml-auto min-h-7 rounded-full border border-border bg-surface px-2.5 text-[11.5px] font-medium tabular-nums text-ink-soft transition-colors duration-150 hover:bg-muted hover:text-ink active:scale-[.97] disabled:opacity-50"
    >
      {busy ? '关闭中…' : label}
    </button>
  );
}
