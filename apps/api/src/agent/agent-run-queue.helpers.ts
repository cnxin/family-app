import {
  BadRequestException, ConflictException, ForbiddenException, NotFoundException, ServiceUnavailableException,
} from '@nestjs/common';
import { DataSource, Repository } from 'typeorm';
import { isUniqueViolation } from '@family/shared';
import { JwtUser } from '../auth/jwt.guard';
import { agentDataKey } from '../common/config';
import {
  AgentConversation, AgentMemberChannel, AgentMemberProfile, AgentMessage, AgentRun, AgentRuntimeKind, AgentSetting,
} from '../entities';
import { decryptAgentContent, encryptAgentContent } from './agent.crypto';
import {
  ensureChannelConversation, findRetryInputMessage, requireAgentConversation, resolveAllowedAgentTools,
} from './agent-conversations.helpers';
import { tier2Quota } from './agent-quota';
import {
  ensureAgentProfile, ensureAgentSettings, isRetryableRunStatus, presentAgentRun, tier2OpenForUser,
} from './agent-settings.helpers';
import { AGENT_MEMORY_TOOLS, AGENT_TOOL_AUTHORIZATION_TTL_MS, AgentRuntime } from './agent.types';

export interface AgentRunQueueDeps {
  dataSource: DataSource;
  settings: Repository<AgentSetting>;
  profiles: Repository<AgentMemberProfile>;
  conversations: Repository<AgentConversation>;
  messages: Repository<AgentMessage>;
  runs: Repository<AgentRun>;
  channels: Repository<AgentMemberChannel>;
  resolveRuntime: (kind: AgentRuntimeKind) => AgentRuntime;
  dispatch: (run: AgentRun, content: string) => void;
}

export function assertAgentReady(
  setting: AgentSetting,
  profile: AgentMemberProfile,
  user: JwtUser,
) {
  if (!setting.enabled || !tier2OpenForUser(setting, user)) {
    throw new ForbiddenException('家庭小管家当前未启用');
  }
  if (!profile.enabled) throw new ForbiddenException('你的小管家当前未启用');
  if (!agentDataKey()) throw new ServiceUnavailableException('对话加密尚未配置');
}

async function createQueuedRun(
  manager: DataSource['manager'],
  deps: AgentRunQueueDeps,
  setting: AgentSetting,
  fields: {
    householdId: string;
    conversationId: string;
    requestedByMemberId: string;
    agentProfileId: string;
    clientRequestId: string;
    allowedTools: string[];
    retryOfRunId?: string;
  },
) {
  const runs = manager.getRepository(AgentRun);
  return runs.save(
    runs.create({
      ...fields,
      runtimeKind: setting.runtimeKind,
      runtimeVersion: deps.resolveRuntime(setting.runtimeKind).version,
      modelAlias: setting.modelAlias,
      authorizationExpiresAt: new Date(Date.now() + AGENT_TOOL_AUTHORIZATION_TTL_MS),
      startedAt: null,
      cancelRequestedAt: null,
      inputTokens: null,
      outputTokens: null,
      estimatedCost: null,
      ...(await tier2Quota(manager, setting, fields.householdId)),
    }),
  );
}

export async function queueAppConversationRun(
  deps: AgentRunQueueDeps,
  conversationId: string,
  message: string,
  clientRequestId: string,
  user: JwtUser,
) {
  const content = message.trim();
  const key = clientRequestId.trim();
  const setting = await ensureAgentSettings(deps.settings, user);
  const profile = await ensureAgentProfile(deps.profiles, user);
  assertAgentReady(setting, profile, user);
  const conversation = await requireAgentConversation(
    deps.conversations,
    conversationId,
    user,
    true,
  );
  const allowedTools = await resolveAllowedAgentTools(
    deps.dataSource,
    [
      ...setting.readToolsEnabled,
      ...setting.proposalToolsEnabled,
      ...(profile.memoryEnabled ? AGENT_MEMORY_TOOLS : []),
    ],
    user,
  );
  const existing = await deps.runs.findOneBy({
    householdId: user.householdId,
    clientRequestId: key,
  });
  if (existing) {
    if (
      existing.conversationId !== conversationId ||
      existing.requestedByMemberId !== user.memberId
    ) {
      throw new ConflictException('请求幂等键已用于其他对话');
    }
    return presentAgentRun(existing);
  }

  let run: AgentRun;
  try {
    run = await deps.dataSource.transaction(async (manager) => {
      const created = await createQueuedRun(manager, deps, setting, {
        householdId: user.householdId,
        conversationId: conversation.id,
        requestedByMemberId: user.memberId,
        agentProfileId: profile.id,
        clientRequestId: key,
        allowedTools,
      });
      const encrypted = encryptAgentContent(content, user.householdId, conversation.id);
      if (encrypted) {
        await manager.getRepository(AgentMessage).save(
          manager.getRepository(AgentMessage).create({
            householdId: user.householdId,
            conversationId: conversation.id,
            memberId: user.memberId,
            runId: created.id,
            role: 'user',
            ...encrypted,
          }),
        );
      }
      await manager.getRepository(AgentConversation).update(
        conversation.id,
        conversation.title === '新对话'
          ? { title: content.slice(0, 36) }
          : { updatedAt: new Date() },
      );
      return created;
    });
  } catch (error) {
    if (isUniqueViolation(error)) {
      const duplicate = await deps.runs.findOneBy({
        householdId: user.householdId,
        clientRequestId: key,
      });
      if (duplicate) return presentAgentRun(duplicate);
    }
    throw error;
  }
  deps.dispatch(run, content);
  return presentAgentRun(run);
}

export async function queueChannelConversationRun(
  deps: AgentRunQueueDeps,
  channel: AgentMemberChannel,
  externalThreadRef: string,
  message: string,
  clientRequestId: string,
) {
  const content = message.trim();
  const key = clientRequestId.trim();
  if (!content || content.length > 2000) throw new BadRequestException('消息内容无效');
  if (!key || key.length > 180) throw new BadRequestException('请求幂等键无效');
  const member = channel.member;
  const user: JwtUser = {
    sub: member.accountId ?? member.id,
    accountId: member.accountId ?? member.id,
    memberId: member.id,
    householdId: channel.householdId,
    sid: `agent-channel:${channel.id}`,
    name: member.name,
    role: member.role,
  };
  const setting = await ensureAgentSettings(deps.settings, user);
  const profile = await ensureAgentProfile(deps.profiles, user);
  assertAgentReady(setting, profile, user);
  const conversation = await ensureChannelConversation(
    deps.conversations,
    channel,
    profile,
    externalThreadRef,
    setting.retentionDays,
  );
  const channelTools = await resolveAllowedAgentTools(
    deps.dataSource,
    [...setting.readToolsEnabled],
    user,
  );
  const existing = await deps.runs.findOneBy({
    householdId: channel.householdId,
    clientRequestId: key,
  });
  if (existing) {
    if (
      existing.conversationId !== conversation.id ||
      existing.requestedByMemberId !== member.id
    ) {
      throw new ConflictException('请求幂等键已用于其他消息渠道会话');
    }
    return presentAgentRun(existing);
  }

  let run: AgentRun;
  try {
    run = await deps.dataSource.transaction(async (manager) => {
      const created = await createQueuedRun(manager, deps, setting, {
        householdId: channel.householdId,
        conversationId: conversation.id,
        requestedByMemberId: member.id,
        agentProfileId: profile.id,
        clientRequestId: key,
        allowedTools: channelTools,
      });
      const encrypted = encryptAgentContent(content, channel.householdId, conversation.id);
      if (encrypted) {
        await manager.getRepository(AgentMessage).save(
          manager.getRepository(AgentMessage).create({
            householdId: channel.householdId,
            conversationId: conversation.id,
            memberId: member.id,
            runId: created.id,
            role: 'user',
            ...encrypted,
          }),
        );
      }
      return created;
    });
  } catch (error) {
    if (isUniqueViolation(error)) {
      const duplicate = await deps.runs.findOneBy({
        householdId: channel.householdId,
        clientRequestId: key,
      });
      if (duplicate) return presentAgentRun(duplicate);
    }
    throw error;
  }
  deps.dispatch(run, content);
  return presentAgentRun(run);
}

export async function readChannelRunResult(
  deps: AgentRunQueueDeps,
  runId: string,
  channelId: string,
) {
  const channel = await deps.channels.findOneBy({ id: channelId });
  if (!channel) throw new NotFoundException('消息渠道绑定不存在');
  const run = await deps.runs.findOneBy({
    id: runId,
    householdId: channel.householdId,
    requestedByMemberId: channel.memberId,
  });
  if (!run) throw new NotFoundException('智能体运行不存在');
  const conversation = await deps.conversations.findOneBy({
    id: run.conversationId,
    householdId: channel.householdId,
    channelId: channel.id,
  });
  if (!conversation) throw new ForbiddenException('智能体运行不属于此消息渠道');
  const latest = await deps.messages.findOne({
    where: {
      conversationId: conversation.id,
      householdId: channel.householdId,
      role: 'assistant',
      runId,
    },
    order: { createdAt: 'DESC' },
  });
  let content: string | null = null;
  if (latest) {
    try {
      content = decryptAgentContent(
        latest.contentCiphertext,
        latest.contentNonce,
        latest.householdId,
        latest.conversationId,
      );
    } catch {
      content = null;
    }
  }
  return { ...presentAgentRun(run), content, readOnly: true };
}

export async function retryAppConversationRun(
  deps: AgentRunQueueDeps,
  runId: string,
  clientRequestId: string,
  user: JwtUser,
) {
  const key = clientRequestId.trim();
  const original = await deps.runs.findOneBy({
    id: runId,
    householdId: user.householdId,
    requestedByMemberId: user.memberId,
  });
  if (!original) throw new NotFoundException('智能体运行不存在');
  if (!isRetryableRunStatus(original)) {
    throw new ConflictException('这次回答当前不能重试');
  }
  const conversation = await requireAgentConversation(
    deps.conversations,
    original.conversationId,
    user,
    true,
  );
  const setting = await ensureAgentSettings(deps.settings, user);
  const profile = await ensureAgentProfile(deps.profiles, user);
  assertAgentReady(setting, profile, user);
  const inputMessage = await findRetryInputMessage(
    deps.runs,
    deps.messages,
    original,
    user,
  );
  const content = inputMessage
    ? decryptAgentContent(
        inputMessage.contentCiphertext,
        inputMessage.contentNonce,
        inputMessage.householdId,
        inputMessage.conversationId,
      )
    : null;
  if (!content) throw new ConflictException('原始问题无法用于重试');

  const duplicate = await deps.runs.findOneBy({
    householdId: user.householdId,
    clientRequestId: key,
  });
  if (duplicate) {
    if (
      duplicate.retryOfRunId !== original.id ||
      duplicate.requestedByMemberId !== user.memberId
    ) {
      throw new ConflictException('请求幂等键已用于其他运行');
    }
    return presentAgentRun(duplicate, false);
  }

  const allowedTools = await resolveAllowedAgentTools(
    deps.dataSource,
    [
      ...setting.readToolsEnabled,
      ...setting.proposalToolsEnabled,
      ...(profile.memoryEnabled ? AGENT_MEMORY_TOOLS : []),
    ],
    user,
  );
  let run: AgentRun;
  try {
    run = await deps.dataSource.transaction((manager) =>
      createQueuedRun(manager, deps, setting, {
        householdId: user.householdId,
        conversationId: conversation.id,
        requestedByMemberId: user.memberId,
        agentProfileId: profile.id,
        clientRequestId: key,
        retryOfRunId: original.id,
        allowedTools,
      }),
    );
  } catch (error) {
    if (isUniqueViolation(error)) {
      const raced = await deps.runs.findOne({
        where: [
          { householdId: user.householdId, clientRequestId: key },
          { householdId: user.householdId, retryOfRunId: original.id },
        ],
        order: { createdAt: 'DESC' },
      });
      if (raced && raced.requestedByMemberId === user.memberId) {
        return presentAgentRun(raced, false);
      }
    }
    throw error;
  }
  deps.dispatch(run, content);
  return presentAgentRun(run, false);
}
