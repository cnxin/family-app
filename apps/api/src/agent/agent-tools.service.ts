import { EventBus } from '../events/event-bus';
import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { DataSource, Repository } from 'typeorm';
import { CORE_TOOL_SOURCES, pluginToolSources } from '@family/contracts';
import { householdToday, normalizeHouseholdTimezone } from '@family/shared';
import { ToolInvocationError, type ToolOutcome, type ToolRegistry } from '@family/agent-core';
import { hasCapability, type Capability } from '../auth/capabilities';
import { JwtUser } from '../auth/jwt.guard';
import {
  AgentMemberProfile,
  AgentRun,
  AgentToolEvent,
  Member,
} from '../entities';
import { PluginFacadeRegistry } from '../system/plugin-facades.registry';
import { AgentProposalsService } from './agent-proposals.service';
import { encryptAgentContent } from './agent.crypto';
import { AgentMemoryService } from './agent-memory.service';
import { AgentProposalGroupsService } from './agent-proposal-groups.service';
import { createAgentToolRegistry, type AgentToolContext } from './tools';
import { outputItemCount, resultPresentation } from './agent-tool-presentations';
import { modulesTurnedOff, toolAccess } from './tool-access';

const MAX_RESPONSE_BYTES = 48_000;

function userFor(run: AgentRun, member: Member): JwtUser {
  return {
    sub: member.accountId ?? member.id,
    accountId: member.accountId ?? member.id,
    memberId: member.id,
    householdId: run.householdId,
    sid: `agent:${run.id}`,
    name: member.name,
    role: member.role,
  };
}

@Injectable()
export class AgentToolsService {
  /** 30 个工具（J4.1，apps/api/src/agent/tools/）；MCP 控制器按它注册，内置运行时经 execute 调。 */
  readonly registry: ToolRegistry<AgentToolContext>;

  constructor(
    @InjectRepository(AgentRun) private readonly runs: Repository<AgentRun>,
    @InjectRepository(AgentToolEvent)
    private readonly events: Repository<AgentToolEvent>,
    private readonly eventBus: EventBus,
    @InjectRepository(Member) private readonly members: Repository<Member>,
    @InjectRepository(AgentMemberProfile)
    memberProfiles: Repository<AgentMemberProfile>,
    proposals: AgentProposalsService,
    proposalGroups: AgentProposalGroupsService,
    agentMemory: AgentMemoryService,
    facades: PluginFacadeRegistry,
    private readonly dataSource: DataSource,
  ) {
    this.registry = createAgentToolRegistry({
      facades,
      members,
      memberProfiles,
      toolEvents: events,
      proposals,
      proposalGroups,
      agentMemory,
    });
  }

  /**
   * MCP、内置运行时与 native 循环共用的执行入口：鉴权（run 状态、授权名单、成员能力）→ 执行 → 落 agent_tool_events。
   * forModel=true（native 循环）时提案工具只返回 { proposalId }，调用记录里存的仍是完整提案。
   */
  async execute(
    toolName: string,
    input: Record<string, unknown>,
    options: { forModel?: boolean } = {},
  ): Promise<unknown> {
    if (!this.registry.get(toolName)) {
      throw new BadRequestException('未开放的智能体工具');
    }
    const runId = typeof input.runId === 'string' ? input.runId : '';
    const run = await this.runs.findOneBy({ id: runId });
    if (!run) throw new NotFoundException('智能体运行不存在');
    if (run.status !== 'running') {
      throw new ForbiddenException('智能体运行当前不可调用工具');
    }
    if (run.authorizationExpiresAt.getTime() <= Date.now()) {
      throw new ForbiddenException('智能体工具授权已过期');
    }
    if (!run.allowedTools.includes(toolName)) {
      throw new ForbiddenException('本次运行未授权这个工具');
    }
    const member = await this.members.findOne({
      where: { id: run.requestedByMemberId, householdId: run.householdId },
    });
    if (!member || member.disabledAt) {
      throw new ForbiddenException('发起成员已停用');
    }
    const user = userFor(run, member);
    // J4.2：授权名单之外再按家庭当前的模块开关与发起成员当前的能力核一遍（开会话后才关掉的也拦得住）
    const access = toolAccess(
      this.registry.resolve(toolName)!,
      await modulesTurnedOff(this.dataSource, run.householdId),
      (capability) => hasCapability(user, capability as Capability),
    );
    if (access === 'module_off') throw new ForbiddenException('这个模块已被家庭关闭');
    if (access === 'no_capability') throw new ForbiddenException('当前家庭角色不能使用这个工具');

    const startedAt = new Date();
    try {
      const { output, modelOutput } = await this.callTool(toolName, input, user, run);
      const serialized = JSON.stringify(output);
      if (Buffer.byteLength(serialized, 'utf8') > MAX_RESPONSE_BYTES) {
        throw new BadRequestException('工具返回内容超过大小限制');
      }
      await this.saveEvent(run, toolName, input, 'completed', output, startedAt);
      // 工具调用是运行进度：推 assistant 让对话页刷新（原来客户端按 700ms 轮询）
      this.eventBus.publish({ householdId: run.householdId, domains: ['assistant'] });
      return options.forModel ? modelOutput : output;
    } catch (error) {
      await this.saveEvent(run, toolName, input, 'failed', null, startedAt);
      // 工具调用是运行进度：推 assistant 让对话页刷新（原来客户端按 700ms 轮询）
      this.eventBus.publish({ householdId: run.householdId, domains: ['assistant'] });
      throw error;
    }
  }

  /**
   * 经注册表执行：参数按工具的 zod 校验（MCP 入口已按同一份 schema 校验过）。
   * 提案工具交给模型的只有 proposalId；这里收下工具交出的完整提案原样返回，Hermes 看到的与 J4.1 前一致。
   */
  private async callTool(
    toolName: string,
    input: Record<string, unknown>,
    user: JwtUser,
    run: AgentRun,
  ) {
    const { runId: _runId, ...args } = input;
    const [hh]: { timezone: string | null }[] = await this.dataSource.query(
      'SELECT timezone FROM households WHERE id = $1',
      [run.householdId],
    );
    const timezone = normalizeHouseholdTimezone(hh?.timezone);
    const today = householdToday(timezone);
    let presented: unknown;
    try {
      const outcome = await this.registry.invoke(
        toolName,
        { user, run, timezone, today, onProposal: (value) => (presented = value) },
        args,
      );
      return outcome.kind === 'propose'
        ? { output: presented, modelOutput: outcome.result }
        : { output: outcome.result, modelOutput: outcome.result };
    } catch (error) {
      if (error instanceof ToolInvocationError) throw new BadRequestException(error.message);
      throw error;
    }
  }

  /**
   * native 循环的工具执行：runId 由运行时给（模型传的同名参数被覆盖），走 execute 同一条路；
   * 出错不抛，变成 ok=false 的结果交回模型（agent-core 的 ToolOutcome）。
   */
  async executeForLoop(toolName: string, runId: string, rawArgs: unknown): Promise<ToolOutcome> {
    let args: unknown = rawArgs;
    if (typeof rawArgs === 'string') {
      try {
        args = rawArgs.trim() ? JSON.parse(rawArgs) : {};
      } catch {
        return { ok: false, error: { code: 'invalid_arguments', message: '参数不是合法的 JSON' } };
      }
    }
    if (!args || typeof args !== 'object' || Array.isArray(args)) {
      return { ok: false, error: { code: 'invalid_arguments', message: '参数必须是一个对象' } };
    }
    try {
      const result = await this.execute(toolName, { ...(args as Record<string, unknown>), runId }, { forModel: true });
      return this.registry.get(toolName)?.kind === 'propose'
        ? { ok: true, kind: 'propose', result: result as { proposalId: string } }
        : { ok: true, kind: 'read', result };
    } catch (error) {
      return {
        ok: false,
        error: {
          code: error instanceof ForbiddenException ? 'tool_not_allowed' : 'tool_failed',
          message: error instanceof Error ? error.message : String(error),
        },
      };
    }
  }

  private async saveEvent(
    run: AgentRun,
    toolName: string,
    input: Record<string, unknown>,
    status: 'completed' | 'failed',
    output: unknown,
    startedAt: Date,
  ) {
    // 插件认领的工具，来源模块取 keys.ts 别名表（pluginToolSources）；内核工具取 contracts/plugins/core-assistant.ts
    const sourceModule: Record<string, string> = { ...pluginToolSources(), ...CORE_TOOL_SOURCES };
    const presentation =
      status === 'completed' ? resultPresentation(toolName, output) : null;
    const encryptedPresentation = presentation
      ? encryptAgentContent(
          JSON.stringify(presentation),
          run.householdId,
          run.conversationId,
        )
      : null;
    await this.events.save(
      this.events.create({
        householdId: run.householdId,
        runId: run.id,
        toolName,
        sourceModule: sourceModule[toolName] ?? 'agent',
        sourceId:
          typeof input.assetId === 'string'
            ? input.assetId
            : typeof input.travelPlanId === 'string'
              ? input.travelPlanId
              : null,
        status,
        inputSummary: {
          hasQuery: Boolean(input.query),
          start: typeof input.start === 'string' ? input.start : null,
          end: typeof input.end === 'string' ? input.end : null,
          startDate:
            typeof input.startDate === 'string' ? input.startDate : null,
          limit: typeof input.limit === 'number' ? input.limit : null,
        },
        outputSummary: {
          itemCount: outputItemCount(output),
          ok: status === 'completed',
          errorCode:
            output &&
            typeof output === 'object' &&
            !Array.isArray(output) &&
            typeof (output as Record<string, unknown>).error === 'string'
              ? (output as Record<string, unknown>).error
              : null,
        },
        presentationCiphertext:
          encryptedPresentation?.contentCiphertext ?? null,
        presentationNonce: encryptedPresentation?.contentNonce ?? null,
        presentationVersion: encryptedPresentation?.contentVersion ?? null,
        startedAt,
        finishedAt: new Date(),
      }),
    );
  }
}
