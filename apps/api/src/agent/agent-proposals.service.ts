import {
  ConflictException,
  ForbiddenException,
  HttpException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { DataSource, EntityManager, In, IsNull, Repository } from 'typeorm';
import { isUniqueViolation } from '@family/shared';
import { JwtUser } from '../auth/jwt.guard';
import {
  AgentActionProposal,
  AgentRun,
  AgentSetting,
  Member,
} from '../entities';
import { PluginFacadeRegistry } from '../system/plugin-facades.registry';
import {
  ACTION_LABELS,
  buildProposalPreview,
  currentUser,
  executeProposalPayload,
  fingerprint,
  GROUPABLE_ACTION_TYPES,
  type GroupedAgentProposalToolName,
  parsePayload,
  type SingleAgentProposalToolName,
  TOOL_BY_TYPE,
  TYPE_BY_TOOL,
} from './agent-proposals.helpers';

export {
  GROUPABLE_ACTION_TYPES,
  TOOL_BY_TYPE,
  type GroupedAgentProposalToolName,
  type SingleAgentProposalToolName,
};

@Injectable()
export class AgentProposalsService {
  constructor(
    @InjectRepository(AgentActionProposal)
    private readonly proposals: Repository<AgentActionProposal>,
    private readonly dataSource: DataSource,
    private readonly facades: PluginFacadeRegistry,
  ) {}

  async createFromRun(
    toolName: SingleAgentProposalToolName,
    input: Record<string, unknown>,
    run: AgentRun,
    user: JwtUser,
  ) {
    const actionType = TYPE_BY_TOOL[toolName];
    const { runId: _runId, ...rawPayload } = input;
    const payload = parsePayload(actionType, rawPayload);
    const requestFingerprint = fingerprint(actionType, payload);
    const idempotencyKey = `proposal:${run.id}:${toolName}:${requestFingerprint}`;
    const existing = await this.proposals.findOneBy({
      householdId: run.householdId,
      idempotencyKey,
    });
    if (existing) return this.present(existing);

    const preview = await buildProposalPreview(
      actionType,
      payload,
      user,
      this.facades,
      this.dataSource,
    );
    try {
      const proposal = await this.proposals.save(
        this.proposals.create({
          householdId: run.householdId,
          runId: run.id,
          createdByMemberId: run.requestedByMemberId,
          groupId: null,
          stepOrder: null,
          confirmedByMemberId: null,
          actionType,
          payload: payload as Record<string, unknown>,
          preview,
          requestFingerprint,
          idempotencyKey,
          confirmationKey: null,
          expectedSourceVersion: null,
          status: 'pending',
          expiresAt: new Date(Date.now() + 30 * 60_000),
          confirmedAt: null,
          executedAt: null,
          resultModule: null,
          resultId: null,
          failureCode: null,
          failureMessage: null,
          version: 1,
        }),
      );
      return this.present(proposal);
    } catch (error) {
      if (isUniqueViolation(error)) {
        const duplicate = await this.proposals.findOneBy({
          householdId: run.householdId,
          idempotencyKey,
        });
        if (duplicate) return this.present(duplicate);
      }
      throw error;
    }
  }

  async createGroupedWithinTransaction(
    toolName: GroupedAgentProposalToolName,
    input: Record<string, unknown>,
    run: AgentRun,
    user: JwtUser,
    groupId: string,
    stepOrder: number,
    expiresAt: Date,
    manager: EntityManager,
  ) {
    const actionType = TYPE_BY_TOOL[toolName];
    const payload = parsePayload(actionType, input);
    const requestFingerprint = fingerprint(actionType, payload);
    const preview = await buildProposalPreview(
      actionType,
      payload,
      user,
      this.facades,
      this.dataSource,
    );
    const proposals = manager.getRepository(AgentActionProposal);
    return proposals.save(
      proposals.create({
        householdId: run.householdId,
        runId: run.id,
        createdByMemberId: run.requestedByMemberId,
        groupId,
        stepOrder,
        confirmedByMemberId: null,
        actionType,
        payload: payload as Record<string, unknown>,
        preview,
        requestFingerprint,
        idempotencyKey: `proposal-group:${groupId}:${stepOrder}`,
        confirmationKey: null,
        expectedSourceVersion: null,
        status: 'pending',
        expiresAt,
        confirmedAt: null,
        executedAt: null,
        resultModule: null,
        resultId: null,
        failureCode: null,
        failureMessage: null,
        version: 1,
      }),
    );
  }

  async listForConversation(runIds: string[], user: JwtUser) {
    if (!runIds.length) return [];
    await this.proposals
      .createQueryBuilder()
      .update()
      .set({ status: 'expired', version: () => '"version" + 1' })
      .where('"householdId" = :householdId', { householdId: user.householdId })
      .andWhere('"createdByMemberId" = :memberId', { memberId: user.memberId })
      .andWhere('"runId" IN (:...runIds)', { runIds })
      .andWhere('"groupId" IS NULL')
      .andWhere('"status" = :status', { status: 'pending' })
      .andWhere('"expiresAt" <= now()')
      .execute();
    const proposals = await this.proposals.find({
      where: {
        householdId: user.householdId,
        createdByMemberId: user.memberId,
        runId: In(runIds),
        groupId: IsNull(),
      },
      order: { createdAt: 'ASC' },
    });
    return proposals.map((proposal) => this.present(proposal));
  }

  async confirm(
    id: string,
    expectedVersion: number,
    confirmationKey: string,
    user: JwtUser,
  ) {
    let executionStarted = false;
    try {
      return await this.dataSource.transaction(async (manager) => {
        const proposal = await this.lockProposal(id, user, manager);
        if (proposal.status === 'executed') return this.present(proposal);
        if (proposal.status !== 'pending') return this.present(proposal);
        if (proposal.version !== expectedVersion) {
          throw new ConflictException('操作提案已更新，请刷新后重试');
        }
        if (proposal.expiresAt.getTime() <= Date.now()) {
          proposal.status = 'expired';
          proposal.version += 1;
          return this.present(await manager.save(proposal));
        }
        const duplicate = await manager.getRepository(AgentActionProposal).findOne({
          where: { householdId: user.householdId, confirmationKey },
        });
        if (duplicate && duplicate.id !== proposal.id) {
          throw new ConflictException('确认幂等键已用于其他操作');
        }
        executionStarted = true;
        const member = await manager.getRepository(Member).findOneBy({
          id: user.memberId,
          householdId: user.householdId,
        });
        if (!member || member.disabledAt) {
          throw new ForbiddenException('发起成员已停用');
        }
        const actingUser = currentUser(member, user);
        const setting = await manager.getRepository(AgentSetting).findOneBy({
          householdId: user.householdId,
        });
        const requiredTool = TOOL_BY_TYPE[proposal.actionType];
        if (
          !setting?.enabled ||
          !setting.proposalToolsEnabled.includes(requiredTool)
        ) {
          throw new ForbiddenException('这个操作提案工具已被家庭管理员停用');
        }
        const run = await manager.getRepository(AgentRun).findOneBy({
          id: proposal.runId,
          householdId: user.householdId,
          requestedByMemberId: user.memberId,
        });
        if (!run) throw new NotFoundException('提案来源运行不存在');

        proposal.status = 'confirmed';
        proposal.confirmedByMemberId = member.id;
        proposal.confirmedAt = new Date();
        proposal.confirmationKey = confirmationKey;
        proposal.version += 1;
        await manager.save(proposal);

        const result = await this.executeWithinTransaction(
          proposal,
          actingUser,
          manager,
        );
        proposal.status = 'executed';
        proposal.executedAt = new Date();
        proposal.resultModule = result.module;
        proposal.resultId = result.id;
        proposal.failureCode = null;
        proposal.failureMessage = null;
        proposal.version += 1;
        return this.present(await manager.save(proposal));
      });
    } catch (error) {
      if (executionStarted) await this.markFailed(id, user, error);
      throw error;
    }
  }

  async reject(id: string, expectedVersion: number, user: JwtUser) {
    return this.dataSource.transaction(async (manager) => {
      const proposal = await this.lockProposal(id, user, manager);
      if (proposal.status !== 'pending') return this.present(proposal);
      if (proposal.version !== expectedVersion) {
        throw new ConflictException('操作提案已更新，请刷新后重试');
      }
      proposal.status =
        proposal.expiresAt.getTime() <= Date.now() ? 'expired' : 'rejected';
      proposal.version += 1;
      return this.present(await manager.save(proposal));
    });
  }

  present(proposal: AgentActionProposal) {
    return {
      id: proposal.id,
      runId: proposal.runId,
      actionType: proposal.actionType,
      actionLabel: ACTION_LABELS[proposal.actionType],
      preview: proposal.preview,
      status: proposal.status,
      expiresAt: proposal.expiresAt,
      confirmedAt: proposal.confirmedAt,
      executedAt: proposal.executedAt,
      resultModule: proposal.resultModule,
      resultId: proposal.resultId,
      failureCode: proposal.failureCode,
      failureMessage: proposal.failureMessage,
      version: proposal.version,
      createdAt: proposal.createdAt,
      updatedAt: proposal.updatedAt,
    };
  }

  executeWithinTransaction(
    proposal: AgentActionProposal,
    user: JwtUser,
    manager: EntityManager,
  ) {
    return executeProposalPayload(proposal, user, manager, this.facades);
  }

  private async lockProposal(
    id: string,
    user: JwtUser,
    manager: EntityManager,
  ) {
    const proposal = await manager
      .getRepository(AgentActionProposal)
      .createQueryBuilder('proposal')
      .where('proposal.id = :id', { id })
      .andWhere('proposal.householdId = :householdId', {
        householdId: user.householdId,
      })
      .andWhere('proposal.createdByMemberId = :memberId', {
        memberId: user.memberId,
      })
      .andWhere('proposal.groupId IS NULL')
      .setLock('pessimistic_write')
      .getOne();
    if (!proposal) throw new NotFoundException('操作提案不存在');
    return proposal;
  }

  private async markFailed(id: string, user: JwtUser, error: unknown) {
    await this.dataSource.transaction(async (manager) => {
      const proposal = await this.lockProposal(id, user, manager);
      if (proposal.status !== 'pending') return;
      proposal.status = 'failed';
      proposal.failureCode =
        error instanceof HttpException
          ? `PROPOSAL_EXECUTION_${error.getStatus()}`
          : 'PROPOSAL_EXECUTION_FAILED';
      proposal.failureMessage =
        error instanceof Error
          ? error.message.slice(0, 300)
          : '操作执行失败，请重新发起提案';
      proposal.version += 1;
      await manager.save(proposal);
    });
  }
}
