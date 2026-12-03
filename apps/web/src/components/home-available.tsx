import type { ShelfModuleKey } from '@family/contracts';
import type { NavSegment } from '../lib/nav';
import { Button } from './ui';
import { SoftLink } from './soft-link';
import { domainTint, NavIcon } from './nav-icon';

const descriptions: Record<ShelfModuleKey, string> = {
  recipes: '收好家人爱吃的菜和做法',
  reminders: '重要的事，到时提醒',
  polls: '一起商量，投票做决定',
  inventory: '记住家里有什么、放在哪里',
  assets: '收好家电档案和维护安排',
  finance: '一起记账，照看家庭收支',
  points: '用积分记录付出，兑换小奖励',
  guests: '安排来访，照顾客人的偏好',
  'smart-home': '扫地机、窗帘、洗衣机这些常用设备，在这儿看一眼',
  'external-access': '通过 Tailscale 查看外部访问节点、家人设备和密钥到期提醒',
  locations: '东西放在哪个柜子，记一下就不用翻箱倒柜',
  media: '收好想看的片，一起挑一部',
  travel: '安排出行，出发前对一遍清单',
  memories: '留下值得记住的家庭时刻',
  knowledge: '家里的说明与经验，随时找得到',
  activity: '看看家里最近发生了什么',
  assistant: '用一句话请小管家帮忙',
};

export function HomeAvailable({
  segment,
  hidden,
  manager,
  busy,
  onEnable,
}: {
  segment: NavSegment & { key: ShelfModuleKey };
  hidden: boolean;
  manager: boolean;
  busy: boolean;
  onEnable: () => void;
}) {
  return (
    <div data-home-available={segment.key} className="flex items-center gap-3.5 px-4 py-3.5 transition-colors duration-150 hover:bg-muted/30">
      <span
        aria-hidden="true"
        className={`grid size-9.5 shrink-0 place-items-center rounded-[11px] ${domainTint(segment.key)}`}
      >
        <NavIcon name={segment.key} size={18} />
      </span>
      <div className="min-w-0 flex-1">
        <p className="flex items-center gap-2 text-sm font-medium text-ink">
          <span>{segment.label}</span>
          {hidden ? (
            <span className="rounded-full bg-muted px-2 py-0.5 text-[11px] font-normal text-ink-soft">已收起</span>
          ) : null}
        </p>
        <p className="mt-0.5 text-xs leading-5 text-ink-soft">{descriptions[segment.key]}</p>
      </div>
      {manager ? (
        <Button variant="outline" className="min-h-11 shrink-0 rounded-full px-3.5 text-[13px]" disabled={busy} onClick={onEnable}>
          {hidden ? '重新开启' : '开启'}
        </Button>
      ) : (
        <SoftLink
          to={segment.path!}
          className="flex min-h-11 shrink-0 items-center rounded-full border border-border/85 bg-surface px-3.5 text-[13px] font-medium text-accent transition-colors duration-150 hover:bg-accent-soft"
        >
          去看看
        </SoftLink>
      )}
    </div>
  );
}
