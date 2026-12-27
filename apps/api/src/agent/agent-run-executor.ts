import { ServiceUnavailableException } from '@nestjs/common';
import { DataSource, Repository } from 'typeorm';
import { normalizeHouseholdTimezone } from '@family/shared';
import { AGENT_RUN_EVENT, type AgentRunStreamPayload } from '@family/contracts';
import { EventBus } from '../events/event-bus';
import {
  AgentConversation,
  AgentMessage,
  AgentRun,
  AgentRuntimeKind,
  AgentSetting,
  AssistantUtteranceRecord,
} from '../entities';
import { decryptAgentContent, encryptAgentContent } from './agent.crypto';
import { AgentRuntime } from './agent.types';
import { AgentRunError } from './native/native-runtime';

export interface RunExecutorDeps {
  eventBus: EventBus;
  settings: Repository<AgentSetting>;
  runs: Repository<AgentRun>;
  messages: Repository<AgentMessage>;
  dataSource: DataSource;
  resolveRuntime: (kind: AgentRuntimeKind) => AgentRuntime;
}

export function createRunStreamPublisher(eventBus: EventBus) {
  let seq = 0;
  return (run: AgentRun, payload: AgentRunStreamPayload) => {
    seq += 1;
    eventBus.publishToMember({
      householdId: run.householdId,
      memberId: run.requestedByMemberId,
      event: AGENT_RUN_EVENT,
      data: { ...payload, runId: run.id, conversationId: run.conversationId, seq },
    });
  };
}

export function pushRunDoneEvent(
  run: AgentRun,
  push: ReturnType<typeof createRunStreamPublisher>,
) {
  if (
    run.status === 'completed' ||
    run.status === 'failed' ||
    run.status === 'cancelled'
  ) {
    push(run, { type: 'done', status: run.status, errorCode: run.errorCode });
  }
}

export async function recordRunUtterance(
  deps: Pick<RunExecutorDeps, 'settings' | 'dataSource'>,
  run: AgentRun,
  message: string,
) {
  if (run.retryOfRunId || !['completed', 'failed', 'cancelled'].includes(run.status)) {
    return;
  }
  const setting = await deps.settings.findOneBy({ householdId: run.householdId });
  if (!setting?.captureUtterances) return;
  const text = message.trim().slice(0, 200);
  if (!text) return;
  let outcome: 'proposed' | 'dismissed' | 'no_match' = 'dismissed';
  if (run.status === 'completed') {
    const [row]: { proposed: boolean }[] = await deps.dataSource.query(
      `SELECT EXISTS (
         SELECT 1 FROM agent_action_proposals WHERE "runId" = $1
         UNION ALL SELECT 1 FROM agent_proposal_groups WHERE "runId" = $1
       ) AS proposed`,
      [run.id],
    );
    outcome = row.proposed ? 'proposed' : 'no_match';
  }
  await deps.dataSource
    .createQueryBuilder()
    .insert()
    .into(AssistantUtteranceRecord)
    .values({
      householdId: run.householdId,
      memberId: run.requestedByMemberId,
      clientId: run.id,
      text,
      source: 'agent_chat',
      tier: 2,
      outcome,
      createdAt: new Date(),
    })
    .orIgnore()
    .execute();
}

async function collectRetryAncestorIds(runs: Repository<AgentRun>, run: AgentRun) {
  const ancestors = new Set<string>();
  let parentId = run.retryOfRunId;
  while (parentId && !ancestors.has(parentId)) {
    ancestors.add(parentId);
    const parent = await runs.findOneBy({
      id: parentId,
      householdId: run.householdId,
      requestedByMemberId: run.requestedByMemberId,
    });
    parentId = parent?.retryOfRunId ?? null;
  }
  return ancestors;
}

async function processRunUnpublished(
  deps: RunExecutorDeps,
  runId: string,
  message: string,
  push: ReturnType<typeof createRunStreamPublisher>,
) {
  const claimed = await deps.runs.update(
    { id: runId, status: 'queued' },
    { status: 'running', startedAt: new Date() },
  );
  if (!claimed.affected) return;
  const run = await deps.runs.findOneBy({ id: runId });
  if (!run) return;
  deps.eventBus.publish({ householdId: run.householdId, domains: ['assistant'] });
  try {
    const retryAncestorIds = await collectRetryAncestorIds(deps.runs, run);
    const stored = await deps.messages.find({
      where: { conversationId: run.conversationId, householdId: run.householdId },
      order: { createdAt: 'ASC' },
      take: 20,
    });
    const history = stored.flatMap((entry) => {
      if (entry.runId && retryAncestorIds.has(entry.runId)) return [];
      try {
        const content = decryptAgentContent(
          entry.contentCiphertext,
          entry.contentNonce,
          entry.householdId,
          entry.conversationId,
        );
        return content ? [{ role: entry.role, content }] : [];
      } catch {
        return [];
      }
    });
    if (history.at(-1)?.role === 'user' && history.at(-1)?.content === message) {
      history.pop();
    }
    const [hh]: { timezone: string | null }[] = await deps.dataSource.query(
      'SELECT timezone FROM households WHERE id = $1',
      [run.householdId],
    );
    const timezone = normalizeHouseholdTimezone(hh?.timezone);
    let result;
    let fallback = false;
    try {
      result = await deps.resolveRuntime(run.runtimeKind).chat({
        runId: run.id,
        modelAlias: run.modelAlias,
        message,
        allowedTools: run.allowedTools,
        history,
        timezone,
        onEvent: (payload) => push(run, payload),
      });
    } catch (error) {
      const current = await deps.runs.findOneBy({ id: run.id });
      if (current?.status === 'cancelled') return;
      if (run.runtimeKind !== 'hermes') throw error;
      fallback = true;
      result = await deps.resolveRuntime('fake').chat({
        runId: run.id,
        modelAlias: run.modelAlias,
        message,
        allowedTools: run.allowedTools,
        history,
        timezone,
      });
      result.content = `Hermes 暂时不可用，下面由本地家庭摘要回答。\n\n${result.content}`;
    }
    const encrypted = encryptAgentContent(
      result.content,
      run.householdId,
      run.conversationId,
    );
    await deps.dataSource.transaction(async (manager) => {
      const runs = manager.getRepository(AgentRun);
      const current = await runs.findOne({
        where: { id: run.id, householdId: run.householdId },
        lock: { mode: 'pessimistic_write' },
        loadEagerRelations: false,
      });
      if (!current || current.status === 'cancelled') return;
      if (encrypted) {
        const messages = manager.getRepository(AgentMessage);
        await messages.save(
          messages.create({
            householdId: run.householdId,
            conversationId: run.conversationId,
            memberId: null,
            runId: run.id,
            role: 'assistant',
            ...encrypted,
          }),
        );
      }
      await runs.update(run.id, {
        status: 'completed',
        finishedAt: new Date(),
        inputTokens: result.inputTokens ?? null,
        outputTokens: result.outputTokens ?? null,
        errorCode: fallback ? 'HERMES_UNAVAILABLE_FALLBACK' : null,
        errorMessage: null,
      });
      await manager.getRepository(AgentConversation).update(run.conversationId, {
        updatedAt: new Date(),
      });
    });
  } catch (error) {
    const current = await deps.runs.findOneBy({ id: run.id });
    if (!current || current.status === 'cancelled') return;
    await deps.runs.update(run.id, {
      status: 'failed',
      finishedAt: new Date(),
      errorCode: error instanceof AgentRunError ? error.code : 'AGENT_RUN_FAILED',
      errorMessage:
        error instanceof AgentRunError
          ? error.message
          : error instanceof ServiceUnavailableException
            ? '智能体运行时暂时不可用'
            : '小管家暂时无法完成这次回答',
    });
  }
}

export async function executeAgentRun(
  deps: RunExecutorDeps,
  runId: string,
  message: string,
) {
  const push = createRunStreamPublisher(deps.eventBus);
  try {
    await processRunUnpublished(deps, runId, message, push);
  } finally {
    const run = await deps.runs.findOneBy({ id: runId });
    if (run) {
      await recordRunUtterance(deps, run, message).catch(() => undefined);
      pushRunDoneEvent(run, push);
      deps.eventBus.publish({ householdId: run.householdId, domains: ['assistant'] });
    }
  }
}
