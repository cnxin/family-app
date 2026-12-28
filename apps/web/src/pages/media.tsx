import { useEffect } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import type { HouseholdMedia } from '@family/contracts';
import {
  MEDIA_CONNECTOR_STATE_LABELS,
  mediaAsset,
  useMediaConnectors,
  useMediaEntries,
  useViewingSessions,
} from '../lib/queries';
import { useAuth } from '../lib/auth';
import { NavIcon } from '../components/nav-icon';
import { SoftLink } from '../components/soft-link';
import { QueryFrame } from '../components/query-state';
import { ListSkeleton } from '../components/skeleton';
import { EmptyState, Page, Panel } from '../components/ui';

const NO_ENTRIES: HouseholdMedia[] = [];

function scheduleLabel(date: string) {
  return new Intl.DateTimeFormat('zh-CN', {
    month: 'long',
    day: 'numeric',
    weekday: 'short',
  }).format(new Date(`${date}T12:00:00`));
}

function Tile({ label, value, icon, tint }: { label: string; value: number; icon: string; tint: string }) {
  return (
    <div className="surface-card flex items-center justify-between gap-3 rounded-card border border-border bg-surface px-4 py-3.5">
      <div>
        <p className="text-[12px] font-medium text-ink-soft">{label}</p>
        <p className="mt-1 text-2xl font-bold tracking-tight tabular-nums">{value}</p>
      </div>
      <span className={`flex size-10 shrink-0 items-center justify-center rounded-xl ${tint}`}>
        <NavIcon name={icon} size={19} />
      </span>
    </div>
  );
}

export function MediaPage() {
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const mediaId = params.get('mediaId')?.trim();
  useEffect(() => {
    if (!mediaId) return;
    navigate(`/life/media/watchlist?mediaId=${encodeURIComponent(mediaId)}`, { replace: true });
  }, [mediaId, navigate]);
  const { session } = useAuth();
  const canManage = session?.member.role !== 'member';

  const entries = useMediaEntries();
  const connectors = useMediaConnectors();
  const sessions = useViewingSessions();

  const rows = entries.data ?? NO_ENTRIES;
  const scheduled = rows
    .filter((one) => one.status === 'scheduled' && one.scheduledFor)
    .sort((a, b) => (a.scheduledFor ?? '').localeCompare(b.scheduledFor ?? ''));

  return (
    <Page
      title="家庭观影"
      subtitle={`今晚看什么 · 片单里一共 ${rows.length} 部`}
    >
      <div className="flex min-h-0 flex-1 flex-col gap-4">
        <QueryFrame
          query={entries}
          skeleton={
            <Panel className="p-3">
              <ListSkeleton rows={3} />
            </Panel>
          }
        >
          <>
            <div className="grid gap-3 sm:grid-cols-3">
              <Tile label="想看" value={rows.filter((one) => one.status === 'watchlist').length} icon="media" tint="tint-sky" />
              <Tile label="已排期" value={scheduled.length} icon="calendar" tint="tint-warm" />
              <Tile label="在看" value={rows.filter((one) => one.status === 'watching').length} icon="polls" tint="tint-pine" />
            </div>

            <Panel title="接下来看这些">
              {scheduled.length === 0 ? (
                <EmptyState emoji="🎬" title="还没排片" hint="片单里挑一部，定个日子" />
              ) : (
                scheduled.slice(0, 6).map((entry, index) => {
                  const poster = mediaAsset(entry.mediaTitle.posterUrl);
                  return (
                    <SoftLink
                      key={entry.id}
                      to={`/life/media/watchlist?mediaId=${entry.id}`}
                      className={
                        'flex items-center gap-3 px-4 py-3 transition-colors duration-150 hover:bg-muted/40 ' +
                        (index ? 'border-t border-border/80' : '')
                      }
                    >
                      {poster ? (
                        <img src={poster} alt="" className="h-14 w-10 shrink-0 rounded-md object-cover ring-1 ring-border/60" />
                      ) : (
                        <span className="flex h-14 w-10 shrink-0 items-center justify-center rounded-md tint-sky">
                          <NavIcon name="media" size={18} />
                        </span>
                      )}
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-[14px] font-medium">{entry.mediaTitle.title}</p>
                        <p className="mt-0.5 text-[12px] text-ink-soft">
                          {entry.scheduledFor ? scheduleLabel(entry.scheduledFor) : ''}
                        </p>
                      </div>
                    </SoftLink>
                  );
                })
              )}
            </Panel>
          </>
        </QueryFrame>
      </div>

      <aside className="flex shrink-0 flex-col gap-4 lg:w-[300px]">
        <Panel title="去哪儿看" grow={false}>
          <SoftLink to="/life/media/watchlist" className="flex items-center gap-3 px-4 py-3 transition-colors duration-150 hover:bg-muted/40">
            <span className="flex size-9 shrink-0 items-center justify-center rounded-xl tint-sky">
              <NavIcon name="media" size={17} />
            </span>
            <div className="min-w-0 flex-1">
              <p className="text-[14px] font-medium">家庭片单</p>
              <p className="text-[12px] text-ink-soft">{rows.length} 部影视</p>
            </div>
          </SoftLink>
          <SoftLink to="/life/media/library" className="flex items-center gap-3 border-t border-border/80 px-4 py-3 transition-colors duration-150 hover:bg-muted/40">
            <span className="flex size-9 shrink-0 items-center justify-center rounded-xl tint-amber">
              <NavIcon name="inventory" size={17} />
            </span>
            <div className="min-w-0 flex-1">
              <p className="text-[14px] font-medium">我的媒体库</p>
              <p className="text-[12px] text-ink-soft">Plex、Emby 上已经有的片子</p>
            </div>
          </SoftLink>
          <SoftLink
            to="/schedule/polls"
            className="flex items-center gap-3 border-t border-border/80 px-4 py-3 transition-colors duration-150 hover:bg-muted/40"
          >
            <span className="flex size-9 shrink-0 items-center justify-center rounded-xl tint-pine">
              <NavIcon name="polls" size={17} />
            </span>
            <div className="min-w-0 flex-1">
              <p className="text-[14px] font-medium">观影投票</p>
              <p className="text-[12px] text-ink-soft">今晚看哪部，让家里人投</p>
            </div>
          </SoftLink>
          <SoftLink
            to="/life/media/history"
            className="flex items-center gap-3 border-t border-border/80 px-4 py-3 transition-colors duration-150 hover:bg-muted/40"
          >
            <span className="flex size-9 shrink-0 items-center justify-center rounded-xl tint-plum">
              <NavIcon name="activity" size={17} />
            </span>
            <div className="min-w-0 flex-1">
              <p className="text-[14px] font-medium">观看记录</p>
              <p className="text-[12px] text-ink-soft">{sessions.data?.length ?? 0} 次播放</p>
            </div>
          </SoftLink>
          {canManage ? (
            <SoftLink
              to="/life/media/settings"
              className="flex items-center gap-3 border-t border-border/80 px-4 py-3 transition-colors duration-150 hover:bg-muted/40"
            >
              <span className="flex size-9 shrink-0 items-center justify-center rounded-xl bg-muted text-ink-soft">
                <NavIcon name="settings" size={17} />
              </span>
              <div className="min-w-0 flex-1">
                <p className="text-[14px] font-medium">观影设置</p>
                <p className="text-[12px] text-ink-soft">连接 Plex / Emby / MoviePilot</p>
              </div>
            </SoftLink>
          ) : null}
        </Panel>

        <Panel title="媒体服务" grow={false}>
          <QueryFrame query={connectors} skeleton={<ListSkeleton rows={2} />}>
          {(connectors.data ?? []).length === 0 ? (
            <p className="px-3.5 py-6 text-center text-[13px] text-ink-soft">还没有媒体服务。</p>
          ) : (
          (connectors.data ?? []).map((connector, index) => (
            <div
              key={connector.key}
              className={
                'flex items-center gap-2 px-3.5 py-2.5 ' + (index ? 'border-t border-border' : '')
              }
            >
              <div className="min-w-0 flex-1">
                <p className="truncate text-[13px]">{connector.name}</p>
                <p className="truncate text-[12px] text-ink-soft">
                  {connector.role === 'library' ? '媒体库' : '自动化'} · {connector.message}
                </p>
              </div>
              <span
                className={
                  'shrink-0 rounded-full px-2 py-0.5 text-[11px] ' +
                  (connector.available
                    ? 'bg-accent-soft text-accent'
                    : connector.state === 'needs_credential'
                      ? 'bg-warm-soft text-warm'
                      : 'bg-muted text-ink-soft')
                }
              >
                {MEDIA_CONNECTOR_STATE_LABELS[connector.state] ?? connector.state}
              </span>
            </div>
          ))
          )}
          </QueryFrame>
        </Panel>
      </aside>
    </Page>
  );
}
