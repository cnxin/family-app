import { BadRequestException } from '@nestjs/common';
import { EntityManager } from 'typeorm';
import {
  AGENT_ACTION_TYPES,
  pluginProposals,
  type CreateCalendarEventBody,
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
import {
  calendarEventProposalSchema,
  type CalendarEventPayload,
  financeSchema,
  type FinancePayload,
  menuSchema,
  type MenuPayload,
  pollSchema,
  type PollPayload,
  type ProposalPayload,
  reminderSchema,
  type ReminderPayload,
  rewardRedemptionProposalSchema,
  type RewardRedemptionPayload,
  shoppingSchema,
  type ShoppingPayload,
  type SmartHomeCommandPayload,
  smartHomeCommandProposalSchema,
  taskSchema,
  type TaskPayload,
} from './agent-proposal-schemas';

export { buildProposalPreview } from './agent-proposal-previews';
export type {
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
};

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
    smart_home: smartHomeCommandProposalSchema,
    calendar: calendarEventProposalSchema,
    points: rewardRedemptionProposalSchema,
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
  if (proposal.actionType === 'smart_home') {
    const command = payload as SmartHomeCommandPayload;
    const saved = await facades.get('smart-home').executeCommand(
      { ...command, requestId: proposal.id },
      user,
    );
    return { module: 'smart_home', id: saved.commandId };
  }
  if (proposal.actionType === 'calendar') {
    const event = payload as CalendarEventPayload;
    const saved = await facades
      .get('calendar')
      .createEventForAgent(transaction, event as CreateCalendarEventBody, user);
    return { module: 'calendar', id: saved.id };
  }
  if (proposal.actionType === 'points') {
    const redemption = payload as RewardRedemptionPayload;
    const preview = await facades.get('points').previewRedemption(redemption, user);
    const saved = await facades.get('points').redeemForAgent(
      transaction,
      {
        rewardId: preview.rewardId,
        note: redemption.note ?? null,
        idempotencyKey: `agent-proposal:${proposal.id}`,
      },
      user,
    );
    return { module: 'points', id: saved.id };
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
