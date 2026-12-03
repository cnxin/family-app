import { useState } from 'react';
import { Navigate } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import type {
  AgentSettings,
  BackupDashboard,
  ExternalAccessSettings,
  MediaConnectorSettings,
  Member,
  NotificationChannel,
  SmartHomeConnectorSettings,
} from '@family/contracts';
import { useAuth } from '../lib/auth';
import { modulesKey } from '../lib/queries/modules';
import { shelfSegments } from '../lib/nav';
import { timeZoneLabel } from '../lib/timezones';
import { useUpdateHouseholdTimezone } from '../lib/queries';
import { pushToast } from '../lib/toast';
import { TimezoneDialog } from '../components/timezone-dialog';
import { NavIcon, domainTint } from '../components/nav-icon';
import { SoftLink } from '../components/soft-link';
import { Page, Panel } from '../components/ui';

function useCached<T>(queryKey: readonly unknown[]) {
  return useQuery<T>({
    queryKey,
    queryFn: () => Promise.reject(new Error('只读缓存')),
    enabled: false,
  }).data;
}

function Row({
  to,
  icon,
  title,
  hint,
  status,
}: {
  to: string;
  icon: string;
  title: string;
  hint: string;
  status: string | null;
}) {
  return (
    <SoftLink
      to={to}
      className="flex min-h-11 items-center gap-3 border-b border-border/80 px-4 py-3 transition-colors duration-150 last:border-b-0 hover:bg-muted/40"
    >
      <span className={`flex size-9 shrink-0 items-center justify-center rounded-xl ${domainTint(icon)}`}>
        <NavIcon name={icon} size={17} />
      </span>
      <span className="min-w-0 flex-1">
        <span className="block text-sm font-medium">{title}</span>
        <span className="mt-0.5 block text-[12px] text-ink-soft">{hint}</span>
      </span>
      {status ? (
        <span className="shrink-0 rounded-full bg-muted/70 px-2.5 py-0.5 text-[11px] font-medium text-ink-soft">
          {status}
        </span>
      ) : null}
      <span aria-hidden="true" className="shrink-0 text-sm text-ink-soft/60">
        ›
      </span>
    </SoftLink>
  );
}

export function SettingsPage() {
  const { session } = useAuth();
  const update = useUpdateHouseholdTimezone();
  const [picking, setPicking] = useState(false);
  const role = session?.member.role;
  const timezone = session?.householdTimezone ?? 'Asia/Shanghai';
  const members = useCached<Member[]>(['members']);
  const backups = useCached<BackupDashboard>(['backup-dashboard']);
  const connectors = useCached<MediaConnectorSettings[]>(['media-connector-settings']);
  const channels = useCached<NotificationChannel[]>(['notification-channels']);
  const agent = useCached<AgentSettings>(['agent-settings']);
  const smartHome = useCached<SmartHomeConnectorSettings>(['smart-home-connector-settings']);
  const externalAccess = useCached<ExternalAccessSettings>(['external-access-settings']);
  const modules = useCached<{ modules: { key: string; override: 'on' | 'off' | null; hasData: boolean }[] }>(modulesKey);

  if (role === 'member') return <Navigate to="/me/profile" replace />;

  const succeeded = backups?.runs.find((run) => run.status === 'succeeded' && run.finishedAt);
  const available = modules
    ? shelfSegments(session?.member).filter((segment) => {
        const entry = modules.modules.find((one) => one.key === segment.key);
        const visible = entry ? entry.override === 'on' || (entry.override !== 'off' && entry.hasData) : false;
        return !visible;
      }).length
    : null;

  return (
    <Page title="家庭设置" subtitle="成员、备份和家里怎么过日子">
      <div className="flex min-w-0 flex-1 flex-col gap-4">
        <Panel title="基础与数据" grow={false}>
          <button
            type="button"
            className="flex min-h-11 w-full items-center gap-3 border-b border-border/80 px-4 py-3 text-left transition-colors duration-150 hover:bg-muted/40"
            onClick={() => setPicking(true)}
          >
            <span className="flex size-9 shrink-0 items-center justify-center rounded-xl tint-sky">
              <NavIcon name="external-access" size={17} />
            </span>
            <span className="min-w-0 flex-1">
              <span className="block text-sm font-medium">家庭时区</span>
              <span className="mt-0.5 block text-[12px] leading-relaxed text-ink-soft">
                改变时区不会移动已记录的日期，只影响「今天」的判断。
              </span>
            </span>
            <span className="shrink-0 rounded-full bg-accent-soft px-2.5 py-0.5 text-[12px] font-medium text-accent">
              {timeZoneLabel(timezone)}
            </span>
          </button>
          <Row to="/house/members" icon="members" title="成员" hint="谁在这个家里，谁能管事" status={members ? `${members.length} 位成员` : null} />
          <Row
            to="/house/backups"
            icon="backups"
            title="备份"
            hint="家里的数据什么时候拷过一份"
            status={
              succeeded?.finishedAt
                ? `${new Intl.DateTimeFormat('zh-CN', { month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit', hour12: false }).format(new Date(succeeded.finishedAt))} 成功`
                : null
            }
          />
          <Row to="/home" icon="home" title="功能开关" hint="家里页底部那些还没摆出来的功能" status={available == null ? null : `${available} 项可以开启`} />
        </Panel>

        <Panel title="连接与服务" grow={false}>
          <Row to="/life/media/settings" icon="media" title="观影连接" hint="Plex、Emby 这些片库怎么接进来" status={connectors ? `${connectors.length} 个连接` : null} />
          <Row
            to="/house/smart-home/settings"
            icon="smart-home"
            title="智能家居"
            hint="连上 Home Assistant，挑几样家里人常看的设备"
            status={smartHome ? (smartHome.configured ? '已连接' : '未连接') : null}
          />
          <Row
            to="/house/external-access/settings"
            icon="external-access"
            title="外部访问"
            hint="连上 Tailscale，查看外部访问节点与设备状态"
            status={
              externalAccess
                ? externalAccess.accessScope === 'restricted'
                  ? '未开放'
                  : externalAccess.configured
                    ? '已配置'
                    : '未配置'
                : null
            }
          />
          <Row to="/schedule/notifications?view=channels" icon="notifications" title="外部通知渠道" hint="提醒发到手机上的哪一条渠道" status={channels ? `${channels.length} 个渠道` : null} />
          <Row to="/me/assistant?settings=1" icon="assistant" title="小管家设置" hint="谁来回答，以及外部账号怎么配对" status={agent ? (agent.enabled ? '已启用' : '未启用') : null} />
        </Panel>
      </div>
      {picking ? (
        <TimezoneDialog
          current={timezone}
          pending={update.isPending}
          onClose={() => setPicking(false)}
          onPick={(zone) => {
            if (zone === timezone) {
              setPicking(false);
              return;
            }
            update.mutate(zone, {
              onSuccess: () => {
                pushToast('家庭时区已更新', undefined, 'success');
                setPicking(false);
              },
              onError: (error) => pushToast(error instanceof Error ? error.message : '没改成', undefined, 'error'),
            });
          }}
        />
      ) : null}
    </Page>
  );
}
