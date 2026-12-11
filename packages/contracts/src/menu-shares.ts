import { z } from 'zod';
import { dateOnly, idParams, isoDateTime, nullableDateTime, uuid } from './common';
import { dishCategory } from './dishes';
import { mealType } from './menus';
import { defineEndpoint } from './registry';

export const MENU_SHARE_REQUEST_STATUSES = ['pending', 'accepted', 'rejected'] as const;
export const menuShareRequestStatus = z.enum(MENU_SHARE_REQUEST_STATUSES);
export type MenuShareRequestStatus = z.infer<typeof menuShareRequestStatus>;

export const menuShareTokenString = z
  .string()
  .min(16)
  .max(128)
  .regex(/^[A-Za-z0-9_-]+$/, '分享令牌格式无效');

export const menuShareTokenParams = z.object({
  token: menuShareTokenString,
});

export const menuShareWithdrawParams = z.object({
  token: menuShareTokenString,
  requestId: uuid,
});

export const menuShareLinkSchema = z.object({
  id: uuid,
  householdId: uuid,
  menuDate: dateOnly,
  mealType: mealType.nullable(),
  title: z.string().nullable(),
  createdById: uuid,
  createdByName: z.string(),
  expiresAt: isoDateTime,
  revokedAt: nullableDateTime,
  isActive: z.boolean(),
  pendingCount: z.number().int().min(0),
  createdAt: isoDateTime,
});
export type MenuShareLinkView = z.infer<typeof menuShareLinkSchema>;

export const createdMenuShareSchema = z.object({
  share: menuShareLinkSchema,
  shareToken: menuShareTokenString,
});
export type CreatedMenuShare = z.infer<typeof createdMenuShareSchema>;

export const menuShareRequestSchema = z.object({
  id: uuid,
  shareLinkId: uuid,
  menuDate: dateOnly,
  mealType,
  dishId: uuid,
  dishName: z.string(),
  dishCategory,
  dishPhotoUrl: z.string().nullable(),
  guestName: z.string(),
  note: z.string().nullable(),
  status: menuShareRequestStatus,
  reviewedByName: z.string().nullable(),
  reviewedAt: nullableDateTime,
  adoptedMenuItemId: uuid.nullable(),
  createdAt: isoDateTime,
});
export type MenuShareRequestView = z.infer<typeof menuShareRequestSchema>;

export const menuShareOverviewSchema = z.object({
  shares: z.array(menuShareLinkSchema),
  requests: z.array(menuShareRequestSchema),
});
export type MenuShareOverview = z.infer<typeof menuShareOverviewSchema>;

export const createMenuShareBody = z.object({
  menuDate: dateOnly,
  mealType: mealType.nullish(),
  title: z.string().trim().max(120).nullish(),
  expiresInHours: z.number().int().min(1).max(168).optional(),
});
export type CreateMenuShareBody = z.infer<typeof createMenuShareBody>;

export const menuShareListQuery = z.object({
  date: dateOnly,
});
export type MenuShareListQuery = z.infer<typeof menuShareListQuery>;

export const reviewMenuShareRequestBody = z.object({
  action: z.enum(['accept', 'reject']),
});
export type ReviewMenuShareRequestBody = z.infer<typeof reviewMenuShareRequestBody>;

export const acceptAllMenuShareResponse = z.object({
  shareId: uuid,
  acceptedCount: z.number().int().min(0),
});
export type AcceptAllMenuShareResponse = z.infer<typeof acceptAllMenuShareResponse>;

export const publicShareDishSchema = z.object({
  id: uuid,
  name: z.string(),
  category: dishCategory,
  photoUrl: z.string().nullable(),
  estMinutes: z.number().int().nullable(),
  difficulty: z.number().int(),
});
export type PublicShareDish = z.infer<typeof publicShareDishSchema>;

export const publicMenuShareRequestSchema = z.object({
  id: uuid,
  mealType,
  dishId: uuid,
  dishName: z.string(),
  dishCategory,
  guestName: z.string(),
  note: z.string().nullable(),
  status: menuShareRequestStatus,
  createdAt: isoDateTime,
});
export type PublicMenuShareRequest = z.infer<typeof publicMenuShareRequestSchema>;

export const publicMenuShareViewSchema = z.object({
  householdName: z.string(),
  hostName: z.string(),
  menuDate: dateOnly,
  mealType: mealType.nullable(),
  allowedMeals: z.array(mealType).min(1),
  title: z.string().nullable(),
  expiresAt: isoDateTime,
  existingMeals: z.array(
    z.object({
      mealType,
      locked: z.boolean(),
      dishNames: z.array(z.string()),
    }),
  ),
  dishes: z.array(publicShareDishSchema),
  myRequests: z.array(publicMenuShareRequestSchema),
});
export type PublicMenuShareView = z.infer<typeof publicMenuShareViewSchema>;

export const publicMenuShareQuery = z.object({
  clientToken: z.string().min(8).max(128).optional(),
});
export type PublicMenuShareQuery = z.infer<typeof publicMenuShareQuery>;

export const publicWithdrawShareQuery = z.object({
  clientToken: z.string().min(8).max(128),
});
export type PublicWithdrawShareQuery = z.infer<typeof publicWithdrawShareQuery>;

export const submitMenuShareRequestsBody = z.object({
  guestName: z.string().trim().min(1, '请填写你的称呼').max(40),
  clientToken: z.string().min(8).max(128),
  mealType,
  items: z
    .array(
      z.object({
        dishId: uuid,
        note: z.string().trim().max(200).optional(),
      }),
    )
    .min(1, '至少选一道菜')
    .max(20, '单次最多提交 20 道菜')
    .refine(
      (items) => new Set(items.map((item) => item.dishId)).size === items.length,
      '请勿重复选择同一道菜',
    ),
});
export type SubmitMenuShareRequestsBody = z.infer<typeof submitMenuShareRequestsBody>;

export const menuShares = {
  create: defineEndpoint({
    method: 'POST',
    path: '/menus/shares',
    summary: '创建点菜分享链接（明文令牌仅返回一次）',
    body: createMenuShareBody,
    response: createdMenuShareSchema,
  }),
  list: defineEndpoint({
    method: 'GET',
    path: '/menus/shares',
    summary: '按日期查看点菜分享链接与待确认点菜请求',
    query: menuShareListQuery,
    response: menuShareOverviewSchema,
  }),
  revoke: defineEndpoint({
    method: 'DELETE',
    path: '/menus/shares/:id',
    summary: '提前关闭点菜分享链接',
    params: idParams,
    response: z.object({ id: uuid, revoked: z.literal(true) }),
  }),
  reviewRequest: defineEndpoint({
    method: 'POST',
    path: '/menu-share-requests/:id/review',
    summary: '采纳或忽略一条分享点菜请求（采纳后写入正式菜单）',
    params: idParams,
    body: reviewMenuShareRequestBody,
    response: menuShareRequestSchema,
  }),
  acceptAll: defineEndpoint({
    method: 'POST',
    path: '/menus/shares/:id/accept-all',
    summary: '一键采纳该分享链接下全部待确认点菜请求',
    params: idParams,
    response: acceptAllMenuShareResponse,
  }),
  publicGet: defineEndpoint({
    method: 'GET',
    path: '/menu-shares/:token',
    summary: '免登录读取点菜分享页公开目录与本人已提请求',
    params: menuShareTokenParams,
    query: publicMenuShareQuery,
    response: publicMenuShareViewSchema,
  }),
  publicSubmit: defineEndpoint({
    method: 'POST',
    path: '/menu-shares/:token/requests',
    summary: '免登录提交分享点菜请求（进入待确认池）',
    params: menuShareTokenParams,
    body: submitMenuShareRequestsBody,
    response: z.array(publicMenuShareRequestSchema),
  }),
  publicWithdraw: defineEndpoint({
    method: 'DELETE',
    path: '/menu-shares/:token/requests/:requestId',
    summary: '免登录撤回尚未被家里人处理的点菜请求',
    params: menuShareWithdrawParams,
    query: publicWithdrawShareQuery,
    response: z.object({ id: uuid, withdrawn: z.literal(true) }),
  }),
};
