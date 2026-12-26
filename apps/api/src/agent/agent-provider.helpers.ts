import {
  BadRequestException,
  ConflictException,
} from '@nestjs/common';
import { Repository } from 'typeorm';
import { listModels, ProviderError } from '@family/agent-core';
import { isUniqueViolation } from '@family/shared';
import { JwtUser } from '../auth/jwt.guard';
import {
  AgentMemberProfile,
  AgentResponseStyle,
  AgentSetting,
} from '../entities';
import {
  openAICompatibleProvider,
  settingProviderConfig,
  settingProviderEndpoint,
} from './native/provider-factory';
import {
  ensureAgentSettings,
  presentAgentSettings,
} from './agent-settings.helpers';

export interface UpdateAgentProfileInput {
  enabled?: boolean;
  assistantName?: string;
  responseStyle?: AgentResponseStyle;
  memoryEnabled?: boolean;
  memorySuggestionEnabled?: boolean;
  proactiveRoutinesEnabled?: boolean;
  expectedVersion: number;
}

function sanitizeAssistantName(value: string) {
  return value.replace(/\p{Cc}/gu, '').trim();
}

export function presentAgentProfile(profile: AgentMemberProfile) {
  return {
    id: profile.id,
    memberId: profile.memberId,
    enabled: profile.enabled,
    assistantName: profile.assistantName,
    responseStyle: profile.responseStyle,
    memoryEnabled: profile.memoryEnabled,
    memorySuggestionEnabled: profile.memorySuggestionEnabled,
    proactiveRoutinesEnabled: profile.proactiveRoutinesEnabled,
    version: profile.version,
    createdAt: profile.createdAt,
    updatedAt: profile.updatedAt,
  };
}

export async function ensureAgentProfile(
  profiles: Repository<AgentMemberProfile>,
  user: JwtUser,
) {
  const existing = await profiles.findOneBy({
    householdId: user.householdId,
    memberId: user.memberId,
  });
  if (existing) return existing;
  try {
    return await profiles.save(
      profiles.create({
        householdId: user.householdId,
        memberId: user.memberId,
        enabled: true,
        assistantName: '小管家',
        responseStyle: 'balanced',
        memoryEnabled: true,
        memorySuggestionEnabled: false,
        proactiveRoutinesEnabled: false,
        version: 1,
      }),
    );
  } catch (error) {
    if (isUniqueViolation(error)) {
      const raced = await profiles.findOneBy({
        householdId: user.householdId,
        memberId: user.memberId,
      });
      if (raced) return raced;
    }
    throw error;
  }
}

export async function updateAgentProfileRecord(
  profiles: Repository<AgentMemberProfile>,
  input: UpdateAgentProfileInput,
  user: JwtUser,
) {
  const current = await ensureAgentProfile(profiles, user);
  if (current.version !== input.expectedVersion) {
    throw new ConflictException('小管家档案已被其他操作更新，请刷新后重试');
  }
  const assistantName =
    input.assistantName == null
      ? current.assistantName
      : sanitizeAssistantName(input.assistantName);
  if (!assistantName) throw new BadRequestException('小管家称呼不能为空');
  const result = await profiles.update(
    {
      id: current.id,
      householdId: user.householdId,
      memberId: user.memberId,
      version: input.expectedVersion,
    },
    {
      enabled: input.enabled ?? current.enabled,
      assistantName,
      responseStyle: input.responseStyle ?? current.responseStyle,
      memoryEnabled: input.memoryEnabled ?? current.memoryEnabled,
      memorySuggestionEnabled:
        input.memorySuggestionEnabled ?? current.memorySuggestionEnabled,
      proactiveRoutinesEnabled:
        input.proactiveRoutinesEnabled ?? current.proactiveRoutinesEnabled,
      version: current.version + 1,
    },
  );
  if (!result.affected) {
    throw new ConflictException('小管家档案已被其他操作更新，请刷新后重试');
  }
  return presentAgentProfile((await profiles.findOneBy({ id: current.id }))!);
}

export async function checkAgentProviderConnection(
  settings: Repository<AgentSetting>,
  user: JwtUser,
) {
  const current = await ensureAgentSettings(settings, user);
  const config = settingProviderConfig(current);
  if (!config) throw new BadRequestException('先选好服务商，填好地址、模型和 key');
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 15_000);
  let message: string | null = null;
  try {
    for await (const event of openAICompatibleProvider(config).chat({
      messages: [{ role: 'user', content: '你好' }],
      maxTokens: 1,
      signal: controller.signal,
    })) {
      void event;
    }
  } catch (error) {
    message = controller.signal.aborted
      ? '15 秒内没有响应'
      : error instanceof ProviderError
        ? error.body
          ? `${error.message}：${error.body}`
          : error.message
        : '测试请求失败';
    message = message.split(config.apiKey).join('***').slice(0, 500);
  } finally {
    clearTimeout(timer);
  }
  const result = await settings.update(
    { id: current.id, version: current.version },
    {
      providerCheckedAt: new Date(),
      providerCheckOk: message == null,
      updatedByMemberId: user.memberId,
      version: current.version + 1,
    },
  );
  if (!result.affected) {
    throw new ConflictException('智能体设置已被其他成员更新，请刷新后重新测一下');
  }
  return {
    ok: message == null,
    message,
    settings: presentAgentSettings((await settings.findOneBy({ id: current.id }))!),
  };
}

export async function listAgentProviderModels(
  settings: Repository<AgentSetting>,
  user: JwtUser,
) {
  const endpoint = settingProviderEndpoint(await ensureAgentSettings(settings, user));
  if (!endpoint) throw new BadRequestException('先保存地址和 key');
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 15_000);
  try {
    const list = await listModels({ ...endpoint, signal: controller.signal });
    return list.supported
      ? { ok: true, models: [...list.models], message: null }
      : { ok: false, models: [], message: '这个服务商不支持列模型，请手填' };
  } catch (error) {
    const message = controller.signal.aborted
      ? '15 秒内没有响应'
      : error instanceof ProviderError
        ? error.body
          ? `${error.message}：${error.body}`
          : error.message
        : '获取列表失败';
    return {
      ok: false,
      models: [],
      message: message.split(endpoint.apiKey).join('***').slice(0, 500),
    };
  } finally {
    clearTimeout(timer);
  }
}
