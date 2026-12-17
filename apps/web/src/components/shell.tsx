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
import { BrandMark, MemberAvatar } from './visuals';

function Sidebar() {
  const { pathname } = useLocation();
  const prefetch = usePrefetch();
  const unread = useUnreadCount();
  return (
    <nav className="no-scrollbar min-h-0 flex-1 overflow-y-auto px-3 py-1" aria-label="功能导航">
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
              'group mb-0.5 flex min-h-11 items-center gap-2.5 rounded-2xl px-2.5 text-[13.5px] transition-[background-color,color,box-shadow,transform] duration-150 active:scale-[.985] ' +
              (current
                ? 'bg-surface font-semibold text-ink shadow-[0_2px_10px_oklch(0.2_0.01_240/0.06)] ring-1 ring-border/45'
                : 'text-ink-soft hover:bg-surface/65 hover:text-ink')
            }
          >
            <span
              aria-hidden="true"
              className={
                'flex h-7 w-7 shrink-0 items-center justify-center rounded-[10px] transition-colors duration-150 ' +
                (current ? 'bg-ink/[0.06] text-ink' : 'bg-surface/55 text-ink-soft group-hover:bg-surface group-hover:text-ink')
              }
            >
              <NavIcon name={segment.key} size={16} strokeWidth={current ? 2.1 : 1.75} />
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
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if ((event.metaKey || event.ctrlKey) && !event.altKey && !event.shiftKey && event.key.toLowerCase() === 'j') {
        event.preventDefault();
        soft('/me/assistant');
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [soft]);
  const manager = session?.member.role === 'owner' || session?.member.role === 'admin';
  const onAssistant = matchesPath(pathname, '/me/assistant');
  const themeButton = (
    <Button
      variant="ghost"
      aria-label={theme === 'dark' ? '切换到浅色' : '切换到深色'}
      onClick={() => setTheme(theme === 'dark' ? 'light' : 'dark')}
      className="size-11 shrink-0 rounded-full p-0"
    >
      <NavIcon name={theme === 'dark' ? 'sun' : 'moon'} size={18} />
    </Button>
  );
  const footerLink = (current: boolean) =>
    'group mb-0.5 flex min-h-11 items-center gap-2.5 rounded-2xl px-2.5 text-[13.5px] transition-[background-color,color,box-shadow,transform] duration-150 active:scale-[.985] ' +
    (current
      ? 'bg-surface font-semibold text-ink shadow-[0_2px_10px_oklch(0.2_0.01_240/0.06)] ring-1 ring-border/45'
      : 'text-ink-soft hover:bg-surface/65 hover:text-ink');

  return (
    <div className="ambient-canvas min-h-full">
      <aside className="fixed inset-y-0 left-0 z-30 hidden w-[240px] flex-col bg-transparent lg:flex">
        <button
          type="button"
          onClick={() => soft('/')}
          className="flex h-15 shrink-0 items-center gap-2.5 px-5 text-left transition-opacity duration-150 hover:opacity-85"
        >
          <BrandMark size="sm" />
          <span className="text-[15.5px] font-bold tracking-[-0.02em] text-ink">小管家</span>
        </button>
        <div className="flex flex-col gap-2 px-3 pb-2.5">
          <button
            type="button"
            onClick={openPalette}
            className="flex min-h-10 w-full items-center gap-2 rounded-full border border-border/55 bg-surface/90 px-3.5 text-[12.5px] text-ink-soft shadow-[0_2px_8px_oklch(0.2_0.01_240/0.03)] transition-[background-color,border-color,transform] duration-150 hover:border-border hover:bg-surface active:scale-[.985]"
          >
            <NavIcon name="search" size={14} className="text-ink-soft/80" />
            <span className="flex-1 text-left">搜索功能或内容</span>
            <kbd className="rounded-md bg-muted/85 px-1.5 py-0.5 font-sans text-[10px] font-medium text-ink-soft">
              ⌘K
            </kbd>
          </button>
          <button
            type="button"
            aria-label="问问小管家"
            aria-current={onAssistant ? 'page' : undefined}
            {...prefetch.bind('/me/assistant')}
            onClick={() => soft('/me/assistant')}
            className={
              'flex min-h-10 w-full items-center gap-2 rounded-full px-3.5 text-[13px] font-semibold transition-[background-color,color,opacity,box-shadow,transform] duration-150 active:scale-[.98] ' +
              'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/60 ' +
              (onAssistant
                ? 'bg-accent text-on-accent shadow-[0_8px_20px_-8px_oklch(0.32_0.08_162/0.4)]'
                : 'bg-cta text-on-cta shadow-[0_8px_20px_-8px_oklch(0.18_0.02_240/0.42)] hover:opacity-92')
            }
          >
            <NavIcon name="assistant" size={15} strokeWidth={2.05} />
            <span className="flex-1 text-left">问问小管家</span>
            <kbd
              className={
                'rounded-md px-1.5 py-0.5 font-sans text-[10px] font-semibold ' +
                (onAssistant ? 'bg-on-accent/18 text-on-accent' : 'bg-on-cta/16 text-on-cta')
              }
            >
              ⌘J
            </kbd>
          </button>
        </div>
        <Sidebar />
        <nav aria-label="家庭与设置" className="shrink-0 px-3 pb-2 pt-1">
          <SoftLink to="/home" active={pathname === '/home'} {...prefetch.bind('/home')} className={footerLink(pathname === '/home')}>
            <span
              aria-hidden="true"
              className={
                'flex h-7 w-7 shrink-0 items-center justify-center rounded-[10px] transition-colors duration-150 ' +
                (pathname === '/home' ? 'bg-ink/[0.06] text-ink' : 'bg-surface/55 text-ink-soft group-hover:bg-surface group-hover:text-ink')
              }
            >
              <NavIcon name="home" size={16} strokeWidth={pathname === '/home' ? 2.1 : 1.75} />
            </span>
            <span className="truncate">家里（全部功能）</span>
          </SoftLink>
          {manager ? (
            <SoftLink to="/settings" active={pathname === '/settings'} className={footerLink(pathname === '/settings')}>
              <span
                aria-hidden="true"
                className={
                  'flex h-7 w-7 shrink-0 items-center justify-center rounded-[10px] transition-colors duration-150 ' +
                  (pathname === '/settings' ? 'bg-ink/[0.06] text-ink' : 'bg-surface/55 text-ink-soft group-hover:bg-surface group-hover:text-ink')
                }
              >
                <NavIcon name="settings" size={16} strokeWidth={pathname === '/settings' ? 2.1 : 1.75} />
              </span>
              <span className="truncate">家庭设置</span>
            </SoftLink>
          ) : null}
        </nav>
        <div className="flex shrink-0 items-center gap-1 border-t border-border/50 px-3 py-2.5">
          <SoftLink
            to="/me/profile"
            active={pathname === '/me/profile'}
            aria-label="个人设置"
            className={
              'flex min-h-11 min-w-0 flex-1 items-center gap-2.5 rounded-2xl px-2 text-sm transition-colors duration-150 ' +
              (pathname === '/me/profile' ? 'bg-surface font-semibold text-ink shadow-xs ring-1 ring-border/45' : 'hover:bg-surface/65')
            }
          >
            <MemberAvatar avatar={session?.member.avatarEmoji} fallback="我" size="md" />
            <span className="truncate font-medium">{session?.member.name}</span>
          </SoftLink>
          {themeButton}
        </div>
      </aside>

      <div className="flex min-h-full flex-col lg:h-dvh lg:pl-[240px]">
        <header className="vt-chrome-top sticky top-0 z-20 bg-bg/55 backdrop-blur-md lg:hidden">
          <div className="flex h-14 w-full items-center gap-2 px-4">
            <button
              type="button"
              onClick={() => soft('/')}
              className="flex min-h-11 min-w-0 flex-1 items-center gap-2 text-left text-[14px] font-semibold tracking-[-0.01em] text-ink-soft transition-opacity duration-150 hover:text-ink"
            >
              <BrandMark size="xs" />
              <span className="truncate">小管家</span>
            </button>
            <button
              type="button"
              onClick={openPalette}
              aria-label="快速跳转"
              className="glass-circle flex h-11 w-11 shrink-0 items-center justify-center rounded-full text-ink transition-[background-color,transform] duration-150 active:scale-95"
            >
              <NavIcon name="search" size={17} />
            </button>
            <button
              type="button"
              aria-label={theme === 'dark' ? '切换到浅色' : '切换到深色'}
              onClick={() => setTheme(theme === 'dark' ? 'light' : 'dark')}
              className="glass-circle flex h-11 w-11 shrink-0 items-center justify-center rounded-full text-ink transition-[background-color,transform] duration-150 active:scale-95"
            >
              <NavIcon name={theme === 'dark' ? 'sun' : 'moon'} size={17} />
            </button>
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
