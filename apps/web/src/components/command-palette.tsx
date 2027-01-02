import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useSoftNavigate } from './soft-link';
import { useQueryClient } from '@tanstack/react-query';
import type { Dish } from '@family/contracts';
import { ACTIONS } from '../lib/actions';
import { coreSegments, shelfSegments, settingsSegments } from '../lib/nav';
import { useAuth } from '../lib/auth';
import { prefetchSearchSources } from '../lib/prefetch';
import { matchTier0Intent, type Tier0IntentMatch } from '../lib/tier0-intent';
import { matchSmartHomePaletteEntries, type SmartHomePaletteHit } from '../lib/command-palette-smart-home';
import { formatSmartHomeCommandAction } from '../lib/smart-home-copy';
import { useBatchTurnOff } from './smart-home-batch';
import { pushToast } from '../lib/toast';
import { useHouseholdToday } from '../lib/use-household-today';
import {
  useAgentStatus,
  useFindItemLocations,
  useHouseholdMap,
  useSmartHomeCommand,
  useSmartHomeStates,
  useTier1Intent,
} from '../lib/queries';
import { useModules } from '../lib/queries/modules';
import { usePaletteCapture, type PaletteOpenSource } from './command-palette-capture';
import { NavIcon } from './nav-icon';

/** 顶栏、家里页（command_palette）与今天页搜索条（today_search）通过自定义事件打开，并携带原话来源。 */
export function openPalette(options?: { source?: PaletteOpenSource } | unknown) {
  const source: PaletteOpenSource =
    options &&
    typeof options === 'object' &&
    'source' in options &&
    (options as { source?: unknown }).source === 'today_search'
      ? 'today_search'
      : 'command_palette';
  document.dispatchEvent(new CustomEvent<{ source: PaletteOpenSource }>('palette:open', { detail: { source } }));
}

interface Entry {
  id: string;
  label: string;
  hint: string;
  kind: 'action' | 'page' | 'dish' | 'item' | 'agent';
  section?: 'action' | 'smart-home' | 'page' | 'dish' | 'item' | 'agent';
  icon?: string;
  go: () => void;
}

function includes(text: string, keyword: string) {
  return text.toLowerCase().includes(keyword);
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
  const tier1Available = agent.data?.tier1Available === true;
  const tier0Match = useMemo(
    () => (tier0Enabled ? matchTier0Intent(query, { today }) : null),
    [query, tier0Enabled, today],
  );
  // J5 第 1 档本地模型兜底：第 0 档未命中、输入停手 260 ms 后再向本地模型问意图与槽位；连不上静默忽略
  const [tier1Text, setTier1Text] = useState('');
  useEffect(() => {
    const timer = window.setTimeout(
      () => setTier1Text(open && tier1Available && !tier0Match ? query.trim() : ''),
      260,
    );
    return () => window.clearTimeout(timer);
  }, [open, query, tier0Match, tier1Available]);
  const tier1 = useTier1Intent(tier1Text, today, open && tier1Available && !tier0Match);
  const tier1Match: Tier0IntentMatch | null =
    !tier0Match && tier1Available && tier1Text === query.trim() && tier1.data?.matched
      ? tier1.data.match
      : null;
  const activeMatch = tier0Match ?? tier1Match;
  const activeTier: 0 | 1 | null = tier0Match ? 0 : tier1Match ? 1 : null;
  const effectiveItemQuery = activeMatch?.kind === 'find-item' && activeMatch.itemKeyword ? activeMatch.itemKeyword : query;
  const inputRef = useRef<HTMLInputElement>(null);
  // I3 找东西：按物品名搜「上次放在」，停手 200 ms 再问；第 0 / 1 档已提取出物品名时按提取词查
  const [itemQuery, setItemQuery] = useState('');
  useEffect(() => {
    const timer = window.setTimeout(() => setItemQuery(open ? effectiveItemQuery : ''), 200);
    return () => window.clearTimeout(timer);
  }, [effectiveItemQuery, open]);
  const found = useFindItemLocations(itemQuery, open);
  const map = useHouseholdMap(open);
  const modules = useModules();
  const smartHomeReady = Boolean(modules.state('smart-home')?.hasData);
  const smartHomeStates = useSmartHomeStates(open && smartHomeReady);
  const smartHomeCommand = useSmartHomeCommand();
  const batchOff = useBatchTurnOff();
  const listRef = useRef<HTMLDivElement>(null);

  const runSmartHomeHit = useCallback(
    (hit: SmartHomePaletteHit) => {
      if (hit.kind === 'batch-off' && hit.batchTargets?.length) {
        void batchOff.run(hit.batchTargets, hit.batchUnitLabel ?? '台设备');
        return;
      }
      if (hit.kind === 'command' && hit.action) {
        const action = hit.action;
        smartHomeCommand.mutate(
          { deviceId: hit.deviceId, action, ...(hit.value !== undefined ? { value: hit.value } : {}) },
          {
            onSuccess: () => {
              navigator.vibrate?.(10);
              pushToast(`已执行：${hit.deviceName} · ${formatSmartHomeCommandAction(action, hit.valueLabel)}`, undefined, 'success');
            },
          },
        );
        return;
      }
      navigate(`/house/smart-home?device=${encodeURIComponent(hit.deviceId)}`);
    },
    [batchOff, navigate, smartHomeCommand],
  );

  const matchedIntent = useMemo(
    () =>
      activeMatch && activeTier !== null
        ? { tier: activeTier, intentId: activeMatch.intentId, confidence: activeMatch.confidence }
        : null,
    [activeMatch, activeTier],
  );
  const { startCapture, finishCapture, hasOpenCapture, trackInput, setCandidates } = usePaletteCapture({
    allowed: agent.data?.captureUtterances === true,
    matched: matchedIntent,
  });

  const close = useCallback(() => {
    finishCapture();
    setOpen(false);
  }, [finishCapture]);

  // 打开的同时把上次的输入清掉——放在打开动作里而不是 effect 里，少一次级联渲染
  const show = useCallback(
    (source: PaletteOpenSource = 'command_palette') => {
      if (hasOpenCapture()) finishCapture();
      setQuery('');
      setCursor(0);
      startCapture(source);
      setOpen(true);
    },
    [finishCapture, hasOpenCapture, startCapture],
  );

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'k') {
        event.preventDefault();
        if (hasOpenCapture()) finishCapture();
        setOpen((value) => {
          if (value) return false;
          setQuery('');
          setCursor(0);
          startCapture('command_palette');
          return true;
        });
      }
      if (event.key === 'Escape') close();
    };
    const onOpen = (event: Event) => {
      const detail = (event as CustomEvent<{ source?: PaletteOpenSource }>).detail;
      show(detail?.source === 'today_search' ? 'today_search' : 'command_palette');
    };
    document.addEventListener('keydown', onKey);
    document.addEventListener('palette:open', onOpen);
    return () => {
      document.removeEventListener('keydown', onKey);
      document.removeEventListener('palette:open', onOpen);
    };
  }, [show, close, finishCapture, hasOpenCapture, startCapture]);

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

  const results = useMemo<Entry[]>(() => {
    const keyword = query.trim().toLowerCase();
    const pages = entries.filter((entry) => entry.kind === 'page');
    const dishesOnly = entries.filter((entry) => entry.kind === 'dish');
    if (!keyword) return pages;
    const manager = session?.member.role === 'owner' || session?.member.role === 'admin';
    const availableActions = ACTIONS.filter((action) => !action.managerOnly || manager);
    const itemSynced = itemQuery.trim() === effectiveItemQuery.trim();
    const itemHits: Entry[] = (itemSynced ? found.data ?? [] : []).slice(0, 6).map((hit) => ({
      id: `item-${hit.type}-${hit.id}-${hit.locationId}`, label: hit.name, hint: `上次放在 ${hit.pathLabel}`, kind: 'item',
      go: () => navigate(map.data ? `/house/map?${new URLSearchParams({ focus: hit.locationId, q: hit.name })}` : hit.type === 'asset' ? `/house/assets/${hit.id}` : '/house/inventory'),
    }));
    const tierActions: Entry[] =
      activeMatch?.kind === 'action' && availableActions.some((one) => one.id === activeMatch.intentId)
        ? [{ id: activeMatch.intentId, label: activeMatch.label, hint: activeMatch.hint, kind: 'action', go: () => navigate(activeMatch.to) }]
        : activeMatch?.kind === 'find-item' && itemSynced && !found.isFetching && itemHits.length === 0
          ? [{ id: activeMatch.intentId, label: activeMatch.label, hint: `${activeMatch.hint} · 未记位置`, kind: 'action', go: () => navigate(activeMatch.to) }]
          : [];
    const tierIds = new Set(tierActions.map((one) => one.id));
    const toAction = (action: (typeof availableActions)[number]): Entry => ({ id: action.id, label: action.label, hint: '动作', kind: 'action', go: () => navigate(action.to) });
    const named = availableActions.filter((action) => !tierIds.has(action.id) && includes(action.label, keyword)).map(toAction);
    const aliased = availableActions.filter((action) => !tierIds.has(action.id) && !includes(action.label, keyword) && action.keywords.some((item) => includes(item, keyword))).map(toAction);
    const smartMatches = matchSmartHomePaletteEntries(query, smartHomeStates.data);
    const toSmartEntry = (section: 'action' | 'smart-home') => (hit: SmartHomePaletteHit): Entry => ({
      id: hit.id, label: hit.label, hint: hit.hint, kind: 'action', section, icon: 'smart-home', go: () => runSmartHomeHit(hit),
    });
    const smartHomeDirect = smartMatches.direct.map(toSmartEntry('action'));
    const smartHomeHits = smartMatches.devices.map(toSmartEntry('smart-home'));
    const pageHits = pages.filter((entry) => includes(entry.label, keyword));
    const dishHits = dishesOnly.filter((entry) => includes(entry.label, keyword));
    const ask: Entry[] = agent.data?.enabled
      ? [{ id: 'ask-agent', label: '交给小管家', hint: '把这句话带过去', kind: 'agent', go: () => navigate(`/me/assistant?draft=${encodeURIComponent(query.trim())}`) }]
      : [];
    return [...smartHomeDirect, ...tierActions, ...named, ...aliased, ...smartHomeHits, ...pageHits, ...dishHits, ...itemHits, ...ask].slice(0, 20);
  }, [activeMatch, agent.data?.enabled, effectiveItemQuery, entries, found.data, found.isFetching, itemQuery, map.data, navigate, query, runSmartHomeHit, session?.member.role, smartHomeStates.data]);
  // 「交给小管家」那条总在，不算候选
  const candidates = results.filter((entry) => entry.kind !== 'agent').length;
  useEffect(() => {
    setCandidates(candidates);
  }, [candidates, setCandidates]);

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


  const sectionOf = (entry: Entry) => entry.section ?? entry.kind;
  const groups = [
    { title: '动作', items: results.filter((entry) => sectionOf(entry) === 'action') },
    { title: '智能家居', items: results.filter((entry) => sectionOf(entry) === 'smart-home') },
    { title: '页面', items: results.filter((entry) => sectionOf(entry) === 'page') },
    { title: '菜品', items: results.filter((entry) => sectionOf(entry) === 'dish') },
    { title: '东西放在哪', items: results.filter((entry) => sectionOf(entry) === 'item') },
    { title: '小管家', items: results.filter((entry) => sectionOf(entry) === 'agent') },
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
              trackInput(event.target.value);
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
                      entry.icon ??
                      (entry.kind === 'page'
                        ? entry.id
                        : entry.kind === 'agent'
                          ? 'assistant'
                          : entry.kind);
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
