import { BadRequestException, NotFoundException } from '@nestjs/common';
import { z } from 'zod';
import { DataSource, EntityManager } from 'typeorm';
import {
  AGENT_ACTION_TYPES,
  pluginProposals,
  type CreatePollBody,
  type CreateReminderBody,
  type CreateTaskBody,
} from '@family/contracts';
import { assertCapability } from '../auth/capabilities';
import { JwtUser } from '../auth/jwt.guard';
import { fingerprint as proposalFingerprint } from '../common/fingerprint';
import {
  AgentActionProposal,
  AgentActionType,
  Member,
} from '../entities';
import {
  PluginFacadeRegistry,
  toPluginTransaction,
} from '../system/plugin-facades.registry';
import { AgentProposalToolName } from './agent.types';

const dateOnly = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);
const optionalText = (max: number) => z.string().trim().max(max).optional();

const taskSchema = z
  .object({
    title: z.string().trim().min(1).max(120),
    note: optionalText(1000).nullable(),
    startsOn: dateOnly,
    recurrence: z.enum(['once', 'daily', 'weekly', 'monthly']).optional(),
    repeatInterval: z.number().int().min(1).max(365).optional(),
    endsOn: dateOnly.optional().nullable(),
    defaultAssigneeId: z.string().uuid().optional().nullable(),
    rewardPoints: z.number().int().min(0).max(10_000).optional(),
  })
  .strict();

const reminderSchema = z
  .object({
    sourceModule: z.enum([
      'menu',
      'task',
      'calendar',
      'poll',
      'maintenance',
      'travel',
    ]),
    sourceId: z.string().uuid(),
    occurrenceDate: dateOnly.optional().nullable(),
    remindAt: z.string().datetime({ offset: true }),
    recipientIds: z.array(z.string().uuid()).min(1).max(20),
  })
  .strict();

const pollSchema = z
  .object({
    title: z.string().trim().min(1).max(120),
    description: optionalText(1000).nullable(),
    category: z
      .enum(['general', 'meal', 'activity', 'movie', 'shopping'])
      .optional(),
    voteMode: z.enum(['single', 'multiple']).optional(),
    maxChoices: z.number().int().min(1).max(12).optional(),
    closesAt: z.string().datetime({ offset: true }).optional().nullable(),
    options: z
      .array(
        z
          .object({
            label: z.string().trim().min(1).max(120),
            description: optionalText(500).nullable(),
          })
          .strict(),
      )
      .min(2)
      .max(12),
  })
  .strict();

const menuSchema = z
  .object({
    date: dateOnly,
    mealType: z.enum(['breakfast', 'lunch', 'dinner']),
    items: z
      .array(
        z
          .object({
            dishId: z.string().uuid(),
            recipeVariantId: z.string().uuid().optional(),
            note: optionalText(200),
          })
          .strict(),
      )
      .min(1)
      .max(12),
  })
  .strict();

const shoppingSchema = z
  .object({
    date: dateOnly,
    items: z
      .array(
        z
          .object({
            customName: z.string().trim().min(1).max(120),
            totalQty: z.number().positive().max(99_999).optional(),
            unit: optionalText(32),
          })
          .strict(),
      )
      .min(1)
      .max(20),
  })
  .strict();

const financeSchema = z
  .object({
    type: z.enum(['expense', 'income', 'transfer']),
    amount: z.number().positive().max(999_999_999_999.99),
    accountId: z.string().uuid(),
    toAccountId: z.string().uuid().optional().nullable(),
    categoryId: z.string().uuid().optional().nullable(),
    title: z.string().trim().min(1).max(120),
    note: optionalText(1000).nullable(),
    occurredOn: dateOnly,
  })
  .strict();

export type TaskPayload = z.infer<typeof taskSchema>;
export type ReminderPayload = z.infer<typeof reminderSchema>;
export type PollPayload = z.infer<typeof pollSchema>;
export type MenuPayload = z.infer<typeof menuSchema>;
export type ShoppingPayload = z.infer<typeof shoppingSchema>;
export type FinancePayload = z.infer<typeof financeSchema>;
export type ProposalPayload =
  | TaskPayload
  | ReminderPayload
  | PollPayload
  | MenuPayload
  | ShoppingPayload
  | FinancePayload;

export type SingleAgentProposalToolName = Exclude<
  AgentProposalToolName,
  'propose_plan'
>;
export type GroupedAgentProposalToolName = SingleAgentProposalToolName;

const PLUGIN_PROPOSALS = pluginProposals();

export const TYPE_BY_TOOL = Object.fromEntries(
  PLUGIN_PROPOSALS.map((proposal) => [proposal.tool, proposal.actionType]),
) as Record<SingleAgentProposalToolName, AgentActionType>;

export const TOOL_BY_TYPE = Object.fromEntries(
  Object.entries(TYPE_BY_TOOL).map(([tool, type]) => [type, tool]),
) as Record<AgentActionType, SingleAgentProposalToolName>;

export const ACTION_LABELS = Object.fromEntries(
  PLUGIN_PROPOSALS.map((proposal) => [proposal.actionType, proposal.label]),
) as Record<AgentActionType, string>;

const UNGROUPED = new Set<string>(
  PLUGIN_PROPOSALS.filter((proposal) => !proposal.grouped).map(
    (proposal) => proposal.actionType,
  ),
);
export const GROUPABLE_ACTION_TYPES: readonly AgentActionType[] =
  AGENT_ACTION_TYPES.filter((type) => !UNGROUPED.has(type));

const MEAL_LABELS = {
  breakfast: '早餐',
  lunch: '午餐',
  dinner: '晚餐',
} as const;

export function fingerprint(actionType: AgentActionType, payload: ProposalPayload) {
  return proposalFingerprint({ actionType, payload });
}

export function parsePayload(actionType: AgentActionType, value: unknown) {
  const schema = {
    task: taskSchema,
    reminder: reminderSchema,
    poll: pollSchema,
    menu: menuSchema,
    shopping: shoppingSchema,
    finance: financeSchema,
  }[actionType];
  const result = schema.safeParse(value);
  if (!result.success) {
    throw new BadRequestException('操作提案参数无效或包含未开放字段');
  }
  return result.data as ProposalPayload;
}

export function currentUser(member: Member, user: JwtUser): JwtUser {
  return {
    ...user,
    memberId: member.id,
    householdId: member.householdId,
    name: member.name,
    role: member.role,
  };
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

export async function executeProposalPayload(
  proposal: AgentActionProposal,
  user: JwtUser,
  manager: EntityManager,
  facades: PluginFacadeRegistry,
) {
  const payload = parsePayload(proposal.actionType, proposal.payload);
  const transaction = toPluginTransaction(manager);
  if (proposal.actionType === 'task') {
    return {
      module: 'task',
      id: await facades.get('tasks').createTask(transaction, payload as CreateTaskBody, user),
    };
  }
  if (proposal.actionType === 'reminder') {
    return {
      module: 'reminder',
      id: await facades
        .get('reminders')
        .createReminder(transaction, payload as CreateReminderBody, user),
    };
  }
  if (proposal.actionType === 'poll') {
    return {
      module: 'poll',
      id: await facades.get('polls').createPoll(transaction, payload as CreatePollBody, user),
    };
  }
  if (proposal.actionType === 'menu') {
    const menu = payload as MenuPayload;
    return {
      module: 'menu',
      id: await facades
        .get('menus')
        .addItemsForAgent(transaction, menu.date, menu.mealType, { items: menu.items }, user),
    };
  }
  if (proposal.actionType === 'finance') {
    const finance = payload as FinancePayload;
    const saved = await facades.get('finance').createTransaction(
      transaction,
      { ...finance, idempotencyKey: `agent-proposal:${proposal.id}` },
      user,
      { sourceType: 'agent', sourceId: proposal.id },
    );
    return { module: 'finance', id: saved.id };
  }
  assertCapability(user, 'manage_shopping');
  const shopping = payload as ShoppingPayload;
  const saved: { id: string }[] = [];
  for (const item of shopping.items) {
    saved.push(
      await facades
        .get('shopping')
        .addManualItem(transaction, user.householdId, { date: shopping.date, ...item }),
    );
  }
  return { module: 'shopping', id: saved[0].id };
}
