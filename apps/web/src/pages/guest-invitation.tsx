import { useEffect } from 'react';
import type { ReactNode } from 'react';
import { useParams } from 'react-router-dom';
import { GuestMealMenu, GuestMealRequestForm } from '../components/guest-meals';
import { GuestMoviePolls, GuestWifiCard } from '../components/guest-invitation-parts';
import { StaleNotice } from '../components/query-state';
import { Button, Card } from '../components/ui';
import { BrandMark } from '../components/visuals';
import { useGuestInvitation, useRespondGuestInvitation } from '../lib/queries';
import { applyTheme, readTheme } from '../lib/theme';
import { GUEST_INVITE_BANNER_URL } from '../lib/visuals';

function dateTime(value: string) {
  return new Intl.DateTimeFormat('zh-CN', {
    month: 'long',
    day: 'numeric',
    weekday: 'long',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  }).format(new Date(value));
}

function Frame({ children }: { children: ReactNode }) {
  return (
    <div className="relative min-h-dvh overflow-hidden">
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-x-0 top-0 h-64 bg-[radial-gradient(ellipse_at_top,var(--color-accent-soft)_0%,transparent_72%)] opacity-80"
      />
      <div className="relative mx-auto w-full max-w-[560px] px-5 pb-16 pt-12">{children}</div>
    </div>
  );
}

/**
 * 公开邀请页：在 `<Shell/>` 和登录闸门之外，只靠链接里的令牌取数据（见 App.tsx 的前置分支）。
 * 页面只显示这次来访明确授权过的内容——能不能点菜、能不能投票由 capabilities 决定，
 * 前端不去猜，后端不给的就不画。
 */
export function GuestInvitationPage() {
  const token = useParams<{ token: string }>().token ?? '';
  const invitation = useGuestInvitation(token);
  const respond = useRespondGuestInvitation(token);

  // Shell 不在这条路由上，主题得自己落一次，否则家里人从深色模式点进来会突然变白。
  useEffect(() => applyTheme(readTheme()), []);

  if (invitation.isLoading) {
    return (
      <Frame>
        <p className="mt-24 text-center text-sm text-ink-soft">正在打开邀请…</p>
      </Frame>
    );
  }

  if (!invitation.data) {
    return (
      <Frame>
        <Card className="mt-16 p-8 text-center">
          <span className="mx-auto flex size-14 items-center justify-center rounded-2xl bg-muted text-ink-soft">
            <svg aria-hidden="true" viewBox="0 0 24 24" width={24} height={24} fill="none" stroke="currentColor" strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round" className="block shrink-0">
              <rect x="5" y="11" width="14" height="9.5" rx="2.25" />
              <path d="M8 11V7.75a4 4 0 0 1 8 0V11" />
            </svg>
          </span>
          <h1 className="mt-4 text-xl font-semibold tracking-tight">这个邀请链接打不开了</h1>
          <p className="mt-2 text-sm leading-relaxed text-ink-soft">
            它可能已经过期、被撤销，或者这次来访取消了。找邀请你的人再要一个链接吧。
          </p>
          <Button variant="outline" className="mt-5 rounded-full px-5" onClick={() => void invitation.refetch()}>
            再试一次
          </Button>
        </Card>
      </Frame>
    );
  }

  const data = invitation.data;
  const responded = data.response.attending !== null;

  return (
    <Frame>
      {invitation.isError ? <StaleNotice onRetry={() => void invitation.refetch()} /> : null}
      <header className="text-center">
        <div className="surface-card relative mb-5 overflow-hidden rounded-2xl border border-border/80 bg-surface">
          <img
            src={GUEST_INVITE_BANNER_URL}
            alt=""
            className="visual-art aspect-[16/9] w-full object-cover"
          />
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-x-0 bottom-0 h-16 bg-gradient-to-t from-bg/85 to-transparent"
          />
        </div>
        <div className="-mt-11 relative flex justify-center">
          <BrandMark size="lg" className="ring-4 ring-bg" />
        </div>
        <h1 className="mt-3 text-2xl font-bold tracking-[-0.025em]">你好，{data.guest.name}</h1>
        <p className="mt-1 text-sm text-ink-soft">{data.householdName} 邀请你来做客</p>
      </header>

      <Card className="mt-6 p-4.5">
        <h2 className="text-lg font-semibold tracking-[-0.01em]">{data.visit.title}</h2>
        <p className="mt-1.5 text-sm text-ink-soft">
          {dateTime(data.visit.startsAt)}
          {data.visit.endsAt ? ` 至 ${dateTime(data.visit.endsAt)}` : ''}
        </p>
        {data.visit.note ? <p className="mt-2 text-sm leading-relaxed text-ink-soft">{data.visit.note}</p> : null}
      </Card>

      {/* 旧客户端把「参加/不参加」放在最后一屏；网页上这是主操作，放在来访信息下面，不让人先滚三屏 */}
      {responded ? (
        <div
          className={`mt-4 rounded-card border px-4 py-3.5 ${
            data.response.attending
              ? 'border-accent/25 bg-accent-soft/75'
              : 'border-warm/25 bg-warm-soft/75'
          }`}
        >
          <p
            className={`text-sm font-semibold ${data.response.attending ? 'text-accent' : 'text-warm'}`}
          >
            {data.response.attending ? '已确认参加' : '已经告诉他们这次来不了'}
          </p>
          <p className="mt-0.5 text-[13px] text-ink-soft">要改的话，直接联系接待你的人。</p>
        </div>
      ) : (
        <div className="mt-4 flex flex-col gap-2">
          <Button className="rounded-full" disabled={respond.isPending} onClick={() => respond.mutate(true)}>
            我会参加
          </Button>
          <Button
            variant="outline"
            className="rounded-full"
            disabled={respond.isPending}
            onClick={() => respond.mutate(false)}
          >
            这次来不了
          </Button>
        </div>
      )}

      {data.wifi ? <GuestWifiCard wifi={data.wifi} /> : null}

      {data.capabilities.mealRequests ? (
        <>
          <GuestMealMenu token={token} />
          <GuestMealRequestForm token={token} dates={data.mealRequestDates} />
        </>
      ) : null}

      {data.capabilities.movieVoting ? <GuestMoviePolls token={token} /> : null}

      <p className="mt-8 text-center text-[12px] text-ink-soft">
        这个页面只显示本次来访授权给你的内容。
      </p>
    </Frame>
  );
}
