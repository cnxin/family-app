import { useState } from 'react';
import type { StorageLocation } from '@family/contracts';
import { useLocationContents, useSetLocation } from '../lib/queries';
import { pushToast } from '../lib/toast';
import { LocationPicker } from './location-picker';
import { QueryFrame } from './query-state';
import { ListSkeleton } from './skeleton';
import { SoftLink } from './soft-link';
import { LocationPhotoCard } from './location-photo';
import { EmptyState, Panel } from './ui';

export const ASSET_EMOJI: Record<string, string> = {
  appliance: '🔌', furniture: '🛋️', electronics: '💻', tool: '🔧', subscription: '🔁', other: '📦',
};

type MovingTarget = {
  target: 'item' | 'batch' | 'asset';
  id: string;
  name: string;
  locationId: string;
};

/** 这个位置（含子位置）下记着的东西：库存物品、有余量的批次、资产。都是「上次放在」，不是清点结果。 */
export function LocationContents({ location }: { location: StorageLocation }) {
  const contents = useLocationContents(location.id);
  const setLocation = useSetLocation();
  const [moving, setMoving] = useState<MovingTarget | null>(null);
  const data = contents.data;
  const empty = data && !data.items.length && !data.batches.length && !data.assets.length;
  return (
    <Panel title={location.pathLabel} grow={false}>
      <QueryFrame query={contents} skeleton={<div className="p-3"><ListSkeleton rows={3} /></div>}>
        <div data-location-contents={location.id} className="flex flex-col gap-3 p-3">
          <LocationPhotoCard location={location} />
          {empty ? (
            location.imageUrl ? (
              <p className="px-1 text-[12.5px] text-ink-soft">还没逐件登记物品，可以直接看上面的柜内实拍。</p>
            ) : (
              <EmptyState emoji="🗄️" title="这里还没记东西" hint="入库时选这个位置，或在库存里点「上次放在」改过来" />
            )
          ) : null}
          {data?.items.length ? (
            <section>
              <h3 className="mb-1 text-[12px] font-medium text-ink-soft">库存</h3>
              {data.items.map((item) => (
                <div key={item.id} className="flex items-center gap-1.5 py-0.5">
                  <SoftLink to="/house/inventory" className="flex min-w-0 flex-1 items-center justify-between rounded-lg px-2 py-1.5 text-[14px] hover:bg-muted">
                    <span className="truncate">{item.name}</span>
                    <span className="shrink-0 text-[12px] text-ink-soft">{Number(item.quantity)} {item.unit}</span>
                  </SoftLink>
                  <button
                    type="button"
                    aria-label={`把${item.name}换个位置`}
                    disabled={setLocation.isPending}
                    onClick={() => setMoving({ target: 'item', id: item.id, name: item.name, locationId: item.locationId })}
                    className="shrink-0 rounded-full border border-border bg-surface px-2.5 py-1 text-[11.5px] font-medium text-ink-soft transition-colors duration-150 hover:bg-muted hover:text-ink disabled:opacity-50"
                  >
                    换位置
                  </button>
                </div>
              ))}
            </section>
          ) : null}
          {data?.batches.length ? (
            <section>
              <h3 className="mb-1 text-[12px] font-medium text-ink-soft">食材批次</h3>
              {data.batches.map((batch) => (
                <div key={batch.id} className="flex items-center gap-1.5 py-0.5">
                  <div className="flex min-w-0 flex-1 items-center justify-between px-2 py-1.5 text-[14px]">
                    <span className="truncate">{batch.itemName}</span>
                    <span className="shrink-0 text-[12px] text-ink-soft">
                      {Number(batch.quantity)} {batch.unit}{batch.expiresOn ? ` · 到期 ${batch.expiresOn}` : ''}
                    </span>
                  </div>
                  <button
                    type="button"
                    aria-label={`把${batch.itemName}换个位置`}
                    disabled={setLocation.isPending}
                    onClick={() => setMoving({ target: 'batch', id: batch.id, name: batch.itemName, locationId: batch.locationId })}
                    className="shrink-0 rounded-full border border-border bg-surface px-2.5 py-1 text-[11.5px] font-medium text-ink-soft transition-colors duration-150 hover:bg-muted hover:text-ink disabled:opacity-50"
                  >
                    换位置
                  </button>
                </div>
              ))}
            </section>
          ) : null}
          {data?.assets.length ? (
            <section>
              <h3 className="mb-1 text-[12px] font-medium text-ink-soft">资产</h3>
              {data.assets.map((asset) => (
                <div key={asset.id} className="flex items-center gap-1.5 py-0.5">
                  <SoftLink to={`/house/assets/${asset.id}`} className="flex min-w-0 flex-1 items-center gap-2 rounded-lg px-2 py-1.5 text-[14px] hover:bg-muted">
                    <span aria-hidden="true">{ASSET_EMOJI[asset.category] ?? '📦'}</span>
                    <span className="truncate">{asset.name}</span>
                  </SoftLink>
                  <button
                    type="button"
                    aria-label={`把${asset.name}换个位置`}
                    disabled={setLocation.isPending}
                    onClick={() => setMoving({ target: 'asset', id: asset.id, name: asset.name, locationId: asset.locationId })}
                    className="shrink-0 rounded-full border border-border bg-surface px-2.5 py-1 text-[11.5px] font-medium text-ink-soft transition-colors duration-150 hover:bg-muted hover:text-ink disabled:opacity-50"
                  >
                    换位置
                  </button>
                </div>
              ))}
            </section>
          ) : null}
        </div>
      </QueryFrame>
      {moving ? (
        <LocationPicker
          value={moving.locationId}
          title={`把「${moving.name}」放到哪儿？`}
          onClose={() => setMoving(null)}
          onPick={(picked) => {
            const nextId = picked?.id ?? null;
            setMoving(null);
            if (nextId === moving.locationId) return;
            setLocation.mutate(
              { target: moving.target, id: moving.id, locationId: nextId },
              {
                onSuccess: () => {
                  navigator.vibrate?.(10);
                  pushToast(
                    picked ? `已把「${moving.name}」挪到「${picked.pathLabel}」` : `已取消记录「${moving.name}」的位置`,
                    undefined,
                    'success',
                  );
                },
              },
            );
          }}
        />
      ) : null}
    </Panel>
  );
}
