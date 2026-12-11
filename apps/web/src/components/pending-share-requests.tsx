import {
  MEAL_LABELS,
  useAcceptAllMenuShareRequests,
  useMenuShares,
  useReviewMenuShareRequest,
} from '../lib/queries';
import { pushToast } from '../lib/toast';
import { Button } from './ui';

export function PendingShareRequests({ date }: { date: string }) {
  const shares = useMenuShares(date);
  const review = useReviewMenuShareRequest(date);
  const acceptAll = useAcceptAllMenuShareRequests(date);

  const pending = (shares.data?.requests ?? []).filter((req) => req.status === 'pending');
  if (pending.length === 0) return null;

  const shareIds = [...new Set(pending.map((item) => item.shareLinkId))];

  async function handleAcceptAll() {
    let total = 0;
    for (const shareId of shareIds) {
      const res = await acceptAll.mutateAsync(shareId);
      total += res.acceptedCount;
    }
    navigator.vibrate?.(10);
    pushToast(`已将 ${total} 道菜采纳进正式菜单`, undefined, 'success');
  }

  return (
    <section
      aria-label="待确认的分享点菜"
      data-pending-share-requests
      className="mt-3 rounded-card border border-accent/30 bg-accent-soft/35 px-3.5 py-3"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <span className="grid size-6 place-items-center rounded-full bg-accent text-[12px] font-bold text-on-accent">
            {pending.length}
          </span>
          <p className="text-[13.5px] font-semibold text-ink">
            收到亲友点菜待确认（{pending.length} 道）
          </p>
        </div>
        {pending.length > 1 ? (
          <Button
            variant="outline"
            className="h-8 rounded-full border-accent/35 bg-surface px-3 text-[12.5px] font-semibold text-accent"
            disabled={acceptAll.isPending || review.isPending}
            onClick={() => void handleAcceptAll()}
          >
            {acceptAll.isPending ? '采纳中…' : '全部采纳进菜单'}
          </Button>
        ) : null}
      </div>

      <ul className="mt-2.5 flex flex-col gap-2">
        {pending.map((req) => (
          <li
            key={req.id}
            className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-border/80 bg-surface px-3 py-2.5"
          >
            <div className="min-w-0 flex-1">
              <div className="flex flex-wrap items-center gap-1.5">
                <span className="rounded-md bg-muted px-2 py-0.5 text-[11.5px] font-medium text-ink-soft">
                  {MEAL_LABELS[req.mealType]}
                </span>
                <span className="text-[14px] font-semibold text-ink">{req.dishName}</span>
                <span className="text-[12px] text-ink-soft">· {req.guestName}点的</span>
              </div>
              {req.note ? (
                <p className="mt-1 text-[12px] text-warm">口味备注：{req.note}</p>
              ) : null}
            </div>
            <div className="flex shrink-0 items-center gap-1.5">
              <Button
                className="h-8 rounded-full px-3 text-[12.5px]"
                disabled={review.isPending || acceptAll.isPending}
                onClick={() => {
                  navigator.vibrate?.(8);
                  review.mutate(
                    { id: req.id, action: 'accept' },
                    {
                      onSuccess: () =>
                        pushToast(`已把「${req.dishName}」加进${MEAL_LABELS[req.mealType]}`, undefined, 'success'),
                    },
                  );
                }}
              >
                采纳
              </Button>
              <Button
                variant="ghost"
                className="h-8 rounded-full px-2.5 text-[12.5px] text-ink-soft hover:text-danger"
                disabled={review.isPending || acceptAll.isPending}
                onClick={() => review.mutate({ id: req.id, action: 'reject' })}
              >
                忽略
              </Button>
            </div>
          </li>
        ))}
      </ul>
    </section>
  );
}
