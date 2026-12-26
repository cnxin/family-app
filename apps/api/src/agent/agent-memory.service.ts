import {
  ConflictException,
  Injectable,
  ServiceUnavailableException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { randomUUID } from 'node:crypto';
import { Brackets, DataSource, Repository } from 'typeorm';
import { isUniqueViolation } from '@family/shared';
import { JwtUser } from '../auth/jwt.guard';
import {
  AgentMemberProfile,
  AgentMemoryItem,
  AgentMemoryScope,
  AgentMemoryStatus,
} from '../entities';
import { encryptAgentMemoryContent } from './agent.crypto';
import {
  type AgentMemoryProvider,
  assertMemoryKey,
  assertMemoryVersion,
  boundedInteger,
  CANDIDATE_TTL_MS,
  ensureMemoryEnabled,
  EPISODIC_SUMMARY_TTL_MS,
  MAX_LIST_ITEMS,
  MAX_SEARCH_BYTES,
  MAX_SEARCH_ITEMS,
  MAX_SEARCH_LOOKBACK_DAYS,
  type MemoryCandidateInput,
  type MemoryCorrectionInput,
  type MemorySearchInput,
  memoryVersionConflict,
  presentMemoryItem,
  recordMemoryEvent,
  requireOwnedMemory,
  validMemoryContent,
} from './agent-memory.helpers';

export type {
  AgentMemoryProvider,
  MemoryCandidateInput,
  MemoryCorrectionInput,
  MemorySearchInput,
} from './agent-memory.helpers';

@Injectable()
export class AgentMemoryService implements AgentMemoryProvider {
  constructor(
    @InjectRepository(AgentMemoryItem)
    private readonly items: Repository<AgentMemoryItem>,
    @InjectRepository(AgentMemberProfile)
    private readonly profiles: Repository<AgentMemberProfile>,
    private readonly dataSource: DataSource,
  ) {}

  async list(
    input: { status?: AgentMemoryStatus; scope?: AgentMemoryScope },
    user: JwtUser,
  ) {
    const status = input.status ?? 'active';
    const query = this.items
      .createQueryBuilder('memory')
      .where('memory.householdId = :householdId', {
        householdId: user.householdId,
      })
      .andWhere('memory.status = :status', { status });
    if (status === 'active') {
      query.andWhere(
        '(memory.expiresAt IS NULL OR memory.expiresAt > CURRENT_TIMESTAMP)',
      );
      if (input.scope === 'member_private') {
        query
          .andWhere('memory.scope = :scope', { scope: 'member_private' })
          .andWhere('memory.ownerMemberId = :memberId', {
            memberId: user.memberId,
          });
      } else if (input.scope === 'household') {
        query.andWhere('memory.scope = :scope', { scope: 'household' });
      } else {
        query.andWhere(
          new Brackets((visible) => {
            visible.where('memory.scope = :householdScope', {
              householdScope: 'household',
            });
            visible.orWhere(
              '(memory.scope = :privateScope AND memory.ownerMemberId = :memberId)',
              { privateScope: 'member_private', memberId: user.memberId },
            );
          }),
        );
      }
    } else {
      query.andWhere('memory.ownerMemberId = :memberId', {
        memberId: user.memberId,
      });
      if (input.scope) {
        query.andWhere('memory.scope = :scope', { scope: input.scope });
      }
    }
    const rows = await query
      .orderBy('memory.updatedAt', 'DESC')
      .take(MAX_LIST_ITEMS)
      .getMany();
    return Promise.all(rows.map((item) => presentMemoryItem(item)));
  }

  async search(input: MemorySearchInput, user: JwtUser) {
    await ensureMemoryEnabled(this.profiles, user);
    const limit = boundedInteger(input.limit, 10, MAX_SEARCH_ITEMS);
    const maxBytes = boundedInteger(
      input.maxBytes,
      MAX_SEARCH_BYTES,
      MAX_SEARCH_BYTES,
    );
    const lookbackDays = boundedInteger(
      input.lookbackDays,
      365,
      MAX_SEARCH_LOOKBACK_DAYS,
    );
    const since = new Date(Date.now() - lookbackDays * 86_400_000);
    const query = this.items
      .createQueryBuilder('memory')
      .where('memory.householdId = :householdId', {
        householdId: user.householdId,
      })
      .andWhere('memory.status = :status', { status: 'active' })
      .andWhere('memory.scope = :scope', { scope: input.scope })
      .andWhere('(memory.validFrom IS NULL OR memory.validFrom <= CURRENT_TIMESTAMP)')
      .andWhere('(memory.expiresAt IS NULL OR memory.expiresAt > CURRENT_TIMESTAMP)')
      .andWhere('memory.createdAt >= :since', { since });
    if (input.scope === 'member_private') {
      query.andWhere('memory.ownerMemberId = :memberId', {
        memberId: user.memberId,
      });
    }
    if (input.memoryKey) {
      query.andWhere('memory.memoryKey = :memoryKey', {
        memoryKey: input.memoryKey,
      });
    }
    const rows = await query
      .orderBy('memory.updatedAt', 'DESC')
      .take(limit)
      .getMany();
    const results: Awaited<ReturnType<typeof presentMemoryItem>>[] = [];
    let bytes = 0;
    for (const item of rows) {
      const presented = await presentMemoryItem(item);
      const size = Buffer.byteLength(JSON.stringify(presented), 'utf8');
      if (bytes + size > maxBytes) break;
      bytes += size;
      results.push(presented);
    }
    return results;
  }

  async createCandidate(input: MemoryCandidateInput, user: JwtUser) {
    await ensureMemoryEnabled(this.profiles, user);
    const content = validMemoryContent(input.content);
    assertMemoryKey(input.memoryKey);
    const id = randomUUID();
    const encrypted = encryptAgentMemoryContent(
      content,
      user.householdId,
      user.memberId,
      id,
    );
    if (!encrypted) {
      throw new ServiceUnavailableException('小管家记忆加密尚未配置');
    }
    const item = await this.dataSource.transaction(async (manager) => {
      const items = manager.getRepository(AgentMemoryItem);
      const created = await items.save(
        items.create({
          id,
          householdId: user.householdId,
          ownerMemberId: user.memberId,
          scope: 'member_private',
          kind: input.kind ?? 'preference',
          category: input.category ?? input.memoryKey,
          memoryKey: input.memoryKey,
          ...encrypted,
          sourceType: input.sourceType,
          sourceId: input.sourceId ?? null,
          sourceConversationId: input.sourceConversationId ?? null,
          sourceMessageId: input.sourceMessageId ?? null,
          status: 'candidate',
          confirmedByMemberId: null,
          confidenceSource: input.confidenceSource ?? 'summary_candidate',
          validFrom: null,
          expiresAt: new Date(Date.now() + CANDIDATE_TTL_MS),
          version: 1,
        }),
      );
      await recordMemoryEvent(manager, created, 'created', user.memberId, null, {
        sourceType: input.sourceType,
        sourceId: input.sourceId ?? null,
      });
      return created;
    });
    return presentMemoryItem(item);
  }

  async confirm(id: string, expectedVersion: number, user: JwtUser) {
    await ensureMemoryEnabled(this.profiles, user);
    try {
      const item = await this.dataSource.transaction(async (manager) => {
        const items = manager.getRepository(AgentMemoryItem);
        const current = await requireOwnedMemory(manager, id, user);
        if (current.status === 'active') return current;
        if (current.status !== 'candidate') {
          throw new ConflictException('这条小管家记忆当前不能确认');
        }
        assertMemoryVersion(current, expectedVersion);
        const result = await items.update(
          { id: current.id, version: expectedVersion },
          {
            status: 'active',
            confirmedByMemberId: user.memberId,
            validFrom: new Date(),
            expiresAt:
              current.kind === 'episodic_summary'
                ? new Date(Date.now() + EPISODIC_SUMMARY_TTL_MS)
                : null,
            version: current.version + 1,
          },
        );
        if (!result.affected) {
          const raced = await items.findOneBy({ id: current.id });
          if (raced?.status === 'active') return raced;
          memoryVersionConflict();
        }
        const updated = (await items.findOneBy({ id: current.id }))!;
        await recordMemoryEvent(manager, updated, 'confirmed', user.memberId, current.scope);
        return updated;
      });
      return presentMemoryItem(item);
    } catch (error) {
      if (isUniqueViolation(error)) {
        throw new ConflictException('已有同类的小管家记忆，请先处理现有记录');
      }
      throw error;
    }
  }

  async correct(
    id: string,
    input: MemoryCorrectionInput,
    expectedVersion: number,
    user: JwtUser,
  ) {
    await ensureMemoryEnabled(this.profiles, user);
    const content = validMemoryContent(input.content);
    if (input.memoryKey) assertMemoryKey(input.memoryKey);
    try {
      const item = await this.dataSource.transaction(async (manager) => {
        const current = await requireOwnedMemory(manager, id, user);
        if (!['candidate', 'active'].includes(current.status)) {
          throw new ConflictException('这条小管家记忆当前不能修改');
        }
        assertMemoryVersion(current, expectedVersion);
        const encrypted = encryptAgentMemoryContent(
          content,
          current.householdId,
          current.ownerMemberId,
          current.id,
        );
        if (!encrypted) {
          throw new ServiceUnavailableException('小管家记忆加密尚未配置');
        }
        const result = await manager.getRepository(AgentMemoryItem).update(
          { id: current.id, version: expectedVersion },
          {
            ...encrypted,
            memoryKey: input.memoryKey ?? current.memoryKey,
            category: input.category ?? current.category,
            kind: input.kind ?? current.kind,
            expiresAt:
              current.status === 'active'
                ? (input.kind ?? current.kind) === 'episodic_summary'
                  ? new Date(Date.now() + EPISODIC_SUMMARY_TTL_MS)
                  : null
                : current.expiresAt,
            version: current.version + 1,
          },
        );
        if (!result.affected) memoryVersionConflict();
        const updated = (await manager.getRepository(AgentMemoryItem).findOneBy({
          id: current.id,
        }))!;
        await recordMemoryEvent(manager, updated, 'corrected', user.memberId, current.scope);
        return updated;
      });
      return presentMemoryItem(item);
    } catch (error) {
      if (isUniqueViolation(error)) {
        throw new ConflictException('已有同类的小管家记忆，请先处理现有记录');
      }
      throw error;
    }
  }

  async share(id: string, expectedVersion: number, user: JwtUser) {
    await ensureMemoryEnabled(this.profiles, user);
    try {
      const item = await this.dataSource.transaction(async (manager) => {
        const items = manager.getRepository(AgentMemoryItem);
        const current = await requireOwnedMemory(manager, id, user);
        if (current.scope === 'household' && current.status === 'active') {
          return current;
        }
        if (current.status !== 'active') {
          throw new ConflictException('只有已确认的记忆可以共享给家庭');
        }
        assertMemoryVersion(current, expectedVersion);
        const result = await items.update(
          { id: current.id, version: expectedVersion },
          { scope: 'household', version: current.version + 1 },
        );
        if (!result.affected) {
          const raced = await items.findOneBy({ id: current.id });
          if (raced?.status === 'active' && raced.scope === 'household') {
            return raced;
          }
          memoryVersionConflict();
        }
        const updated = (await items.findOneBy({ id: current.id }))!;
        await recordMemoryEvent(manager, updated, 'shared', user.memberId, current.scope);
        return updated;
      });
      return presentMemoryItem(item);
    } catch (error) {
      if (isUniqueViolation(error)) {
        throw new ConflictException('已有同类的家庭记忆，请先处理现有记录');
      }
      throw error;
    }
  }

  async forget(id: string, expectedVersion: number, user: JwtUser) {
    return this.dataSource.transaction(async (manager) => {
      const items = manager.getRepository(AgentMemoryItem);
      const current = await requireOwnedMemory(manager, id, user);
      if (['forgotten', 'expired'].includes(current.status)) {
        return { id: current.id, forgotten: true as const, status: current.status };
      }
      assertMemoryVersion(current, expectedVersion);
      const result = await items.update(
        { id: current.id, version: expectedVersion },
        {
          status: 'forgotten',
          contentCiphertext: null,
          contentNonce: null,
          contentVersion: null,
          version: current.version + 1,
        },
      );
      if (!result.affected) {
        const raced = await items.findOneBy({ id: current.id });
        if (raced && ['forgotten', 'expired'].includes(raced.status)) {
          return { id: raced.id, forgotten: true as const, status: raced.status };
        }
        memoryVersionConflict();
      }
      await recordMemoryEvent(manager, current, 'forgotten', user.memberId, current.scope);
      return { id: current.id, forgotten: true as const, status: 'forgotten' };
    });
  }

  async clearAll(user: JwtUser) {
    return this.dataSource.transaction(async (manager) => {
      const items = manager.getRepository(AgentMemoryItem);
      const rows = await items
        .createQueryBuilder('memory')
        .where('memory.householdId = :householdId', {
          householdId: user.householdId,
        })
        .andWhere('memory.ownerMemberId = :memberId', {
          memberId: user.memberId,
        })
        .andWhere('memory.scope = :scope', { scope: 'member_private' })
        .andWhere('memory.status NOT IN (:...terminal)', {
          terminal: ['forgotten', 'expired'],
        })
        .getMany();
      if (!rows.length) return { forgottenCount: 0 };
      await items
        .createQueryBuilder()
        .update()
        .set({
          status: 'forgotten',
          contentCiphertext: null,
          contentNonce: null,
          contentVersion: null,
          version: () => '"version" + 1',
        })
        .whereInIds(rows.map((item) => item.id))
        .execute();
      for (const item of rows) {
        await recordMemoryEvent(manager, item, 'forgotten', user.memberId, item.scope);
      }
      return { forgottenCount: rows.length };
    });
  }
}
