import { useState } from 'react';
import { useAuth } from '../lib/auth';
import { shelfSegments } from '../lib/nav';
import { usePins, PIN_LIMIT } from '../lib/pins';
import { useModules, useSetModuleOverride } from '../lib/queries/modules';
import { useAttention } from '../lib/queries';
import { pushToast } from '../lib/toast';
import { openPalette } from '../components/command-palette';
import { HomeTile } from '../components/home-tile';
import { HomeAvailable } from '../components/home-available';
import { NavIcon } from '../components/nav-icon';
import { SoftLink } from '../components/soft-link';
import { StaleNotice } from '../components/query-state';
import { Button, Page, Panel } from '../components/ui';

const gridClass =
  'grid grid-cols-3 gap-2.5 bg-muted/25 p-3 lg:grid-cols-[repeat(auto-fill,minmax(140px,1fr))] lg:gap-3 lg:p-4';

export default function HomePage() {
  const { session } = useAuth();
  const member = session?.member;
  const manager = member?.role === 'owner' || member?.role === 'admin';
  const modules = useModules();
  const attention = useAttention();
  const update = useSetModuleOverride();
  const { pins } = usePins();
  const [editing, setEditing] = useState(false);
  const segments = shelfSegments(member);
  const active = segments.filter((segment) => modules.visible(segment.key));
  const available = segments.filter((segment) => !modules.visible(segment.key));
  const pinned = pins.flatMap((key) => active.filter((segment) => segment.key === key));
  const tile = (segment: typeof segments[number]) => {
    const badge = (attention.data?.items ?? [])
      .filter((entry) => entry.domain === segment.key)
      .reduce((sum, entry) => sum + entry.count, 0);
    return (
      <HomeTile
        key={segment.key}
        segment={segment}
        badge={badge}
        editing={editing}
        busy={update.isPending}
        onHide={
          manager
            ? () => {
                const previous = modules.state(segment.key)?.override ?? null;
                update.mutate(
                  { key: segment.key, override: 'off' },
                  {
                    onSuccess: () => {
                      pushToast(`已收起${segment.label}`, undefined, 'success', {
                        label: '撤销',
                        run: () => {
                          update.mutate({ key: segment.key, override: previous });
                        },
                      });
                    },
                  },
                );
              }
            : undefined
        }
      />
    );
  };
  return (
    <Page
      title="家里"
      subtitle="家里的功能，都在这里"
      actions={
        <Button
          variant={editing ? 'primary' : 'outline'}
          className="min-h-11 rounded-full px-4"
          aria-pressed={editing}
          onClick={() => setEditing(!editing)}
        >
          {editing ? '完成置顶' : '编辑置顶'}
        </Button>
      }
      toolbar={
        <button
          type="button"
          onClick={openPalette}
          className="surface-card flex min-h-11 w-full items-center gap-2.5 rounded-card border border-border/80 bg-surface px-4 py-3 text-left text-sm text-ink-soft transition-[border-color,background-color,transform] duration-150 hover:border-border hover:bg-muted/45 active:scale-[.995] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/60"
        >
          <NavIcon name="search" size={16} className="text-ink-soft" />
          <span className="flex-1">搜索功能</span>
          <kbd aria-hidden="true" className="rounded-[5px] border border-border/80 bg-muted/60 px-1.5 py-0.5 font-sans text-xs text-ink-soft">
            ⌘K
          </kbd>
        </button>
      }
    >
      <div className="flex min-w-0 flex-1 flex-col gap-4">
        {editing ? (
          <p id="pin-limit-hint" role="status" className="rounded-xl bg-accent-soft/65 px-3.5 py-2 text-[13px] text-accent">
            {pins.length >= PIN_LIMIT
              ? '已钉住 4 个，先取消一个置顶，才能钉住其他功能。'
              : `最多钉住 4 个 · 已选 ${pins.length} 个 · 只有你看得到`}
          </p>
        ) : null}
        {modules.initialLoading ? (
          <Panel title="家里在用的">
            <div role="status" aria-label="正在加载家里的功能" className={gridClass}>
              {Array.from({ length: 6 }, (_, i) => (
                <div key={i} className="h-28 rounded-2xl bg-muted" aria-hidden="true" />
              ))}
            </div>
          </Panel>
        ) : (
          <>
            {modules.isError ? <StaleNotice onRetry={() => void modules.refetch()} /> : null}
            {pinned.length ? (
              <div className="lg:hidden">
                <Panel title="我钉住的 · 只有你看得到" grow={false}>
                  <div data-home-pins className={gridClass}>
                    {pinned.map(tile)}
                  </div>
                </Panel>
              </div>
            ) : null}
            <Panel title="家里在用的" grow={false}>
              <div data-home-grid className={gridClass}>
                {active.map(tile)}
              </div>
              {!active.length ? (
                <p className="px-4 pb-4 text-sm text-ink-soft">从下面挑一个，家里的功能会随着使用慢慢长出来。</p>
              ) : null}
            </Panel>
            {available.length ? (
              <Panel title="还可以开启" grow={false}>
                <div className="divide-y divide-border/70">
                  {available.map((segment) => (
                    <HomeAvailable
                      key={segment.key}
                      segment={segment}
                      hidden={modules.explicitlyHidden(segment.key)}
                      manager={manager}
                      busy={update.isPending}
                      onEnable={() =>
                        update.mutate({ key: segment.key, override: modules.explicitlyHidden(segment.key) ? null : 'on' })
                      }
                    />
                  ))}
                </div>
              </Panel>
            ) : null}
          </>
        )}
        <SoftLink
          to={manager ? '/settings' : '/me/profile'}
          className="surface-card flex min-h-11 items-center gap-3 rounded-card border border-border/80 bg-surface px-4 py-3 text-sm font-medium text-ink-soft transition-[background-color,color,transform] duration-150 hover:bg-muted/55 hover:text-ink active:scale-[.995] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/60"
        >
          <span aria-hidden="true" className="grid size-7 shrink-0 place-items-center rounded-[8px] bg-muted/80 text-ink-soft">
            <NavIcon name={manager ? 'settings' : 'profile'} size={15} />
          </span>
          <span className="flex-1">{manager ? '家庭设置' : '个人'}</span>
          <span aria-hidden="true" className="text-base text-ink-soft/75">›</span>
        </SoftLink>
      </div>
    </Page>
  );
}
