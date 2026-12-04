import {
  Controller,
  Delete,
  Get,
  HttpCode,
  Patch,
  Post,
  Put,
} from '@nestjs/common';
import {
  agentMemoryVersionBody,
  agentProposalGroupVersionBody,
  agentRoutineKind,
  configureNightlyDeliveryBody,
  confirmAgentProposalBody,
  correctAgentMemoryBody,
  createAgentChannelPairingBody,
  createAgentConversationBody,
  createAgentMemoryCandidateBody,
  listAgentMemoriesQuery,
  listAgentProposalGroupsQuery,
  rejectAgentProposalBody,
  retryAgentRunBody,
  revokeAgentChannelBody,
  sendAgentMessageBody,
  updateAgentProfileBody,
  updateAgentRoutineBody,
  updateAgentSettingsBody,
  uuid,
  type AgentMemoryVersionBody,
  type AgentProposalGroupVersionBody,
  type AgentRoutineKind,
  type ConfigureNightlyDeliveryBody,
  type ConfirmAgentProposalBody,
  type CorrectAgentMemoryBody,
  type CreateAgentChannelPairingBody,
  type CreateAgentConversationBody,
  type CreateAgentMemoryCandidateBody,
  type ListAgentMemoriesQuery,
  type ListAgentProposalGroupsQuery,
  type RejectAgentProposalBody,
  type RetryAgentRunBody,
  type RevokeAgentChannelBody,
  type SendAgentMessageBody,
  type UpdateAgentProfileBody,
  type UpdateAgentRoutineBody,
  type UpdateAgentSettingsBody,
} from '@family/contracts';
import { RequireCapabilities } from '../auth/capabilities';
import { CurrentUser, JwtUser } from '../auth/jwt.guard';
import { ZodBody, ZodParam, ZodQuery } from '../common/zod';
import { AgentService } from './agent.service';
import { AgentProposalsService } from './agent-proposals.service';
import { AgentChannelsService } from './agent-channels.service';
import { AgentMemoryService } from './agent-memory.service';
import { AgentRoutineService } from './agent-routine.service';
import { AgentProposalGroupsService } from './agent-proposal-groups.service';

@Controller('agent')
@RequireCapabilities('use_agent')
export class AgentController {
  constructor(
    private readonly service: AgentService,
    private readonly proposals: AgentProposalsService,
    private readonly channels: AgentChannelsService,
    private readonly memory: AgentMemoryService,
    private readonly routines: AgentRoutineService,
    private readonly proposalGroups: AgentProposalGroupsService,
  ) {}

  @Get('status')
  status(@CurrentUser() user: JwtUser) {
    return this.service.status(user);
  }

  @Get('settings')
  settings(@CurrentUser() user: JwtUser) {
    return this.service.getSettings(user);
  }

  @Patch('settings')
  @RequireCapabilities('manage_agent')
  patchSettings(
    @ZodBody(updateAgentSettingsBody) dto: UpdateAgentSettingsBody,
    @CurrentUser() user: JwtUser,
  ) {
    return this.service.updateSettings(dto, user);
  }

  /** J4.3「测一下」：按当前配置发一条 max_tokens=1 的请求。 */
  @Post('settings/provider-check')
  @RequireCapabilities('manage_agent')
  checkProvider(@CurrentUser() user: JwtUser) {
    return this.service.checkProvider(user);
  }

  /** J4.7「获取列表」：用已保存的地址和 key 拉服务商的模型列表（纯读）。 */
  @Post('settings/provider-models')
  @HttpCode(200)
  @RequireCapabilities('manage_agent')
  providerModels(@CurrentUser() user: JwtUser) {
    return this.service.providerModels(user);
  }

  @Get('routines')
  @RequireCapabilities('manage_agent')
  routinesList(@CurrentUser() user: JwtUser) {
    return this.routines.list(user);
  }

  @Patch('routines/:kind')
  @RequireCapabilities('manage_agent')
  updateRoutine(
    @ZodParam('kind', agentRoutineKind) kind: AgentRoutineKind,
    @ZodBody(updateAgentRoutineBody) dto: UpdateAgentRoutineBody,
    @CurrentUser() user: JwtUser,
  ) {
    return this.routines.update(kind, dto, user);
  }

  @Put('routines/nightly_digest/delivery')
  @RequireCapabilities('manage_agent')
  configureNightlyDelivery(
    @ZodBody(configureNightlyDeliveryBody) dto: ConfigureNightlyDeliveryBody,
    @CurrentUser() user: JwtUser,
  ) {
    return this.routines.configureNightlyDelivery(dto, user);
  }

  @Get('profile')
  profile(@CurrentUser() user: JwtUser) {
    return this.service.getProfile(user);
  }

  @Patch('profile')
  updateProfile(
    @ZodBody(updateAgentProfileBody) dto: UpdateAgentProfileBody,
    @CurrentUser() user: JwtUser,
  ) {
    return this.service.updateProfile(dto, user);
  }

  @Get('memories')
  memories(
    @ZodQuery(listAgentMemoriesQuery) query: ListAgentMemoriesQuery,
    @CurrentUser() user: JwtUser,
  ) {
    return this.memory.list(query, user);
  }

  @Post('memories/candidates')
  createMemoryCandidate(
    @ZodBody(createAgentMemoryCandidateBody)
    dto: CreateAgentMemoryCandidateBody,
    @CurrentUser() user: JwtUser,
  ) {
    return this.memory.createCandidate(
      {
        content: dto.content,
        memoryKey: dto.memoryKey,
        category: dto.category,
        kind: dto.kind,
        sourceType: 'user_explicit',
        confidenceSource: 'explicit',
      },
      user,
    );
  }

  @Post('memories/:id/confirm')
  confirmMemory(
    @ZodParam('id', uuid) id: string,
    @ZodBody(agentMemoryVersionBody) dto: AgentMemoryVersionBody,
    @CurrentUser() user: JwtUser,
  ) {
    return this.memory.confirm(id, dto.expectedVersion, user);
  }

  @Post('memories/:id/share')
  shareMemory(
    @ZodParam('id', uuid) id: string,
    @ZodBody(agentMemoryVersionBody) dto: AgentMemoryVersionBody,
    @CurrentUser() user: JwtUser,
  ) {
    return this.memory.share(id, dto.expectedVersion, user);
  }

  @Patch('memories/:id')
  correctMemory(
    @ZodParam('id', uuid) id: string,
    @ZodBody(correctAgentMemoryBody) dto: CorrectAgentMemoryBody,
    @CurrentUser() user: JwtUser,
  ) {
    return this.memory.correct(id, dto, dto.expectedVersion, user);
  }

  @Delete('memories')
  clearMemories(@CurrentUser() user: JwtUser) {
    return this.memory.clearAll(user);
  }

  @Delete('memories/:id')
  forgetMemory(
    @ZodParam('id', uuid) id: string,
    @ZodBody(agentMemoryVersionBody) dto: AgentMemoryVersionBody,
    @CurrentUser() user: JwtUser,
  ) {
    return this.memory.forget(id, dto.expectedVersion, user);
  }

  @Get('conversations')
  conversations(@CurrentUser() user: JwtUser) {
    return this.service.listConversations(user);
  }

  @Post('conversations')
  createConversation(
    @ZodBody(createAgentConversationBody) dto: CreateAgentConversationBody,
    @CurrentUser() user: JwtUser,
  ) {
    return this.service.createConversation(dto.title, user);
  }

  @Get('conversations/:id')
  conversation(@ZodParam('id', uuid) id: string, @CurrentUser() user: JwtUser) {
    return this.service.detail(id, user);
  }

  @Delete('conversations/:id')
  archive(@ZodParam('id', uuid) id: string, @CurrentUser() user: JwtUser) {
    return this.service.archiveConversation(id, user);
  }

  @Post('conversations/:id/messages')
  @HttpCode(202)
  send(
    @ZodParam('id', uuid) id: string,
    @ZodBody(sendAgentMessageBody) dto: SendAgentMessageBody,
    @CurrentUser() user: JwtUser,
  ) {
    return this.service.queueMessage(
      id,
      dto.message,
      dto.clientRequestId,
      user,
    );
  }

  @Post('runs/:id/cancel')
  cancel(@ZodParam('id', uuid) id: string, @CurrentUser() user: JwtUser) {
    return this.service.cancel(id, user);
  }

  @Post('runs/:id/retry')
  @HttpCode(202)
  retry(
    @ZodParam('id', uuid) id: string,
    @ZodBody(retryAgentRunBody) dto: RetryAgentRunBody,
    @CurrentUser() user: JwtUser,
  ) {
    return this.service.retry(id, dto.clientRequestId, user);
  }

  @Post('proposals/:id/confirm')
  confirmProposal(
    @ZodParam('id', uuid) id: string,
    @ZodBody(confirmAgentProposalBody) dto: ConfirmAgentProposalBody,
    @CurrentUser() user: JwtUser,
  ) {
    return this.proposals.confirm(
      id,
      dto.expectedVersion,
      dto.clientRequestId,
      user,
    );
  }

  @Post('proposals/:id/reject')
  rejectProposal(
    @ZodParam('id', uuid) id: string,
    @ZodBody(rejectAgentProposalBody) dto: RejectAgentProposalBody,
    @CurrentUser() user: JwtUser,
  ) {
    return this.proposals.reject(id, dto.expectedVersion, user);
  }

  @Get('proposal-groups')
  proposalGroupList(
    @ZodQuery(listAgentProposalGroupsQuery) query: ListAgentProposalGroupsQuery,
    @CurrentUser() user: JwtUser,
  ) {
    return this.proposalGroups.list(query.status, user);
  }

  @Get('proposal-groups/:id')
  proposalGroup(
    @ZodParam('id', uuid) id: string,
    @CurrentUser() user: JwtUser,
  ) {
    return this.proposalGroups.detail(id, user);
  }

  @Post('proposal-groups/:id/confirm')
  confirmProposalGroup(
    @ZodParam('id', uuid) id: string,
    @ZodBody(agentProposalGroupVersionBody) dto: AgentProposalGroupVersionBody,
    @CurrentUser() user: JwtUser,
  ) {
    return this.proposalGroups.confirm(id, dto.expectedVersion, user);
  }

  @Post('proposal-groups/:id/reject')
  rejectProposalGroup(
    @ZodParam('id', uuid) id: string,
    @ZodBody(agentProposalGroupVersionBody) dto: AgentProposalGroupVersionBody,
    @CurrentUser() user: JwtUser,
  ) {
    return this.proposalGroups.reject(id, dto.expectedVersion, user);
  }

  @Get('channels')
  channelsList(@CurrentUser() user: JwtUser) {
    return this.channels.listChannels(user);
  }

  @Get('channel-pairings')
  @RequireCapabilities('manage_agent')
  pairings(@CurrentUser() user: JwtUser) {
    return this.channels.listPairings(user);
  }

  @Post('channel-pairings')
  @RequireCapabilities('manage_agent')
  createPairing(
    @ZodBody(createAgentChannelPairingBody) dto: CreateAgentChannelPairingBody,
    @CurrentUser() user: JwtUser,
  ) {
    return this.channels.createPairing(dto, user);
  }

  @Post('channel-pairings/:id/revoke')
  @RequireCapabilities('manage_agent')
  revokePairing(@ZodParam('id', uuid) id: string, @CurrentUser() user: JwtUser) {
    return this.channels.revokePairing(id, user);
  }

  @Post('channels/:id/revoke')
  revokeChannel(
    @ZodParam('id', uuid) id: string,
    @ZodBody(revokeAgentChannelBody) dto: RevokeAgentChannelBody,
    @CurrentUser() user: JwtUser,
  ) {
    return this.channels.revokeChannel(id, dto.expectedVersion, user);
  }
}
