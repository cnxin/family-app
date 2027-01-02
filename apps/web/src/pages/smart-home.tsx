import { useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import type { SmartHomeDeviceWithState } from '@family/contracts';
import { useAuth } from '../lib/auth';
import { useSmartHomeStates } from '../lib/queries';
import { deviceStatusLine } from '@family/shared';
import { groupByArea } from '../lib/smart-home-copy';
import { LOGIN_SCENE_URL } from '../lib/visuals';
import { QueryFrame } from '../components/query-state';
import { ListSkeleton } from '../components/skeleton';
import { DeviceCard, SceneChip } from '../components/smart-home-card';
import { RoomBatchOffButton, WholeHomeBatchBar } from '../components/smart-home-batch';
import { DeviceDetail } from '../components/smart-home-panel';
import { NavIcon } from '../components/nav-icon';
import { SoftLink } from '../components/soft-link';
import { Button, EmptyState, Page, Panel } from '../components/ui';

// 智能家居页（smart-home-redesign §2）：三层——场景一排（一键执行，没有就不出现）→ 房间分段 → 设备卡网格
// （手机两列、桌面四列）；点卡片打开这台设备的完整控制面板（§9）。状态经 /events 推送，页面不需要刷新按钮；
// HA 断开时顶上一条横幅（带「重试」），卡片保留上次状态去色、收起主按钮。

type StatusFilter = 'all' | 'running' | 'attention';

const isScene = (device: SmartHomeDeviceWithState) => device.primaryDomain === 'scene' || device.primaryDomain === 'script';
const isRunningDevice = (device: SmartHomeDeviceWithState) => device.online && deviceStatusLine(device).tone === 'on';
const isAttentionDevice = (device: SmartHomeDeviceWithState) => !device.online || deviceStatusLine(device).tone === 'warn';

/** 房间按分组名排，没分组的归「其他」放最后；房间里离线的排到末尾（其余保持服务端的排序）。 */
function rooms(devices: SmartHomeDeviceWithState[]) {
  return groupByArea(devices).map((group) => ({
    ...group,
    items: [...group.items.filter((device) => device.online), ...group.items.filter((device) => !device.online)],
  }));
}

export function SmartHomePage() {
  const { session } = useAuth();
  const [picked, setOpened] = useState<{ id: string; name: string } | null>(null);
  const [room, setRoom] = useState<string>('全部');
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('all');
  // ?device=<id>：今天页「滤芯快用完了」这类留意卡直接打开那台的详情
  const [params, setParams] = useSearchParams();
  const linked = params.get('device');
  const manager = session?.member.role !== 'member';
  const timeZone = session?.householdTimezone ?? 'Asia/Shanghai';
  const states = useSmartHomeStates();
  const data = states.data;
  const live = Boolean(data?.connection.available);
  const clock = new Intl.DateTimeFormat('zh-CN', { hour: '2-digit', minute: '2-digit', hour12: false, timeZone });
  const asOf = data?.asOf ? clock.format(new Date(data.asOf)) : null;
  const scenes = data?.devices.filter(isScene) ?? [];
  const nonScenes = data?.devices.filter((device) => !isScene(device)) ?? [];
  const count = nonScenes.length;
  const onCount = live ? nonScenes.filter(isRunningDevice).length : 0;
  const attentionCount = live ? nonScenes.filter(isAttentionDevice).length : 0;
  const effectiveStatus: StatusFilter =
    !live
      ? 'all'
      : statusFilter === 'running' && onCount === 0
        ? 'all'
        : statusFilter === 'attention' && attentionCount === 0
          ? 'all'
          : statusFilter;
  const statusFiltered =
    effectiveStatus === 'running'
      ? nonScenes.filter(isRunningDevice)
      : effectiveStatus === 'attention'
        ? nonScenes.filter(isAttentionDevice)
        : nonScenes;
  const allGroups = data ? rooms(nonScenes) : [];
  const filteredGroups = data ? rooms(statusFiltered) : [];
  const activeRoom = room === '全部' || filteredGroups.some((group) => group.area === room) ? room : '全部';
  const visibleGroups = activeRoom === '全部' ? filteredGroups : filteredGroups.filter((group) => group.area === activeRoom);
  const linkedDevice = linked ? data?.devices.find((device) => device.id === linked) : undefined;
  const opened = picked ?? (linkedDevice ? { id: linkedDevice.id, name: linkedDevice.displayName } : null);
  const close = () => {
    setOpened(null);
    if (linked) setParams({}, { replace: true });
  };

  return (
    <Page
      title="智能家居"
      subtitle={
        data ? (
          <span data-smart-home-connection={live ? 'ok' : 'down'} className="inline-flex items-center gap-1.5">
            <span
              aria-hidden="true"
              className={`size-[7px] rounded-full ${live ? 'bg-accent ring-2 ring-accent/25' : data.connection.configured ? 'bg-danger' : 'bg-ink-soft'}`}
            />
            {count} 台设备 · {live ? `${asOf ?? ''} 同步` : data.connection.configured ? '连不上 Home Assistant' : '还没连上'}
          </span>
        ) : (
          '家里常用的几样设备：看一眼，按一下'
        )
      }
      actions={
        manager ? (
          <SoftLink
            to="/house/smart-home/settings"
            className="inline-flex min-h-10 items-center gap-1.5 rounded-full border border-border bg-surface px-3.5 text-[13px] font-medium transition-colors duration-150 hover:bg-muted"
          >
            <NavIcon name="settings" size={15} />
            设置
          </SoftLink>
        ) : null
      }
    >
      <div className="flex min-w-0 flex-1 flex-col gap-5">
        <QueryFrame query={states} skeleton={<Panel className="p-3"><ListSkeleton rows={4} /></Panel>}>
          {data && data.connection.configured && !live ? (
            <div role="status" className="flex items-start gap-3 rounded-card border border-danger/20 bg-danger/10 px-4 py-3 text-sm text-danger">
              <span className="min-w-0 flex-1">
                连不上 Home Assistant{data.connection.message ? `（${data.connection.message}）` : ''}。
                {data.stale && asOf ? `下面是 ${asOf} 的状态，暂时按不了。` : ''}家里其他功能不受影响。
              </span>
              <Button
                variant="outline"
                className="min-h-9 shrink-0 rounded-full px-3.5"
                disabled={states.isFetching}
                onClick={() => void states.refetch()}
              >
                {states.isFetching ? '正在连…' : '重试'}
              </Button>
            </div>
          ) : null}
          {data && !data.devices.length ? (
            <Panel className="p-3">
              <EmptyState
                emoji="🏠"
                title={data.connection.configured ? '还没挑设备' : '还没连上 Home Assistant'}
                hint={
                  manager ? (
                    <SoftLink to="/house/smart-home/settings" className="text-accent">
                      {data.connection.configured ? '去挑几台常用的设备' : '去填地址和令牌'}
                    </SoftLink>
                  ) : (
                    '等管理员连好之后，这里会列出家里常用的设备'
                  )
                }
              />
            </Panel>
          ) : (
            <>
              <div className="surface-card relative h-[126px] overflow-hidden rounded-card border border-border/55 sm:h-[146px]">
                <img src={LOGIN_SCENE_URL} alt="" className="visual-art size-full object-cover" />
                <div className="absolute inset-0 flex flex-col justify-end bg-gradient-to-t from-black/70 via-black/22 to-transparent p-4 sm:p-5">
                  <p className="on-scrim-soft text-[11.5px] font-medium">Home Assistant · 共 {count} 台设备</p>
                  <p className="on-scrim mt-0.5 text-[18px] font-bold tracking-[-0.02em] sm:text-[20px]">
                    {live ? `一切正常 · ${onCount} 台设备运行中` : '暂时连不上 Home Assistant'}
                  </p>
                </div>
              </div>
              {scenes.length && live ? (
                <div aria-label="场景" role="group" className="no-scrollbar -mx-4 flex gap-2 overflow-x-auto px-4 pb-1 lg:mx-0 lg:px-0">
                  {scenes.map((scene) => (
                    <SceneChip key={scene.id} device={scene} live={live} />
                  ))}
                </div>
              ) : null}
              {live && count > 1 && (onCount > 0 || attentionCount > 0) ? (
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div aria-label="状态筛选" role="group" className="flex flex-wrap items-center gap-2">
                    {(
                      [
                        { value: 'all' as const, label: `全部 ${count}`, show: true, warn: false },
                        { value: 'running' as const, label: `运行中 ${onCount}`, show: onCount > 0, warn: false },
                        { value: 'attention' as const, label: `需留意 ${attentionCount}`, show: attentionCount > 0, warn: true },
                      ] as const
                    )
                      .filter((item) => item.show)
                      .map((item) => {
                        const active = effectiveStatus === item.value;
                        return (
                          <button
                            key={item.value}
                            type="button"
                            aria-pressed={active}
                            onClick={() => setStatusFilter(item.value)}
                            className={
                              'min-h-8 rounded-full border px-3 text-[12.5px] font-medium tabular-nums transition-colors duration-150 ' +
                              (active
                                ? item.warn
                                  ? 'border-warm/40 bg-warm-soft text-warm'
                                  : 'border-accent bg-accent-soft text-accent'
                                : 'border-border bg-surface text-ink-soft hover:bg-muted/60 hover:text-ink')
                            }
                          >
                            {item.label}
                          </button>
                        );
                      })}
                  </div>
                  <WholeHomeBatchBar devices={nonScenes} />
                </div>
              ) : live ? (
                <WholeHomeBatchBar devices={nonScenes} />
              ) : null}
              {allGroups.length > 1 && filteredGroups.length > 1 ? (
                <nav aria-label="房间筛选" className="no-scrollbar -mx-1 flex items-center gap-5 overflow-x-auto px-1">
                  {['全部', ...filteredGroups.map((group) => group.area)].map((area) => {
                    const selected = activeRoom === area;
                    return (
                      <button
                        key={area}
                        type="button"
                        aria-pressed={selected}
                        onClick={() => setRoom(area)}
                        className={
                          'relative shrink-0 whitespace-nowrap pb-2 text-[14px] transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/50 ' +
                          (selected ? 'font-bold text-ink' : 'font-medium text-ink-soft hover:text-ink')
                        }
                      >
                        {area}
                        {selected ? (
                          <span aria-hidden="true" className="absolute bottom-0 left-1/2 h-[2.5px] w-4 -translate-x-1/2 rounded-full bg-ink" />
                        ) : null}
                      </button>
                    );
                  })}
                </nav>
              ) : null}
              {visibleGroups.map((group) => (
                <section key={group.area} aria-labelledby={`room-${group.area}`}>
                  <div className="mb-2.5 flex items-center gap-2 px-1">
                    <h2 id={`room-${group.area}`} className="text-[13px] font-semibold tracking-wide text-ink-soft">
                      {group.area}
                    </h2>
                    <span className="rounded-full bg-muted px-2 py-0.5 text-[11px] font-medium tabular-nums text-ink-soft">
                      {group.items.length}
                    </span>
                    {live ? <RoomBatchOffButton roomName={group.area} devices={group.items} /> : null}
                  </div>
                  <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
                    {group.items.map((device) => (
                      <DeviceCard
                        key={device.id}
                        device={device}
                        live={live}
                        onOpen={() => setOpened({ id: device.id, name: device.displayName })}
                      />
                    ))}
                  </div>
                </section>
              ))}
            </>
          )}
        </QueryFrame>
      </div>
      {opened ? <DeviceDetail deviceId={opened.id} name={opened.name} onClose={close} /> : null}
    </Page>
  );
}
