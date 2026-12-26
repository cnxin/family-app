import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  NotFoundException,
  ServiceUnavailableException,
} from '@nestjs/common';
import { EntityManager, Repository } from 'typeorm';
import { isUniqueViolation } from '@family/shared';
import { JwtUser } from '../auth/jwt.guard';
import {
  AgentMemberProfile,
  AgentMemoryConfidenceSource,
  AgentMemoryEvent,
  AgentMemoryEventOperation,
  AgentMemoryItem,
  AgentMemoryKind,
  AgentMemoryScope,
} from '../entities';
import { decryptAgentMemoryContent } from './agent.crypto';
import { AGENT_MEMORY_KEYS, AgentMemoryKey } from './agent.types';

export const CANDIDATE_TTL_MS = 14 * 86_400_000;
export const EPISODIC_SUMMARY_TTL_MS = 60 * 86_400_000;
export const MAX_LIST_ITEMS = 50;
export const MAX_SEARCH_ITEMS = 20;
export const MAX_SEARCH_BYTES = 16_000;
export const MAX_SEARCH_LOOKBACK_DAYS = 3_650;

export interface MemorySearchInput {
  scope: AgentMemoryScope;
  memoryKey?: AgentMemoryKey;
  limit?: number;
  maxBytes?: number;
  lookbackDays?: number;
}

export interface MemoryCandidateInput {
  content: string;
  memoryKey: AgentMemoryKey;
  category?: AgentMemoryKey;
  kind?: AgentMemoryKind;
  sourceType: string;
  sourceId?: string | null;
  sourceConversationId?: string | null;
  sourceMessageId?: string | null;
  confidenceSource?: AgentMemoryConfidenceSource;
}

export interface MemoryCorrectionInput {
  content: string;
  memoryKey?: AgentMemoryKey;
  category?: AgentMemoryKey;
  kind?: AgentMemoryKind;
}

export interface AgentMemoryProvider {
  search(input: MemorySearchInput, user: JwtUser): Promise<unknown[]>;
  createCandidate(input: MemoryCandidateInput, user: JwtUser): Promise<unknown>;
  confirm(id: string, expectedVersion: number, user: JwtUser): Promise<unknown>;
  correct(
    id: string,
    input: MemoryCorrectionInput,
    expectedVersion: number,
    user: JwtUser,
  ): Promise<unknown>;
  forget(id: string, expectedVersion: number, user: JwtUser): Promise<unknown>;
}

export function boundedInteger(
  value: number | undefined,
  fallback: number,
  maximum: number,
) {
  if (!Number.isInteger(value) || (value ?? 0) < 1) return fallback;
  return Math.min(value!, maximum);
}

export async function ensureMemoryEnabled(
  profiles: Repository<AgentMemberProfile>,
  user: JwtUser,
) {
  let profile = await profiles.findOneBy({
    householdId: user.householdId,
    memberId: user.memberId,
  });
  if (!profile) {
    try {
      profile = await profiles.save(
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
      if (!isUniqueViolation(error)) throw error;
      profile = await profiles.findOneBy({
        householdId: user.householdId,
        memberId: user.memberId,
      });
    }
  }
  if (!profile?.memoryEnabled) {
    throw new ForbiddenException('你的小管家记忆当前未启用');
  }
}

export async function requireOwnedMemory(
  manager: EntityManager,
  id: string,
  user: JwtUser,
) {
  const item = await manager.getRepository(AgentMemoryItem).findOneBy({
    id,
    householdId: user.householdId,
    ownerMemberId: user.memberId,
  });
  if (!item) throw new NotFoundException('小管家记忆不存在');
  return item;
}

export async function recordMemoryEvent(
  manager: EntityManager,
  item: AgentMemoryItem,
  operation: AgentMemoryEventOperation,
  actorMemberId: string,
  fromScope: AgentMemoryScope | null,
  source?: { sourceType: string; sourceId: string | null },
) {
  const events = manager.getRepository(AgentMemoryEvent);
  await events.save(
    events.create({
      householdId: item.householdId,
      memoryItemId: item.id,
      actorMemberId,
      operation,
      fromScope,
      toScope: item.scope,
      sourceType: source?.sourceType ?? item.sourceType,
      sourceId: source?.sourceId ?? item.sourceId,
    }),
  );
}

export function validMemoryContent(value: string) {
  const content = value.trim();
  if (!content || content.length > 2_000) {
    throw new BadRequestException('记忆正文长度必须在 1 到 2000 字符之间');
  }
  return content;
}

export function assertMemoryKey(value: string) {
  if (!AGENT_MEMORY_KEYS.includes(value as AgentMemoryKey)) {
    throw new BadRequestException('不支持的记忆分类键');
  }
}

export function memoryVersionConflict(): never {
  throw new ConflictException('小管家记忆已被其他操作更新，请刷新后重试');
}

export function assertMemoryVersion(item: AgentMemoryItem, expectedVersion: number) {
  if (item.version !== expectedVersion) memoryVersionConflict();
}

export async function presentMemoryItem(item: AgentMemoryItem) {
  let content: string | null = null;
  if (
    ['candidate', 'active'].includes(item.status) &&
    item.contentCiphertext &&
    item.contentNonce
  ) {
    try {
      content = decryptAgentMemoryContent(
        item.contentCiphertext,
        item.contentNonce,
        item.householdId,
        item.ownerMemberId,
        item.id,
      );
      if (content == null) {
        throw new Error('Agent memory data key is unavailable');
      }
    } catch {
      throw new ServiceUnavailableException('小管家记忆暂时无法读取');
    }
  }
  return {
    id: item.id,
    ownerMemberId: item.ownerMemberId,
    scope: item.scope,
    kind: item.kind,
    category: item.category,
    memoryKey: item.memoryKey,
    content,
    status: item.status,
    confidenceSource: item.confidenceSource,
    confirmedByMemberId: item.confirmedByMemberId,
    validFrom: item.validFrom,
    expiresAt: item.expiresAt,
    source: {
      type: item.sourceType,
      id: item.sourceId,
      conversationId: item.sourceConversationId,
      messageId: item.sourceMessageId,
    },
    visibility: item.scope,
    untrustedContent: true,
    version: item.version,
    createdAt: item.createdAt,
    updatedAt: item.updatedAt,
  };
}
