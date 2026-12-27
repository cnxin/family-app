import { z } from 'zod';
import { idParams, isoDateTime, nullableDateTime, removedResponse, uuid } from './common';
import { numericString } from './dishes';
import { mapPolygonSchema, mapShapeSchema, mapStorageFurnitureSchema } from './household-map';
import { defineEndpoint } from './registry';

// 对应 apps/api/src/locations/（I1 位置字典，docs/item-location-plan.md §2、§3 I1）。
// 位置是「上次放在」，不是真相；三级到顶（房间 → 柜子 / 区域 → 层格），同一层里没归档的不重名。
// I2 起每个位置带 mapShape（房间多边形 / 柜子矩形，坐标见 household-map.ts）；地图本身在 household-map.ts。

export const STORAGE_LOCATION_KINDS = ['room', 'zone', 'container', 'slot'] as const;
export const storageLocationKind = z.enum(STORAGE_LOCATION_KINDS);
export type StorageLocationKind = z.infer<typeof storageLocationKind>;

/** 三级到顶 */
export const STORAGE_LOCATION_MAX_DEPTH = 3;
/** 系统节点「未整理」的名字：家人在选择器里新建的位置挂在它下面，管理员事后归位 */
export const UNSORTED_LOCATION_NAME = '未整理';

const locationName = z.string().trim().min(1).max(40);

export const storageLocationImageUrl = z
  .string()
  .trim()
  .min(1)
  .max(2000)
  .refine(
    (value) => /^(\/uploads\/[A-Za-z0-9._-]+|https?:\/\/\S+)$/i.test(value),
    { message: '图片地址必须是上传图片或 HTTP/HTTPS 链接' },
  );

export const storageLocationSchema = z.object({
  id: uuid,
  parentId: uuid.nullable(),
  kind: storageLocationKind,
  name: z.string(),
  icon: z.string().nullable(),
  sortOrder: z.number().int(),
  note: z.string().nullable(),
  /** I4 柜内实拍照片（柜子 / 区域 / 层格支持；房间与系统节点为 null） */
  imageUrl: z.string().nullable(),
  /** 在家庭地图上的形状；层格（slot）不上图，永远是 null */
  mapShape: mapShapeSchema.nullable(),
  /** 'unsorted' = 系统节点「未整理」（不能改名、移动、归档、删除） */
  systemKey: z.enum(['unsorted']).nullable(),
  archivedAt: nullableDateTime,
  /** 1 = 房间，2 = 柜子 / 区域，3 = 层格 */
  depth: z.number().int().min(1).max(STORAGE_LOCATION_MAX_DEPTH),
  /** 「客厅 / 电视柜 / 第二层」：服务端拼好，客户端不自己拼 */
  pathLabel: z.string(),
  /** 直接放在这儿的库存物品（默认位置）、有余量的批次、资产各几样；不含子位置 */
  itemCount: z.number().int().min(0),
  createdAt: isoDateTime,
  updatedAt: isoDateTime,
});
export type StorageLocation = z.infer<typeof storageLocationSchema>;

export const storageLocationsQuery = z.object({
  /** 管理页要看归档的；选择器不要 */
  includeArchived: z.enum(['true', 'false']).optional(),
}).strict();

/** 按树的先序排好的平铺列表（父在子前、同层按 sortOrder 再按名字）。 */
export const storageLocationListSchema = z.array(storageLocationSchema);

export const createStorageLocationBody = z.object({
  /** 管理员：空 = 房间；家人：忽略，一律挂在「未整理」下 */
  parentId: uuid.nullish(),
  /** 不填按层级推：房间下默认 zone，柜子（container）下默认 slot */
  kind: storageLocationKind.optional(),
  name: locationName,
  /** 家具类型（地图编辑器 v2：收纳类家具就是带类型的柜子）；null = 自定义柜子 / 普通位置 */
  icon: mapStorageFurnitureSchema.nullish(),
  note: z.string().trim().max(500).nullish(),
  imageUrl: storageLocationImageUrl.nullish(),
}).strict();
export type CreateStorageLocationBody = z.infer<typeof createStorageLocationBody>;

/** 管理员：改名、换图标 / 备注 / 实拍照片、排序、挪到别的上级（整棵子树一起挪，深度仍不超过 3） */
export const updateStorageLocationBody = z.object({
  parentId: uuid.nullish(),
  kind: storageLocationKind.optional(),
  name: locationName.optional(),
  /** 家具类型（地图编辑器 v2：收纳类家具就是带类型的柜子）；null = 自定义柜子 / 普通位置 */
  icon: mapStorageFurnitureSchema.nullish(),
  note: z.string().trim().max(500).nullish(),
  imageUrl: storageLocationImageUrl.nullish(),
  sortOrder: z.number().int().min(0).max(9999).optional(),
}).strict();
export type UpdateStorageLocationBody = z.infer<typeof updateStorageLocationBody>;

export const storageLocationSearchQuery = z.object({ q: z.string().trim().min(1).max(40) }).strict();
export const storageLocationSearchResultSchema = z.array(
  z.object({ id: uuid, name: z.string(), kind: storageLocationKind, pathLabel: z.string() }),
);

/** 这个位置和它的子位置下放着什么（按类型分组） */
export const storageLocationContentsSchema = z.object({
  location: storageLocationSchema,
  items: z.array(z.object({
    id: uuid,
    name: z.string(),
    quantity: numericString,
    unit: z.string(),
    locationId: uuid,
  })),
  batches: z.array(z.object({
    id: uuid,
    inventoryItemId: uuid,
    itemName: z.string(),
    quantity: numericString,
    unit: z.string(),
    expiresOn: z.string().nullable(),
    locationId: uuid,
  })),
  assets: z.array(z.object({ id: uuid, name: z.string(), category: z.string(), locationId: uuid })),
});
export type StorageLocationContents = z.infer<typeof storageLocationContentsSchema>;

/** 地图编辑器改形状（管理员）：null = 从地图上拿掉（位置本身不动） */
export const setLocationShapeBody = z.object({ mapShape: mapShapeSchema.nullable() }).strict();
export type SetLocationShapeBody = z.infer<typeof setLocationShapeBody>;

/** 柜内实拍照片（I4）：全家都能拍、换、移除；传 null 清掉照片 */
export const setLocationPhotoBody = z.object({ imageUrl: storageLocationImageUrl.nullable() }).strict();
export type SetLocationPhotoBody = z.infer<typeof setLocationPhotoBody>;

/**
 * 拆分房间（地图编辑器 v2 §2.3）：客户端按画的线切好两块，大的留给原房间（原名原 id），小的建成新房间。
 * 服务端一个事务：改原形状、建新房间、中心点落在新块里的柜子 / 区域和装饰挪过去；直接记在原房间上的东西不动。
 */
export const splitLocationBody = z
  .object({ shape: mapPolygonSchema, newRoom: z.object({ name: locationName, shape: mapPolygonSchema }).strict() })
  .strict();
export type SplitLocationBody = z.infer<typeof splitLocationBody>;
export const splitLocationResultSchema = z.object({
  room: storageLocationSchema,
  created: storageLocationSchema,
  /** 跟着新块走的柜子 / 区域有几个 */
  movedLocations: z.number().int().min(0),
});
export type SplitLocationResult = z.infer<typeof splitLocationResultSchema>;

/**
 * 合并房间（§2.4，拍板 3）：这间并进 intoId，形状换成两块的并集（客户端算好）。一个事务：
 * 子位置挪到目标下（重名加「 2」）、记在这间上的物品 / 批次 / 资产改记到目标、装饰跟着走、这间归档。
 */
export const mergeLocationBody = z.object({ intoId: uuid, shape: mapPolygonSchema }).strict();
export type MergeLocationBody = z.infer<typeof mergeLocationBody>;
export const mergeLocationResultSchema = z.object({
  room: storageLocationSchema,
  moved: z.object({
    locations: z.number().int().min(0),
    items: z.number().int().min(0),
    batches: z.number().int().min(0),
    assets: z.number().int().min(0),
  }),
});
export type MergeLocationResult = z.infer<typeof mergeLocationResultSchema>;

/** 按名字找东西放在哪（地图搜索高亮、⌘K、agent 共用）：只返回记了位置的 */
export const itemLocationQuery = z.object({ q: z.string().trim().min(1).max(40) }).strict();
export const itemLocationHitSchema = z.object({
  type: z.enum(['item', 'batch', 'asset']),
  /** item / asset 是自己的 id；batch 是批次 id */
  id: uuid,
  /** 库存物品 id（item、batch 有；asset 为 null）——跳库存页用 */
  inventoryItemId: uuid.nullable(),
  name: z.string(),
  /** 「2 盒 · 到期 2026-10-03」这类补充；没有就 null */
  detail: z.string().nullable(),
  locationId: uuid,
  /** 「客厅 / 电视柜 / 第二层」 */
  pathLabel: z.string(),
  /** 所在房间（地图高亮用） */
  roomId: uuid,
  /** 最近一次入库的日期（批次是它自己的入库日，物品取最近一批；资产没有）；YYYY-MM-DD */
  placedOn: z.string().nullable(),
});
export const itemLocationHitListSchema = z.array(itemLocationHitSchema);
export type ItemLocationHit = z.infer<typeof itemLocationHitSchema>;

/** 一跳改位置（「找不到 → 改」）：批次、资产共用；null = 不记了 */
export const setLocationBody = z.object({ locationId: uuid.nullable() }).strict();
export type SetLocationBody = z.infer<typeof setLocationBody>;

export const locations = {
  list: defineEndpoint({
    method: 'GET',
    path: '/locations',
    summary: '位置树（先序平铺，含路径与每个位置直接放着几样）',
    query: storageLocationsQuery,
    response: storageLocationListSchema,
  }),
  create: defineEndpoint({
    method: 'POST',
    path: '/locations',
    summary: '新建位置（家人建的挂在「未整理」下）',
    body: createStorageLocationBody,
    response: storageLocationSchema,
  }),
  search: defineEndpoint({
    method: 'GET',
    path: '/locations/search',
    summary: '按名字搜位置（⌘K 用）',
    query: storageLocationSearchQuery,
    response: storageLocationSearchResultSchema,
  }),
  update: defineEndpoint({
    method: 'PATCH',
    path: '/locations/:id',
    summary: '改位置（管理员）',
    params: idParams,
    body: updateStorageLocationBody,
    response: storageLocationSchema,
  }),
  archive: defineEndpoint({
    method: 'POST',
    path: '/locations/:id/archive',
    summary: '归档位置及其子位置（管理员；有东西引用也可以，东西的记录保留）',
    params: idParams,
    response: storageLocationSchema,
  }),
  remove: defineEndpoint({
    method: 'DELETE',
    path: '/locations/:id',
    summary: '删除位置（管理员；有子位置或被引用时 409，只能归档）',
    params: idParams,
    response: removedResponse,
  }),
  find: defineEndpoint({
    method: 'GET',
    path: '/locations/find',
    summary: '按物品名找「上次放在」哪（库存物品、批次、资产，只含记了位置的）',
    query: itemLocationQuery,
    response: itemLocationHitListSchema,
  }),
  shape: defineEndpoint({
    method: 'PATCH',
    path: '/locations/:id/shape',
    summary: '改位置在地图上的形状（管理员；地图编辑器高频调用）',
    params: idParams,
    body: setLocationShapeBody,
    response: storageLocationSchema,
  }),
  photo: defineEndpoint({
    method: 'PATCH',
    path: '/locations/:id/photo',
    summary: '上传、更换或移除柜内实拍照片（全家可用；柜子 / 区域 / 层格支持，房间与系统位置不支持）',
    params: idParams,
    body: setLocationPhotoBody,
    response: storageLocationSchema,
  }),
  split: defineEndpoint({
    method: 'POST',
    path: '/locations/:id/split',
    summary: '拆分房间（管理员；原房间留大块，小块建成新房间，柜子按中心点归属）',
    params: idParams,
    body: splitLocationBody,
    response: splitLocationResultSchema,
  }),
  merge: defineEndpoint({
    method: 'POST',
    path: '/locations/:id/merge',
    summary: '合并房间（管理员；子位置、物品、批次、资产改记到目标，这间归档）',
    params: idParams,
    body: mergeLocationBody,
    response: mergeLocationResultSchema,
  }),
  contents: defineEndpoint({
    method: 'GET',
    path: '/locations/:id/contents',
    summary: '这个位置及子位置下的物品、批次、资产',
    params: idParams,
    response: storageLocationContentsSchema,
  }),
};
