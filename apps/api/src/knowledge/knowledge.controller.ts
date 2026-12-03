import { Controller, Get, Patch, Post } from '@nestjs/common';
import {
  createKnowledgeArticleBody,
  knowledgeListQuery,
  knowledgeRevisionVersionParam,
  knowledgeVersionOperationBody,
  updateKnowledgeArticleBody,
  uuid,
  type CreateKnowledgeArticleBody,
  type KnowledgeListQuery,
  type KnowledgeVersionOperationBody,
  type UpdateKnowledgeArticleBody,
} from '@family/contracts';
import { CurrentUser, JwtUser } from '../auth/jwt.guard';
import { ZodBody, ZodParam, ZodQuery } from '../common/zod';
import { KnowledgeService } from './knowledge.service';

@Controller()
export class KnowledgeController {
  constructor(private readonly service: KnowledgeService) {}

  @Get('knowledge-articles')
  list(
    @ZodQuery(knowledgeListQuery) query: KnowledgeListQuery,
    @CurrentUser() user: JwtUser,
  ) {
    return this.service.list(query, user);
  }

  @Get('knowledge-articles/:id/revisions')
  revisions(@ZodParam('id', uuid) id: string, @CurrentUser() user: JwtUser) {
    return this.service.listRevisions(id, user);
  }

  @Get('knowledge-articles/:id')
  detail(@ZodParam('id', uuid) id: string, @CurrentUser() user: JwtUser) {
    return this.service.detail(id, user);
  }

  @Post('knowledge-articles')
  create(
    @ZodBody(createKnowledgeArticleBody) dto: CreateKnowledgeArticleBody,
    @CurrentUser() user: JwtUser,
  ) {
    return this.service.create(dto, user);
  }

  @Patch('knowledge-articles/:id')
  update(
    @ZodParam('id', uuid) id: string,
    @ZodBody(updateKnowledgeArticleBody) dto: UpdateKnowledgeArticleBody,
    @CurrentUser() user: JwtUser,
  ) {
    return this.service.update(id, dto, user);
  }

  @Post('knowledge-articles/:id/archive')
  archive(
    @ZodParam('id', uuid) id: string,
    @ZodBody(knowledgeVersionOperationBody) dto: KnowledgeVersionOperationBody,
    @CurrentUser() user: JwtUser,
  ) {
    return this.service.archive(id, dto, user);
  }

  @Post('knowledge-articles/:id/restore')
  restore(
    @ZodParam('id', uuid) id: string,
    @ZodBody(knowledgeVersionOperationBody) dto: KnowledgeVersionOperationBody,
    @CurrentUser() user: JwtUser,
  ) {
    return this.service.restore(id, dto, user);
  }

  @Post('knowledge-articles/:id/revisions/:version/restore')
  restoreRevision(
    @ZodParam('id', uuid) id: string,
    @ZodParam('version', knowledgeRevisionVersionParam) version: number,
    @ZodBody(knowledgeVersionOperationBody) dto: KnowledgeVersionOperationBody,
    @CurrentUser() user: JwtUser,
  ) {
    return this.service.restoreRevision(id, version, dto, user);
  }
}
