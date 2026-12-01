import { Controller, Get, Patch, Post, Put } from '@nestjs/common';
import {
  queueBackupRunBody,
  updateBackupPolicyBody,
  uuid,
  type QueueBackupRunBody,
  type UpdateBackupPolicyBody,
} from '@family/contracts';
import { CurrentUser, JwtUser } from '../auth/jwt.guard';
import { ZodBody, ZodParam } from '../common/zod';
import { SystemBackupService } from './system-backup.service';

@Controller('system/backups')
export class SystemBackupController {
  constructor(private readonly service: SystemBackupService) {}

  @Get()
  dashboard(@CurrentUser() user: JwtUser) {
    return this.service.dashboard(user);
  }

  @Put('policy')
  updatePolicy(
    @ZodBody(updateBackupPolicyBody) dto: UpdateBackupPolicyBody,
    @CurrentUser() user: JwtUser,
  ) {
    return this.service.updatePolicy(dto, user);
  }

  @Post('runs')
  queueBackup(
    @ZodBody(queueBackupRunBody) dto: QueueBackupRunBody,
    @CurrentUser() user: JwtUser,
  ) {
    return this.service.queueBackup(dto, user);
  }

  @Post('capacity-checks')
  queueCapacityCheck(
    @ZodBody(queueBackupRunBody) dto: QueueBackupRunBody,
    @CurrentUser() user: JwtUser,
  ) {
    return this.service.queueCapacityCheck(dto, user);
  }

  @Post('runs/:id/restore-drills')
  queueRestoreDrill(
    @ZodParam('id', uuid) id: string,
    @ZodBody(queueBackupRunBody) dto: QueueBackupRunBody,
    @CurrentUser() user: JwtUser,
  ) {
    return this.service.queueRestoreDrill(id, dto, user);
  }

  @Patch('runs/:id/cancel')
  cancelRun(
    @ZodParam('id', uuid) id: string,
    @CurrentUser() user: JwtUser,
  ) {
    return this.service.cancelRun(id, user);
  }
}
