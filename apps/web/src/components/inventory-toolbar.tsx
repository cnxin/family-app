import type {
  InventoryBatch,
  InventoryCategory,
  InventoryItem,
  StorageLocation,
} from '@family/contracts';
import { INVENTORY_CATEGORIES } from '@family/contracts';
import type { InventoryGrouping } from '../lib/inventory-groups';
import { CATEGORY_EMOJI } from './inventory-editor';
import { Button, Input, Segmented } from './ui';

export type InventoryStatusFilter = 'all' | 'low' | 'expiring' | 'expired';

export function filterInventoryItems({
  items,
  categoryFilter,
  statusFilter,
  query,
  locations,
  activeBatches,
}: {
  items: readonly InventoryItem[];
  categoryFilter: '全部' | InventoryCategory;
  statusFilter: InventoryStatusFilter;
  query: string;
  locations: readonly StorageLocation[];
  activeBatches: readonly InventoryBatch[];
}): InventoryItem[] {
  const q = query.trim().toLowerCase();
  const locationLabelById = new Map<string, string>();
  for (const loc of locations) {
    locationLabelById.set(loc.id, `${loc.pathLabel} ${loc.name}`.toLowerCase());
  }
  const expiringItemIds = new Set(
    activeBatches.filter((batch) => batch.status === 'expiring').map((batch) => batch.inventoryItemId),
  );
  const expiredItemIds = new Set(
    activeBatches.filter((batch) => batch.status === 'expired').map((batch) => batch.inventoryItemId),
  );
  const batchLocationsByItem = new Map<string, string[]>();
  if (q) {
    for (const batch of activeBatches) {
      if (!batch.locationId) continue;
      const label = locationLabelById.get(batch.locationId);
      if (!label) continue;
      const bucket = batchLocationsByItem.get(batch.inventoryItemId) ?? [];
      bucket.push(label);
      batchLocationsByItem.set(batch.inventoryItemId, bucket);
    }
  }

  return items.filter((item) => {
    if (categoryFilter !== '全部' && item.category !== categoryFilter) return false;
    if (statusFilter === 'low' && Number(item.quantity) > Number(item.lowStockThreshold)) return false;
    if (statusFilter === 'expiring' && !expiringItemIds.has(item.id)) return false;
    if (statusFilter === 'expired' && !expiredItemIds.has(item.id)) return false;
    if (q) {
      const nameHit = item.name.toLowerCase().includes(q);
      const defaultLocHit = item.defaultLocationId
        ? (locationLabelById.get(item.defaultLocationId)?.includes(q) ?? false)
        : false;
      const batchLocHit = (batchLocationsByItem.get(item.id) ?? []).some((loc) => loc.includes(q));
      if (!nameHit && !defaultLocHit && !batchLocHit) return false;
    }
    return true;
  });
}

function StatFilterButton({
  value,
  label,
  filterKey,
  active,
  tone,
  onSelect,
}: {
  value: number;
  label: string;
  filterKey: InventoryStatusFilter;
  active: boolean;
  tone?: 'warm' | 'danger';
  onSelect: () => void;
}) {
  const color = !value
    ? 'text-ink'
    : tone === 'danger'
      ? 'text-danger'
      : tone === 'warm'
        ? 'text-warm'
        : 'text-ink';
  const tint = active
    ? 'border-accent bg-accent-soft/45 ring-2 ring-accent/30'
    : !value
      ? 'border-border/75 bg-surface hover:bg-muted/45'
      : tone === 'danger'
        ? 'border-danger/30 bg-danger/[0.04] hover:bg-danger/[0.08]'
        : tone === 'warm'
          ? 'border-warm/30 bg-warm-soft/35 hover:bg-warm-soft/55'
          : 'border-border/75 bg-surface hover:bg-muted/45';

  return (
    <button
      type="button"
      data-inventory-stat-filter={filterKey}
      aria-pressed={active}
      onClick={onSelect}
      className={`surface-card flex-1 rounded-card border px-3.5 py-3 text-left transition-[border-color,background-color,box-shadow] duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/50 ${tint}`}
    >
      <p className={`text-[21px] font-semibold tracking-[-0.02em] tabular-nums ${color}`}>{value}</p>
      <p className="mt-0.5 text-[12px] font-medium text-ink-soft">{label}</p>
    </button>
  );
}

export function InventoryToolbar({
  totalCount,
  lowCount,
  expiringCount,
  expiredCount,
  statusFilter,
  onChangeStatusFilter,
  query,
  onChangeQuery,
  grouping,
  onChangeGrouping,
  categoryFilter,
  onChangeCategoryFilter,
}: {
  totalCount: number;
  lowCount: number;
  expiringCount: number;
  expiredCount: number;
  statusFilter: InventoryStatusFilter;
  onChangeStatusFilter: (next: InventoryStatusFilter) => void;
  query: string;
  onChangeQuery: (next: string) => void;
  grouping: InventoryGrouping;
  onChangeGrouping: (next: InventoryGrouping) => void;
  categoryFilter: '全部' | InventoryCategory;
  onChangeCategoryFilter: (next: '全部' | InventoryCategory) => void;
}) {
  const toggleStat = (target: InventoryStatusFilter) => {
    if (target === 'all') onChangeStatusFilter('all');
    else onChangeStatusFilter(statusFilter === target ? 'all' : target);
  };

  return (
    <div className="flex flex-col gap-3">
      <div className="grid grid-cols-2 gap-2 sm:flex">
        <StatFilterButton
          value={totalCount}
          label="库存种类"
          filterKey="all"
          active={statusFilter === 'all'}
          onSelect={() => toggleStat('all')}
        />
        <StatFilterButton
          value={lowCount}
          label="待补货"
          filterKey="low"
          active={statusFilter === 'low'}
          tone="warm"
          onSelect={() => toggleStat('low')}
        />
        <StatFilterButton
          value={expiringCount}
          label="7 天内到期"
          filterKey="expiring"
          active={statusFilter === 'expiring'}
          tone="warm"
          onSelect={() => toggleStat('expiring')}
        />
        <StatFilterButton
          value={expiredCount}
          label="已过期"
          filterKey="expired"
          active={statusFilter === 'expired'}
          tone="danger"
          onSelect={() => toggleStat('expired')}
        />
      </div>

      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex min-w-[200px] flex-1 items-center gap-1.5 sm:max-w-[320px]">
          <Input
            data-inventory-search
            aria-label="搜索库存"
            placeholder="搜物品名或存放位置"
            value={query}
            onChange={(event) => onChangeQuery(event.target.value)}
            className="h-9 text-[13px]"
          />
          {query ? (
            <Button
              variant="ghost"
              className="h-9 shrink-0 rounded-full px-2.5 text-[13px]"
              onClick={() => onChangeQuery('')}
            >
              清除
            </Button>
          ) : null}
        </div>
        <Segmented<InventoryGrouping>
          label="分组方式"
          value={grouping}
          options={[
            { value: 'category', label: '按类别' },
            { value: 'location', label: '按位置' },
          ]}
          onChange={onChangeGrouping}
        />
      </div>

      <div className="flex flex-wrap gap-1.5">
        {(['全部', ...INVENTORY_CATEGORIES] as const).map((value) => (
          <button
            key={value}
            type="button"
            aria-pressed={value === categoryFilter}
            onClick={() => onChangeCategoryFilter(value)}
            className={
              'rounded-full border px-2.5 py-1 text-[12px] transition-colors duration-150 ' +
              (value === categoryFilter
                ? 'border-accent bg-accent-soft text-accent'
                : 'border-border bg-surface text-ink-soft hover:bg-muted')
            }
          >
            {value === '全部' ? '全部' : `${CATEGORY_EMOJI[value]} ${value}`}
          </button>
        ))}
      </div>
    </div>
  );
}
