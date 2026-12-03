import { LiveEvents } from './live-events';
import { PinsProvider } from '../lib/pins';
import { useModules } from '../lib/queries/modules';
import { useUnreadCount } from '../lib/queries/notifications';
import { PinnedNavigation } from './pinned-navigation';
import { Suspense, useEffect, useState } from 'react';
import { Outlet, useLocation } from 'react-router-dom';
import { useAuth } from '../lib/auth';
import { coreSegments, matchesPath } from '../lib/nav';
import { BottomTabs } from './bottom-tabs';
import { usePrefetch } from './nav-prefetch';
import { applyTheme, readTheme } from '../lib/theme';
import { Button } from './ui';
import { openPalette } from './command-palette';
import { SoftLink, useSoftNavigate } from './soft-link';
import { PageFallback } from './page-fallback';
import { NavIcon } from './nav-icon';

function Sidebar() {
  const { pathname } = useLocation();
  const prefetch = usePrefetch();
  const unread = useUnreadCount();
  return (
    <nav className="min-h-0 flex-1 overflow-y-auto px-2.5 py-2" aria-label="功能导航">
      {coreSegments().map((segment) => {
        const href = segment.path!;
        const current = matchesPath(pathname, href);
        const badge = segment.key === 'notifications' && unread > 0;
        return (
          <SoftLink
            key={segment.key}
            to={href}
            active={current}
            aria-label={badge ? `消息，${unread} 条未读` : undefined}
            {...prefetch.bind(href)}
            className={
              'group mb-0.5 flex min-h-11 items-center gap-2.5 rounded-[10px] px-2.5 text-[13.5px] transition-[background-color,color,transform] duration-150 active:scale-[.985] ' +
              (current
                ? 'bg-accent-soft font-semibold text-accent shadow-[inset_0_0_0_1px_oklch(0.45_0.078_158/0.12)]'
                : 'text-ink-soft hover:bg-muted/75 hover:text-ink')
            }
          >
            <span
              aria-hidden="true"
              className={
                'flex h-7 w-7 shrink-0 items-center justify-center rounded-[8px] transition-colors duration-150 ' +
                (current ? 'bg-accent/14 text-accent' : 'bg-muted/75 text-ink-soft group-hover:bg-surface group-hover:text-ink')
              }
            >
              <NavIcon name={segment.key} size={16} strokeWidth={current ? 2 : 1.75} />
            </span>
            <span className="truncate">{segment.label}</span>
            {badge ? (
              <span
                data-unread-badge
                className="ml-auto flex h-5 min-w-5 items-center justify-center rounded-full bg-danger px-1.5 text-[11px] font-semibold leading-none tabular-nums text-on-danger shadow-xs"
              >
                {unread}
              </span>
            ) : null}
          </SoftLink>
        );
      })}
      <PinnedNavigation />
    </nav>
  );
}

export function Shell() {
  const { session } = useAuth();
  // 常驻订阅即外壳级预取，今天页进入也会为侧栏准备模块状态。
  useModules();
  return <PinsProvider key={session!.member.id} memberId={session!.member.id}><ShellLayout /></PinsProvider>;
}

function ShellLayout() {
  const { session } = useAuth();
  const { pathname } = useLocation();
  const soft = useSoftNavigate();
  const prefetch = usePrefetch();
  const [theme, setTheme] = useState(readTheme);
  useEffect(() => applyTheme(theme), [theme]);
  const manager = session?.member.role === 'owner' || session?.member.role === 'admin';
  const themeButton = (
    <Button
      variant="ghost"
      aria-label={theme === 'dark' ? '切换到浅色' : '切换到深色'}
      onClick={() => setTheme(theme === 'dark' ? 'light' : 'dark')}
      className="size-11 shrink-0 rounded-[10px] p-0"
    >
      <NavIcon name={theme === 'dark' ? 'sun' : 'moon'} size={18} />
    </Button>
  );
  const footerLink = (current: boolean) =>
    'group mb-0.5 flex min-h-11 items-center gap-2.5 rounded-[10px] px-2.5 text-[13.5px] transition-[background-color,color,transform] duration-150 active:scale-[.985] ' +
    (current
      ? 'bg-accent-soft font-semibold text-accent shadow-[inset_0_0_0_1px_oklch(0.45_0.078_158/0.12)]'
      : 'text-ink-soft hover:bg-muted/75 hover:text-ink');

  return (
    <div className="min-h-full">
      <aside className="fixed inset-y-0 left-0 z-30 hidden w-[232px] flex-col border-r border-border/75 bg-surface/95 lg:flex">
        <button
          type="button"
          onClick={() => soft('/')}
          className="flex h-15 shrink-0 items-center gap-2.5 px-4 text-left transition-opacity duration-150 hover:opacity-85"
        >
          <span
            aria-hidden="true"
            className="flex h-7 w-7 shrink-0 items-center justify-center rounded-[9px] bg-accent text-on-accent shadow-[0_1px_3px_oklch(0.25_0.06_158/0.25),inset_0_1px_0_oklch(1_0_0/0.18)]"
          >
            <NavIcon name="brand" size={16} strokeWidth={1.9} />
          </span>
          <span className="text-[15.5px] font-semibold tracking-[-0.015em] text-ink">小管家</span>
        </button>
        <div className="px-2.5 pb-1">
          <button
            type="button"
            onClick={openPalette}
            className="flex min-h-11 w-full items-center gap-2 rounded-[10px] border border-border/80 bg-bg/75 px-3 text-[13px] text-ink-soft shadow-[inset_0_1px_1px_oklch(0.25_0.02_60/0.02)] transition-[background-color,border-color,transform] duration-150 hover:border-border hover:bg-muted/70 active:scale-[.985]"
          >
            <NavIcon name="search" size={15} className="text-ink-soft/80" />
            <span className="flex-1 text-left">搜索</span>
            <kbd className="rounded-[5px] border border-border/80 bg-surface px-1.5 py-0.5 font-sans text-[10px] font-medium text-ink-soft">
              ⌘K
            </kbd>
          </button>
        </div>
        <Sidebar />
        <nav aria-label="家庭与设置" className="shrink-0 px-2.5 pb-2 pt-1">
          <SoftLink to="/home" active={pathname === '/home'} {...prefetch.bind('/home')} className={footerLink(pathname === '/home')}>
            <span
              aria-hidden="true"
              className={
                'flex h-7 w-7 shrink-0 items-center justify-center rounded-[8px] transition-colors duration-150 ' +
                (pathname === '/home' ? 'bg-accent/14 text-accent' : 'bg-muted/75 text-ink-soft group-hover:bg-surface group-hover:text-ink')
              }
            >
              <NavIcon name="home" size={16} strokeWidth={pathname === '/home' ? 2 : 1.75} />
            </span>
            <span className="truncate">家里（全部功能）</span>
          </SoftLink>
          {manager ? (
            <SoftLink to="/settings" active={pathname === '/settings'} className={footerLink(pathname === '/settings')}>
              <span
                aria-hidden="true"
                className={
                  'flex h-7 w-7 shrink-0 items-center justify-center rounded-[8px] transition-colors duration-150 ' +
                  (pathname === '/settings' ? 'bg-accent/14 text-accent' : 'bg-muted/75 text-ink-soft group-hover:bg-surface group-hover:text-ink')
                }
              >
                <NavIcon name="settings" size={16} strokeWidth={pathname === '/settings' ? 2 : 1.75} />
              </span>
              <span className="truncate">家庭设置</span>
            </SoftLink>
          ) : null}
        </nav>
        <div className="flex shrink-0 items-center gap-1 border-t border-border/75 px-3 py-2">
          <SoftLink
            to="/me/profile"
            active={pathname === '/me/profile'}
            aria-label="个人设置"
            className={
              'flex min-h-11 min-w-0 flex-1 items-center gap-2.5 rounded-[10px] px-1.5 text-sm transition-colors duration-150 ' +
              (pathname === '/me/profile' ? 'bg-accent-soft font-medium text-accent' : 'hover:bg-muted/75')
            }
          >
            <span
              aria-hidden="true"
              className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-muted text-base ring-1 ring-inset ring-border/70"
            >
              {session?.member.avatarEmoji ?? '我'}
            </span>
            <span className="truncate font-medium">{session?.member.name}</span>
          </SoftLink>
          {themeButton}
        </div>
      </aside>

      <div className="flex min-h-full flex-col lg:h-dvh lg:pl-[232px]">
        <header className="vt-chrome-top sticky top-0 z-20 border-b border-border/70 bg-bg/82 backdrop-blur-xl backdrop-saturate-180 lg:hidden">
          <div className="flex h-14 w-full items-center gap-1 px-4">
            <button
              type="button"
              onClick={() => soft('/')}
              className="flex min-h-11 min-w-0 flex-1 items-center gap-2 text-left text-[15px] font-semibold tracking-[-0.01em]"
            >
              <span
                aria-hidden="true"
                className="flex h-[26px] w-[26px] shrink-0 items-center justify-center rounded-[8px] bg-accent text-on-accent shadow-xs"
              >
                <NavIcon name="brand" size={14} strokeWidth={2} />
              </span>
              <span className="truncate">小管家</span>
            </button>
            <button
              type="button"
              onClick={openPalette}
              aria-label="快速跳转"
              className="flex h-11 w-11 shrink-0 items-center justify-center rounded-[10px] text-ink-soft transition-[background-color,color,transform] duration-150 hover:bg-muted/80 hover:text-ink active:scale-95"
            >
              <NavIcon name="search" size={18} />
            </button>
            {themeButton}
          </div>
        </header>
        <main className="flex-1 [view-transition-name:page] lg:h-dvh lg:overflow-y-auto" key={pathname}>
          <Suspense fallback={<PageFallback />}>
            <Outlet />
          </Suspense>
        </main>
      </div>
      <BottomTabs manager={manager} />
      <LiveEvents />
    </div>
  );
}
