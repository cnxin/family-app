import { useEffect, useMemo, useRef, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import {
  SMART_HOME_TODAY_LIMIT,
  smartHomeActionsFor,
  type SmartHomeDevice,
  type UpdateSmartHomeDeviceBody,
} from '@family/contracts';
import {
  useLocations,
  useRemoveSmartHomeDevice,
  useSmartHomeDevices,
  useSmartHomeMergeReport,
  useUpdateSmartHomeDevice,
} from '../lib/queries';
import { pushToast } from '../lib/toast';
import { ToggleRow } from './media-settings-parts';
import { QueryFrame } from './query-state';
import { ListSkeleton } from './skeleton';
import { DeviceEditor, draftOf, type DeviceDraft } from './smart-home-device-editor';
import { SmartHomeIcon } from './smart-home-icon';
import { SoftLink } from './soft-link';
import { Button, EmptyState, Input, Panel, buttonClass, selectClass } from './ui';

// 设置页的白名单（smart-home-redesign §2.6）：一台设备一行。名字、房间、允许控制、谁能控、排序常显；
// 「展开」里改图标、主实体、主面板项（至多 6 个）、藏掉的子实体、在今天页显示。

const sameList = (a: string[], b: string[]) => a.length === b.length && a.every((one, index) => one === b[index]);

export function filterSmartHomeWhitelist(
  devices: readonly SmartHomeDevice[],
  query: string,
  areaFilter: string,
  focusedId?: string | null,
): SmartHomeDevice[] {
  const q = query.trim().toLowerCase();
  if (!q && areaFilter === '全部') return [...devices];
  return devices.filter((device) => {
    if (focusedId && device.id === focusedId) return true;
    const area = device.area?.trim() || '未分房间';
    if (areaFilter !== '全部' && area !== areaFilter) return false;
    if (q) {
      const hay = `${device.displayName} ${device.area ?? ''} ${device.primaryEntityId}`.toLowerCase();
      if (!hay.includes(q)) return false;
    }
    return true;
  });
}

function WhitelistRow({
  device,
  focused,
  pinnedOthers,
  canMoveUp,
  canMoveDown,
  reordering,
  onMove,
}: {
  device: SmartHomeDevice;
  focused: boolean;
  pinnedOthers: number;
  canMoveUp: boolean;
  canMoveDown: boolean;
  reordering: boolean;
  onMove: (offset: -1 | 1) => void;
}) {
  const update = useUpdateSmartHomeDevice();
  const remove = useRemoveSmartHomeDevice();
  const [draft, setDraft] = useState<DeviceDraft>(() => draftOf(device));
  const [open, setOpen] = useState(focused);
  const row = useRef<HTMLLIElement>(null);
  const initial = draftOf(device);
  const patch = (next: Partial<DeviceDraft>) => setDraft((current) => ({ ...current, ...next }));
  const actionable = smartHomeActionsFor(device.primaryDomain).length > 0 || Boolean(device.haDeviceId);
  const body: UpdateSmartHomeDeviceBody = {
    ...(draft.name.trim() !== initial.name ? { displayName: draft.name.trim() } : {}),
    ...(draft.area.trim() !== initial.area ? { area: draft.area.trim() || null } : {}),
    ...(draft.controllable !== initial.controllable ? { controllable: draft.controllable } : {}),
    ...(draft.minRole !== initial.minRole ? { minRole: draft.minRole } : {}),
    ...(draft.icon !== initial.icon ? { icon: draft.icon } : {}),
    ...(draft.primaryEntityId !== initial.primaryEntityId ? { primaryEntityId: draft.primaryEntityId } : {}),
    ...(!sameList(draft.featuredEntityIds, initial.featuredEntityIds) ? { featuredEntityIds: draft.featuredEntityIds } : {}),
    ...(!sameList(draft.hiddenEntityIds, initial.hiddenEntityIds) ? { hiddenEntityIds: draft.hiddenEntityIds } : {}),
    ...(draft.pinnedToToday !== initial.pinnedToToday ? { pinnedToToday: draft.pinnedToToday } : {}),
  };
  const dirty = Object.keys(body).length > 0;
  const busy = update.isPending || remove.isPending || reordering;

  useEffect(() => {
    if (focused) row.current?.scrollIntoView({ block: 'center', behavior: 'smooth' });
  }, [focused]);

  return (
    <li
      ref={row}
      data-smart-home-whitelisted={device.primaryEntityId}
      className={`flex flex-col gap-2 border-b border-border px-3.5 py-3 last:border-b-0 ${focused ? 'bg-accent-soft/40' : ''}`}
    >
      <div className="flex items-center gap-2">
        <span className="text-ink-soft">
          <SmartHomeIcon kind={device.icon} size={18} />
        </span>
        <p className="min-w-0 flex-1 truncate text-[12px] text-ink-soft">
          {device.primaryEntityId}
          {device.featuredEntityIds.length ? ` · 主面板项 ${device.featuredEntityIds.length} 个` : ''}
          {device.pinnedToToday ? ' · 今天页' : ''}
          {device.legacy ? ' · 等连上 Home Assistant 后按设备整理' : ''}
        </p>
        {canMoveUp || canMoveDown ? (
          <div className="flex shrink-0 items-center gap-1">
            <button
              type="button"
              aria-label={`把${device.displayName}上移`}
              disabled={!canMoveUp || busy}
              onClick={() => onMove(-1)}
              className="grid size-8 place-items-center rounded-lg border border-border bg-surface text-xs text-ink-soft transition-colors duration-150 hover:bg-muted hover:text-ink disabled:opacity-40"
            >
              ↑
            </button>
            <button
              type="button"
              aria-label={`把${device.displayName}下移`}
              disabled={!canMoveDown || busy}
              onClick={() => onMove(1)}
              className="grid size-8 place-items-center rounded-lg border border-border bg-surface text-xs text-ink-soft transition-colors duration-150 hover:bg-muted hover:text-ink disabled:opacity-40"
            >
              ↓
            </button>
          </div>
        ) : null}
      </div>
      <div className="flex flex-wrap gap-2">
        <Input
          aria-label={`${device.displayName} 的中文名`}
          className="min-w-0 flex-[2]"
          maxLength={40}
          disabled={busy}
          value={draft.name}
          onChange={(event) => patch({ name: event.target.value })}
        />
        <Input
          aria-label={`${device.displayName} 的分组`}
          list="smart-home-room-suggestions"
          className="min-w-0 flex-1"
          placeholder="房间，比如客厅"
          maxLength={20}
          disabled={busy}
          value={draft.area}
          onChange={(event) => patch({ area: event.target.value })}
        />
      </div>
      {actionable ? (
        <div className="flex flex-wrap items-center gap-2">
          <div className="min-w-0 flex-[2]">
            <ToggleRow
              label={`允许在小管家里控制${device.displayName}`}
              checked={draft.controllable}
              disabled={busy}
              onChange={() => patch({ controllable: !draft.controllable })}
            />
          </div>
          <select
            aria-label={`${device.displayName} 谁能控`}
            className={`${selectClass} min-h-11 min-w-0 flex-1`}
            disabled={busy || !draft.controllable}
            value={draft.minRole}
            onChange={(event) => patch({ minRole: event.target.value === 'member' ? 'member' : 'admin' })}
          >
            <option value="admin">只有管理员</option>
            <option value="member">全家都能控</option>
          </select>
        </div>
      ) : null}
      {open ? <DeviceEditor device={device} draft={draft} onChange={patch} disabled={busy} pinnedOthers={pinnedOthers} /> : null}
      <div className="flex flex-wrap items-center gap-2">
        {dirty ? (
          <Button
            className="min-h-11"
            disabled={busy || !draft.name.trim()}
            onClick={() => update.mutate({ id: device.id, body }, { onSuccess: () => pushToast(`已保存「${draft.name.trim()}」`, undefined, 'success') })}
          >
            保存
          </Button>
        ) : null}
        <Button variant="outline" className="min-h-11" aria-expanded={open} onClick={() => setOpen((value) => !value)}>
          {open ? '收起' : '主实体、主面板项…'}
        </Button>
        <SoftLink
          to={`/house/smart-home?device=${device.id}`}
          data-smart-home-open-panel={device.id}
          aria-label={`打开${device.displayName}面板预览`}
          className={buttonClass('ghost', 'min-h-11')}
        >
          打开面板
        </SoftLink>
        <Button
          variant="ghost"
          className="min-h-11"
          aria-label={`把${device.displayName}移出智能家居`}
          disabled={busy}
          onClick={() => remove.mutate(device.id, { onSuccess: () => pushToast(`「${device.displayName}」已移出`, undefined, 'success') })}
        >
          移出
        </Button>
      </div>
    </li>
  );
}

function MergeNotice() {
  const report = useSmartHomeMergeReport(true);
  const flagged = report.data?.devices.filter((device) => device.sensorPrimaryWithControllable) ?? [];
  if (!flagged.length) return null;
  return (
    <div data-smart-home-merge-notice role="status" className="mx-3.5 mt-3 rounded-xl bg-warm-soft px-3 py-2.5 text-[13px] text-warm">
      按设备整理时，这几台的主实体是传感器，但设备有能控的实体，要不要换主实体你来定：
      <ul className="mt-1 list-disc pl-5">
        {flagged.map((device) => (
          <li key={device.primaryEntityId}>
            {device.displayName}：可控的有 {device.controllableEntityIds.join('、')}
          </li>
        ))}
      </ul>
    </div>
  );
}

export function SmartHomeWhitelistPanel() {
  const devices = useSmartHomeDevices();
  const locations = useLocations();
  const reorderUpdate = useUpdateSmartHomeDevice();
  const [reordering, setReordering] = useState(false);
  const [query, setQuery] = useState('');
  const [areaFilter, setAreaFilter] = useState('全部');
  const [params] = useSearchParams();
  const focusedId = params.get('device');
  const list = useMemo(() => devices.data ?? [], [devices.data]);
  const pinned = list.filter((device) => device.pinnedToToday);

  const distinctAreas = useMemo(() => {
    const seen = new Set<string>();
    for (const device of list) {
      seen.add(device.area?.trim() || '未分房间');
    }
    return [...seen];
  }, [list]);

  const effectiveArea = areaFilter === '全部' || distinctAreas.includes(areaFilter) ? areaFilter : '全部';
  const isFiltered = Boolean(query.trim()) || effectiveArea !== '全部';
  const visibleList = useMemo(
    () => filterSmartHomeWhitelist(list, query, effectiveArea, focusedId),
    [list, query, effectiveArea, focusedId],
  );

  const roomSuggestions = useMemo(() => {
    const names = new Set<string>();
    for (const loc of locations.data ?? []) {
      if (!loc.archivedAt && loc.systemKey === null && (loc.kind === 'room' || loc.parentId === null)) {
        const trimmed = loc.name.trim();
        if (trimmed) names.add(trimmed);
      }
    }
    for (const device of list) {
      const trimmed = device.area?.trim();
      if (trimmed) names.add(trimmed);
    }
    return [...names].sort((a, b) => a.localeCompare(b, 'zh-CN'));
  }, [list, locations.data]);

  const move = async (index: number, offset: -1 | 1) => {
    const rows = devices.data;
    if (!rows || reordering || isFiltered) return;
    const target = index + offset;
    if (target < 0 || target >= rows.length) return;
    const next = [...rows];
    [next[index], next[target]] = [next[target], next[index]];
    setReordering(true);
    try {
      await Promise.all(
        next.map((item, order) =>
          item.sortOrder === order
            ? Promise.resolve()
            : reorderUpdate.mutateAsync({ id: item.id, body: { sortOrder: order } }),
        ),
      );
    } finally {
      setReordering(false);
    }
  };

  return (
    <Panel
      title={
        isFiltered
          ? `家里人能看到的设备 ${visibleList.length} / ${list.length}`
          : `家里人能看到的设备${devices.data ? ` ${list.length}` : ''}`
      }
      grow={false}
    >
      <datalist id="smart-home-room-suggestions">
        {roomSuggestions.map((room) => (
          <option key={room} value={room} />
        ))}
      </datalist>
      <MergeNotice />
      {pinned.length > SMART_HOME_TODAY_LIMIT ? (
        <p role="status" className="mx-3.5 mt-3 rounded-xl bg-warm-soft px-3 py-2 text-[13px] text-warm">
          勾了「在今天页显示」的有 {pinned.length} 台，今天页只放前 {SMART_HOME_TODAY_LIMIT} 台，按上下顺序取前 {SMART_HOME_TODAY_LIMIT} 台
        </p>
      ) : null}
      {list.length >= 2 ? (
        <div className="flex flex-col gap-2 border-b border-border/70 px-3.5 py-3">
          <div className="flex items-center gap-1.5">
            <Input
              data-smart-home-whitelist-search
              aria-label="搜索已添加设备"
              placeholder="搜设备名、房间或实体 ID"
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              className="h-9 text-[13px]"
            />
            {query ? (
              <Button
                variant="ghost"
                className="h-9 shrink-0 rounded-full px-2.5 text-[13px]"
                onClick={() => setQuery('')}
              >
                清除
              </Button>
            ) : null}
          </div>
          {distinctAreas.length >= 2 ? (
            <div className="flex flex-wrap gap-1.5" role="group" aria-label="按房间筛选白名单">
              {(['全部', ...distinctAreas] as const).map((area) => (
                <button
                  key={area}
                  type="button"
                  data-smart-home-whitelist-area={area}
                  aria-pressed={effectiveArea === area}
                  onClick={() => setAreaFilter(area)}
                  className={
                    'rounded-full border px-2.5 py-1 text-[12px] transition-colors duration-150 ' +
                    (effectiveArea === area
                      ? 'border-accent bg-accent-soft font-medium text-accent'
                      : 'border-border bg-surface text-ink-soft hover:bg-muted')
                  }
                >
                  {area}
                </button>
              ))}
            </div>
          ) : null}
        </div>
      ) : null}
      <QueryFrame query={devices} skeleton={<div className="p-3"><ListSkeleton rows={2} /></div>}>
        {list.length ? (
          visibleList.length ? (
            <ul>
              {visibleList.map((device, index) => (
                <WhitelistRow
                  key={`${device.id}:${device.updatedAt}`}
                  device={device}
                  focused={device.id === focusedId}
                  pinnedOthers={pinned.filter((one) => one.id !== device.id).length}
                  canMoveUp={!isFiltered && index > 0}
                  canMoveDown={!isFiltered && index < list.length - 1}
                  reordering={reordering}
                  onMove={(offset) => void move(index, offset)}
                />
              ))}
            </ul>
          ) : (
            <div className="flex flex-col items-center pb-4">
              <EmptyState emoji="🔍" title="没有匹配的已添加设备" hint="换个关键词，或者切回全部房间" />
              <Button
                variant="outline"
                className="h-9 rounded-full px-3.5 text-[13px]"
                onClick={() => {
                  setQuery('');
                  setAreaFilter('全部');
                }}
              >
                清空筛选
              </Button>
            </div>
          )
        ) : (
          <EmptyState emoji="🧺" title="还没挑设备" hint="从右边 Home Assistant 的设备里挑几台常用的" />
        )}
      </QueryFrame>
    </Panel>
  );
}
