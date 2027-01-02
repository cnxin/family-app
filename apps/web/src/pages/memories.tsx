import { useState } from 'react';
import { useCreateIntent } from '../lib/create-intent';
import { useSearchParams } from 'react-router-dom';
import type { FamilyMemory, FamilyMemoryCategory } from '@family/contracts';
import {
  MEMORY_CATEGORY_EMOJI,
  MEMORY_CATEGORY_LABELS,
  memoryDateLabel,
  memoryPhotoSrc,
  useMemories,
} from '../lib/queries';
import { MemoryDetail } from '../components/memory-detail';
import { MemoryEditor } from '../components/memory-editor';
import { QueryFrame } from '../components/query-state';
import { ListSkeleton } from '../components/skeleton';
import { Button, EmptyState, Input, Page, Panel, Segmented } from '../components/ui';

type Status = 'active' | 'archived';
type CategoryFilter = FamilyMemoryCategory | 'all';

const NO_MEMORIES: FamilyMemory[] = [];

export function MemoriesPage() {
  const [params, setParams] = useSearchParams();
  const [status, setStatus] = useState<Status>('active');
  const [category, setCategory] = useState<CategoryFilter>('all');
  const [draft, setDraft] = useState('');
  const [q, setQ] = useState('');
  const [selected, setSelected] = useState<FamilyMemory | null>(null);
  const [editing, setEditing] = useState<FamilyMemory | null>(null);
  const [preset, setPreset] = useState<{ title?: string; date?: string } | null>(null);
  const [composing, setComposing] = useState(false);
  useCreateIntent(
    (_kind, searchParams) => {
      const title = searchParams.get('title')?.trim() || undefined;
      const date = searchParams.get('date')?.trim() || undefined;
      setEditing(null);
      setPreset(title || date ? { title, date } : null);
      setComposing(true);
    },
    ['title', 'date'],
  );

  const list = useMemories({ status, category, q });
  const rows = list.data ?? NO_MEMORIES;
  const wanted = params.get('memoryId');
  const needsArchivedLookup = Boolean(
    wanted && !selected && list.isSuccess && !rows.some((one) => one.id === wanted) && status !== 'archived',
  );
  const archivedList = useMemories({ status: 'archived', category: 'all', q: '' }, needsArchivedLookup);

  // 活动流里的 targetPath 是 /memories?memoryId=…，若目标已归档则自动切到「已归档」并打开详情
  if (wanted && !selected) {
    const hit = rows.find((one) => one.id === wanted);
    if (hit) {
      setSelected(hit);
      setParams({}, { replace: true });
    } else if (list.isSuccess && status === 'archived') {
      setParams({}, { replace: true });
    } else if (needsArchivedLookup && archivedList.isSuccess) {
      const archivedHit = (archivedList.data ?? NO_MEMORIES).find((one) => one.id === wanted);
      if (archivedHit) {
        setStatus('archived');
        setCategory('all');
        setDraft('');
        setQ('');
        setSelected(archivedHit);
      }
      setParams({}, { replace: true });
    }
  }

  // 传完照片列表会重取，详情里拿的还是旧对象，这里用最新的那份盖回去
  const current = selected ? (rows.find((one) => one.id === selected.id) ?? selected) : null;

  return (
    <Page
      title="家庭回忆"
      subtitle="把值得记住的日常留在家里"
      actions={
        <Button className="h-9 rounded-full px-3.5 text-[13px]" onClick={() => setComposing(true)}>
          + 记一条
        </Button>
      }
      toolbar={
        <div className="flex flex-wrap items-center gap-2">
          <div className="flex items-center gap-1.5">
            <Input
              value={draft}
              aria-label="搜索回忆"
              placeholder="搜标题或故事"
              className="h-9 w-[180px]"
              onChange={(event) => setDraft(event.target.value)}
              onKeyDown={(event) => {
                if (event.key === 'Enter') setQ(draft);
              }}
            />
            <Button
              variant="outline"
              className="h-9 shrink-0 rounded-full px-3.5 text-[13px]"
              onClick={() => setQ(draft)}
            >
              搜索
            </Button>
            {q ? (
              <Button
                variant="ghost"
                className="h-9 shrink-0 rounded-full px-2.5 text-[13px]"
                onClick={() => {
                  setDraft('');
                  setQ('');
                }}
              >
                清除
              </Button>
            ) : null}
          </div>
          <Segmented
            value={status}
            onChange={setStatus}
            options={[
              { value: 'active' as const, label: '珍藏中' },
              { value: 'archived' as const, label: '已归档' },
            ]}
          />
          <div className="flex flex-wrap gap-1.5" role="group" aria-label="按类别筛选">
            {(['all', ...Object.keys(MEMORY_CATEGORY_LABELS)] as CategoryFilter[]).map((value) => (
              <button
                key={value}
                type="button"
                aria-pressed={category === value}
                className={
                  'rounded-full border px-2.5 py-1 text-[13px] transition-colors duration-150 ' +
                  (category === value
                    ? 'border-accent bg-accent-soft font-medium text-accent'
                    : 'border-border bg-surface text-ink-soft hover:bg-muted')
                }
                onClick={() => setCategory(value)}
              >
                {value === 'all' ? '全部' : MEMORY_CATEGORY_LABELS[value]}
              </button>
            ))}
          </div>
        </div>
      }
    >
      <Panel className="bg-muted/20 p-3.5">
        <QueryFrame query={list} skeleton={<ListSkeleton rows={3} />}>
          {rows.length === 0 ? (
          <EmptyState
            emoji="📷"
            title={q ? '没搜到' : status === 'archived' ? '没有归档的回忆' : '还没有记下什么'}
            hint="从一顿饭、一次出行，或者平常的一天开始"
          />
        ) : (
          <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
            {rows.map((memory) => {
              const cover = memory.photos[0];
              return (
                <button
                  key={memory.id}
                  type="button"
                  aria-label={memory.title}
                  onClick={() => setSelected(memory)}
                  className="surface-card group flex flex-col overflow-hidden rounded-card border border-border bg-surface text-left transition-all duration-200 hover:-translate-y-0.5 hover:border-accent/35"
                >
                  {cover ? (
                    <div className="aspect-[16/9] w-full overflow-hidden bg-muted">
                      <img
                        src={memoryPhotoSrc(cover.contentUrl)}
                        alt=""
                        className="h-full w-full object-cover transition-transform duration-500 group-hover:scale-[1.03]"
                      />
                    </div>
                  ) : (
                    <div className="flex aspect-[16/9] w-full items-center justify-center bg-gradient-to-br from-warm-soft via-accent-soft/55 to-surface text-3xl">
                      {MEMORY_CATEGORY_EMOJI[memory.category]}
                    </div>
                  )}
                  <div className="flex flex-1 flex-col p-4">
                    <div className="flex items-center gap-2">
                      <span className="rounded-full px-2.5 py-0.5 text-[11px] font-medium tint-plum">
                        {MEMORY_CATEGORY_LABELS[memory.category]}
                      </span>
                      <span className="ml-auto text-[12px] tabular-nums text-ink-soft">
                        {memoryDateLabel(memory.happenedOn)}
                      </span>
                    </div>
                    <p className="mt-2 line-clamp-2 text-[15px] font-semibold tracking-[-0.01em] group-hover:text-accent">
                      {memory.title}
                    </p>
                    {memory.story ? (
                      <p className="mt-1 line-clamp-2 text-[13px] leading-relaxed text-ink-soft">{memory.story}</p>
                    ) : null}
                    <p className="mt-auto pt-3 text-[12px] text-ink-soft">
                      {memory.createdBy.name}
                      {memory.photos.length ? ` · ${memory.photos.length} 张照片` : ''}
                    </p>
                  </div>
                </button>
              );
            })}
          </div>
        )}
        </QueryFrame>
      </Panel>

      {current ? (
        <MemoryDetail
          memory={current}
          onEdit={() => setEditing(current)}
          onArchived={() => setSelected(null)}
          onClose={() => setSelected(null)}
        />
      ) : null}

      {composing || editing ? (
        <MemoryEditor
          key={editing?.id ?? (preset ? `${preset.date ?? ''}:${preset.title ?? ''}` : 'new')}
          editing={editing}
          preset={editing ? null : preset}
          onSaved={(memory) => {
            setEditing(null);
            setPreset(null);
            setComposing(false);
            setSelected(memory);
          }}
          onClose={() => {
            setEditing(null);
            setPreset(null);
            setComposing(false);
          }}
        />
      ) : null}
    </Page>
  );
}
