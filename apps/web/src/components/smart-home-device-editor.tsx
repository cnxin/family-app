import {
  SMART_HOME_FEATURED_LIMIT,
  SMART_HOME_ICONS,
  SMART_HOME_TODAY_LIMIT,
  type SmartHomeDevice,
  type SmartHomeIcon as IconKind,
} from '@family/contracts';
import { useSmartHomePanel } from '../lib/queries';
import { ToggleRow } from './media-settings-parts';
import { QueryFrame } from './query-state';
import { ListSkeleton } from './skeleton';
import { selectClass } from './ui';

const ICON_LABELS: Record<IconKind, string> = {
  vacuum: '扫地机',
  curtain: '窗帘',
  air_conditioner: '空调',
  washer: '洗衣机',
  dryer: '烘干机',
  water_purifier: '净水器',
  fridge: '冰箱',
  switch: '开关',
  light: '灯',
  fan: '风扇',
  sensor: '传感器',
  scene: '场景',
  other: '其他',
};

export interface DeviceDraft {
  name: string;
  area: string;
  controllable: boolean;
  minRole: 'admin' | 'member';
  icon: IconKind;
  primaryEntityId: string;
  featuredEntityIds: string[];
  hiddenEntityIds: string[];
  pinnedToToday: boolean;
}

export function draftOf(device: SmartHomeDevice): DeviceDraft {
  return {
    name: device.displayName,
    area: device.area ?? '',
    controllable: device.controllable,
    minRole: device.minRole === 'member' ? 'member' : 'admin',
    icon: device.icon,
    primaryEntityId: device.primaryEntityId,
    featuredEntityIds: device.featuredEntityIds,
    hiddenEntityIds: device.hiddenEntityIds,
    pinnedToToday: device.pinnedToToday,
  };
}

/** 展开区：主实体 / 主面板项 / 藏掉的子实体要读这台设备的子实体目录（详情面板接口给管理员的 catalog）。 */
export function DeviceEditor({
  device,
  draft,
  onChange,
  disabled,
  pinnedOthers,
}: {
  device: SmartHomeDevice;
  draft: DeviceDraft;
  onChange: (next: Partial<DeviceDraft>) => void;
  disabled: boolean;
  pinnedOthers: number;
}) {
  const panel = useSmartHomePanel(device.id);
  const catalog = panel.data?.catalog ?? [];
  const choices = catalog.filter((entity) => entity.entityId !== draft.primaryEntityId);
  const toggle = (list: string[], entityId: string) =>
    list.includes(entityId) ? list.filter((one) => one !== entityId) : [...list, entityId];

  return (
    <div data-smart-home-editor className="flex flex-col gap-3 rounded-xl bg-muted/60 p-3">
      <label className="flex flex-col gap-1 text-[13px]">
        <span className="text-ink-soft">图标</span>
        <select
          aria-label={`${device.displayName} 的图标`}
          className={`${selectClass} min-h-11`}
          disabled={disabled}
          value={draft.icon}
          onChange={(event) => onChange({ icon: event.target.value as IconKind })}
        >
          {SMART_HOME_ICONS.map((icon) => (
            <option key={icon} value={icon}>
              {ICON_LABELS[icon]}
            </option>
          ))}
        </select>
      </label>
      <QueryFrame query={panel} skeleton={<ListSkeleton rows={2} />}>
        {device.haDeviceId ? (
          <>
            <label className="flex flex-col gap-1 text-[13px]">
              <span className="text-ink-soft">主实体（卡片上的状态和主按钮看它）</span>
              <select
                aria-label={`${device.displayName} 的主实体`}
                className={`${selectClass} min-h-11`}
                disabled={disabled}
                value={draft.primaryEntityId}
                onChange={(event) =>
                  onChange({
                    primaryEntityId: event.target.value,
                    featuredEntityIds: draft.featuredEntityIds.filter((one) => one !== event.target.value),
                    hiddenEntityIds: draft.hiddenEntityIds.filter((one) => one !== event.target.value),
                  })
                }
              >
                {catalog.map((entity) => (
                  <option key={entity.entityId} value={entity.entityId}>
                    {entity.name}（{entity.entityId}）
                  </option>
                ))}
              </select>
            </label>
            <fieldset className="flex flex-col gap-1">
              <legend className="mb-1 text-[13px] text-ink-soft">
                主面板项 {draft.featuredEntityIds.length}/{SMART_HOME_FEATURED_LIMIT}（详情里提到最上面，按勾选顺序）
              </legend>
              {choices.map((entity) => {
                const checked = draft.featuredEntityIds.includes(entity.entityId);
                return (
                  <label key={entity.entityId} className="flex min-h-9 items-center gap-2 text-sm">
                    <input
                      type="checkbox"
                      aria-label={`${entity.name} 做主面板项`}
                      className="size-4 accent-[var(--color-accent)]"
                      disabled={disabled || (!checked && draft.featuredEntityIds.length >= SMART_HOME_FEATURED_LIMIT)}
                      checked={checked}
                      onChange={() => onChange({ featuredEntityIds: toggle(draft.featuredEntityIds, entity.entityId) })}
                    />
                    <span className="min-w-0 flex-1 truncate">
                      {entity.name}
                      {entity.category ? (
                        <span className="ml-1 text-[11px] text-ink-soft">{entity.category === 'config' ? '设置' : '诊断'}</span>
                      ) : null}
                    </span>
                  </label>
                );
              })}
            </fieldset>
            <fieldset className="flex flex-col gap-1">
              <legend className="mb-1 text-[13px] text-ink-soft">藏掉的子实体（详情里不出现，也按不了）</legend>
              {choices.map((entity) => (
                <label key={entity.entityId} className="flex min-h-9 items-center gap-2 text-sm">
                  <input
                    type="checkbox"
                    aria-label={`藏掉${entity.name}`}
                    className="size-4 accent-[var(--color-accent)]"
                    disabled={disabled}
                    checked={draft.hiddenEntityIds.includes(entity.entityId)}
                    onChange={() => onChange({ hiddenEntityIds: toggle(draft.hiddenEntityIds, entity.entityId) })}
                  />
                  <span className="min-w-0 flex-1 truncate">{entity.name}</span>
                </label>
              ))}
            </fieldset>
          </>
        ) : (
          <p className="text-[12px] text-ink-soft">场景、脚本这类单实体设备没有主面板项</p>
        )}
      </QueryFrame>
      <ToggleRow
        label={`在今天页显示${device.displayName}`}
        checked={draft.pinnedToToday}
        disabled={disabled}
        onChange={() => onChange({ pinnedToToday: !draft.pinnedToToday })}
      />
      {draft.pinnedToToday && pinnedOthers >= SMART_HOME_TODAY_LIMIT ? (
        <p role="status" className="text-[12px] text-warm">
          今天页已经有 {pinnedOthers} 台了，最多显示 {SMART_HOME_TODAY_LIMIT} 台，多的按排序往后放
        </p>
      ) : null}
    </div>
  );
}
