import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useSoftNavigate } from './soft-link';
import { useQueryClient } from '@tanstack/react-query';
import type { Dish } from '@family/contracts';
import { ACTIONS } from '../lib/actions';
import { coreSegments, shelfSegments, settingsSegments } from '../lib/nav';
import { useAuth } from '../lib/auth';
import { prefetchSearchSources } from '../lib/prefetch';
import { newId } from '../lib/ids';
import { matchTier0Intent } from '../lib/tier0-intent';
import { useHouseholdToday } from '../lib/use-household-today';
import { recordUtterance, useAgentStatus, useFindItemLocations, useHouseholdMap } from '../lib/queries';
import { NavIcon } from './nav-icon';

/** 顶栏那个按钮也要能开，用一个自定义事件把两边接起来，免得再拉一层 context。 */
export function openPalette() {
  document.dispatchEvent(new CustomEvent('palette:open'));
}

interface Entry {
  id: string;
  label: string;
  hint: string;
  kind: 'action' | 'page' | 'dish' | 'item' | 'agent';
  go: () => void;
}

function includes(text: string, keyword: string) {
  return text.toLowerCase().includes(keyword);
}

/**
 * 一次打开 = 一次会话（J2 原话落表，docs/architecture.md §2.3）：只在这次输入结束时记一条，不记每次按键。
 * clientId 打开时生成，同一次会话再交也落同一条。
 */
interface CaptureSession {
  clientId: string;
  /** 最后一次非空的输入（输了又全删掉时记它）。 */
  lastText: string;
  done: boolean;
}

/**
 * ⌘K：功能一多，导航再怎么分也不如直接说出名字快。
 * 除了页面，还能搜菜品（搜到就直接跳菜谱）、搜东西放在哪（I3：「上次放在 …」，跳地图高亮），以后加成员、任务也是往这里塞。
 */
const NO_DISHES: Dish[] = [];

export function CommandPalette() {
  const { session } = useAuth();
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [cursor, setCursor] = useState(0);
  const navigate = useSoftNavigate();
  const client = useQueryClient();
  const today = useHouseholdToday();
  const agent = useAgentStatus(open);
  const tier0Enabled = agent.data?.tier0Enabled !== false;
  const tier0Match = useMemo(
    () => (tier0Enabled ? matchTier0Intent(query, { today }) : null),
    [query, tier0Enabled, today],
  );
  const effectiveItemQuery = tier0Match?.kind === 'find-item' && tier0Match.itemKeyword ? tier0Match.itemKeyword : query;
  const inputRef = useRef<HTMLInputElement>(null);
  // I3 找东西：按物品名搜「上次放在」，停手 200 ms 再问；第 0 档已提取出物品名（「牙膏放哪了」→「牙膏」）时按提取词查
  const [itemQuery, setItemQuery] = useState('');
  useEffect(() => {
    const timer = window.setTimeout(() => setItemQuery(open ? effectiveItemQuery : ''), 200);
    return () => window.clearTimeout(timer);
  }, [effectiveItemQuery, open]);
  const found = useFindItemLocations(itemQuery, open);
  const map = useHouseholdMap(open);
  const listRef = useRef<HTMLDivElement>(null);

  // 原话落表：会话、当前输入、候选数、第 0 档命中、家里开没开「记录原话」都放 ref，关面板的那一刻读最新的
  const capture = useRef<CaptureSession | null>(null);
  const latest = useRef<{
    query: string;
    candidates: number;
    allowed: boolean;
    tier0: { intentId: string; confidence: number } | null;
  }>({ query: '', candidates: 0, allowed: false, tier0: null });
  const allowed = agent.data?.captureUtterances === true;
  useEffect(() => {
    latest.current.allowed = allowed;
  }, [allowed]);
  useEffect(() => {
    latest.current.tier0 = tier0Match ? { intentId: tier0Match.intentId, confidence: tier0Match.confidence } : null;
  }, [tier0Match]);

  const startCapture = useCallback(() => {
    capture.current = { clientId: newId(), lastText: '', done: false };
  }, []);

  /** 一次输入结束：点了某条 → navigated；没点就关 → 有候选 candidates / 没候选 no_match；输过字又全删 → dismissed。 */
  const finishCapture = useCallback((chosen?: { kind: Entry['kind']; id: string }) => {
    const session = capture.current;
    if (!session || session.done) return;
    session.done = true;
    // 家里关了「记录原话」，或者还没读到这个开关，就不记
    if (!latest.current.allowed) return;
    const text = latest.current.query.trim();
    const hit = latest.current.tier0;
    const tierMeta = hit
      ? {
          tier: 0,
          intentId: hit.intentId,
          confidence: hit.confidence,
          ...(chosen && chosen.kind === 'action' && chosen.id !== hit.intentId ? { correctedIntentId: chosen.id } : {}),
        }
      : {};
    if (chosen) {
      if (text) {
        recordUtterance({
          clientId: session.clientId,
          text,
          source: 'command_palette',
          outcome: 'navigated',
          chosenKind: chosen.kind,
          chosenId: chosen.id,
          ...tierMeta,
        });
      }
      return;
    }
    if (text) {
      recordUtterance({
        clientId: session.clientId,
        text,
        source: 'command_palette',
        outcome: latest.current.candidates > 0 ? 'candidates' : 'no_match',
        ...tierMeta,
      });
    } else if (session.lastText.length >= 2) {
      recordUtterance({ clientId: session.clientId, text: session.lastText, source: 'command_palette', outcome: 'dismissed' });
    }
  }, []);

  const close = useCallback(() => {
    finishCapture();
    setOpen(false);
  }, [finishCapture]);

  // 打开的同时把上次的输入清掉——放在打开动作里而不是 effect 里，少一次级联渲染
  const show = useCallback(() => {
    setQuery('');
    setCursor(0);
    latest.current.query = '';
    startCapture();
    setOpen(true);
  }, [startCapture]);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'k') {
        event.preventDefault();
        if (capture.current && !capture.current.done) finishCapture();
        setOpen((value) => {
          if (value) return false;
          setQuery('');
          setCursor(0);
          latest.current.query = '';
          startCapture();
          return true;
        });
      }
      if (event.key === 'Escape') close();
    };
    const onOpen = () => show();
    document.addEventListener('keydown', onKey);
    document.addEventListener('palette:open', onOpen);
    return () => {
      document.removeEventListener('keydown', onKey);
      document.removeEventListener('palette:open', onOpen);
    };
  }, [show, close, finishCapture, startCapture]);

  useEffect(() => {
    if (!open) return;
    prefetchSearchSources(client);
    // 等对话框挂上去再聚焦，否则 iOS 上键盘不弹
    const timer = window.setTimeout(() => inputRef.current?.focus(), 30);
    return () => window.clearTimeout(timer);
  }, [open, client]);

  const dishes = (client.getQueryData(['dishes']) as Dish[] | undefined) ?? NO_DISHES;

  const entries = useMemo<Entry[]>(() => {
    // shelf 不再常驻导航，但搜索必须完整；权限过滤与家里页共用分层模型。
    const pages: Entry[] = [
      ...coreSegments(), ...shelfSegments(session?.member), ...settingsSegments(session?.member),
    ].map((segment) => ({
      id: segment.key,
      label: segment.label,
      hint: segment.tier === 'settings' ? '设置' : '页面',
      kind: 'page',
      go: () => navigate(segment.path ?? '/'),
    }));
    const dishEntries: Entry[] = dishes.slice(0, 200).map((dish) => ({
      id: `dish-${dish.id}`,
      label: dish.name,
      hint: dish.category ? `菜品 · ${dish.category}` : '菜品',
      kind: 'dish',
      go: () => navigate(`/eat/recipes?dish=${dish.id}`),
    }));
    return [...pages, ...dishEntries];
  }, [dishes, navigate, session?.member]);

  const results = useMemo(() => {
    const keyword = query.trim().toLowerCase();
    const pages = entries.filter((entry) => entry.kind === 'page');
    const dishesOnly = entries.filter((entry) => entry.kind === 'dish');
    if (!keyword) return pages;
    const manager = session?.member.role === 'owner' || session?.member.role === 'admin';
    const availableActions = ACTIONS.filter((action) => !action.managerOnly || manager);
    const itemSynced = itemQuery.trim() === effectiveItemQuery.trim();
    const itemHits: Entry[] = (itemSynced ? found.data ?? [] : []).slice(0, 6).map((hit) => ({
      id: `item-${hit.type}-${hit.id}-${hit.locationId}`,
      label: hit.name,
      hint: `上次放在 ${hit.pathLabel}`,
      kind: 'item' as const,
      go: () =>
        navigate(
          map.data
            ? `/house/map?${new URLSearchParams({ focus: hit.locationId, q: hit.name })}`
            : hit.type === 'asset'
              ? `/house/assets/${hit.id}`
              : '/house/inventory',
        ),
    }));
    const tier0Actions: Entry[] =
      tier0Match?.kind === 'action' && availableActions.some((one) => one.id === tier0Match.intentId)
        ? [{
            id: tier0Match.intentId,
            label: tier0Match.label,
            hint: tier0Match.hint,
            kind: 'action' as const,
            go: () => navigate(tier0Match.to),
          }]
        : tier0Match?.kind === 'find-item' && itemSynced && !found.isFetching && itemHits.length === 0
          ? [{
              id: tier0Match.intentId,
              label: tier0Match.label,
              hint: '本机直达 · 未记位置',
              kind: 'action' as const,
              go: () => navigate(tier0Match.to),
            }]
          : [];
    const tier0Ids = new Set(tier0Actions.map((one) => one.id));
    const named = availableActions
      .filter((action) => !tier0Ids.has(action.id) && includes(action.label, keyword))
      .map((action) => ({
        id: action.id,
        label: action.label,
        hint: '动作',
        kind: 'action' as const,
        go: () => navigate(action.to),
      }));
    const aliased = availableActions
      .filter(
        (action) =>
          !tier0Ids.has(action.id) &&
          !includes(action.label, keyword) &&
          action.keywords.some((item) => includes(item, keyword)),
      )
      .map((action) => ({
        id: action.id,
        label: action.label,
        hint: '动作',
        kind: 'action' as const,
        go: () => navigate(action.to),
      }));
    const pageHits = pages.filter((entry) => includes(entry.label, keyword));
    const dishHits = dishesOnly.filter((entry) => includes(entry.label, keyword));
    const ask = agent.data?.enabled
      ? [{
          id: 'ask-agent',
          label: '交给小管家',
          hint: '把这句话带过去',
          kind: 'agent' as const,
          go: () => navigate(`/me/assistant?draft=${encodeURIComponent(query.trim())}`),
        }]
      : [];
    // 顺序和下面分组显示的顺序一致，上下键和回车才对得上
    return [...tier0Actions, ...named, ...aliased, ...pageHits, ...dishHits, ...itemHits, ...ask].slice(0, 20);
  }, [agent.data?.enabled, effectiveItemQuery, entries, found.data, found.isFetching, itemQuery, map.data, navigate, query, session?.member.role, tier0Match]);
  // 「交给小管家」那条总在，不算候选
  const candidates = results.filter((entry) => entry.kind !== 'agent').length;
  useEffect(() => {
    latest.current.candidates = candidates;
  }, [candidates]);

  const pick = useCallback((entry: Entry | undefined) => {
    if (!entry) return;
    finishCapture({ kind: entry.kind, id: entry.id });
    setOpen(false);
    entry.go();
  }, [finishCapture]);
  // 列表项点击：用 data-index 取条目，不在渲染循环里给每一项新建闭包
  const choose = useCallback(
    (event: React.MouseEvent<HTMLButtonElement>) => pick(results[Number(event.currentTarget.dataset.index)]),
    [pick, results],
  );

  if (!open) return null;


  const groups = [
    { title: '动作', items: results.filter((entry) => entry.kind === 'action') },
    { title: '页面', items: results.filter((entry) => entry.kind === 'page') },
    { title: '菜品', items: results.filter((entry) => entry.kind === 'dish') },
    { title: '东西放在哪', items: results.filter((entry) => entry.kind === 'item') },
    { title: '小管家', items: results.filter((entry) => entry.kind === 'agent') },
  ];
  let shown = 0;

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-black/40 p-0 backdrop-blur-[3px] sm:items-start sm:p-4 sm:pt-[12vh]"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) close();
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label="快速跳转"
        className="flex max-h-[64vh] w-full max-w-[540px] flex-col overflow-hidden rounded-t-[26px] border border-border/60 bg-surface shadow-2xl animate-[dialog-modal-in_120ms_cubic-bezier(0.23,1,0.32,1)_both] sm:rounded-[26px]"
      >
        <div className="flex h-13 shrink-0 items-center gap-2.5 border-b border-border/75 px-4">
          <NavIcon name="search" size={17} className="text-ink-soft" />
          <input
            ref={inputRef}
            value={query}
            placeholder="去哪儿？输入页面、菜名，或要找的东西"
            aria-label="搜索页面或菜品"
            onChange={(event) => {
              setQuery(event.target.value);
              setCursor(0);
              latest.current.query = event.target.value;
              if (capture.current && event.target.value.trim()) capture.current.lastText = event.target.value.trim();
            }}
            onKeyDown={(event) => {
              if (event.key === 'ArrowDown') {
                event.preventDefault();
                setCursor((value) => Math.min(value + 1, results.length - 1));
              }
              if (event.key === 'ArrowUp') {
                event.preventDefault();
                setCursor((value) => Math.max(value - 1, 0));
              }
              if (event.key === 'Enter') {
                event.preventDefault();
                pick(results[cursor]);
              }
            }}
            className="h-full min-w-0 flex-1 bg-transparent text-[15px] text-ink placeholder:text-ink-soft/65 focus:outline-none"
          />
          <kbd aria-hidden="true" className="hidden rounded-[5px] border border-border/80 bg-muted/60 px-1.5 py-0.5 font-sans text-[10.5px] text-ink-soft sm:inline">
            Esc
          </kbd>
        </div>
        <div ref={listRef} className="min-h-0 flex-1 overflow-y-auto px-1.5 py-1.5">
          {/* 引导家里人整句说（J3 的原话从这里攒），输入后就不占地方（C2 批 2，King 定的文案） */}
          {query.trim() ? null : (
            <p className="px-3 pb-1.5 pt-1.5 text-[12px] text-ink-soft">试试直接说：记一笔 38 买菜、牙膏放哪了</p>
          )}
          {results.length ? (
            groups.map((group) =>
              group.items.length ? (
                <div key={group.title} className="mb-1 last:mb-0">
                  <p className="px-3 pb-1 pt-2 text-[11px] font-semibold tracking-wide text-ink-soft">{group.title}</p>
                  {group.items.map((entry) => {
                    const index = shown;
                    shown += 1;
                    const active = index === cursor;
                    const iconName =
                      entry.kind === 'page'
                        ? entry.id
                        : entry.kind === 'agent'
                          ? 'assistant'
                          : entry.kind;
                    return (
                      <button
                        key={entry.id}
                        type="button"
                        onMouseEnter={() => setCursor(index)}
                        data-index={index}
                        onClick={choose}
                        className={
                          'flex min-h-11 w-full items-center gap-3 rounded-[10px] px-3 text-left transition-colors duration-100 ' +
                          (active ? 'bg-accent-soft text-ink' : 'hover:bg-muted/60')
                        }
                      >
                        <span
                          aria-hidden="true"
                          className={
                            'grid size-7 shrink-0 place-items-center rounded-[8px] ' +
                            (active ? 'bg-accent/15 text-accent' : 'bg-muted/75 text-ink-soft')
                          }
                        >
                          <NavIcon name={iconName} size={15} />
                        </span>
                        <span className={'flex-1 truncate text-sm ' + (active ? 'font-medium' : '')}>{entry.label}</span>
                        <span className={'text-[12px] text-ink-soft ' + (entry.kind === 'item' ? 'min-w-0 max-w-[55%] truncate' : 'shrink-0')}>
                          {entry.hint}
                        </span>
                        {active ? (
                          <span aria-hidden="true" className="hidden text-[11px] text-accent sm:inline">↵</span>
                        ) : null}
                      </button>
                    );
                  })}
                </div>
              ) : null,
            )
          ) : (
            <p className="px-4 py-8 text-center text-[13px] text-ink-soft">没找到「{query}」</p>
          )}
        </div>
        <div className="shrink-0 border-t border-border/75 bg-muted/25 px-4 py-2 pb-[max(8px,env(safe-area-inset-bottom))] text-[11px] text-ink-soft sm:pb-2">
          ↑↓ 选择 · Enter 打开 · Esc 关闭
        </div>
      </div>
    </div>
  );
}
