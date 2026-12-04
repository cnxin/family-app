import { BadRequestException, Body, Param, PipeTransform, Query } from '@nestjs/common';
import type { ZodType } from 'zod';

/**
 * 用 `packages/contracts` 里的 Zod schema 校验请求参数、查询参数与请求体。
 *
 * 全仓请求校验已统一收敛至 `@family/contracts`：
 * - `z.object` 默认剥离未声明字段（等价于原 whitelist 行为）；
 * - `BadRequestException(string)` 经 `AllExceptionsFilter` 映射为统一的
 *   `{ error: { code: 'Bad Request', message } }` 响应结构。
 */
export class ZodValidationPipe<T> implements PipeTransform<unknown, T> {
  constructor(private readonly schema: ZodType<T>) {}

  transform(value: unknown): T {
    const result = this.schema.safeParse(value);
    if (result.success) return result.data;
    throw new BadRequestException(
      result.error.issues
        .slice(0, 5)
        .map((issue) => `${issue.path.join('.') || '$'} ${issue.message}`)
        .join('; '),
    );
  }
}

/** `@ZodBody(createPollBody) body: CreatePollBody` */
export const ZodBody = <T>(schema: ZodType<T>) =>
  Body(new ZodValidationPipe(schema));

/** `@ZodQuery(pollListQuery) query: PollListQuery` */
export const ZodQuery = <T>(schema: ZodType<T>) =>
  Query(new ZodValidationPipe(schema));

/** 单个路径参数：`@ZodParam('id', uuid) id: string` */
export const ZodParam = <T>(name: string, schema: ZodType<T>) =>
  Param(name, new ZodValidationPipe(schema));
