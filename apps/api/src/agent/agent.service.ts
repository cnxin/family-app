import {
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { DataSource, Repository } from 'typeorm';
import { EventBus } from '../events/event-bus';
import { JwtUser } from '../auth/jwt.guard';
import {
  AgentConversation,
  AgentMemberChannel,
  AgentMemberProfile,
  AgentMessage,
  AgentRun,
  AgentRuntimeKind,
  AgentSetting,
  AgentToolEvent,
} from '../entities';
import { encryptAgentContent } from './agent.crypto';
import {
  expireOldAgentConversations,
  loadConversationDetail,
  presentConversationSummary,
  requireAgentConversation,
} from './agent-conversations.helpers';
import { AgentProposalsService } from './agent-proposals.service';
import {
  createRunStreamPublisher,
  executeAgentRun,
  pushRunDoneEvent,
  recordRunUtterance,
} from './agent-run-executor';
import {
  type AgentRunQueueDeps,
  assertAgentReady,
  queueAppConversationRun,
  queueChannelConversationRun,
  readChannelRunResult,
  retryAppConversationRun,
} from './agent-run-queue.helpers';
import { FakeAgentRuntime, HermesAgentRuntime } from './agent-runtimes';
import {
  checkAgentProviderConnection,
  ensureAgentProfile,
  ensureAgentSettings,
  listAgentProviderModels,
  presentAgentProfile,
  presentAgentRun,
  presentAgentSettings,
  tier2OpenForUser,
  trimmed,
  type UpdateAgentProfileInput,
  type UpdateAgentSettingsInput,
  updateAgentProfileRecord,
  updateAgentSettingsRecord,
} from './agent-settings.helpers';
import { AgentRuntime } from './agent.types';
import { NativeAgentRuntime } from './native/native-runtime';
import { isolatedTestMode } from './native/provider-factory';
import { visionAvailable } from './vision-access';

@Injectable()
export class AgentService {
  constructor(
    private readonly eventBus: EventBus,
    @InjectRepository(AgentSetting)
    private readonly settings: Repository<AgentSetting>,
    @InjectRepository(AgentConversation)
    private readonly conversations: Repository<AgentConversation>,
    @InjectRepository(AgentMessage)
    private readonly messages: Repository<AgentMessage>,
    @InjectRepository(AgentRun) private readonly runs: Repository<AgentRun>,
    @InjectRepository(AgentToolEvent)
    private readonly toolEvents: Repository<AgentToolEvent>,
    @InjectRepository(AgentMemberChannel)
    private readonly channels: Repository<AgentMemberChannel>,
    @InjectRepository(AgentMemberProfile)
    private readonly profiles: Repository<AgentMemberProfile>,
    private readonly dataSource: DataSource,
    private readonly fakeRuntime: FakeAgentRuntime,
    private readonly hermesRuntime: HermesAgentRuntime,
    private readonly nativeRuntime: NativeAgentRuntime,
    private readonly proposals: AgentProposalsService,
  ) {}

  async status(user: JwtUser) {
    const setting = await ensureAgentSettings(this.settings, user);
    const [fake, hermes] = await Promise.all([
      this.fakeRuntime.health(),
      this.hermesRuntime.health(),
    ]);
    const runtimes = { fake, hermes, native: this.nativeRuntime.healthFor(setting) };
    return {
      enabled: setting.enabled && tier2OpenForUser(setting, user),
      runtimeKind: setting.runtimeKind,
      providerKind: setting.providerKind,
      visionAvailable: visionAvailable(setting, user),
      selected: runtimes[setting.runtimeKind],
      runtimes,
      fallbackAvailable: fake.available,
      persistenceEncrypted:
        encryptAgentContent(
          '',
          user.householdId,
          '00000000-0000-0000-0000-000000000000',
        ) != null,
      readToolsEnabled: setting.readToolsEnabled,
      proposalToolsEnabled: setting.proposalToolsEnabled,
      tier0Enabled: setting.tier0Enabled,
      tier1Available: Boolean(setting.tier1Enabled && setting.tier1BaseUrl && setting.tier1Model),
      captureUtterances: setting.captureUtterances,
    };
  }

  settingsFor(user: JwtUser) {
    return ensureAgentSettings(this.settings, user);
  }

  profileFor(user: JwtUser) {
    return ensureAgentProfile(this.profiles, user);
  }

  async getSettings(user: JwtUser) {
    return presentAgentSettings(await ensureAgentSettings(this.settings, user));
  }

  updateSettings(input: UpdateAgentSettingsInput, user: JwtUser) {
    return updateAgentSettingsRecord(this.settings, input, user);
  }

  checkProvider(user: JwtUser) {
    return checkAgentProviderConnection(this.settings, user);
  }

  providerModels(user: JwtUser) {
    return listAgentProviderModels(this.settings, user);
  }

  async getProfile(user: JwtUser) {
    return presentAgentProfile(await ensureAgentProfile(this.profiles, user));
  }

  updateProfile(input: UpdateAgentProfileInput, user: JwtUser) {
    return updateAgentProfileRecord(this.profiles, input, user);
  }

  async listConversations(user: JwtUser) {
    await expireOldAgentConversations(this.conversations, user);
    const rows = await this.conversations.find({
      where: {
        householdId: user.householdId,
        createdByMemberId: user.memberId,
        status: 'active',
      },
      order: { updatedAt: 'DESC' },
      take: 30,
    });
    return Promise.all(
      rows.map((conversation) => presentConversationSummary(this.runs, conversation)),
    );
  }

  async createConversation(title: string | undefined, user: JwtUser) {
    const setting = await ensureAgentSettings(this.settings, user);
    const profile = await ensureAgentProfile(this.profiles, user);
    assertAgentReady(setting, profile, user);
    const conversation = await this.conversations.save(
      this.conversations.create({
        householdId: user.householdId,
        createdByMemberId: user.memberId,
        agentProfileId: profile.id,
        source: 'app',
        title: title ? trimmed(title, '新对话').slice(0, 120) : '新对话',
        status: 'active',
        expiresAt: new Date(Date.now() + setting.retentionDays * 86_400_000),
      }),
    );
    return presentConversationSummary(this.runs, conversation);
  }

  detail(id: string, user: JwtUser) {
    return loadConversationDetail(
      {
        conversations: this.conversations,
        runs: this.runs,
        messages: this.messages,
        toolEvents: this.toolEvents,
        proposals: this.proposals,
      },
      id,
      user,
    );
  }

  async archiveConversation(id: string, user: JwtUser) {
    const conversation = await requireAgentConversation(this.conversations, id, user, false);
    if (conversation.status === 'active') {
      await this.conversations.update(conversation.id, { status: 'archived' });
    }
    return { id, archived: true as const };
  }

  queueMessage(
    conversationId: string,
    message: string,
    clientRequestId: string,
    user: JwtUser,
  ) {
    return queueAppConversationRun(
      this.queueDeps(),
      conversationId,
      message,
      clientRequestId,
      user,
    );
  }

  queueChannelMessage(
    channel: AgentMemberChannel,
    externalThreadRef: string,
    message: string,
    clientRequestId: string,
  ) {
    return queueChannelConversationRun(
      this.queueDeps(),
      channel,
      externalThreadRef,
      message,
      clientRequestId,
    );
  }

  channelRun(runId: string, channelId: string) {
    return readChannelRunResult(this.queueDeps(), runId, channelId);
  }

  async cancel(runId: string, user: JwtUser) {
    const run = await this.runs.findOneBy({
      id: runId,
      householdId: user.householdId,
      requestedByMemberId: user.memberId,
    });
    if (!run) throw new NotFoundException('智能体运行不存在');
    if (['completed', 'failed', 'cancelled'].includes(run.status)) {
      return presentAgentRun(run);
    }
    const finishedAt = new Date();
    await this.runs.update(run.id, {
      status: 'cancelled',
      cancelRequestedAt: finishedAt,
      finishedAt,
      errorCode: 'CANCELLED_BY_USER',
      errorMessage: null,
    });
    await this.runtime(run.runtimeKind).cancel(run.id);
    return presentAgentRun((await this.runs.findOneBy({ id: run.id }))!);
  }

  retry(runId: string, clientRequestId: string, user: JwtUser) {
    return retryAppConversationRun(this.queueDeps(), runId, clientRequestId, user);
  }

  private queueDeps(): AgentRunQueueDeps {
    return {
      dataSource: this.dataSource,
      settings: this.settings,
      profiles: this.profiles,
      conversations: this.conversations,
      messages: this.messages,
      runs: this.runs,
      channels: this.channels,
      resolveRuntime: (kind) => this.runtime(kind),
      dispatch: (run, content) => this.dispatch(run, content),
    };
  }

  private runtime(kind: AgentRuntimeKind): AgentRuntime {
    if (kind === 'hermes') return this.hermesRuntime;
    if (kind === 'native') return this.nativeRuntime;
    if (process.env.AGENT_TEST_RUNTIME === 'native' && isolatedTestMode()) {
      return this.nativeRuntime;
    }
    return this.fakeRuntime;
  }

  private dispatch(run: AgentRun, content: string) {
    const deps = {
      eventBus: this.eventBus,
      settings: this.settings,
      runs: this.runs,
      messages: this.messages,
      dataSource: this.dataSource,
      resolveRuntime: (kind: AgentRuntimeKind) => this.runtime(kind),
    };
    if (run.status === 'queued') {
      void executeAgentRun(deps, run.id, content);
      return;
    }
    void recordRunUtterance(deps, run, content).catch(() => undefined);
    pushRunDoneEvent(run, createRunStreamPublisher(this.eventBus));
    this.eventBus.publish({ householdId: run.householdId, domains: ['assistant'] });
  }
}
