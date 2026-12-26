import { NotFoundException } from '@nestjs/common';
import { z } from 'zod';
import { EntityManager } from 'typeorm';
import { JwtUser } from '../auth/jwt.guard';
import {
  AgentActionProposal,
  AgentProposalGroup,
  AgentProposalGroupEvent,
  AgentProposalGroupEventOperation,
  Member,
} from '../entities';
import {
  type AgentProposalsService,
  GROUPABLE_ACTION_TYPES,
} from './agent-proposals.service';

/** 能打包的提案类型由 manifest 的 grouped: false 推出（GROUPABLE_ACTION_TYPES），不在这里写死。 */
export type GroupAgentActionType = (typeof GROUPABLE_ACTION_TYPES)[number];

export const groupInputSchema = z
  .object({
    title: z.string().trim().min(1).max(120),
    summary: z.string().trim().min(1).max(400),
    steps: z
      .array(
        z
          .object({
            type: z.enum(
              GROUPABLE_ACTION_TYPES as [GroupAgentActionType, ...GroupAgentActionType[]],
            ),
          })
          .passthrough(),
      )
      .min(1)
      .max(8),
  })
  .passthrough();

export function untrustedText(value: unknown) {
  return typeof value === 'string'
    ? value.replace(/\p{Cc}/gu, ' ').replace(/\s+/g, ' ').trim()
    : value;
}

export function actingUser(member: Member, user: JwtUser): JwtUser {
  return {
    ...user,
    memberId: member.id,
    householdId: member.householdId,
    name: member.name,
    role: member.role,
  };
}

export function presentProposalGroup(
  proposals: AgentProposalsService,
  group: AgentProposalGroup,
  steps: AgentActionProposal[],
  events: AgentProposalGroupEvent[],
) {
  return {
    id: group.id,
    conversationId: group.conversationId,
    runId: group.runId,
    requestedByMemberId: group.requestedByMemberId,
    title: group.title,
    summary: group.summary,
    status: group.status,
    confirmedByMemberId: group.confirmedByMemberId,
    confirmedAt: group.confirmedAt,
    rejectedAt: group.rejectedAt,
    expiresAt: group.expiresAt,
    version: group.version,
    createdAt: group.createdAt,
    updatedAt: group.updatedAt,
    steps: steps.map((step) => ({
      ...proposals.present(step),
      groupId: step.groupId,
      stepOrder: step.stepOrder,
    })),
    events: events.map((event) => ({
      id: event.id,
      operation: event.operation,
      actorMemberId: event.actorMemberId,
      stepCount: event.stepCount,
      createdAt: event.createdAt,
    })),
  };
}

export async function lockProposalGroup(
  id: string,
  user: JwtUser,
  manager: EntityManager,
) {
  const group = await manager
    .getRepository(AgentProposalGroup)
    .createQueryBuilder('proposalGroup')
    .where('proposalGroup.id = :id', { id })
    .andWhere('proposalGroup.householdId = :householdId', {
      householdId: user.householdId,
    })
    .andWhere('proposalGroup.requestedByMemberId = :memberId', {
      memberId: user.memberId,
    })
    .setLock('pessimistic_write')
    .getOne();
  if (!group) throw new NotFoundException('多步骤提案不存在');
  return group;
}

export function stepsForProposalGroup(
  groupId: string,
  manager: EntityManager,
  lock = false,
) {
  const query = manager
    .getRepository(AgentActionProposal)
    .createQueryBuilder('proposal')
    .where('proposal.groupId = :groupId', { groupId })
    .orderBy('proposal.stepOrder', 'ASC');
  if (lock) query.setLock('pessimistic_write');
  return query.getMany();
}

export function writeProposalGroupEvent(
  manager: EntityManager,
  group: AgentProposalGroup,
  actorMemberId: string,
  operation: AgentProposalGroupEventOperation,
  stepCount: number,
) {
  const events = manager.getRepository(AgentProposalGroupEvent);
  return events.save(
    events.create({
      householdId: group.householdId,
      groupId: group.id,
      actorMemberId,
      operation,
      stepCount,
    }),
  );
}

export async function markProposalGroupExpired(
  group: AgentProposalGroup,
  steps: AgentActionProposal[],
  actorMemberId: string,
  manager: EntityManager,
) {
  group.status = 'expired';
  group.version += 1;
  await manager.save(group);
  for (const step of steps) {
    if (step.status === 'pending') {
      step.status = 'expired';
      step.version += 1;
      await manager.save(step);
    }
  }
  await writeProposalGroupEvent(manager, group, actorMemberId, 'expired', steps.length);
}
