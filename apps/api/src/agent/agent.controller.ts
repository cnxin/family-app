import {
  ArrayMaxSize,
  IsArray,
  IsBoolean,
  IsIn,
  IsInt,
  IsISO8601,
  IsOptional,
  IsString,
  IsUrl,
  IsUUID,
  Max,
  MaxLength,
  Min,
  MinLength,
} from 'class-validator';
import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Param,
  Patch,
  Post,
  Put,
  Query,
} from '@nestjs/common';
import { RequireCapabilities } from '../auth/capabilities';
import { CurrentUser, JwtUser } from '../auth/jwt.guard';
import {
  AgentProposalGroupStatus,
  AgentProviderKind,
  AgentRoutineKind,
  AgentTier2Scope,
} from '../entities';
import {
  AGENT_MEMORY_KEYS,
  AGENT_PROPOSAL_TOOLS,
  AGENT_READ_TOOLS,
  AgentMemoryKey,
} from './agent.types';
import { AGENT_PROVIDER_KINDS, AGENT_TIER2_SCOPES } from '@family/contracts';
import { AgentService } from './agent.service';
import { AgentProposalsService } from './agent-proposals.service';
import { AgentChannelsService } from './agent-channels.service';
import { AgentMemoryService } from './agent-memory.service';
import { AgentRoutineService } from './agent-routine.service';
import { AgentProposalGroupsService } from './agent-proposal-groups.service';

class CreateConversationDto {
  @IsOptional()
  @IsString()
  @MaxLength(120)
  title?: string;
}

class SendAgentMessageDto {
  @IsString()
  @MinLength(1)
  @MaxLength(2000)
  message: string;

  @IsString()
  @MinLength(1)
  @MaxLength(180)
  clientRequestId: string;

}

class RetryAgentRunDto {
  @IsString()
  @MinLength(1)
  @MaxLength(180)
  clientRequestId: string;
}

class UpdateAgentSettingsDto {
  @IsOptional()
  @IsBoolean()
  enabled?: boolean;

  @IsOptional()
  @IsIn(['fake', 'hermes', 'native'])
  runtimeKind?: 'fake' | 'hermes' | 'native';

  @IsOptional()
  @IsString()
  @MaxLength(64)
  runtimeProfile?: string;

  @IsOptional()
  @IsString()
  @MaxLength(120)
  modelAlias?: string;

  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(30)
  retentionDays?: number;

  @IsOptional()
  @IsInt()
  @Min(0)
  @Max(50)
  dailyRoutineNotificationLimit?: number;

  @IsOptional()
  @IsBoolean()
  routineNotificationsEnabled?: boolean;

  @IsOptional()
  @IsBoolean()
  tier0Enabled?: boolean;

  @IsOptional()
  @IsBoolean()
  tier1Enabled?: boolean;

  /** null 清空。局域网地址（如 http://192.168.1.10:11434）没有顶级域名，放过 tld。 */
  @IsOptional()
  @IsUrl({ protocols: ['http', 'https'], require_protocol: true, require_tld: false })
  @MaxLength(300)
  tier1BaseUrl?: string | null;

  @IsOptional()
  @IsString()
  @MaxLength(120)
  tier1Model?: string | null;

  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(1000)
  tier2DailyLimit?: number;

  @IsOptional()
  @IsBoolean()
  tier2Redact?: boolean;

  @IsOptional()
  @IsBoolean()
  captureUtterances?: boolean;

  /** J4.3 云端档：服务商（null 清空）；非 custom 时没传的地址 / 模型按预设填。 */
  @IsOptional()
  @IsIn([...AGENT_PROVIDER_KINDS])
  providerKind?: AgentProviderKind | null;

  @IsOptional()
  @IsUrl({ protocols: ['http', 'https'], require_protocol: true, require_tld: false })
  @MaxLength(300)
  providerBaseUrl?: string | null;

  @IsOptional()
  @IsString()
  @MaxLength(120)
  providerModel?: string | null;

  @IsOptional()
  @IsString()
  @MaxLength(120)
  providerVisionModel?: string | null;

  /** 新 key 原文：只写不读，存库前加密；null 清掉。 */
  @IsOptional()
  @IsString()
  @MinLength(8)
  @MaxLength(300)
  providerKey?: string | null;

  @IsOptional()
  @IsIn([...AGENT_TIER2_SCOPES])
  tier2Scope?: AgentTier2Scope;

  @IsOptional()
  @IsArray()
  @ArrayMaxSize(AGENT_READ_TOOLS.length)
  @IsString({ each: true })
  readToolsEnabled?: string[];

  @IsOptional()
  @IsArray()
  @ArrayMaxSize(AGENT_PROPOSAL_TOOLS.length)
  @IsString({ each: true })
  proposalToolsEnabled?: string[];

  @IsInt()
  @Min(1)
  expectedVersion: number;
}

class UpdateAgentRoutineDto {
  @IsOptional()
  @IsBoolean()
  enabled?: boolean;

  @IsOptional()
  @IsInt()
  @Min(0)
  @Max(23)
  scheduleHour?: number;

  @IsOptional()
  @IsInt()
  @Min(0)
  @Max(59)
  scheduleMinute?: number;

  @IsOptional()
  @IsISO8601({ strict: true })
  nextRunAt?: string;

  @IsInt()
  @Min(1)
  expectedVersion: number;
}

class ConfigureNightlyDeliveryDto {
  @IsBoolean()
  enabled: boolean;

  @IsInt()
  @Min(1)
  expectedSettingsVersion: number;

  @IsInt()
  @Min(1)
  expectedRoutineVersion: number;
}

class ListAgentProposalGroupsDto {
  @IsOptional()
  @IsIn(['pending', 'confirmed', 'rejected', 'expired', 'failed'])
  status?: AgentProposalGroupStatus;
}

class AgentProposalGroupVersionDto {
  @IsInt()
  @Min(1)
  expectedVersion: number;
}

class UpdateAgentProfileDto {
  @IsOptional()
  @IsBoolean()
  enabled?: boolean;

  @IsOptional()
  @IsString()
  @MinLength(1)
  @MaxLength(32)
  assistantName?: string;

  @IsOptional()
  @IsIn(['concise', 'balanced', 'detailed'])
  responseStyle?: 'concise' | 'balanced' | 'detailed';

  @IsOptional()
  @IsBoolean()
  memoryEnabled?: boolean;

  @IsOptional()
  @IsBoolean()
  memorySuggestionEnabled?: boolean;

  @IsOptional()
  @IsBoolean()
  proactiveRoutinesEnabled?: boolean;

  @IsInt()
  @Min(1)
  expectedVersion: number;
}

class ListAgentMemoriesDto {
  @IsOptional()
  @IsIn(['candidate', 'active', 'revoked', 'forgotten', 'expired'])
  status?: 'candidate' | 'active' | 'revoked' | 'forgotten' | 'expired';

  @IsOptional()
  @IsIn(['member_private', 'household'])
  scope?: 'member_private' | 'household';
}

class CreateAgentMemoryCandidateDto {
  @IsString()
  @MinLength(1)
  @MaxLength(2000)
  content: string;

  @IsIn([...AGENT_MEMORY_KEYS])
  memoryKey: AgentMemoryKey;

  @IsOptional()
  @IsIn([...AGENT_MEMORY_KEYS])
  category?: AgentMemoryKey;

  @IsOptional()
  @IsIn(['preference', 'fact', 'episodic_summary', 'routine_context'])
  kind?: 'preference' | 'fact' | 'episodic_summary' | 'routine_context';
}

class AgentMemoryVersionDto {
  @IsInt()
  @Min(1)
  expectedVersion: number;
}

class CorrectAgentMemoryDto extends AgentMemoryVersionDto {
  @IsString()
  @MinLength(1)
  @MaxLength(2000)
  content: string;

  @IsOptional()
  @IsIn([...AGENT_MEMORY_KEYS])
  memoryKey?: AgentMemoryKey;

  @IsOptional()
  @IsIn([...AGENT_MEMORY_KEYS])
  category?: AgentMemoryKey;

  @IsOptional()
  @IsIn(['preference', 'fact', 'episodic_summary', 'routine_context'])
  kind?: 'preference' | 'fact' | 'episodic_summary' | 'routine_context';
}

class ConfirmAgentProposalDto {
  @IsInt()
  @Min(1)
  expectedVersion: number;

  @IsString()
  @MinLength(1)
  @MaxLength(180)
  clientRequestId: string;
}

class RejectAgentProposalDto {
  @IsInt()
  @Min(1)
  expectedVersion: number;
}

class CreateAgentChannelPairingDto {
  @IsUUID()
  memberId: string;

  @IsString()
  @MinLength(2)
  @MaxLength(32)
  platform: string;

  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(60)
  expiresInMinutes?: number;

  @IsString()
  @MinLength(1)
  @MaxLength(180)
  idempotencyKey: string;
}

class RevokeAgentChannelDto {
  @IsInt()
  @Min(1)
  expectedVersion: number;
}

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
    @Body() dto: UpdateAgentSettingsDto,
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
    @Param('kind') kind: AgentRoutineKind,
    @Body() dto: UpdateAgentRoutineDto,
    @CurrentUser() user: JwtUser,
  ) {
    return this.routines.update(kind, dto, user);
  }

  @Put('routines/nightly_digest/delivery')
  @RequireCapabilities('manage_agent')
  configureNightlyDelivery(
    @Body() dto: ConfigureNightlyDeliveryDto,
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
    @Body() dto: UpdateAgentProfileDto,
    @CurrentUser() user: JwtUser,
  ) {
    return this.service.updateProfile(dto, user);
  }

  @Get('memories')
  memories(
    @Query() query: ListAgentMemoriesDto,
    @CurrentUser() user: JwtUser,
  ) {
    return this.memory.list(query, user);
  }

  @Post('memories/candidates')
  createMemoryCandidate(
    @Body() dto: CreateAgentMemoryCandidateDto,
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
    @Param('id') id: string,
    @Body() dto: AgentMemoryVersionDto,
    @CurrentUser() user: JwtUser,
  ) {
    return this.memory.confirm(id, dto.expectedVersion, user);
  }

  @Post('memories/:id/share')
  shareMemory(
    @Param('id') id: string,
    @Body() dto: AgentMemoryVersionDto,
    @CurrentUser() user: JwtUser,
  ) {
    return this.memory.share(id, dto.expectedVersion, user);
  }

  @Patch('memories/:id')
  correctMemory(
    @Param('id') id: string,
    @Body() dto: CorrectAgentMemoryDto,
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
    @Param('id') id: string,
    @Body() dto: AgentMemoryVersionDto,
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
    @Body() dto: CreateConversationDto,
    @CurrentUser() user: JwtUser,
  ) {
    return this.service.createConversation(dto.title, user);
  }

  @Get('conversations/:id')
  conversation(@Param('id') id: string, @CurrentUser() user: JwtUser) {
    return this.service.detail(id, user);
  }

  @Delete('conversations/:id')
  archive(@Param('id') id: string, @CurrentUser() user: JwtUser) {
    return this.service.archiveConversation(id, user);
  }

  @Post('conversations/:id/messages')
  @HttpCode(202)
  send(
    @Param('id') id: string,
    @Body() dto: SendAgentMessageDto,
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
  cancel(@Param('id') id: string, @CurrentUser() user: JwtUser) {
    return this.service.cancel(id, user);
  }

  @Post('runs/:id/retry')
  @HttpCode(202)
  retry(
    @Param('id') id: string,
    @Body() dto: RetryAgentRunDto,
    @CurrentUser() user: JwtUser,
  ) {
    return this.service.retry(id, dto.clientRequestId, user);
  }

  @Post('proposals/:id/confirm')
  confirmProposal(
    @Param('id') id: string,
    @Body() dto: ConfirmAgentProposalDto,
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
    @Param('id') id: string,
    @Body() dto: RejectAgentProposalDto,
    @CurrentUser() user: JwtUser,
  ) {
    return this.proposals.reject(id, dto.expectedVersion, user);
  }

  @Get('proposal-groups')
  proposalGroupList(
    @Query() query: ListAgentProposalGroupsDto,
    @CurrentUser() user: JwtUser,
  ) {
    return this.proposalGroups.list(query.status, user);
  }

  @Get('proposal-groups/:id')
  proposalGroup(
    @Param('id') id: string,
    @CurrentUser() user: JwtUser,
  ) {
    return this.proposalGroups.detail(id, user);
  }

  @Post('proposal-groups/:id/confirm')
  confirmProposalGroup(
    @Param('id') id: string,
    @Body() dto: AgentProposalGroupVersionDto,
    @CurrentUser() user: JwtUser,
  ) {
    return this.proposalGroups.confirm(id, dto.expectedVersion, user);
  }

  @Post('proposal-groups/:id/reject')
  rejectProposalGroup(
    @Param('id') id: string,
    @Body() dto: AgentProposalGroupVersionDto,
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
    @Body() dto: CreateAgentChannelPairingDto,
    @CurrentUser() user: JwtUser,
  ) {
    return this.channels.createPairing(dto, user);
  }

  @Post('channel-pairings/:id/revoke')
  @RequireCapabilities('manage_agent')
  revokePairing(@Param('id') id: string, @CurrentUser() user: JwtUser) {
    return this.channels.revokePairing(id, user);
  }

  @Post('channels/:id/revoke')
  revokeChannel(
    @Param('id') id: string,
    @Body() dto: RevokeAgentChannelDto,
    @CurrentUser() user: JwtUser,
  ) {
    return this.channels.revokeChannel(id, dto.expectedVersion, user);
  }
}
