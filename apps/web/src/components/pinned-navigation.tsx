import { useLocation } from 'react-router-dom';
import { useAuth } from '../lib/auth';
import { matchesPath, shelfSegments } from '../lib/nav';
import { usePins } from '../lib/pins';
import { useModules } from '../lib/queries/modules';
import { usePrefetch } from './nav-prefetch';
import { SoftLink } from './soft-link';
import { domainTint, NavIcon } from './nav-icon';

export function PinnedNavigation() {
  const { session } = useAuth();
  const { pins } = usePins();
  const modules = useModules();
  const { pathname } = useLocation();
  const prefetch = usePrefetch();
  const segments = shelfSegments(session?.member);
  const visible = pins.flatMap((key) => {
    // 桌面侧栏顶部已有全局常驻「问问小管家 ⌘J」胶囊，避免在「我钉住的」重复出现。
    if (key === 'assistant') return [];
    const segment = segments.find((one) => one.key === key);
    return segment && modules.visible(key) ? [segment] : [];
  });
  if (modules.initialLoading || !visible.length) return null;
  return (
    <section aria-label="我钉住的" className="mt-3.5 border-t border-border/50 pt-3">
      <h2 className="px-2.5 pb-1.5 text-[11px] font-semibold tracking-wide text-ink-soft">我钉住的</h2>
      {visible.map((segment) => {
        const current = matchesPath(pathname, segment.path!);
        return (
          <SoftLink
            key={segment.key}
            to={segment.path!}
            active={current}
            {...prefetch.bind(segment.path!)}
            className={
              'group mb-0.5 flex min-h-11 items-center gap-2.5 rounded-2xl px-2.5 text-[13.5px] transition-[background-color,color,box-shadow,transform] duration-150 active:scale-[.985] ' +
              (current
                ? 'bg-surface font-semibold text-ink shadow-[0_2px_10px_oklch(0.2_0.01_240/0.06)] ring-1 ring-border/45'
                : 'text-ink-soft hover:bg-surface/65 hover:text-ink')
            }
          >
            <span
              aria-hidden="true"
              className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-[10px] ${domainTint(segment.key)}`}
            >
              <NavIcon name={segment.key} size={15} strokeWidth={current ? 2 : 1.75} />
            </span>
            <span className="truncate">{segment.label}</span>
          </SoftLink>
        );
      })}
    </section>
  );
}
