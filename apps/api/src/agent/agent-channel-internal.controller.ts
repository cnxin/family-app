import {
  CanActivate,
  Controller,
  ExecutionContext,
  Get,
  Injectable,
  Post,
  Res,
  UnauthorizedException,
  UseGuards,
} from '@nestjs/common';
import {
  agentChannelMessageBody,
  pairAgentChannelBody,
  uuid,
  type AgentChannelMessageBody,
  type PairAgentChannelBody,
} from '@family/contracts';
import { Request, Response } from 'express';
import { Public } from '../auth/jwt.guard';
import { ZodBody, ZodParam } from '../common/zod';
import { authorizedAgentInternal } from './agent-internal-auth';
import { AgentChannelsService } from './agent-channels.service';

@Injectable()
class AgentInternalAuthGuard implements CanActivate {
  canActivate(context: ExecutionContext): boolean {
    const request = context.switchToHttp().getRequest<Request>();
    if (authorizedAgentInternal(request)) return true;
    throw new UnauthorizedException({
      error: 'UNAUTHORIZED',
      message: '内部智能体凭据无效',
    });
  }
}

@Controller('internal/agent/channels')
@Public()
@UseGuards(AgentInternalAuthGuard)
export class AgentChannelInternalController {
  constructor(private readonly channels: AgentChannelsService) {}

  @Post('pair')
  async pair(
    @ZodBody(pairAgentChannelBody) dto: PairAgentChannelBody,
    @Res() response: Response,
  ) {
    const result = await this.channels.pair(
      dto.pairingCode,
      dto.externalAccountId,
      dto.externalDisplayName,
      dto.externalAccountHint,
    );
    response.json({ data: result });
  }

  @Post(':channelId/messages')
  async message(
    @ZodParam('channelId', uuid) channelId: string,
    @ZodBody(agentChannelMessageBody) dto: AgentChannelMessageBody,
    @Res() response: Response,
  ) {
    const result = await this.channels.sendChannelMessage(
      channelId,
      dto.externalThreadRef,
      dto.message,
      dto.clientRequestId,
    );
    response.status(202).json({ data: result });
  }

  @Get(':channelId/runs/:runId')
  async run(
    @ZodParam('channelId', uuid) channelId: string,
    @ZodParam('runId', uuid) runId: string,
    @Res() response: Response,
  ) {
    const result = await this.channels.channelRun(channelId, runId);
    response.json({ data: result });
  }
}
