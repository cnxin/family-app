import { NotFoundException } from '@nestjs/common';
import { DataSource } from 'typeorm';
import type { CreateReminderBody } from '@family/contracts';
import type { JwtUser } from '../auth/jwt.guard';
import { AgentActionType, Household, Member } from '../entities';
import type { PluginFacadeRegistry } from '../system/plugin-facades.registry';
import type {
  CalendarEventPayload,
  FinancePayload,
  MenuPayload,
  PollPayload,
  ProposalPayload,
  ReminderPayload,
  RewardRedemptionPayload,
  ShoppingPayload,
  SmartHomeCommandPayload,
  TaskPayload,
} from './agent-proposal-schemas';

const MEAL_LABELS = {
  breakfast: '早餐',
  lunch: '午餐',
  dinner: '晚餐',
} as const;

function formatEventWindow(
  startsAt: string | null | undefined,
  endsAt: string | null | undefined,
  timeZone: string,
): string {
  if (!startsAt) return '全天';
  const fmt = new Intl.DateTimeFormat('zh-CN', {
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
    timeZone,
  });
  const start = fmt.format(new Date(startsAt));
  return endsAt ? `${start} - ${fmt.format(new Date(endsAt))}` : start;
}

export async function buildProposalPreview(
  actionType: AgentActionType,
  payload: ProposalPayload,
  user: JwtUser,
  facades: PluginFacadeRegistry,
  dataSource: DataSource,
) {
  if (actionType === 'task') {
    const task = payload as TaskPayload;
    let assigneeName = '暂不指定';
    if (task.defaultAssigneeId) {
      const member = await dataSource.getRepository(Member).findOneBy({
        id: task.defaultAssigneeId,
        householdId: user.householdId,
      });
      if (!member || member.disabledAt) {
        throw new NotFoundException('家庭成员不存在或已经停用');
      }
      assigneeName = member.name;
    }
    return {
      title: task.title,
      summary: '确认后新增一项家庭任务',
      changes: [
        { label: '日期', value: task.startsOn },
        {
          label: '重复',
          value:
            task.recurrence && task.recurrence !== 'once'
              ? `每 ${task.repeatInterval ?? 1} 个${task.recurrence}`
              : '仅一次',
        },
        { label: '负责人', value: assigneeName },
        { label: '积分', value: String(task.rewardPoints ?? 0) },
      ],
      targetPath: `/tasks?date=${task.startsOn}`,
    };
  }
  if (actionType === 'reminder') {
    const reminder = payload as ReminderPayload;
    const { source, recipientNames } = await facades
      .get('reminders')
      .previewSource(reminder as CreateReminderBody, user);
    return {
      title: source.title,
      summary: '确认后为现有家庭事项新增提醒',
      changes: [
        { label: '提醒时间', value: reminder.remindAt },
        { label: '接收成员', value: recipientNames.join('、') },
        { label: '关联事项', value: source.title },
      ],
      targetPath: source.targetPath,
    };
  }
  if (actionType === 'poll') {
    const poll = payload as PollPayload;
    return {
      title: poll.title,
      summary: `确认后发起含 ${poll.options.length} 个选项的家庭投票`,
      changes: [
        { label: '选项', value: poll.options.map((option) => option.label).join('、') },
        {
          label: '规则',
          value: poll.voteMode === 'multiple' ? `最多选 ${poll.maxChoices ?? 2} 项` : '单选',
        },
        { label: '截止', value: poll.closesAt ?? '不设截止时间' },
      ],
      targetPath: '/polls',
    };
  }
  if (actionType === 'menu') {
    const menu = payload as MenuPayload;
    const names = await facades
      .get('menus')
      .previewOrder(user.householdId, menu.date, menu.mealType, { items: menu.items });
    return {
      title: `${menu.date} ${MEAL_LABELS[menu.mealType]}`,
      summary: `确认后向菜单加入 ${menu.items.length} 道菜`,
      changes: [{ label: '菜品与做法', value: names.join('、') }],
      targetPath: `/eat/order?date=${menu.date}&meal=${menu.mealType}`,
    };
  }
  if (actionType === 'finance') {
    const finance = payload as FinancePayload;
    const preview = await facades
      .get('finance')
      .previewTransaction({ ...finance, idempotencyKey: 'agent-preview' }, user);
    const typeLabel = { expense: '支出', income: '收入', transfer: '转账' }[finance.type];
    return {
      title: `${typeLabel}：${finance.title}`,
      summary: '确认后写入家庭共享账本；财务流水不能编辑，只能通过反向流水撤销',
      changes: [
        { label: '金额', value: `¥${finance.amount.toFixed(2)}` },
        { label: '日期', value: finance.occurredOn },
        {
          label: '账户',
          value: preview.toAccount
            ? `${preview.account.name} → ${preview.toAccount.name}`
            : preview.account.name,
        },
        { label: '分类', value: preview.category?.name ?? '账户间转账' },
      ],
      targetPath: '/finance',
      warning: '这是家庭共享账本，确认后所有有财务权限的家庭成员均可查看。',
    };
  }
  if (actionType === 'smart_home') {
    const command = payload as SmartHomeCommandPayload;
    const preview = await facades.get('smart-home').previewCommand(command, user);
    return {
      title: `${preview.deviceName}：${preview.actionLabel}${preview.valueLabel ? `（${preview.valueLabel}）` : ''}`,
      summary: '确认后向 Home Assistant 发送控制指令并记入智能家居操作审计',
      changes: [
        { label: '目标设备', value: preview.deviceName },
        ...(preview.room ? [{ label: '所在房间', value: preview.room }] : []),
        {
          label: '执行动作',
          value: preview.valueLabel
            ? `${preview.actionLabel}（${preview.valueLabel}）`
            : preview.actionLabel,
        },
        ...(command.entityId && command.entityId !== preview.entityId
          ? [{ label: '目标实体', value: preview.entityId }]
          : []),
      ],
      targetPath: preview.targetPath,
      warning: '确认后会立即控制家里的真实设备，请核对设备与参数无误。',
    };
  }
  if (actionType === 'calendar') {
    const event = payload as CalendarEventPayload;
    const household = await dataSource
      .getRepository(Household)
      .findOneBy({ id: user.householdId });
    const timeLabel = formatEventWindow(
      event.startsAt,
      event.endsAt,
      household?.timezone ?? 'Asia/Shanghai',
    );
    return {
      title: event.title,
      summary: '确认后在家庭共享日历中新增日程安排',
      changes: [
        { label: '日期', value: event.date },
        { label: '时间', value: timeLabel },
        ...(event.note ? [{ label: '备注', value: event.note }] : []),
      ],
      targetPath: `/schedule/calendar?date=${event.date}`,
    };
  }
  if (actionType === 'points') {
    const redemption = payload as RewardRedemptionPayload;
    const preview = await facades.get('points').previewRedemption(redemption, user);
    return {
      title: `兑换「${preview.rewardName}」`,
      summary: '确认后扣除对应积分并提交兑换申请，等待家庭管理员核销确认',
      changes: [
        { label: '奖励名称', value: preview.rewardName },
        { label: '消耗积分', value: `${preview.cost} 分` },
        {
          label: '兑换后余额',
          value: `${preview.currentBalance} 分 → ${preview.afterBalance} 分`,
        },
        ...(preview.stockRemaining !== null
          ? [{ label: '兑换后剩余库存', value: `${preview.stockRemaining} 件` }]
          : []),
        ...(preview.note ? [{ label: '备注', value: preview.note }] : []),
      ],
      targetPath: '/house/points?tab=redemptions',
    };
  }
  const shopping = payload as ShoppingPayload;
  return {
    title: `${shopping.date} 购物清单`,
    summary: `确认后新增 ${shopping.items.length} 个手动购物项，不会直接修改库存`,
    changes: [
      {
        label: '新增项目',
        value: shopping.items
          .map((item) => `${item.customName}${item.totalQty ? ` ${item.totalQty}${item.unit ?? ''}` : ''}`)
          .join('、'),
      },
    ],
    targetPath: `/shopping?date=${shopping.date}`,
    warning: '自由名称购物项需要在购物页明确关联库存后，才能确认入库。',
  };
}
