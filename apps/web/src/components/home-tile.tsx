import { useEffect, useRef, useState } from 'react';
import type { ShelfModuleKey } from '@family/contracts';
import type { NavSegment } from '../lib/nav';
import { usePins, PIN_LIMIT } from '../lib/pins';
import { usePrefetch } from './nav-prefetch';
import { SoftLink } from './soft-link';
import { domainTint, NavIcon } from './nav-icon';

export function HomeTile({
  segment,
  editing = false,
  onHide,
  busy = false,
  badge = 0,
}: {
  segment: NavSegment & { key: ShelfModuleKey };
  editing?: boolean;
  onHide?: () => void;
  busy?: boolean;
  /** 待留意事项总数；大于 0 时在图标右上角显示 iOS 风格红色数字角标，不展示文字副标题 */
  badge?: number;
}) {
  const prefetch = usePrefetch();
  const { pins, toggle } = usePins();
  const [menu, setMenu] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  const menuButton = useRef<HTMLButtonElement>(null);
  const hideButton = useRef<HTMLButtonElement>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const held = useRef(false);
  const start = useRef({ x: 0, y: 0 });
  const pinned = pins.includes(segment.key);
  const atLimit = !pinned && pins.length >= PIN_LIMIT;
  const stopHold = () => clearTimeout(timer.current);
  useEffect(() => () => clearTimeout(timer.current), []);
  useEffect(() => {
    if (!menu) return;
    hideButton.current?.focus();
    const outside = (event: PointerEvent) => { if (!root.current?.contains(event.target as Node)) setMenu(false); };
    document.addEventListener('pointerdown', outside);
    return () => document.removeEventListener('pointerdown', outside);
  }, [menu]);
  if (!segment.path) return null;
  return (
    <div
      ref={root}
      className="group/tile relative min-w-0"
      data-home-tile={segment.key}
      onContextMenu={(event) => { if (onHide && !editing) { event.preventDefault(); setMenu(true); } }}
      onPointerDown={(event) => {
        held.current = false;
        start.current = { x: event.clientX, y: event.clientY };
        if (!onHide || editing || event.pointerType === 'mouse' || (event.target as HTMLElement).closest('button')) return;
        timer.current = setTimeout(() => { held.current = true; setMenu(true); }, 550);
      }}
      onPointerUp={stopHold}
      onPointerCancel={stopHold}
      onPointerMove={(event) => {
        if (Math.hypot(event.clientX - start.current.x, event.clientY - start.current.y) > 10) stopHold();
      }}
      onBlur={(event) => { if (!event.currentTarget.contains(event.relatedTarget)) setMenu(false); }}
      onClickCapture={(event) => { if (held.current) { event.preventDefault(); event.stopPropagation(); held.current = false; } }}
      onKeyDown={(event) => {
        if (event.key === 'Escape' && menu) { event.stopPropagation(); setMenu(false); menuButton.current?.focus(); }
      }}
    >
      <SoftLink
        to={segment.path}
        {...prefetch.bind(segment.path)}
        aria-label={segment.label}
        className={
          'group flex h-full min-h-[88px] min-w-0 flex-col items-center justify-center gap-2 rounded-2xl px-1.5 py-2.5 text-center ' +
          'transition-[background-color,box-shadow,transform] duration-150 ease-[cubic-bezier(0.23,1,0.32,1)] ' +
          'hover:bg-muted/55 active:scale-[.96] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/60 lg:min-h-[104px] lg:p-3 ' +
          (editing && pinned ? 'bg-accent-soft/55 ring-1 ring-accent/30' : '')
        }
      >
        <span className="relative flex h-12 w-12 shrink-0 items-center justify-center transition-transform duration-200 ease-[cubic-bezier(0.23,1,0.32,1)] group-hover:-translate-y-0.5">
          <span
            aria-hidden="true"
            className={`flex h-12 w-12 items-center justify-center rounded-[16px] ${domainTint(segment.key)}`}
          >
            <NavIcon name={segment.key} size={21} strokeWidth={1.85} />
          </span>
          {badge > 0 ? (
            <span
              data-home-badge
              aria-hidden="true"
              className="ios-badge absolute -right-1.5 -top-1.5 flex h-[19px] min-w-[19px] items-center justify-center rounded-full px-1 text-[11px] font-bold leading-none tabular-nums"
            >
              {badge > 99 ? '99+' : badge}
            </span>
          ) : null}
        </span>
        <span className="w-full truncate text-center text-[12px] font-semibold leading-4 text-ink lg:text-[13px]">{segment.label}</span>
      </SoftLink>
      {editing ? (
        <button
          type="button"
          onClick={() => {
            navigator.vibrate?.(8);
            toggle(segment.key);
          }}
          disabled={atLimit}
          aria-label={`${pinned ? '取消置顶' : '置顶'}${segment.label}`}
          aria-pressed={pinned}
          title={atLimit ? '最多钉住 4 个，请先取消一个置顶' : undefined}
          aria-describedby={atLimit ? 'pin-limit-hint' : undefined}
          className={
            'absolute right-0 top-0 flex h-11 w-11 items-center justify-center rounded-xl transition-[background-color,color,transform] duration-150 active:scale-90 disabled:text-ink-soft disabled:opacity-35 ' +
            (pinned ? 'text-accent hover:bg-accent-soft/60' : 'text-ink-soft hover:bg-muted/80 hover:text-accent')
          }
        >
          <svg aria-hidden="true" viewBox="0 0 24 24" className="block h-[18px] w-[18px]" fill={pinned ? 'currentColor' : 'none'} stroke="currentColor" strokeWidth="1.7">
            <path d="m8 3 8 0-1 7 3 3v2H6v-2l3-3-1-7ZM12 15v7" />
          </svg>
        </button>
      ) : onHide ? (
        <button
          ref={menuButton}
          type="button"
          aria-label={`${segment.label}选项`}
          aria-haspopup="menu"
          aria-expanded={menu}
          onClick={() => setMenu(!menu)}
          className={
            'group/opt absolute right-0 top-0 flex h-11 w-11 items-start justify-end p-1 text-ink-soft/45 transition-opacity duration-150 focus-visible:opacity-100 focus-visible:outline-none ' +
            (menu ? 'opacity-100' : '[@media(hover:hover)]:opacity-0 [@media(hover:hover)]:group-hover/tile:opacity-100')
          }
        >
          <span className="grid size-6 place-items-center rounded-lg transition-colors duration-150 group-hover/opt:bg-muted/70 group-hover/opt:text-ink group-focus-visible/opt:ring-2 group-focus-visible/opt:ring-accent/60">
            <svg aria-hidden="true" viewBox="0 0 24 24" className="block h-3.5 w-3.5" fill="currentColor">
              <circle cx="6.5" cy="12" r="1.4" />
              <circle cx="12" cy="12" r="1.4" />
              <circle cx="17.5" cy="12" r="1.4" />
            </svg>
          </span>
        </button>
      ) : null}
      {menu && onHide ? (
        <div
          role="menu"
          aria-label={`${segment.label}选项`}
          className="pop-material absolute inset-x-1 top-10 z-10 rounded-xl p-1 animate-[float-in_140ms_cubic-bezier(0.23,1,0.32,1)_both]"
        >
          <button
            ref={hideButton}
            type="button"
            role="menuitem"
            disabled={busy}
            onClick={() => { setMenu(false); onHide(); }}
            className="min-h-11 w-full rounded-lg text-sm font-medium text-ink transition-colors duration-150 hover:bg-muted/80 disabled:opacity-50"
          >
            收起来
          </button>
        </div>
      ) : null}
    </div>
  );
}
