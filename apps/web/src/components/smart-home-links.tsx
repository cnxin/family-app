import { useState } from 'react';
import {
  smartHomeLinkActionsFor,
  type SmartHomeAction,
  type SmartHomeLink,
  type SmartHomeLinkTrigger,
} from '@family/contracts';
import {
  useCreateSmartHomeLink,
  useDeleteSmartHomeLink,
  useRunSmartHomeLink,
  useSmartHomeLinks,
  useSmartHomeStates,
  useUpdateSmartHomeLink,
} from '../lib/queries';
import { formatSmartHomeActionValue, SMART_HOME_ACTION_LABELS } from '../lib/smart-home-copy';
import { pushToast } from '../lib/toast';
import { Field } from './media-settings-parts';
import { QueryFrame } from './query-state';
import { ListSkeleton } from './skeleton';
import { Button, Checkbox, EmptyState, Input, Panel, Segmented, selectClass } from './ui';

// E4：小管家 → HA。家务打勾、整餐做完、日程开始前 N 分钟，让一台开放了控制的设备做一个动作。
// 失败不影响家务、做饭和日程本身，只在家庭动态里记一句；同一次发生只跑一次。

const TRIGGERS: { value: SmartHomeLinkTrigger; label: string }[] = [
  { value: 'task_done', label: '家务打勾' },
  { value: 'meal_done', label: '整餐做完' },
  { value: 'calendar_before', label: '日程开始前' },
];

const time = new Intl.DateTimeFormat('zh-CN', {
  month: 'numeric',
  day: 'numeric',
  hour: '2-digit',
  minute: '2-digit',
  hour12: false,
});

function describe(link: SmartHomeLink, deviceName: string) {
  const when =
    link.trigger === 'task_done'
      ? `标题含「${link.keyword}」的家务打勾后`
      : link.trigger === 'meal_done'
        ? `厨房「${link.keyword}」整餐做完后`
        : `标题含「${link.keyword}」的日程开始前 ${link.offsetMinutes} 分钟`;
  const val = formatSmartHomeActionValue(link.action, link.value);
  const act = val
    ? `${SMART_HOME_ACTION_LABELS[link.action]}（${val}）`
    : SMART_HOME_ACTION_LABELS[link.action];
  return `${when} → ${deviceName}：${act}`;
}

function LinkRow({ link, deviceName }: { link: SmartHomeLink; deviceName: string }) {
  const update = useUpdateSmartHomeLink();
  const remove = useDeleteSmartHomeLink();
  const testRun = useRunSmartHomeLink();
  const busy = update.isPending || remove.isPending || testRun.isPending;
  const run = link.lastRun;
  return (
    <li data-smart-home-link={link.name} className="flex items-start gap-3 border-b border-border px-3.5 py-3 last:border-b-0">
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
      <div className="flex shrink-0 items-center gap-1">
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
    </li>
  );
}

function NewLinkForm({ devices }: { devices: { id: string; displayName: string; primaryDomain: string }[] }) {
  const create = useCreateSmartHomeLink();
  const [name, setName] = useState('');
  const [trigger, setTrigger] = useState<SmartHomeLinkTrigger>('task_done');
  const [keyword, setKeyword] = useState('');
  const [offset, setOffset] = useState(10);
  const [target, setTarget] = useState(devices[0]?.id ?? '');
  const domain = devices.find((device) => device.id === target)?.primaryDomain ?? '';
  const actions = smartHomeLinkActionsFor(domain);
  const [action, setAction] = useState<SmartHomeAction | ''>('');
  const chosen = action && actions.includes(action) ? action : actions[0] ?? '';
  const [temperature, setTemperature] = useState(26);
  const [position, setPosition] = useState(20);
  const [areasText, setAreasText] = useState('');
  const cleanAreas = areasText
    .split(/[,，、;；]+/)
    .map((item) => item.trim())
    .filter(Boolean);

  if (!devices.length) {
    return (
      <p className="px-3.5 py-3 text-[12px] text-ink-soft">
        先在「连接与设备」里给想联动的设备勾上「允许在小管家里控制」，这里才能选它。
      </p>
    );
  }

  const keywordLabel =
    trigger === 'task_done'
      ? '家务标题里有这个词'
      : trigger === 'meal_done'
        ? '哪一餐或哪道菜（晚餐 / 午餐 / 早餐 / 全部 或菜名）'
        : '日程标题里有这个词';
  const keywordPlaceholder =
    trigger === 'task_done'
      ? '比如：打扫'
      : trigger === 'meal_done'
        ? '比如：晚餐'
        : '比如：电影';

  return (
    <form
      data-smart-home-link-form
      className="flex flex-col gap-3 border-t border-border px-3.5 py-3"
      onSubmit={(event) => {
        event.preventDefault();
        if (!chosen) return;
        const value =
          chosen === 'set_temperature'
            ? temperature
            : chosen === 'set_position'
              ? position
              : chosen === 'clean_area'
                ? cleanAreas
                : undefined;
        create.mutate(
          {
            name: name.trim(),
            trigger,
            keyword: keyword.trim(),
            ...(trigger === 'calendar_before' ? { offsetMinutes: offset } : {}),
            targetDeviceId: target,
            action: chosen,
            ...(value !== undefined ? { value } : {}),
          },
          {
            onSuccess: () => {
              navigator.vibrate?.(10);
              pushToast(`联动「${name.trim()}」建好了`, undefined, 'success');
              setName('');
              setKeyword('');
              setAreasText('');
            },
          },
        );
      }}
    >
      <p className="text-[13px] font-medium">新建一条</p>
      <Segmented<SmartHomeLinkTrigger> value={trigger} options={TRIGGERS} onChange={setTrigger} />
      <div className="grid gap-2 sm:grid-cols-2">
        <Field label="名字">
          <Input aria-label="联动名字" maxLength={40} placeholder="比如：打扫就扫地" value={name} onChange={(event) => setName(event.target.value)} />
        </Field>
        <Field label={keywordLabel}>
          <Input
            aria-label="标题关键词"
            maxLength={40}
            placeholder={keywordPlaceholder}
            value={keyword}
            onChange={(event) => setKeyword(event.target.value)}
          />
        </Field>
      </div>
      {trigger === 'calendar_before' ? (
        <Field label="提前几分钟">
          <Input
            aria-label="提前几分钟"
            type="number"
            min={0}
            max={720}
            value={offset}
            onChange={(event) => setOffset(Math.min(720, Math.max(0, Math.round(Number(event.target.value) || 0))))}
          />
        </Field>
      ) : null}
      <div className="grid gap-2 sm:grid-cols-2">
        <Field label="让哪台设备">
          <select
            aria-label="联动目标设备"
            className={`${selectClass} min-h-11 w-full`}
            value={target}
            onChange={(event) => {
              setTarget(event.target.value);
              setAction('');
            }}
          >
            {devices.map((device) => (
              <option key={device.id} value={device.id}>
                {device.displayName}
              </option>
            ))}
          </select>
        </Field>
        <Field label="做什么">
          <select
            aria-label="联动动作"
            className={`${selectClass} min-h-11 w-full`}
            value={chosen}
            onChange={(event) => setAction(event.target.value as SmartHomeAction)}
          >
            {actions.map((one) => (
              <option key={one} value={one}>
                {SMART_HOME_ACTION_LABELS[one]}
              </option>
            ))}
          </select>
        </Field>
      </div>
      {chosen === 'set_temperature' ? (
        <Field label="设定温度（°C，10-45）">
          <Input
            aria-label="联动参数值"
            type="number"
            min={10}
            max={45}
            value={temperature}
            onChange={(event) =>
              setTemperature(Math.min(45, Math.max(10, Math.round(Number(event.target.value) || 26))))
            }
          />
        </Field>
      ) : chosen === 'set_position' ? (
        <Field label="开合位置（0-100%）">
          <Input
            aria-label="联动参数值"
            type="number"
            min={0}
            max={100}
            value={position}
            onChange={(event) =>
              setPosition(Math.min(100, Math.max(0, Math.round(Number(event.target.value) || 0))))
            }
          />
        </Field>
      ) : chosen === 'clean_area' ? (
        <Field label="清扫房间或区域（多个用顿号或逗号隔开）">
          <Input
            aria-label="联动参数值"
            maxLength={100}
            placeholder="比如：餐厅、厨房"
            value={areasText}
            onChange={(event) => setAreasText(event.target.value)}
          />
        </Field>
      ) : null}
      <div>
        <Button
          type="submit"
          className="min-h-11"
          disabled={
            create.isPending ||
            !name.trim() ||
            !keyword.trim() ||
            !chosen ||
            (chosen === 'clean_area' && !cleanAreas.length)
          }
        >
          建这条联动
        </Button>
      </div>
    </form>
  );
}

export function SmartHomeLinksPanel() {
  const links = useSmartHomeLinks();
  const states = useSmartHomeStates();
  const all = states.data?.devices ?? [];
  const names = new Map(all.map((device) => [device.id, device.displayName]));
  const controllable = all
    .filter((device) => device.controllable && smartHomeLinkActionsFor(device.primaryDomain).length > 0)
    .map(({ id, displayName, primaryDomain }) => ({ id, displayName, primaryDomain }));

  return (
    <Panel title="小管家 → Home Assistant" grow={false}>
      <p className="px-3.5 pt-3 text-[12px] leading-relaxed text-ink-soft">
        家务打勾、厨房整餐做完、日程快开始时让设备动一下。HA 连不上时家务、做饭和日程照常，只在家庭动态里记一句；同一次只跑一次。
      </p>
      <QueryFrame query={links} skeleton={<div className="p-3"><ListSkeleton rows={2} /></div>}>
        {links.data?.length ? (
          <ul className="mt-2">
            {links.data.map((link) => (
              <LinkRow
                key={link.id}
                link={link}
                deviceName={(link.targetDeviceId && names.get(link.targetDeviceId)) || `${link.targetEntityId}（设备已不在白名单）`}
              />
            ))}
          </ul>
        ) : (
          <EmptyState emoji="🔗" title="还没有联动" hint="比如「打扫」打勾后让扫地机开扫，晚餐做完后扫餐厅，电影夜开始前关窗帘" />
        )}
      </QueryFrame>
      <NewLinkForm key={controllable.map((device) => device.id).join(',')} devices={controllable} />
    </Panel>
  );
}
