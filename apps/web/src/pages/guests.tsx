import { useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { useCreateIntent } from '../lib/create-intent';
import type { Guest, GuestWifiProfile, Visit } from '@family/contracts';
import {
  useAnonymizeGuest,
  useGuestWifiProfiles,
  useGuests,
  useReviewGuestMealRequest,
  useRevokeGuestInvitation,
  useUpsertGuest,
  useUpsertGuestWifiProfile,
  useUpsertVisit,
  useVisits,
} from '../lib/queries';
import { pushToast } from '../lib/toast';
import { GuestForm, VisitForm, WifiForm } from '../components/guest-forms';
import { InvitationForm } from '../components/guest-invitation-form';
import { VisitCard } from '../components/visit-card';
import { QueryFrame } from '../components/query-state';
import { ListSkeleton } from '../components/skeleton';
import { Button, Dialog, EmptyState, Page, Panel, Segmented } from '../components/ui';

type View = 'visits' | 'guests' | 'wifi';

export function GuestsPage() {
  const guests = useGuests();
  const visits = useVisits();
  const wifi = useGuestWifiProfiles();
  const upsertGuest = useUpsertGuest();
  const upsertWifi = useUpsertGuestWifiProfile();
  const upsertVisit = useUpsertVisit();
  const anonymize = useAnonymizeGuest();
  const revokeInvitation = useRevokeGuestInvitation();
  const review = useReviewGuestMealRequest();

  const [params, setParams] = useSearchParams();
  const visitParam = params.get('visitId')?.trim() || null;
  const [view, setView] = useState<View>('visits');
  const [focusVisitId, setFocusVisitId] = useState<string | null>(visitParam);
  const [consumedVisitId, setConsumedVisitId] = useState<string | null>(visitParam);
  if (visitParam && consumedVisitId !== visitParam) {
    setConsumedVisitId(visitParam);
    setFocusVisitId(visitParam);
    setView('visits');
  }
  useEffect(() => {
    if (!params.has('visitId')) return;
    const next = new URLSearchParams(params);
    next.delete('visitId');
    setParams(next, { replace: true });
  }, [params, setParams]);
  const [guestForm, setGuestForm] = useState<Guest | 'new' | null>(null);
  const [visitForm, setVisitForm] = useState<Visit | 'new' | null>(null);
  const [wifiForm, setWifiForm] = useState<GuestWifiProfile | 'new' | null>(null);
  const [inviteFor, setInviteFor] = useState<Visit | null>(null);
  const [anonymizing, setAnonymizing] = useState<Guest | null>(null);
  useCreateIntent(() => setVisitForm('new'));

  const guestRows = guests.data ?? [];
  const visitRows = visits.data ?? [];
  const wifiRows = wifi.data ?? [];
  const upcoming = visitRows.filter((one) => one.status === 'scheduled');
  useEffect(() => {
    if (!focusVisitId || !visitRows.length) return;
    document
      .querySelector(`[data-visit-id="${CSS.escape(focusVisitId)}"]`)
      ?.scrollIntoView({ block: 'center', behavior: 'smooth' });
  }, [focusVisitId, visitRows.length]);
  const pendingMeals = visitRows.flatMap((visit) =>
    visit.mealRequests.filter((one) => one.status === 'pending').map((one) => ({ visit, request: one })),
  );

  return (
    <Page
      title="访客"
      subtitle={upcoming.length ? `${upcoming.length} 次来访安排着` : '访客名册、来访安排和访客 Wi-Fi'}
      actions={
        <Button
          className="h-9 rounded-full px-3.5 text-[13px]"
          onClick={() =>
            view === 'guests'
              ? setGuestForm('new')
              : view === 'wifi'
                ? setWifiForm('new')
                : setVisitForm('new')
          }
        >
          {view === 'guests' ? '+ 新增访客' : view === 'wifi' ? '+ 新增 Wi-Fi' : '+ 安排来访'}
        </Button>
      }
      toolbar={
        <Segmented
          value={view}
          onChange={setView}
          options={[
            { value: 'visits' as const, label: upcoming.length ? `来访 ${upcoming.length}` : '来访' },
            { value: 'guests' as const, label: '访客名册' },
            { value: 'wifi' as const, label: '访客 Wi-Fi' },
          ]}
        />
      }
    >
      <Panel className="bg-muted/20 p-3.5">
        <QueryFrame
          query={view === 'visits' ? visits : view === 'guests' ? guests : wifi}
          skeleton={<ListSkeleton rows={3} />}
        >
          {view === 'visits' ? (
          visitRows.length === 0 ? (
            <EmptyState emoji="🏡" title="还没有来访安排" hint="先在「访客名册」里记下人，再回来安排时间" />
          ) : (
            <div className="flex flex-col gap-3">
              {visitRows.map((visit) => (
                <VisitCard
                  key={visit.id}
                  visit={visit}
                  highlighted={visit.id === focusVisitId}
                  onEdit={() => setVisitForm(visit)}
                  onInvite={() => setInviteFor(visit)}
                  onCancel={() =>
                    upsertVisit.mutate(
                      { id: visit.id, body: { status: 'cancelled' } },
                      { onSuccess: () => pushToast('来访已取消，相关邀请一并作废', undefined, 'success') },
                    )
                  }
                  onRevokeInvitation={(invitationId, guestName) =>
                    revokeInvitation.mutate(invitationId, {
                      onSuccess: () => pushToast(`给「${guestName}」的邀请已撤销`, undefined, 'success'),
                    })
                  }
                />
              ))}
            </div>
          )
        ) : view === 'guests' ? (
          guestRows.length === 0 ? (
            <EmptyState emoji="👋" title="还没有访客" hint="把常来的人记在这儿，安排来访时直接选" />
          ) : (
            <div className="surface-card overflow-hidden rounded-card border border-border bg-surface">
              {guestRows.map((one, index) => (
                <div
                  key={one.id}
                  aria-label={one.name}
                  className={
                    'flex flex-wrap items-center gap-3 px-4 py-3 transition-colors duration-150 hover:bg-muted/35 ' +
                    (index ? 'border-t border-border/80' : '')
                  }
                >
                  <span className="flex size-10 shrink-0 items-center justify-center rounded-full bg-muted/70 text-xl">
                    {one.avatarEmoji}
                  </span>
                  <div className="min-w-[140px] flex-1">
                    <p className="text-[14px] font-medium">
                      {one.name}
                      {one.isActive ? '' : ' · 已停用'}
                      {one.anonymizedAt ? ' · 已匿名化' : ''}
                    </p>
                    {one.note ? <p className="mt-0.5 text-[12px] text-ink-soft">{one.note}</p> : null}
                  </div>
                  {one.anonymizedAt ? null : (
                    <div className="flex items-center gap-1">
                      <Button
                        variant="ghost"
                        className="h-8 rounded-full px-2.5 text-[13px]"
                        aria-label={`编辑${one.name}`}
                        onClick={() => setGuestForm(one)}
                      >
                        编辑
                      </Button>
                      <Button
                        variant="ghost"
                        className="h-8 rounded-full px-2.5 text-[13px] text-ink-soft"
                        aria-label={`${one.isActive ? '停用' : '恢复'}${one.name}`}
                        onClick={() =>
                          upsertGuest.mutate({ id: one.id, body: { isActive: !one.isActive } })
                        }
                      >
                        {one.isActive ? '停用' : '恢复'}
                      </Button>
                      <Button
                        variant="ghost"
                        className="h-8 rounded-full px-2.5 text-[13px] text-danger"
                        aria-label={`匿名化${one.name}`}
                        onClick={() => setAnonymizing(one)}
                      >
                        匿名化
                      </Button>
                    </div>
                  )}
                </div>
              ))}
            </div>
          )
        ) : wifiRows.length === 0 ? (
          <EmptyState emoji="📶" title="还没有访客 Wi-Fi" hint="配好之后，访客在邀请页扫码就能连" />
        ) : (
          <div className="surface-card overflow-hidden rounded-card border border-border bg-surface">
            {wifiRows.map((one, index) => (
              <div
                key={one.id}
                aria-label={one.name}
                className={
                  'flex flex-wrap items-center gap-3 px-4 py-3 transition-colors duration-150 hover:bg-muted/35 ' +
                  (index ? 'border-t border-border/80' : '')
                }
              >
                <span className="flex size-10 shrink-0 items-center justify-center rounded-xl tint-sky">
                  <svg aria-hidden="true" viewBox="0 0 24 24" width={18} height={18} fill="none" stroke="currentColor" strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round" className="block shrink-0">
                    <path d="M5 12.55a11 11 0 0 1 14.08 0M1.42 9a16 16 0 0 1 21.16 0M8.53 16.11a6 6 0 0 1 6.95 0" />
                    <circle cx="12" cy="19.5" r="1.1" fill="currentColor" stroke="none" />
                  </svg>
                </span>
                <div className="min-w-[140px] flex-1">
                  <p className="text-[14px] font-medium">
                    {one.name}
                    {one.isActive ? '' : ' · 已停用'}
                  </p>
                  <p className="mt-0.5 text-[12px] text-ink-soft">
                    {one.ssid} · {one.security === 'WPA' ? 'WPA/WPA2' : '开放网络'}
                    {one.security === 'WPA' ? (one.passwordConfigured ? ' · 密码已配置' : ' · 还没设密码') : ''}
                  </p>
                </div>
                <Button
                  variant="ghost"
                  className="h-8 rounded-full px-2.5 text-[13px]"
                  aria-label={`编辑${one.name}`}
                  onClick={() => setWifiForm(one)}
                >
                  编辑
                </Button>
                <Button
                  variant="ghost"
                  className="h-8 rounded-full px-2.5 text-[13px] text-ink-soft"
                  aria-label={`${one.isActive ? '停用' : '恢复'}${one.name}`}
                  onClick={() => upsertWifi.mutate({ id: one.id, body: { isActive: !one.isActive } })}
                >
                  {one.isActive ? '停用' : '恢复'}
                </Button>
              </div>
            ))}
          </div>
        )}
        </QueryFrame>
      </Panel>

      <aside className="flex shrink-0 flex-col lg:w-[320px]">
        <Panel title={pendingMeals.length ? `待处理的点菜 ${pendingMeals.length}` : '访客点的菜'}>
          <QueryFrame query={visits} skeleton={<ListSkeleton rows={2} />}>
          {pendingMeals.length === 0 ? (
            <p className="px-4 py-7 text-center text-[13px] leading-relaxed text-ink-soft">
              访客从邀请页点的菜会出现在这儿，等你接受或婉拒。
            </p>
          ) : (
            pendingMeals.map(({ visit, request }, index) => (
              <div
                key={request.id}
                className={'px-4 py-3.5 ' + (index ? 'border-t border-border/80' : '')}
              >
                <p className="text-[14px] font-semibold">{request.dishName}</p>
                <p className="mt-0.5 text-[12px] text-ink-soft">
                  {request.guest?.name ?? '访客'} · {visit.title} · {request.mealDate}
                </p>
                {request.note ? (
                  <p className="mt-0.5 text-[12px] text-ink-soft">{request.note}</p>
                ) : null}
                <div className="mt-2.5 flex gap-1.5">
                  <Button
                    className="h-8 rounded-full px-3 text-[13px]"
                    aria-label={`接受${request.dishName}`}
                    disabled={review.isPending}
                    onClick={() =>
                      review.mutate(
                        { id: request.id, status: 'accepted' },
                        { onSuccess: () => pushToast(`已接受「${request.dishName}」`, undefined, 'success') },
                      )
                    }
                  >
                    接受
                  </Button>
                  <Button
                    variant="outline"
                    className="h-8 rounded-full px-3 text-[13px]"
                    aria-label={`婉拒${request.dishName}`}
                    disabled={review.isPending}
                    onClick={() =>
                      review.mutate(
                        { id: request.id, status: 'rejected' },
                        { onSuccess: () => pushToast('已婉拒，访客能看到', undefined, 'success') },
                      )
                    }
                  >
                    婉拒
                  </Button>
                </div>
              </div>
            ))
          )}
          </QueryFrame>
        </Panel>
      </aside>

      {guestForm ? (
        <GuestForm
          key={guestForm === 'new' ? 'new' : guestForm.id}
          editing={guestForm === 'new' ? null : guestForm}
          onClose={() => setGuestForm(null)}
        />
      ) : null}

      {visitForm ? (
        <VisitForm
          key={visitForm === 'new' ? 'new' : visitForm.id}
          editing={visitForm === 'new' ? null : visitForm}
          guests={guestRows}
          wifiProfiles={wifiRows}
          onClose={() => setVisitForm(null)}
        />
      ) : null}

      {wifiForm ? (
        <WifiForm
          key={wifiForm === 'new' ? 'new' : wifiForm.id}
          editing={wifiForm === 'new' ? null : wifiForm}
          onClose={() => setWifiForm(null)}
        />
      ) : null}

      {inviteFor ? <InvitationForm visit={inviteFor} onClose={() => setInviteFor(null)} /> : null}

      {anonymizing ? (
        <Dialog
          title={`匿名化「${anonymizing.name}」？`}
          onClose={() => setAnonymizing(null)}
          maxWidth={400}
          footer={
            <div className="flex gap-2">
              <Button variant="outline" className="flex-1" onClick={() => setAnonymizing(null)}>
                再想想
              </Button>
              <Button
                className="flex-1 bg-danger text-on-danger hover:brightness-110"
                disabled={anonymize.isPending}
                onClick={() =>
                  anonymize.mutate(anonymizing.id, {
                    onSuccess: () => {
                      pushToast('访客资料已匿名化', undefined, 'success');
                      setAnonymizing(null);
                    },
                  })
                }
              >
                匿名化
              </Button>
            </div>
          }
        >
          <p className="text-sm leading-relaxed text-ink-soft">
            名字和备注会被抹掉，手上的邀请链接立刻失效，之后不能再改。来访记录本身保留，
            用来对账历史，但看不出是谁了。
          </p>
        </Dialog>
      ) : null}
    </Page>
  );
}
