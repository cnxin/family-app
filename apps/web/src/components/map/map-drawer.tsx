import { useState } from 'react';
import type { StorageLocation, StorageLocationContents } from '@family/contracts';
import { useLocationContents, useSetLocation } from '../../lib/queries';
import { pushToast } from '../../lib/toast';
import { LocationPicker } from '../location-picker';
import { QueryFrame } from '../query-state';
import { ListSkeleton } from '../skeleton';
import { SoftLink } from '../soft-link';
import { ASSET_EMOJI } from '../location-contents';
import { LocationPhotoCard } from '../location-photo';
import type { RoomSmartHomeSummary } from '../../lib/map-smart-home';
import { MapRoomDevices } from './map-room-devices';

// 看模式点了房间 / 柜子之后的内容（手机在底部抽屉里，桌面在地图右侧）：
// 房间列它的柜子 / 区域和直接放在房间里的东西；柜子列层格和里面的东西。口径都是「上次放在」。
// 支持行内「换位置」一跳挪柜子，桌面端也可直接把物品行拖到画布上的任意柜子或房间。

export const MAP_ITEM_DRAG_MIME = 'application/x-family-map-item';

export interface DraggableMapItem {
  key: string;
  target: 'item' | 'batch' | 'asset';
  targetId: string;
  name: string;
  fromLocationId: string;
}

type Row = DraggableMapItem & {
  detail: string | null;
  to: string | null;
  emoji?: string;
};

function rowsAt(data: StorageLocationContents, locationId: string): Row[] {
  return [
    ...data.batches
      .filter((one) => one.locationId === locationId)
      .map((one) => ({
        key: `b${one.id}`,
        target: 'batch' as const,
        targetId: one.id,
        name: one.itemName,
        fromLocationId: one.locationId,
        detail: `${Number(one.quantity)} ${one.unit}${one.expiresOn ? ` · 到期 ${one.expiresOn}` : ''}`,
        to: `/house/inventory`,
      })),
    ...data.items
      .filter(
        (one) =>
          one.locationId === locationId &&
          !data.batches.some((b) => b.inventoryItemId === one.id && b.locationId === locationId),
      )
      .map((one) => ({
        key: `i${one.id}`,
        target: 'item' as const,
        targetId: one.id,
        name: one.name,
        fromLocationId: one.locationId,
        detail: `${Number(one.quantity)} ${one.unit}`,
        to: '/house/inventory',
      })),
    ...data.assets
      .filter((one) => one.locationId === locationId)
      .map((one) => ({
        key: `a${one.id}`,
        target: 'asset' as const,
        targetId: one.id,
        name: one.name,
        fromLocationId: one.locationId,
        detail: null,
        to: `/house/assets/${one.id}`,
        emoji: ASSET_EMOJI[one.category] ?? '📦',
      })),
  ];
}

function Rows({
  rows,
  hitNames,
  movingDisabled,
  onMoveRequest,
  onDragItem,
}: {
  rows: Row[];
  hitNames?: Set<string>;
  movingDisabled?: boolean;
  onMoveRequest: (row: DraggableMapItem) => void;
  onDragItem?: (item: DraggableMapItem | null) => void;
}) {
  return (
    <ul className="flex flex-col gap-0.5">
      {rows.map((row) => {
        const payload: DraggableMapItem = {
          key: row.key,
          target: row.target,
          targetId: row.targetId,
          name: row.name,
          fromLocationId: row.fromLocationId,
        };
        return (
          <li
            key={row.key}
            data-map-drawer-item={row.key}
            draggable={Boolean(onDragItem)}
            onDragStart={(event) => {
              if (!onDragItem) return;
              event.dataTransfer.effectAllowed = 'move';
              event.dataTransfer.setData(MAP_ITEM_DRAG_MIME, JSON.stringify(payload));
              event.dataTransfer.setData('text/plain', row.name);
              onDragItem(payload);
            }}
            onDragEnd={() => onDragItem?.(null)}
            className={
              'flex items-center gap-1 rounded-lg pr-1 ' +
              (onDragItem ? 'cursor-grab active:cursor-grabbing ' : '') +
              (hitNames?.has(row.name) ? 'bg-warm-soft' : '')
            }
          >
            <SoftLink
              to={row.to ?? '#'}
              draggable={false}
              className="flex min-h-11 min-w-0 flex-1 items-center gap-2 rounded-lg px-2 text-[14.5px] transition-colors duration-150 hover:bg-muted"
            >
              {row.emoji ? <span aria-hidden="true">{row.emoji}</span> : null}
              <span className="min-w-0 flex-1 truncate">{row.name}</span>
              {row.detail ? <span className="shrink-0 text-[12px] text-ink-soft">{row.detail}</span> : null}
            </SoftLink>
            <button
              type="button"
              data-map-move-item={row.key}
              aria-label={`把${row.name}换个位置`}
              disabled={movingDisabled}
              onClick={() => onMoveRequest(payload)}
              className="shrink-0 rounded-full border border-border bg-surface px-2.5 py-1 text-[11.5px] font-medium text-ink-soft transition-colors duration-150 hover:bg-muted hover:text-ink disabled:opacity-50"
            >
              换位置
            </button>
          </li>
        );
      })}
    </ul>
  );
}

export function MapDrawer({
  location,
  locations,
  hitIds,
  hitNames,
  roomSmartHome,
  onOpenDevice,
  onDragItem,
  onPick,
}: {
  location: StorageLocation;
  locations: StorageLocation[];
  /** 搜索命中的位置：子位置列表里标出来 */
  hitIds?: Set<string>;
  hitNames?: Set<string>;
  roomSmartHome?: RoomSmartHomeSummary | null;
  onOpenDevice?: (device: { id: string; name: string }) => void;
  onDragItem?: (item: DraggableMapItem | null) => void;
  onPick: (id: string) => void;
}) {
  const contents = useLocationContents(location.id);
  const setLocation = useSetLocation();
  const [movingItem, setMovingItem] = useState<DraggableMapItem | null>(null);
  const children = locations.filter((one) => one.parentId === location.id && !one.archivedAt);
  const data = contents.data;
  /** 柜子连同它的层格一共记了几样（itemCount 只数直接放的） */
  const countUnder = (id: string) => {
    if (!data) return locations.find((one) => one.id === id)?.itemCount ?? 0;
    const ids = new Set([id, ...locations.filter((one) => one.parentId === id).map((one) => one.id)]);
    return [...data.items, ...data.batches, ...data.assets].filter((one) => ids.has(one.locationId)).length;
  };
  const direct = data ? rowsAt(data, location.id) : [];
  const total = data ? data.items.length + data.batches.length + data.assets.length : 0;
  const isRoom = location.kind === 'room';
  const parent = location.parentId ? locations.find((one) => one.id === location.parentId) ?? null : null;
  const hasPhotoUnder = (id: string) =>
    Boolean(
      locations.find((one) => one.id === id)?.imageUrl ||
        locations.some((one) => one.parentId === id && !one.archivedAt && Boolean(one.imageUrl)),
    );

  return (
    <div data-map-drawer={location.id} className="flex flex-col gap-4">
      {parent ? (
        <button
          type="button"
          onClick={() => onPick(parent.id)}
          className="-mb-2 flex min-h-9 w-fit items-center gap-1 rounded-lg px-2 text-[12.5px] text-ink-soft transition-colors duration-150 hover:bg-muted hover:text-ink"
        >
          <span aria-hidden="true">←</span>
          <span>回到{parent.name}</span>
        </button>
      ) : null}
      {!isRoom ? <LocationPhotoCard location={location} /> : null}
      {isRoom && roomSmartHome && onOpenDevice ? (
        <MapRoomDevices roomName={location.name} summary={roomSmartHome} onOpenDevice={onOpenDevice} />
      ) : null}
      {children.length ? (
        <section>
          <h3 className="mb-1 text-[12px] font-medium text-ink-soft">{isRoom ? '柜子和区域' : '层格'}</h3>
          <ul className="flex flex-col">
            {children.map((child) => {
              const slotRows = !isRoom && data ? rowsAt(data, child.id) : [];
              return (
                <li key={child.id}>
                  {isRoom ? (
                    <button
                      type="button"
                      onClick={() => onPick(child.id)}
                      className={
                        'flex min-h-11 w-full items-center gap-2 rounded-lg px-2 text-left text-[14.5px] transition-colors duration-150 hover:bg-muted ' +
                        (hitIds?.has(child.id) ? 'bg-warm-soft' : '')
                      }
                    >
                      <span className="min-w-0 flex-1 truncate font-medium">{child.name}</span>
                      {hasPhotoUnder(child.id) ? (
                        <span
                          data-location-photo-badge={child.id}
                          aria-label="有实拍照片"
                          title="有柜内实拍照片"
                          className="shrink-0 text-[12.5px]"
                        >
                          📷
                        </span>
                      ) : null}
                      <span className="shrink-0 text-[12px] text-ink-soft">
                        {child.mapShape ? '' : '没上图 · '}
                        {countUnder(child.id) ? `${countUnder(child.id)} 样` : '空'}
                      </span>
                      <span aria-hidden="true" className="text-ink-soft">›</span>
                    </button>
                  ) : (
                    <div className="py-1">
                      <button
                        type="button"
                        onClick={() => onPick(child.id)}
                        className="flex min-h-9 w-full items-center justify-between gap-2 rounded-lg px-2 text-left text-[13px] font-medium transition-colors duration-150 hover:bg-muted"
                      >
                        <span className="truncate">{child.name}</span>
                        <span className="flex shrink-0 items-center gap-1 text-[12px] font-normal text-ink-soft">
                          {child.imageUrl ? (
                            <span data-location-photo-badge={child.id} aria-label="有实拍照片">
                              📷
                            </span>
                          ) : null}
                          <span aria-hidden="true">›</span>
                        </span>
                      </button>
                      {slotRows.length ? (
                        <Rows
                          rows={slotRows}
                          hitNames={hitNames}
                          movingDisabled={setLocation.isPending}
                          onMoveRequest={setMovingItem}
                          onDragItem={onDragItem}
                        />
                      ) : (
                        <p className="px-2 text-[12.5px] text-ink-soft">没记东西</p>
                      )}
                    </div>
                  )}
                </li>
              );
            })}
          </ul>
        </section>
      ) : null}
      <QueryFrame query={contents} skeleton={<ListSkeleton rows={3} />}>
        <section>
          <div className="mb-1 flex items-center justify-between gap-2">
            <h3 className="text-[12px] font-medium text-ink-soft">
              {isRoom ? '直接放在房间里的' : children.length ? '没分层的' : '上次放在这里的'}
            </h3>
            {onDragItem && direct.length ? (
              <span className="text-[11px] text-ink-soft">可拖到图上柜子换位置</span>
            ) : null}
          </div>
          {direct.length ? (
            <Rows
              rows={direct}
              hitNames={hitNames}
              movingDisabled={setLocation.isPending}
              onMoveRequest={setMovingItem}
              onDragItem={onDragItem}
            />
          ) : (
            <p className="px-2 py-2 text-[13px] text-ink-soft">
              {total
                ? '都在下面的柜子里'
                : location.imageUrl
                  ? '还没逐件登记物品，可以直接看上面的柜内实拍。'
                  : '这里还没记东西。入库时选这个位置，或在库存里点「上次放在」改过来。'}
            </p>
          )}
        </section>
      </QueryFrame>
      {movingItem ? (
        <LocationPicker
          value={movingItem.fromLocationId}
          title={`把「${movingItem.name}」放到哪儿？`}
          onClose={() => setMovingItem(null)}
          onPick={(picked) => {
            const nextId = picked?.id ?? null;
            setMovingItem(null);
            if (nextId === movingItem.fromLocationId) return;
            setLocation.mutate(
              { target: movingItem.target, id: movingItem.targetId, locationId: nextId },
              {
                onSuccess: () => {
                  navigator.vibrate?.(10);
                  pushToast(
                    picked
                      ? `已把「${movingItem.name}」挪到「${picked.pathLabel}」`
                      : `已取消记录「${movingItem.name}」的位置`,
                    undefined,
                    'success',
                  );
                },
              },
            );
          }}
        />
      ) : null}
    </div>
  );
}
