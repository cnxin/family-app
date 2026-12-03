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
    const segment = segments.find((one) => one.key === key);
    return segment && modules.visible(key) ? [segment] : [];
  });
  if (modules.initialLoading || !visible.length) return null;
  return (
    <section aria-label="我钉住的" className="mt-4 border-t border-border/70 pt-3">
      <h2 className="px-2.5 pb-1.5 text-[11.5px] font-medium tracking-wide text-ink-soft">我钉住的</h2>
      {visible.map((segment) => {
        const current = matchesPath(pathname, segment.path!);
        return (
          <SoftLink
            key={segment.key}
            to={segment.path!}
            active={current}
            {...prefetch.bind(segment.path!)}
            className={
              'group mb-0.5 flex min-h-11 items-center gap-2.5 rounded-[10px] px-2.5 text-[13.5px] transition-[background-color,color,transform] duration-150 active:scale-[.985] ' +
              (current
                ? 'bg-accent-soft font-semibold text-accent shadow-[inset_0_0_0_1px_oklch(0.45_0.078_158/0.12)]'
                : 'text-ink-soft hover:bg-muted/75 hover:text-ink')
            }
          >
            <span
              aria-hidden="true"
              className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-[8px] ${domainTint(segment.key)}`}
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
