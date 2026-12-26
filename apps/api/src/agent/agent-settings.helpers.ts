import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  ServiceUnavailableException,
} from '@nestjs/common';
import { Repository } from 'typeorm';
import { AGENT_PROVIDER_PRESETS } from '@family/contracts';
import { isUniqueViolation } from '@family/shared';
import { JwtUser } from '../auth/jwt.guard';
import { agentDataKey } from '../common/config';
import {
  AgentProviderKind,
  AgentRun,
  AgentRuntimeKind,
  AgentSetting,
  AgentTier2Scope,
} from '../entities';
import { decryptProviderKey, encryptProviderKey } from './agent.crypto';
import { CLOUD_RUNTIMES } from './agent-quota';
import {
  AGENT_PROPOSAL_TOOLS,
  AGENT_READ_TOOLS,
} from './agent.types';
export {
  checkAgentProviderConnection,
  ensureAgentProfile,
  listAgentProviderModels,
  presentAgentProfile,
  type UpdateAgentProfileInput,
  updateAgentProfileRecord,
} from './agent-provider.helpers';

export interface UpdateAgentSettingsInput {
  enabled?: boolean;
  runtimeKind?: AgentRuntimeKind;
  runtimeProfile?: string;
  modelAlias?: string;
  retentionDays?: number;
  dailyRoutineNotificationLimit?: number;
  routineNotificationsEnabled?: boolean;
  readToolsEnabled?: string[];
  proposalToolsEnabled?: string[];
  tier0Enabled?: boolean;
  tier1Enabled?: boolean;
  tier1BaseUrl?: string | null;
  tier1Model?: string | null;
  tier2DailyLimit?: number;
  tier2Redact?: boolean;
  captureUtterances?: boolean;
  providerKind?: AgentProviderKind | null;
  providerBaseUrl?: string | null;
  providerModel?: string | null;
  providerVisionModel?: string | null;
  providerKey?: string | null;
  tier2Scope?: AgentTier2Scope;
  expectedVersion: number;
}

function optionalSetting(value: string | null | undefined, current: string | null) {
  if (value === undefined) return current;
  return value?.trim() || null;
}

export function trimmed(value: string, fallback: string) {
  return value.trim() || fallback;
}

export function tier2OpenForUser(setting: AgentSetting, user: JwtUser) {
  return (
    !CLOUD_RUNTIMES.includes(setting.runtimeKind) ||
    setting.tier2Scope === 'all' ||
    user.role !== 'member'
  );
}

export function isRetryableRunStatus(run: AgentRun) {
  return (
    run.status === 'failed' ||
    run.status === 'cancelled' ||
    (run.status === 'completed' &&
      run.errorCode === 'HERMES_UNAVAILABLE_FALLBACK')
  );
}

function providerKeyLast4(setting: AgentSetting) {
  if (!setting.providerKeyEncrypted) return null;
  try {
    return (
      decryptProviderKey(setting.providerKeyEncrypted, setting.householdId)?.slice(-4) ??
      null
    );
  } catch {
    return null;
  }
}

export function presentAgentSettings(setting: AgentSetting) {
  return {
    enabled: setting.enabled,
    runtimeKind: setting.runtimeKind,
    runtimeProfile: setting.runtimeProfile,
    modelAlias: setting.modelAlias,
    retentionDays: setting.retentionDays,
    dailyRoutineNotificationLimit: setting.dailyRoutineNotificationLimit,
    routineNotificationsEnabled: setting.routineNotificationsEnabled,
    readToolsEnabled: setting.readToolsEnabled,
    proposalToolsEnabled: setting.proposalToolsEnabled,
    tier0Enabled: setting.tier0Enabled,
    tier1Enabled: setting.tier1Enabled,
    tier1BaseUrl: setting.tier1BaseUrl,
    tier1Model: setting.tier1Model,
    tier2DailyLimit: setting.tier2DailyLimit,
    tier2Redact: setting.tier2Redact,
    captureUtterances: setting.captureUtterances,
    providerKind: setting.providerKind,
    providerBaseUrl: setting.providerBaseUrl,
    providerModel: setting.providerModel,
    providerVisionModel: setting.providerVisionModel,
    providerKeyConfigured: setting.providerKeyEncrypted != null,
    providerKeyLast4: providerKeyLast4(setting),
    providerCheckedAt: setting.providerCheckedAt,
    providerCheckOk: setting.providerCheckOk,
    tier2Scope: setting.tier2Scope,
    version: setting.version,
    updatedAt: setting.updatedAt,
  };
}

export function presentAgentRun(run: AgentRun, hasRetryInput = false) {
  return {
    id: run.id,
    conversationId: run.conversationId,
    retryOfRunId: run.retryOfRunId,
    runtimeKind: run.runtimeKind,
    status: run.status,
    startedAt: run.startedAt,
    finishedAt: run.finishedAt,
    cancelRequestedAt: run.cancelRequestedAt,
    errorCode: run.errorCode,
    errorMessage: run.errorMessage,
    retryable: hasRetryInput && isRetryableRunStatus(run),
    createdAt: run.createdAt,
    updatedAt: run.updatedAt,
  };
}

export async function ensureAgentSettings(
  settings: Repository<AgentSetting>,
  user: JwtUser,
) {
  const existing = await settings.findOneBy({ householdId: user.householdId });
  if (existing) return existing;
  try {
    return await settings.save(
      settings.create({
        householdId: user.householdId,
        enabled: agentDataKey() != null,
        runtimeKind: 'fake',
        runtimeProfile: 'default',
        modelAlias: 'hermes-agent',
        retentionDays: 7,
        dailyRoutineNotificationLimit: 3,
        routineNotificationsEnabled: false,
        readToolsEnabled: [...AGENT_READ_TOOLS],
        proposalToolsEnabled: [...AGENT_PROPOSAL_TOOLS],
        version: 1,
        updatedByMemberId: user.memberId,
      }),
    );
  } catch (error) {
    if (isUniqueViolation(error)) {
      const raced = await settings.findOneBy({ householdId: user.householdId });
      if (raced) return raced;
    }
    throw error;
  }
}

function nextProviderSettings(
  input: UpdateAgentSettingsInput,
  current: AgentSetting,
  user: JwtUser,
) {
  const providerKind =
    input.providerKind === undefined ? current.providerKind : input.providerKind;
  let providerBaseUrl = optionalSetting(input.providerBaseUrl, current.providerBaseUrl);
  let providerModel = optionalSetting(input.providerModel, current.providerModel);
  const providerVisionModel =
    providerKind !== current.providerKind && input.providerVisionModel === undefined
      ? null
      : optionalSetting(input.providerVisionModel, current.providerVisionModel);
  if (input.providerKind && input.providerKind !== 'custom') {
    const preset = AGENT_PROVIDER_PRESETS[input.providerKind];
    if (input.providerBaseUrl === undefined) providerBaseUrl = preset.baseUrl;
    if (input.providerModel === undefined) providerModel = preset.model;
  }
  let providerKeyEncrypted = current.providerKeyEncrypted;
  if (input.providerKey !== undefined) {
    providerKeyEncrypted = input.providerKey
      ? encryptProviderKey(input.providerKey.trim(), user.householdId)
      : null;
    if (input.providerKey && !providerKeyEncrypted) {
      throw new ServiceUnavailableException('保存 key 前需要配置 AGENT_DATA_KEY');
    }
  }
  const changed =
    providerKind !== current.providerKind ||
    providerBaseUrl !== current.providerBaseUrl ||
    providerModel !== current.providerModel ||
    input.providerKey !== undefined;
  return {
    providerKind,
    providerBaseUrl,
    providerModel,
    providerVisionModel,
    providerKeyEncrypted,
    providerCheckOk: changed ? false : current.providerCheckOk,
    providerCheckedAt: changed ? null : current.providerCheckedAt,
  };
}

export async function updateAgentSettingsRecord(
  settings: Repository<AgentSetting>,
  input: UpdateAgentSettingsInput,
  user: JwtUser,
) {
  const current = await ensureAgentSettings(settings, user);
  if (current.version !== input.expectedVersion) {
    throw new ConflictException('智能体设置已被其他成员更新，请刷新后重试');
  }
  if (input.enabled === true && !agentDataKey()) {
    throw new ServiceUnavailableException('启用小管家前需要配置 AGENT_DATA_KEY');
  }
  const tools = input.readToolsEnabled
    ? [...new Set(input.readToolsEnabled)].filter((tool) =>
        AGENT_READ_TOOLS.includes(tool as (typeof AGENT_READ_TOOLS)[number]),
      )
    : current.readToolsEnabled;
  if (input.readToolsEnabled && tools.length !== input.readToolsEnabled.length) {
    throw new ForbiddenException('设置中包含未开放的智能体工具');
  }
  const proposalTools = input.proposalToolsEnabled
    ? [...new Set(input.proposalToolsEnabled)].filter((tool) =>
        AGENT_PROPOSAL_TOOLS.includes(
          tool as (typeof AGENT_PROPOSAL_TOOLS)[number],
        ),
      )
    : current.proposalToolsEnabled;
  if (
    input.proposalToolsEnabled &&
    proposalTools.length !== input.proposalToolsEnabled.length
  ) {
    throw new ForbiddenException('设置中包含未开放的操作提案工具');
  }
  const provider = nextProviderSettings(input, current, user);
  const runtimeKind = input.runtimeKind ?? current.runtimeKind;
  if (
    runtimeKind === 'native' &&
    current.runtimeKind !== 'native' &&
    !provider.providerCheckOk
  ) {
    throw new BadRequestException('切到「小管家自带」前先把云端模型测通');
  }
  const result = await settings.update(
    { id: current.id, version: input.expectedVersion },
    {
      ...provider,
      tier2Scope: input.tier2Scope ?? current.tier2Scope,
      enabled: input.enabled ?? current.enabled,
      runtimeKind,
      runtimeProfile:
        input.runtimeProfile == null
          ? current.runtimeProfile
          : trimmed(input.runtimeProfile, 'default'),
      modelAlias:
        input.modelAlias == null
          ? current.modelAlias
          : trimmed(input.modelAlias, 'hermes-agent'),
      retentionDays: input.retentionDays ?? current.retentionDays,
      dailyRoutineNotificationLimit:
        input.dailyRoutineNotificationLimit ?? current.dailyRoutineNotificationLimit,
      routineNotificationsEnabled:
        input.routineNotificationsEnabled ?? current.routineNotificationsEnabled,
      readToolsEnabled: tools,
      proposalToolsEnabled: proposalTools,
      tier0Enabled: input.tier0Enabled ?? current.tier0Enabled,
      tier1Enabled: input.tier1Enabled ?? current.tier1Enabled,
      tier1BaseUrl: optionalSetting(input.tier1BaseUrl, current.tier1BaseUrl),
      tier1Model: optionalSetting(input.tier1Model, current.tier1Model),
      tier2DailyLimit: input.tier2DailyLimit ?? current.tier2DailyLimit,
      tier2Redact: input.tier2Redact ?? current.tier2Redact,
      captureUtterances: input.captureUtterances ?? current.captureUtterances,
      updatedByMemberId: user.memberId,
      version: current.version + 1,
    },
  );
  if (!result.affected) {
    throw new ConflictException('智能体设置已被其他成员更新，请刷新后重试');
  }
  return presentAgentSettings((await settings.findOneBy({ id: current.id }))!);
}
