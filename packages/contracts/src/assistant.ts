import { z } from 'zod';
import { isoDateTime, uuid } from './common';
import { defineEndpoint } from './registry';

// 对应 apps/api/src/assistant/assistant-utterances.module.ts（J2，docs/architecture.md §2.3、§4 J2）。
//
// 助理原话：⌘K、今天页搜索条、小管家对话每「一次输入结束」记一条——原话、从哪个入口来、命中哪一档哪个意图、
// 最后怎么结束（点了哪条）。这是第 0 档模板迭代与评测集的唯一数据源，只存本地库，不出网。
// 助理层不是插件（§3.1）：路由不推事件、不进动态流水、不进通知。

export const ASSISTANT_UTTERANCE_SOURCES = ['command_palette', 'today_search', 'agent_chat'] as const;
export const assistantUtteranceSource = z.enum(ASSISTANT_UTTERANCE_SOURCES);
export type AssistantUtteranceSource = z.infer<typeof assistantUtteranceSource>;

/**
 * 一次输入怎么结束：navigated 点了某条；proposed 生成了提案（J3 起）；candidates 有候选但没点就关了；
 * no_match 没有候选；dismissed 输过字又全删掉再关。
 *
 * source = agent_chat（小管家对话，服务端在 run 结束时记，tier = 2，J4.2）只用三种：
 * proposed 这次 run 产生了提案或提案组；dismissed run 失败或被取消；no_match 只回答、没有动作。
 * navigated / candidates 不适用；重试不再记。
 */
export const ASSISTANT_UTTERANCE_OUTCOMES = ['navigated', 'proposed', 'candidates', 'no_match', 'dismissed'] as const;
export const assistantUtteranceOutcome = z.enum(ASSISTANT_UTTERANCE_OUTCOMES);
export type AssistantUtteranceOutcome = z.infer<typeof assistantUtteranceOutcome>;

/** 点的那条是什么：⌘K 的动作 / 页面 / 菜品 / 东西，或交给小管家。J3 拿它当人工标注。 */
export const ASSISTANT_UTTERANCE_CHOSEN_KINDS = ['action', 'page', 'dish', 'item', 'agent'] as const;
export const assistantUtteranceChosenKind = z.enum(ASSISTANT_UTTERANCE_CHOSEN_KINDS);
export type AssistantUtteranceChosenKind = z.infer<typeof assistantUtteranceChosenKind>;

const intentId = z.string().trim().min(1).max(80);

export const createAssistantUtteranceBody = z
  .object({
    /** 前端打开面板时生成；同一家、同一人、同一个 clientId 重复提交返回同一条。 */
    clientId: uuid,
    text: z.string().trim().min(1).max(200),
    source: assistantUtteranceSource,
    outcome: assistantUtteranceOutcome,
    chosenKind: assistantUtteranceChosenKind.nullable().optional(),
    chosenId: z.string().trim().min(1).max(120).nullable().optional(),
    /** 下面四个 J3 起由引擎填；J2 前端一律不传。 */
    tier: z.number().int().min(0).max(2).nullable().optional(),
    intentId: intentId.nullable().optional(),
    confidence: z.number().min(0).max(1).nullable().optional(),
    correctedIntentId: intentId.nullable().optional(),
  })
  .strict()
  .refine((body) => body.outcome !== 'navigated' || Boolean(body.chosenKind), {
    message: '点了某条（navigated）时要带上 chosenKind',
    path: ['chosenKind'],
  });
export type CreateAssistantUtteranceBody = z.infer<typeof createAssistantUtteranceBody>;

export const assistantUtteranceSchema = z.object({
  id: uuid,
  memberId: uuid,
  /** 说话的人现在的名字；成员已删时为 null。 */
  memberName: z.string().nullable(),
  text: z.string(),
  source: assistantUtteranceSource,
  tier: z.number().int().nullable(),
  intentId: z.string().nullable(),
  confidence: z.number().nullable(),
  outcome: assistantUtteranceOutcome,
  chosenKind: assistantUtteranceChosenKind.nullable(),
  chosenId: z.string().nullable(),
  correctedIntentId: z.string().nullable(),
  createdAt: isoDateTime,
});
export type AssistantUtterance = z.infer<typeof assistantUtteranceSchema>;

/** 列表与导出的筛选。成员（没有 manage_agent）只能看自己的：memberId 不传或传自己。 */
export const assistantUtteranceFilterQuery = z.object({
  from: isoDateTime.optional(),
  to: isoDateTime.optional(),
  source: assistantUtteranceSource.optional(),
  outcome: assistantUtteranceOutcome.optional(),
  memberId: uuid.optional(),
});
export type AssistantUtteranceFilterQuery = z.infer<typeof assistantUtteranceFilterQuery>;

export const assistantUtteranceListQuery = assistantUtteranceFilterQuery.extend({
  limit: z.coerce.number().int().min(1).max(200).default(50),
  /** 上一页最后一条的游标（倒序，按创建时间 + id）。 */
  cursor: z.string().max(200).optional(),
});
export type AssistantUtteranceListQuery = z.infer<typeof assistantUtteranceListQuery>;

export const assistantUtterancePageSchema = z.object({
  items: z.array(assistantUtteranceSchema),
  nextCursor: z.string().nullable(),
});
export type AssistantUtterancePage = z.infer<typeof assistantUtterancePageSchema>;

export const clearAssistantUtterancesQuery = z.object({ memberId: z.literal('me') });

export const assistantUtteranceDeletedSchema = z.object({ deleted: z.number().int() });

const localHttpUrl = z
  .string()
  .trim()
  .min(1)
  .max(300)
  .refine((value) => /^https?:\/\/\S+$/i.test(value), {
    message: '本地模型地址必须以 http:// 或 https:// 开头',
  });

export const assistantTier1CheckBody = z
  .object({
    baseUrl: localHttpUrl.nullable().optional(),
    model: z.string().trim().max(120).nullable().optional(),
  })
  .strict();
export type AssistantTier1CheckBody = z.infer<typeof assistantTier1CheckBody>;

export const assistantTier1CheckResultSchema = z.object({
  ok: z.boolean(),
  models: z.array(z.string()),
  modelVerified: z.boolean(),
  message: z.string().nullable(),
});
export type AssistantTier1CheckResult = z.infer<typeof assistantTier1CheckResultSchema>;

export const ASSISTANT_TIER1_INTENT_IDS = [
  'locations.find-item',
  'finance.record-expense',
  'finance.record-income',
  'menus.order',
  'shopping.add',
  'reminders.create',
  'calendar.create',
  'tasks.create',
  'media.add-watchlist',
  'memories.record',
  'inventory.create',
  'inventory.batch',
] as const;
export const assistantTier1IntentId = z.enum(ASSISTANT_TIER1_INTENT_IDS);
export type AssistantTier1IntentId = z.infer<typeof assistantTier1IntentId>;

export const assistantTier1IntentBody = z
  .object({
    text: z.string().trim().min(2).max(120),
    today: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  })
  .strict();
export type AssistantTier1IntentBody = z.infer<typeof assistantTier1IntentBody>;

export const assistantTier1MatchSchema = z.object({
  intentId: assistantTier1IntentId,
  confidence: z.number().min(0).max(1),
  kind: z.enum(['action', 'find-item']),
  label: z.string(),
  hint: z.string(),
  to: z.string(),
  itemKeyword: z.string().optional(),
});
export type AssistantTier1Match = z.infer<typeof assistantTier1MatchSchema>;

export const assistantTier1IntentResultSchema = z.object({
  matched: z.boolean(),
  match: assistantTier1MatchSchema.nullable(),
});
export type AssistantTier1IntentResult = z.infer<typeof assistantTier1IntentResultSchema>;

export const assistant = {
  checkTier1: defineEndpoint({
    method: 'POST',
    path: '/assistant/tier1/check',
    summary: '探测第 1 档本地模型（Ollama / OpenAI 兼容）连通与可用模型列表（manage_agent，纯读）',
    body: assistantTier1CheckBody,
    response: assistantTier1CheckResultSchema,
  }),
  resolveTier1Intent: defineEndpoint({
    method: 'POST',
    path: '/assistant/tier1/intent',
    summary: '用第 1 档本地模型把自然短句翻译成意图与预填槽位（仅做意图 + 槽位，不可用静默回空）',
    body: assistantTier1IntentBody,
    response: assistantTier1IntentResultSchema,
  }),
  createUtterance: defineEndpoint({
    method: 'POST',
    path: '/assistant/utterances',
    summary: '记一条助理原话（任意家庭成员，clientId 幂等；不推事件）',
    body: createAssistantUtteranceBody,
    response: assistantUtteranceSchema,
  }),
  listUtterances: defineEndpoint({
    method: 'GET',
    path: '/assistant/utterances',
    summary: '原话列表，倒序游标分页（manage_agent 看全家；成员只看自己）',
    query: assistantUtteranceListQuery,
    response: assistantUtterancePageSchema,
  }),
  exportUtterances: defineEndpoint({
    method: 'GET',
    path: '/assistant/utterances/export.csv',
    summary: '按同样筛选导出 CSV（UTF-8 BOM；manage_agent；文本流，无 JSON 响应）',
    query: assistantUtteranceFilterQuery,
    response: z.undefined(),
  }),
  removeUtterance: defineEndpoint({
    method: 'DELETE',
    path: '/assistant/utterances/:id',
    summary: '删一条原话（本人或 manage_agent）',
    params: z.object({ id: uuid }),
    response: assistantUtteranceDeletedSchema,
  }),
  clearMyUtterances: defineEndpoint({
    method: 'DELETE',
    path: '/assistant/utterances',
    summary: '清掉自己全部原话（memberId=me）',
    query: clearAssistantUtterancesQuery,
    response: assistantUtteranceDeletedSchema,
  }),
};
