import {
  BadRequestException,
  Controller,
  Get,
  Patch,
  Post,
  Query,
  Res,
  UploadedFile,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { Response } from 'express';
import { extname } from 'node:path';
import { memoryStorage } from 'multer';
import {
  createMemoryBody,
  memoryListQuery,
  memoryVersionOperationBody,
  updateMemoryBody,
  uploadMemoryPhotoBody,
  uuid,
  type CreateMemoryBody,
  type MemoryListQuery,
  type MemoryVersionOperationBody,
  type UpdateMemoryBody,
  type UploadMemoryPhotoBody,
} from '@family/contracts';
import { CurrentUser, JwtUser, Public } from '../auth/jwt.guard';
import { multipartLimits } from '../common/multipart';
import { ZodBody, ZodParam, ZodQuery } from '../common/zod';
import { MemoriesService } from './memories.service';
import { MemoryPhotosService } from './memory-photos.service';
import { MemoryWritesService } from './memory-writes.service';

const MEMORY_PHOTO_MIME_TYPES = new Set([
  'image/gif',
  'image/jpeg',
  'image/png',
  'image/webp',
]);

@Controller()
export class MemoriesController {
  constructor(
    private readonly service: MemoriesService,
    private readonly photoService: MemoryPhotosService,
    private readonly writes: MemoryWritesService,
  ) {}

  @Get('memories')
  list(@ZodQuery(memoryListQuery) query: MemoryListQuery, @CurrentUser() user: JwtUser) {
    return this.service.list(query, user);
  }

  @Get('memories/:id')
  detail(@ZodParam('id', uuid) id: string, @CurrentUser() user: JwtUser) {
    return this.service.detail(id, user);
  }

  @Post('memories')
  create(@ZodBody(createMemoryBody) dto: CreateMemoryBody, @CurrentUser() user: JwtUser) {
    return this.writes.create(dto, user);
  }

  @Patch('memories/:id')
  update(
    @ZodParam('id', uuid) id: string,
    @ZodBody(updateMemoryBody) dto: UpdateMemoryBody,
    @CurrentUser() user: JwtUser,
  ) {
    return this.writes.update(id, dto, user);
  }

  @Post('memories/:id/archive')
  archive(
    @ZodParam('id', uuid) id: string,
    @ZodBody(memoryVersionOperationBody) dto: MemoryVersionOperationBody,
    @CurrentUser() user: JwtUser,
  ) {
    return this.writes.archive(id, dto, user);
  }

  @Post('memories/:id/restore')
  restore(
    @ZodParam('id', uuid) id: string,
    @ZodBody(memoryVersionOperationBody) dto: MemoryVersionOperationBody,
    @CurrentUser() user: JwtUser,
  ) {
    return this.writes.restore(id, dto, user);
  }

  @Post('memories/:id/photos')
  @UseInterceptors(
    FileInterceptor('file', {
      storage: memoryStorage(),
      fileFilter: (_request, file, callback) =>
        MEMORY_PHOTO_MIME_TYPES.has(file.mimetype)
          ? callback(null, true)
          : callback(
              new BadRequestException('回忆照片只支持 GIF、JPEG、PNG 或 WebP'),
              false,
            ),
      limits: multipartLimits({ fileSize: 10 * 1024 * 1024 }),
    }),
  )
  uploadPhoto(
    @ZodParam('id', uuid) id: string,
    @ZodBody(uploadMemoryPhotoBody) dto: UploadMemoryPhotoBody,
    @UploadedFile() file: Express.Multer.File | undefined,
    @CurrentUser() user: JwtUser,
  ) {
    return this.photoService.uploadPhoto(id, dto, file, user);
  }

  @Public()
  @Get('memories/:memoryId/photos/:photoId/content')
  async photoContent(
    @ZodParam('memoryId', uuid) memoryId: string,
    @ZodParam('photoId', uuid) photoId: string,
    @Query('expires') expires: string,
    @Query('signature') signature: string,
    @Res() response: Response,
  ) {
    const content = await this.photoService.photoContent(
      memoryId,
      photoId,
      expires,
      signature,
    );
    const extension = extname(content.fileName).toLowerCase();
    response.setHeader('Content-Type', content.contentType);
    response.setHeader('Content-Length', String(content.body.length));
    response.setHeader('Cache-Control', 'private, no-store');
    response.setHeader('X-Content-Type-Options', 'nosniff');
    response.setHeader(
      'Content-Disposition',
      `inline; filename="family-memory${extension}"`,
    );
    response.status(200).end(content.body);
  }
}
