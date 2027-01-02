import { z } from 'zod';
import {
  ASSISTANT_TIER1_INTENT_IDS,
  type AssistantTier1Match,
  type MealType,
} from '@family/contracts';
import { isDateOnly } from '@family/shared';

// J5 第 1 档本地模型（docs/architecture.md §4 J5、§5）：
// 模型只做「意图 + 槽位」JSON 提取，绝不直接输出跳转 URL 或写数据库；
// 服务端用 Zod 严验槽位后再拼内部预填深链，兼容 Qwen3 / DeepSeek-R1 等带 <think> 块的本地模型输出。

const MEAL_LABEL: Record<MealType, string> = { breakfast: '早餐', lunch: '午餐', dinner: '晚餐' };
const RECURRENCE_LABEL: Record<'once' | 'daily' | 'weekly' | 'monthly', string> = {
  once: '',
  daily: '每天 · ',
  weekly: '每周 · ',
  monthly: '每月 · ',
};

export function normalizeLocalModelUrl(rawBaseUrl: string): { originRoot: string; v1BaseUrl: string } | null {
  try {
    const parsed = new URL(rawBaseUrl.trim());
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return null;
    const originRoot = `${parsed.protocol}//${parsed.host}`;
    const cleanPath = parsed.pathname.replace(/\/+$/, '');
    const v1BaseUrl = cleanPath ? `${originRoot}${cleanPath}` : `${originRoot}/v1`;
    return { originRoot, v1BaseUrl };
  } catch {
    return null;
  }
}

export function buildTier1Messages(text: string, today: string) {
  return [
    {
      role: 'system' as const,
      content: [
        `你是家庭应用 ⌘K 搜索框的本地意图解析器。今天是 ${today}。`,
        '只把用户的一句话分类为以下意图之一，并提取槽位，只输出一个 JSON 对象，不要任何解释文字：',
        '- locations.find-item：找家里的物品在哪。slots: { "itemKeyword": "物品名" }',
        '- finance.record-expense：记一笔支出/花销。slots: { "amount": "正数", "title": "账目名(可选)", "date": "YYYY-MM-DD(可选)" }',
        '- finance.record-income：记一笔收入/工资/报销。slots: { "amount": "正数", "title": "账目名(可选)", "date": "YYYY-MM-DD(可选)" }',
        '- menus.order：安排某天某餐点菜或想吃某道菜。slots: { "date": "YYYY-MM-DD(可选)", "meal": "breakfast|lunch|dinner(可选)", "dish": "菜名(可选)" }',
        '- shopping.add：往购物清单加要买的东西（不含花钱记账）。slots: { "name": "物品名", "qty": "正数(可选)", "unit": "单位(可选)", "date": "YYYY-MM-DD(可选)" }',
        '- reminders.create：设置一条家庭提醒。slots: { "title": "事项名", "date": "YYYY-MM-DD(可选)", "time": "HH:mm(可选)" }',
        '- calendar.create：添加日历日程或家庭事件。slots: { "title": "事件名", "date": "YYYY-MM-DD(可选)", "time": "HH:mm(24小时制,可选)" }',
        '- tasks.create：创建家庭家务或待办任务。slots: { "title": "任务名", "date": "YYYY-MM-DD(可选)", "recurrence": "once|daily|weekly|monthly(可选)" }',
        '- media.add-watchlist：把想看的电影或剧集加进家庭片单。slots: { "title": "片名", "type": "movie|series(可选)" }',
        '- memories.record：记录一条家庭回忆。slots: { "title": "回忆标题", "date": "YYYY-MM-DD(可选)" }',
        '- inventory.create：新增或入库家庭库存。slots: { "name": "物品名", "qty": "正数(可选)", "unit": "单位(可选)" }',
        '- inventory.batch：登记库存保质期批次。slots: { "name": "物品名", "expiresOn": "YYYY-MM-DD(可选)" }',
        '- none：闲聊、语义不清或不属于以上类别。',
        '输出格式：{"intent":"...","confidence":0.0~1.0,"slots":{...}}',
      ].join('\n'),
    },
    { role: 'user' as const, content: text.trim() },
  ];
}

function extractFirstJsonObject(raw: string): unknown {
  const withoutThink = raw.replace(/<think>[\s\S]*?<\/think>/gi, '').trim();
  const start = withoutThink.indexOf('{');
  if (start < 0) return null;
  let depth = 0;
  let inString = false;
  let escaped = false;
  for (let i = start; i < withoutThink.length; i += 1) {
    const ch = withoutThink[i]!;
    if (inString) {
      if (escaped) escaped = false;
      else if (ch === '\\') escaped = true;
      else if (ch === '"') inString = false;
      continue;
    }
    if (ch === '"') inString = true;
    else if (ch === '{') depth += 1;
    else if (ch === '}') {
      depth -= 1;
      if (depth === 0) {
        try {
          return JSON.parse(withoutThink.slice(start, i + 1));
        } catch {
          return null;
        }
      }
    }
  }
  return null;
}

const rawModelIntentSchema = z.object({
  intent: z.string().trim(),
  confidence: z.coerce.number().min(0).max(1).default(0.8),
  slots: z.record(z.string(), z.unknown()).default({}),
});

function strSlot(slots: Record<string, unknown>, key: string, max: number): string {
  const val = slots[key];
  if (typeof val !== 'string' && typeof val !== 'number') return '';
  return String(val).replace(/\p{Cc}/gu, '').trim().slice(0, max);
}

function positiveAmount(raw: string): string | null {
  if (!/^\d+(?:\.\d{1,2})?$/.test(raw)) return null;
  const val = Number(raw);
  return val > 0 && val <= 999_999_999.99 ? String(Number(val.toFixed(2))) : null;
}

export function parseTier1ModelReply(rawContent: string, today: string): AssistantTier1Match | null {
  const extracted = extractFirstJsonObject(rawContent);
  const parsed = rawModelIntentSchema.safeParse(extracted);
  if (!parsed.success) return null;
  const { intent, confidence, slots } = parsed.data;
  if (confidence < 0.65) return null;
  if (!(ASSISTANT_TIER1_INTENT_IDS as readonly string[]).includes(intent)) return null;
  const intentId = intent as AssistantTier1Match['intentId'];
  const roundedConfidence = Math.round(confidence * 100) / 100;

  switch (intentId) {
    case 'locations.find-item': {
      const itemKeyword = strSlot(slots, 'itemKeyword', 24) || strSlot(slots, 'name', 24);
      if (!itemKeyword) return null;
      return {
        intentId: 'locations.find-item',
        confidence: roundedConfidence,
        kind: 'find-item',
        itemKeyword,
        label: `去库存找「${itemKeyword}」`,
        hint: '本地模型',
        to: '/house/inventory',
      };
    }
    case 'finance.record-expense':
    case 'finance.record-income': {
      const amount = positiveAmount(strSlot(slots, 'amount', 16));
      if (!amount) return null;
      const mode = intentId === 'finance.record-income' ? 'income' : 'expense';
      const title = strSlot(slots, 'title', 60);
      const rawDate = strSlot(slots, 'date', 10);
      const validDate = isDateOnly(rawDate) ? rawDate : '';
      const params = new URLSearchParams({ create: '1', kind: mode, amount });
      if (title) params.set('title', title);
      if (validDate) params.set('date', validDate);
      return {
        intentId,
        confidence: roundedConfidence,
        kind: 'action',
        label: `${mode === 'income' ? '记一笔收入' : '记一笔支出'}：${title ? `${title} ` : ''}¥${amount}`,
        hint: `本地模型${validDate ? ` · ${validDate}` : ''}`,
        to: `/house/finance?${params.toString()}`,
      };
    }
    case 'menus.order': {
      const rawDate = strSlot(slots, 'date', 10);
      const rawMeal = strSlot(slots, 'meal', 16);
      const dish = strSlot(slots, 'dish', 30);
      const hasValidDate = isDateOnly(rawDate) && rawDate >= today;
      const validMeal: MealType | null =
        rawMeal === 'breakfast' || rawMeal === 'lunch' || rawMeal === 'dinner' ? rawMeal : null;
      if (!hasValidDate && !validMeal && !dish) return null;
      const targetDate = hasValidDate ? rawDate : today;
      const targetMeal: MealType = validMeal ?? 'dinner';
      const params = new URLSearchParams({ date: targetDate, meal: targetMeal });
      if (dish) params.set('q', dish);
      return {
        intentId: 'menus.order',
        confidence: roundedConfidence,
        kind: 'action',
        label: `去点菜：${targetDate === today ? '今天' : targetDate}${MEAL_LABEL[targetMeal]}${dish ? ` · ${dish}` : ''}`,
        hint: '本地模型',
        to: `/eat/order?${params.toString()}`,
      };
    }
    case 'shopping.add': {
      const name = strSlot(slots, 'name', 30) || strSlot(slots, 'itemKeyword', 30);
      if (!name) return null;
      const rawQty = Number(strSlot(slots, 'qty', 10));
      const qty = Number.isFinite(rawQty) && rawQty > 0 && rawQty <= 9999 ? String(Math.round(rawQty * 100) / 100) : '1';
      const unit = strSlot(slots, 'unit', 8) || '份';
      const rawDate = strSlot(slots, 'date', 10);
      const validDate = isDateOnly(rawDate) && rawDate >= today ? rawDate : '';
      const params = new URLSearchParams({ create: '1', name, qty, unit });
      if (validDate) params.set('date', validDate);
      const spec = qty === '1' && unit === '份' ? '' : `（${qty} ${unit}）`;
      return {
        intentId: 'shopping.add',
        confidence: roundedConfidence,
        kind: 'action',
        label: `加进购物清单：${name}${spec}`,
        hint: `本地模型${validDate ? ` · ${validDate}` : ''}`,
        to: `/house/shopping?${params.toString()}`,
      };
    }
    case 'calendar.create': {
      const title = strSlot(slots, 'title', 60);
      if (!title) return null;
      const rawDate = strSlot(slots, 'date', 10);
      const targetDate = isDateOnly(rawDate) ? rawDate : today;
      const rawTime = strSlot(slots, 'time', 5);
      const validTime = /^(?:[01]\d|2[0-3]):[0-5]\d$/.test(rawTime) ? rawTime : '';
      const params = new URLSearchParams({ create: '1', date: targetDate, title });
      if (validTime) params.set('time', validTime);
      return {
        intentId: 'calendar.create',
        confidence: roundedConfidence,
        kind: 'action',
        label: `加到日历：${title}`,
        hint: `本地模型 · ${targetDate === today ? '今天' : targetDate}${validTime ? ` ${validTime}` : ' 全天'}`,
        to: `/schedule/calendar?${params.toString()}`,
      };
    }
    case 'tasks.create': {
      const title = strSlot(slots, 'title', 60);
      if (!title) return null;
      const rawDate = strSlot(slots, 'date', 10);
      const startsOn = isDateOnly(rawDate) && rawDate >= today ? rawDate : today;
      const rawRec = strSlot(slots, 'recurrence', 12);
      const recurrence: 'once' | 'daily' | 'weekly' | 'monthly' =
        rawRec === 'daily' || rawRec === 'weekly' || rawRec === 'monthly' ? rawRec : 'once';
      const params = new URLSearchParams({ create: '1', title, startsOn, recurrence });
      return {
        intentId: 'tasks.create',
        confidence: roundedConfidence,
        kind: 'action',
        label: `加一件任务：${RECURRENCE_LABEL[recurrence]}${title}`,
        hint: `本地模型${startsOn !== today && recurrence === 'once' ? ` · ${startsOn}` : ''}`,
        to: `/schedule/tasks?${params.toString()}`,
      };
    }
    case 'reminders.create': {
      const title = strSlot(slots, 'title', 60);
      if (!title) return null;
      const rawDate = strSlot(slots, 'date', 10);
      const targetDate = isDateOnly(rawDate) && rawDate >= today ? rawDate : today;
      const rawTime = strSlot(slots, 'time', 5);
      const validTime = /^(?:[01]\d|2[0-3]):[0-5]\d$/.test(rawTime) ? rawTime : '';
      const params = new URLSearchParams({ create: '1', q: title, date: targetDate });
      if (validTime) params.set('time', validTime);
      return {
        intentId: 'reminders.create',
        confidence: roundedConfidence,
        kind: 'action',
        label: `设一条提醒：${title}`,
        hint: `本地模型 · ${targetDate === today ? '今天' : targetDate}${validTime ? ` ${validTime}` : ''}`,
        to: `/schedule/reminders?${params.toString()}`,
      };
    }
    case 'media.add-watchlist': {
      const title = strSlot(slots, 'title', 80);
      if (!title) return null;
      const type = strSlot(slots, 'type', 10) === 'series' ? 'series' : 'movie';
      const params = new URLSearchParams({ create: '1', title, type });
      return {
        intentId: 'media.add-watchlist',
        confidence: roundedConfidence,
        kind: 'action',
        label: `加进片单：《${title}》`,
        hint: `本地模型 · ${type === 'series' ? '剧集' : '电影'}`,
        to: `/life/media/watchlist?${params.toString()}`,
      };
    }
    case 'memories.record': {
      const title = strSlot(slots, 'title', 80);
      if (!title) return null;
      const rawDate = strSlot(slots, 'date', 10);
      const targetDate = isDateOnly(rawDate) && rawDate <= today ? rawDate : today;
      const params = new URLSearchParams({ create: '1', title, date: targetDate });
      return {
        intentId: 'memories.record',
        confidence: roundedConfidence,
        kind: 'action',
        label: `记一条回忆：${title}`,
        hint: '本地模型',
        to: `/life/memories?${params.toString()}`,
      };
    }
    case 'inventory.create': {
      const name = strSlot(slots, 'name', 30) || strSlot(slots, 'itemKeyword', 30);
      if (!name) return null;
      const rawQty = Number(strSlot(slots, 'qty', 10));
      const qty = Number.isFinite(rawQty) && rawQty > 0 && rawQty <= 9999 ? String(Math.round(rawQty * 100) / 100) : '1';
      const unit = strSlot(slots, 'unit', 8) || '份';
      const params = new URLSearchParams({ create: '1', name, qty, unit });
      const spec = qty === '1' && unit === '份' ? '' : `（${qty} ${unit}）`;
      return {
        intentId: 'inventory.create',
        confidence: roundedConfidence,
        kind: 'action',
        label: `新增家庭库存：${name}${spec}`,
        hint: '本地模型',
        to: `/house/inventory?${params.toString()}`,
      };
    }
    case 'inventory.batch': {
      const name = strSlot(slots, 'name', 30) || strSlot(slots, 'itemKeyword', 30);
      if (!name) return null;
      const rawExpires = strSlot(slots, 'expiresOn', 10);
      const params = new URLSearchParams({ create: '1', kind: 'batch', name });
      if (isDateOnly(rawExpires)) params.set('expiresOn', rawExpires);
      return {
        intentId: 'inventory.batch',
        confidence: roundedConfidence,
        kind: 'action',
        label: `登记保质期批次：${name}`,
        hint: '本地模型',
        to: `/house/inventory?${params.toString()}`,
      };
    }
  }
}
