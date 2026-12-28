import type { Visit } from '@family/contracts';
import { NavIcon } from './nav-icon';
import { Button } from './ui';

function visitTime(visit: Visit) {
  const start = new Date(visit.startsAt);
  const text = new Intl.DateTimeFormat('zh-CN', {
    month: 'numeric',
    day: 'numeric',
    weekday: 'short',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  }).format(start);
  if (!visit.endsAt) return text;
  const end = new Date(visit.endsAt);
  return `${text} — ${String(end.getHours()).padStart(2, '0')}:${String(end.getMinutes()).padStart(2, '0')}`;
}

/** 一次来访：时间、谁来、回复了没、这次用哪个 Wi-Fi，底下是邀请链接和取消。 */
export function VisitCard({
  visit,
  highlighted,
  onEdit,
  onInvite,
  onCancel,
  onRevokeInvitation,
}: {
  visit: Visit;
  highlighted?: boolean;
  onEdit: () => void;
  onInvite: () => void;
  onCancel: () => void;
  onRevokeInvitation: (invitationId: string, guestName: string) => void;
}) {
  return (
    <article
      aria-label={visit.title}
      data-visit-id={visit.id}
      data-highlighted={highlighted ? 'true' : undefined}
      className={
        'surface-card overflow-hidden rounded-card border bg-surface transition-shadow duration-200 ' +
        (highlighted ? 'border-accent ring-2 ring-accent/45' : 'border-border')
      }
    >
      <div className="p-4">
        <div className="flex items-start gap-3">
          <span className="flex size-10 shrink-0 items-center justify-center rounded-xl tint-plum">
            <NavIcon name="guests" size={19} />
          </span>
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
              <h3 className="text-[15px] font-semibold tracking-[-0.01em]">{visit.title}</h3>
              <span
                className={
                  'rounded-full px-2.5 py-0.5 text-[11px] font-medium ' +
                  (visit.status === 'scheduled' ? 'bg-accent-soft text-accent' : 'bg-muted text-ink-soft')
                }
              >
                {visit.status === 'scheduled' ? '已安排' : visit.status === 'completed' ? '已结束' : '已取消'}
              </span>
            </div>
            <p className="mt-0.5 text-[12px] text-ink-soft">
              {visitTime(visit)}
              {visit.guestWifiProfile ? ` · Wi-Fi ${visit.guestWifiProfile.name}` : ''}
            </p>
            {visit.note ? <p className="mt-1.5 text-[13px] leading-relaxed text-ink-soft">{visit.note}</p> : null}
          </div>
        </div>

        <div className="mt-3 flex flex-wrap gap-1.5">
          {visit.guests.map((one) => {
            const waiting = one.isAttending == null && one.invitation && !one.invitation.revokedAt;
            const chipTone =
              one.isAttending === true
                ? 'border-accent/25 bg-accent-soft/60 text-accent'
                : waiting
                  ? 'border-warm/25 bg-warm-soft/60 text-warm'
                  : 'border-border bg-muted/45 text-ink-soft';
            return (
              <span key={one.id} className={`rounded-full border px-2.5 py-1 text-[12px] font-medium ${chipTone}`}>
                {one.guest.avatarEmoji} {one.guest.name}
                {one.isAttending === true
                  ? ' · 会来'
                  : one.isAttending === false
                    ? ' · 来不了'
                    : waiting
                      ? ' · 等回复'
                      : ''}
              </span>
            );
          })}
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-1.5 border-t border-border bg-muted/20 px-3.5 py-2.5">
        <Button variant="ghost" className="h-8 rounded-full px-2.5 text-[13px]" aria-label={`编辑${visit.title}`} onClick={onEdit}>
          编辑
        </Button>
        {visit.status === 'scheduled' ? (
          <>
            <Button
              variant="ghost"
              className="h-8 rounded-full px-2.5 text-[13px] text-accent hover:bg-accent-soft"
              aria-label={`给${visit.title}生成邀请链接`}
              onClick={onInvite}
            >
              生成邀请链接
            </Button>
            <Button
              variant="ghost"
              className="h-8 rounded-full px-2.5 text-[13px] text-ink-soft"
              aria-label={`取消${visit.title}`}
              onClick={onCancel}
            >
              取消来访
            </Button>
          </>
        ) : null}
        {visit.guests
          .filter((one) => one.invitation && !one.invitation.revokedAt && !one.invitation.acceptedAt)
          .map((one) => (
            <Button
              key={one.invitation!.id}
              variant="ghost"
              className="h-8 rounded-full px-2.5 text-[13px] text-ink-soft"
              aria-label={`撤销给${one.guest.name}的邀请`}
              onClick={() => onRevokeInvitation(one.invitation!.id, one.guest.name)}
            >
              撤销{one.guest.name}的邀请
            </Button>
          ))}
      </div>
    </article>
  );
}
