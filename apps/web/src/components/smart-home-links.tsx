import { useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { smartHomeLinkActionsFor, type SmartHomeLink } from '@family/contracts';
import {
  useDeleteSmartHomeLink,
  useRunSmartHomeLink,
  useSmartHomeLinks,
  useSmartHomeStates,
  useUpdateSmartHomeLink,
} from '../lib/queries';
import { formatSmartHomeActionValue, SMART_HOME_ACTION_LABELS } from '../lib/smart-home-copy';
import { pushToast } from '../lib/toast';
import { QueryFrame } from './query-state';
import { ListSkeleton } from './skeleton';
import { LinkForm, type ControllableDevice, type LinkSeed } from './smart-home-link-form';
import { Button, Checkbox, EmptyState, Panel } from './ui';

// E4：小管家 → HA。家务打勾、整餐做完、日程开始前 N 分钟，让一台开放了控制的设备做一个动作。
// 失败不影响家务、做饭和日程本身，只在家庭动态里记一句；同一次发生只跑一次。

const time = new Intl.DateTimeFormat('zh-CN', {
  month: 'numeric',
  day: 'numeric',
  hour: '2-digit',
  minute: '2-digit',
  hour12: false,
});

function describe(link: SmartHomeLink, deviceName: string) {
  const cycle = link.offsetMinutes === 1 ? '工作日' : link.offsetMinutes === 2 ? '周末' : '每天';
  const when =
    link.trigger === 'task_done'
      ? `标题含「${link.keyword}」的家务打勾后`
      : link.trigger === 'meal_done'
        ? `厨房「${link.keyword}」整餐做完后`
        : link.trigger === 'daily_time'
          ? `${cycle} ${link.keyword}`
          : `标题含「${link.keyword}」的日程开始前 ${link.offsetMinutes} 分钟`;
  const val = formatSmartHomeActionValue(link.action, link.value);
  const act = val
    ? `${SMART_HOME_ACTION_LABELS[link.action]}（${val}）`
    : SMART_HOME_ACTION_LABELS[link.action];
  return `${when} → ${deviceName}：${act}`;
}

function LinkRow({
  link,
  deviceName,
  devices,
  editing,
  onToggleEdit,
  onDuplicate,
}: {
  link: SmartHomeLink;
  deviceName: string;
  devices: ControllableDevice[];
  editing: boolean;
  onToggleEdit: () => void;
  onDuplicate: () => void;
}) {
  const update = useUpdateSmartHomeLink();
  const remove = useDeleteSmartHomeLink();
  const testRun = useRunSmartHomeLink();
  const busy = update.isPending || remove.isPending || testRun.isPending;
  const run = link.lastRun;
  return (
    <li data-smart-home-link={link.name} className="border-b border-border last:border-b-0">
      <div className="flex items-start gap-3 px-3.5 py-3">
        <Checkbox
          checked={link.enabled}
          disabled={busy}
          label={`启用联动${link.name}`}
          onChange={() => update.mutate({ id: link.id, body: { enabled: !link.enabled } })}
        />
        <span className="min-w-0 flex-1">
          <span className="block text-sm font-medium">{link.name}</span>
          <span className="block text-[12px] text-ink-soft">{describe(link, deviceName)}</span>
          {run ? (
            <span className={`block text-[12px] ${run.status === 'failed' ? 'text-danger' : 'text-ink-soft'}`}>
              {time.format(new Date(run.at))} {run.status === 'failed' ? '没执行成功' : run.status === 'succeeded' ? '执行了' : '执行中'}
              {run.message ? ` · ${run.message}` : ''}
            </span>
          ) : (
            <span className="block text-[12px] text-ink-soft">还没跑过</span>
          )}
        </span>
        <div className="flex shrink-0 flex-wrap items-center justify-end gap-1">
          <Button
            variant="ghost"
            className="min-h-11 shrink-0 px-2.5"
            aria-label={`编辑联动${link.name}`}
            aria-expanded={editing}
            disabled={busy || !devices.length}
            onClick={onToggleEdit}
          >
            {editing ? '收起' : '编辑'}
          </Button>
          <Button
            variant="ghost"
            className="min-h-11 shrink-0 px-2"
            aria-label={`复制联动${link.name}`}
            disabled={busy || !devices.length}
            onClick={onDuplicate}
          >
            复制
          </Button>
          <Button
            variant="outline"
            className="min-h-11 shrink-0 px-2.5"
            aria-label={`试跑联动${link.name}`}
            disabled={busy || !link.targetDeviceId}
            onClick={() =>
              testRun.mutate(link.id, {
                onSuccess: (updated) => {
                  const failed = updated.lastRun?.status === 'failed';
                  pushToast(
                    failed
                      ? updated.lastRun?.message
                        ? `试跑未成功：${updated.lastRun.message}`
                        : `试跑「${link.name}」未成功`
                      : `已试跑「${link.name}」`,
                    undefined,
                    failed ? 'error' : 'success',
                  );
                },
              })
            }
          >
            {testRun.isPending ? '试跑中…' : '试跑'}
          </Button>
          <Button
            variant="ghost"
            className="min-h-11 shrink-0 px-2"
            aria-label={`删掉联动${link.name}`}
            disabled={busy}
            onClick={() =>
              remove.mutate(link.id, {
                onSuccess: () => pushToast(`已删掉「${link.name}」`, undefined, 'success'),
              })
            }
          >
            删掉
          </Button>
        </div>
      </div>
      {editing ? (
        <div className="bg-muted/35 pb-1">
          <LinkForm
            key={`${link.id}:${link.updatedAt}`}
            devices={devices}
            editing={link}
            onDone={onToggleEdit}
          />
        </div>
      ) : null}
    </li>
  );
}

export function SmartHomeLinksPanel() {
  const links = useSmartHomeLinks();
  const states = useSmartHomeStates();
  const [params, setParams] = useSearchParams();
  const targetParam = params.get('targetDevice')?.trim() || null;
  const [consumedTarget, setConsumedTarget] = useState<string | null>(targetParam);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [seed, setSeed] = useState<{ seq: number; value: LinkSeed } | null>(() =>
    targetParam ? { seq: 1, value: { targetDeviceId: targetParam } } : null,
  );
  if (targetParam && consumedTarget !== targetParam) {
    setConsumedTarget(targetParam);
    setSeed((prev) => ({ seq: (prev?.seq ?? 0) + 1, value: { targetDeviceId: targetParam } }));
  }
  useEffect(() => {
    if (!params.has('targetDevice')) return;
    const next = new URLSearchParams(params);
    next.delete('targetDevice');
    setParams(next, { replace: true });
    document.querySelector('[data-smart-home-link-form]')?.scrollIntoView({ block: 'center', behavior: 'smooth' });
  }, [params, setParams]);

  const all = states.data?.devices ?? [];
  const names = new Map(all.map((device) => [device.id, device.displayName]));
  const controllable = all
    .filter((device) => device.controllable && smartHomeLinkActionsFor(device.primaryDomain).length > 0)
    .map(({ id, displayName, primaryDomain }) => ({ id, displayName, primaryDomain }));

  return (
    <Panel title="小管家 → Home Assistant" grow={false}>
      <p className="px-3.5 pt-3 text-[12px] leading-relaxed text-ink-soft">
        家务打勾、厨房整餐做完、日程快开始或每天定时让设备动一下。HA 连不上时家务、做饭和日程照常，只在家庭动态里记一句；同一次只跑一次。
      </p>
      <QueryFrame query={links} skeleton={<div className="p-3"><ListSkeleton rows={2} /></div>}>
        {links.data?.length ? (
          <ul className="mt-2">
            {links.data.map((link) => (
              <LinkRow
                key={link.id}
                link={link}
                deviceName={(link.targetDeviceId && names.get(link.targetDeviceId)) || `${link.targetEntityId}（设备已不在白名单）`}
                devices={controllable}
                editing={editingId === link.id}
                onToggleEdit={() => setEditingId((current) => (current === link.id ? null : link.id))}
                onDuplicate={() => {
                  const copyName = `${link.name}（副本）`.slice(0, 40);
                  setEditingId(null);
                  setSeed((prev) => ({
                    seq: (prev?.seq ?? 0) + 1,
                    value: {
                      name: copyName,
                      trigger: link.trigger,
                      keyword: link.keyword,
                      offsetMinutes: link.offsetMinutes,
                      targetDeviceId: link.targetDeviceId,
                      action: link.action,
                      value: link.value,
                    },
                  }));
                  pushToast('已复制到下方新建表单，修改后即可保存', undefined, 'info');
                  setTimeout(() => {
                    document
                      .querySelector('[data-smart-home-link-form]')
                      ?.scrollIntoView({ block: 'center', behavior: 'smooth' });
                  }, 30);
                }}
              />
            ))}
          </ul>
        ) : (
          <EmptyState emoji="🔗" title="还没有联动" hint="比如「打扫」打勾后让扫地机开扫，晚餐做完后扫餐厅，电影夜开始前关窗帘" />
        )}
      </QueryFrame>
      <LinkForm
        key={`${controllable.map((device) => device.id).join(',')}:seed-${seed?.seq ?? 0}`}
        devices={controllable}
        seed={seed?.value ?? null}
        onClearSeed={seed ? () => setSeed(null) : undefined}
      />
    </Panel>
  );
}
