import { ConflictException, NotFoundException } from '@nestjs/common';
import { createHash } from 'node:crypto';
import { DataSource, Repository } from 'typeorm';
import { isUniqueViolation } from '@family/shared';
import { hasCapability, type Capability } from '../auth/capabilities';
import { JwtUser } from '../auth/jwt.guard';
import {
  AgentConversation,
  AgentMemberChannel,
  AgentMemberProfile,
  AgentMessage,
  AgentRun,
  AgentToolEvent,
} from '../entities';
import { AgentProposalsService } from './agent-proposals.service';
import { presentAgentRun } from './agent-settings.helpers';
import { decryptAgentContent } from './agent.crypto';
import { modulesTurnedOff, toolAccess } from './tool-access';

export async function resolveAllowedAgentTools(
  dataSource: DataSource,
  candidates: readonly string[],
  user: JwtUser,
) {
  const off = await modulesTurnedOff(dataSource, user.householdId);
  const can = (capability: string) => hasCapability(user, capability as Capability);
  return candidates.filter((tool) => toolAccess(tool, off, can) === 'ok');
}

export async function expireOldAgentConversations(
  conversations: Repository<AgentConversation>,
  user: JwtUser,
) {
  await conversations
    .createQueryBuilder()
    .update()
    .set({ status: 'expired' })
    .where('"householdId" = :householdId', { householdId: user.householdId })
    .andWhere('"createdByMemberId" = :memberId', { memberId: user.memberId })
    .andWhere('"status" = :status', { status: 'active' })
    .andWhere('"expiresAt" <= now()')
    .execute();
}

export async function requireAgentConversation(
  conversations: Repository<AgentConversation>,
  id: string,
  user: JwtUser,
  requireActive: boolean,
) {
  const conversation = await conversations.findOneBy({
    id,
    householdId: user.householdId,
    createdByMemberId: user.memberId,
  });
  if (!conversation) throw new NotFoundException('对话不存在');
  if (conversation.expiresAt.getTime() <= Date.now()) {
    if (conversation.status !== 'expired') {
      await conversations.update(conversation.id, { status: 'expired' });
    }
    throw new NotFoundException('对话已过期');
  }
  if (requireActive && conversation.status !== 'active') {
    throw new ConflictException('这个对话已经结束');
  }
  return conversation;
}

export async function presentConversationSummary(
  runs: Repository<AgentRun>,
  conversation: AgentConversation,
) {
  const latestRun = await runs.findOne({
    where: { conversationId: conversation.id },
    order: { createdAt: 'DESC' },
  });
  return {
    id: conversation.id,
    title: conversation.title,
    status: conversation.status,
    expiresAt: conversation.expiresAt,
    createdAt: conversation.createdAt,
    updatedAt: conversation.updatedAt,
    latestRun: latestRun ? presentAgentRun(latestRun) : null,
  };
}

function decryptToolPresentation(event: AgentToolEvent, conversationId: string) {
  if (!event.presentationCiphertext || !event.presentationNonce) return null;
  try {
    const content = decryptAgentContent(
      event.presentationCiphertext,
      event.presentationNonce,
      event.householdId,
      conversationId,
    );
    return content ? (JSON.parse(content) as Record<string, unknown>) : null;
  } catch {
    return null;
  }
}

export async function loadConversationDetail(
  deps: {
    conversations: Repository<AgentConversation>;
    runs: Repository<AgentRun>;
    messages: Repository<AgentMessage>;
    toolEvents: Repository<AgentToolEvent>;
    proposals: AgentProposalsService;
  },
  id: string,
  user: JwtUser,
) {
  const conversation = await requireAgentConversation(deps.conversations, id, user, false);
  const runs = await deps.runs.find({
    where: {
      conversationId: conversation.id,
      householdId: user.householdId,
      requestedByMemberId: user.memberId,
    },
    order: { createdAt: 'DESC' },
    take: 50,
  });
  const messages = await deps.messages.find({
    where: {
      conversationId: conversation.id,
      householdId: user.householdId,
    },
    order: { createdAt: 'ASC' },
    take: 100,
  });
  const runIds = runs.map((run) => run.id);
  const [toolEvents, linkedMessages, retries] = runIds.length
    ? await Promise.all([
        deps.toolEvents
          .createQueryBuilder('event')
          .where('event.householdId = :householdId', { householdId: user.householdId })
          .andWhere('event.runId IN (:...runIds)', { runIds })
          .orderBy('event.startedAt', 'ASC')
          .getMany(),
        deps.messages
          .createQueryBuilder('message')
          .select('message.runId', 'runId')
          .where('message.householdId = :householdId', { householdId: user.householdId })
          .andWhere('message.conversationId = :conversationId', {
            conversationId: conversation.id,
          })
          .andWhere('message.role = :role', { role: 'user' })
          .andWhere('message.runId IN (:...runIds)', { runIds })
          .getRawMany<{ runId: string }>(),
        deps.runs
          .createQueryBuilder('run')
          .select('run.retryOfRunId', 'retryOfRunId')
          .where('run.householdId = :householdId', { householdId: user.householdId })
          .andWhere('run.retryOfRunId IN (:...runIds)', { runIds })
          .getRawMany<{ retryOfRunId: string }>(),
      ])
    : [[], [], []];
  const linkedRunIds = new Set(linkedMessages.map((entry) => entry.runId));
  const retriedRunIds = new Set(retries.map((entry) => entry.retryOfRunId));
  const retryParents = new Map(
    runs.flatMap((run) => (run.retryOfRunId ? [[run.id, run.retryOfRunId] as const] : [])),
  );
  const hasLinkedInput = (runId: string) => {
    let current: string | undefined = runId;
    const visited = new Set<string>();
    while (current && !visited.has(current)) {
      if (linkedRunIds.has(current)) return true;
      visited.add(current);
      current = retryParents.get(current);
    }
    return false;
  };
  const proposals = await deps.proposals.listForConversation(runIds, user);
  return {
    ...(await presentConversationSummary(deps.runs, conversation)),
    messages: messages.flatMap((message) => {
      try {
        const content = decryptAgentContent(
          message.contentCiphertext,
          message.contentNonce,
          message.householdId,
          message.conversationId,
        );
        return content
          ? [
              {
                id: message.id,
                runId: message.runId,
                role: message.role,
                content,
                createdAt: message.createdAt,
              },
            ]
          : [];
      } catch {
        return [];
      }
    }),
    runs: runs.map((run) =>
      presentAgentRun(run, hasLinkedInput(run.id) && !retriedRunIds.has(run.id)),
    ),
    toolEvents: toolEvents.map((event) => ({
      id: event.id,
      runId: event.runId,
      toolName: event.toolName,
      status: event.status,
      startedAt: event.startedAt,
      finishedAt: event.finishedAt,
      presentation: decryptToolPresentation(event, conversation.id),
    })),
    proposals,
  };
}

export async function findRetryInputMessage(
  runs: Repository<AgentRun>,
  messages: Repository<AgentMessage>,
  run: AgentRun,
  user: JwtUser,
) {
  let current: AgentRun | null = run;
  const visited = new Set<string>();
  while (current && !visited.has(current.id)) {
    visited.add(current.id);
    const message = await messages.findOneBy({
      householdId: user.householdId,
      conversationId: run.conversationId,
      runId: current.id,
      role: 'user',
    });
    if (message) return message;
    current = current.retryOfRunId
      ? await runs.findOneBy({
          id: current.retryOfRunId,
          householdId: user.householdId,
          requestedByMemberId: user.memberId,
        })
      : null;
  }
  return null;
}

export async function ensureChannelConversation(
  conversations: Repository<AgentConversation>,
  channel: AgentMemberChannel,
  profile: AgentMemberProfile,
  externalThreadRef: string,
  retentionDays: number,
) {
  const externalThreadRefHash = createHash('sha256')
    .update(`${channel.id}\u0000${externalThreadRef}`, 'utf8')
    .digest('hex');
  let conversation = await conversations.findOneBy({
    householdId: channel.householdId,
    channelId: channel.id,
    externalThreadRefHash,
  });
  const expiresAt = new Date(Date.now() + retentionDays * 86_400_000);
  if (!conversation) {
    try {
      conversation = await conversations.save(
        conversations.create({
          householdId: channel.householdId,
          createdByMemberId: channel.member.id,
          agentProfileId: profile.id,
          source: 'channel',
          channelId: channel.id,
          externalThreadRefHash,
          title: `${channel.platform} 对话`,
          status: 'active',
          expiresAt,
        }),
      );
    } catch (error) {
      if (!isUniqueViolation(error)) throw error;
      conversation = await conversations.findOneBy({
        householdId: channel.householdId,
        channelId: channel.id,
        externalThreadRefHash,
      });
    }
  }
  if (!conversation) throw new ConflictException('无法创建消息渠道会话');
  if (conversation.expiresAt.getTime() <= Date.now()) {
    await conversations.update(conversation.id, {
      status: 'active',
      expiresAt,
      updatedAt: new Date(),
    });
    conversation.status = 'active';
    conversation.expiresAt = expiresAt;
  } else if (conversation.status !== 'active') {
    throw new ConflictException('消息渠道会话已经结束');
  }
  return conversation;
}
