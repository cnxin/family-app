import { useEffect, useMemo, useState } from 'react';
import type { AttentionItem } from '@family/contracts';
import { addDays, startOfHouseholdDay } from '@family/shared';
import { attentionCopy } from '../lib/attention-copy';
import { Button, Card, buttonClass } from './ui';
import { SoftLink } from './soft-link';
import { domainTint, NavIcon } from './nav-icon';

const snoozeKey = (memberId: string) => `fa.snooze.${memberId}`;
type Snoozed = Record<string, { until: number }>;

function read(memberId: string): Snoozed {
  if (!memberId || typeof window === 'undefined') return {};
  try {
    const parsed = JSON.parse(window.localStorage.getItem(snoozeKey(memberId)) ?? '{}') as Snoozed;
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch {
    return {};
  }
}

function write(memberId: string, value: Snoozed) {
  try {
    window.localStorage.setItem(snoozeKey(memberId), JSON.stringify(value));
  } catch {
    // 写不进去时，这次点击仍先在内存里藏起来
  }
}

/** 下一日的家庭零点，不能用 24 小时毫秒相加。 */
export function nextHouseholdMidnight(today: string, timezone: string) {
  return startOfHouseholdDay(timezone, addDays(today, 1)).getTime();
}

export function useAttentionSnooze(items: AttentionItem[], memberId: string) {
  const [now, setNow] = useState(() => Date.now());
  const [storedFor, setStoredFor] = useState(memberId);
  const [stored, setStored] = useState<Snoozed>(() => read(memberId));
  if (storedFor !== memberId) {
    setStoredFor(memberId);
    setStored(read(memberId));
  }
  useEffect(() => {
    const sync = (event: StorageEvent) => {
      if (event.key === snoozeKey(memberId) || event.key === null) setStored(read(memberId));
    };
    window.addEventListener('storage', sync);
    return () => window.removeEventListener('storage', sync);
  }, [memberId]);
  const visible = useMemo(
    () => items.filter((item) => !stored[item.key] || stored[item.key].until <= now),
    [items, now, stored],
  );
  useEffect(() => {
    const deadlines = items
      .map((item) => stored[item.key]?.until)
      .filter((until): until is number => typeof until === 'number' && until > now);
    if (!deadlines.length) return undefined;
    const delay = Math.max(0, Math.min(...deadlines) - now) + 20;
    const timer = window.setTimeout(() => setNow(Date.now()), Math.min(delay, 2_147_000_000));
    return () => window.clearTimeout(timer);
  }, [items, now, stored]);
  const snooze = (key: string, until: number) => {
    const next = { ...stored, [key]: { until } };
    write(memberId, next);
    setStored(next);
    setNow((value) => value + 1);
  };
  return { visible, snooze };
}

export function AttentionCard({
  item,
  today,
  onSnooze,
  featured = false,
}: {
  item: AttentionItem;
  today: string;
  onSnooze: () => void;
  featured?: boolean;
}) {
  const copy = attentionCopy(item, today);
  const ctaClass =
    featured && item.overdue
      ? buttonClass('primary', 'min-h-11 rounded-full px-4 text-[12.5px]')
      : 'inline-flex min-h-11 items-center justify-center rounded-full bg-muted/85 px-3.5 text-[12.5px] font-semibold text-ink ' +
        'transition-[background-color,color,transform] duration-150 hover:bg-cta hover:text-on-cta active:scale-[.97] ' +
        'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/60';
  return (
    <article
      data-attention-card
      className={
        'flex flex-col gap-2.5 px-4 py-3.5 ' +
        (featured && item.overdue ? 'bg-danger/[0.035]' : '')
      }
    >
      <div className="flex items-start gap-2.5">
        <span aria-hidden="true" className={`mt-0.5 grid size-7 shrink-0 place-items-center rounded-[9px] ${domainTint(item.domain)}`}>
          <NavIcon name={item.domain} size={14} strokeWidth={2} />
        </span>
        <div className="min-w-0 flex-1">
          <div className="flex items-center justify-between gap-2">
            <p className="text-[11.5px] font-semibold text-ink-soft">{copy.domainLabel}</p>
            <span
              className={
                'shrink-0 rounded-full px-2 py-0.5 text-[11px] font-medium ' +
                (item.overdue ? 'bg-danger/12 text-danger' : 'bg-muted text-ink-soft')
              }
            >
              {copy.timeText}
            </span>
          </div>
          <p className="mt-0.5 text-[14px] font-semibold leading-snug text-ink">{copy.title}</p>
        </div>
      </div>
      <div className="flex items-center gap-1.5 pl-9">
        <SoftLink to={copy.path} className={ctaClass}>
          {copy.actionLabel}
        </SoftLink>
        <Button type="button" variant="ghost" className="min-h-11 rounded-full px-3 text-[12.5px]" onClick={onSnooze}>
          稍后
        </Button>
      </div>
    </article>
  );
}

export function AttentionSection({
  items,
  today,
  onSnooze,
}: {
  items: AttentionItem[];
  today: string;
  onSnooze: (key: string) => void;
}) {
  if (!items.length) return null;
  const shown = items.slice(0, 5);
  const rest = items.length - shown.length;
  return (
    <section aria-labelledby="attention-title">
      <div className="mb-2.5 flex items-baseline justify-between px-1">
        <h2 id="attention-title" className="text-[13px] font-semibold tracking-[0.02em] text-ink-soft">需要留意</h2>
        <span className="rounded-full bg-warm-soft px-2 py-0.5 text-[11px] font-semibold tabular-nums text-warm">
          {items.length} 项
        </span>
      </div>
      <Card className="divide-y divide-border/45 overflow-hidden">
        {shown.map((item, index) => (
          <AttentionCard
            key={item.key}
            item={item}
            today={today}
            featured={index === 0}
            onSnooze={() => onSnooze(item.key)}
          />
        ))}
        {rest > 0 ? (
          <p className="bg-muted/25 px-4 py-2.5 text-center text-xs font-medium text-ink-soft">
            还有 {rest} 件需要留意
          </p>
        ) : null}
      </Card>
    </section>
  );
}
