import type { MediaType } from '@family/contracts';
import type { Tier0IntentMatch } from './tier0-intent';
import {
  SHOPPING_UNITS,
  cleanPhrase,
  extractDateSlot,
  extractTimeSlot,
  parseSmallNumber,
} from './tier0-slots';

export function parseQuantityItem(raw: string): { name: string; qty: string; unit: string } | null {
  const text = cleanPhrase(raw);
  if (!text) return null;
  const leading = new RegExp(
    `^(\\d+(?:\\.\\d+)?|[一二两三四五六七八九十]{1,3})\\s*(${SHOPPING_UNITS})(?:的)?\\s*(.+)$`,
  ).exec(text);
  if (leading) {
    const n = parseSmallNumber(leading[1]!);
    const name = cleanPhrase(leading[3]!);
    if (n && n > 0 && name) return { name, qty: String(n), unit: leading[2]! };
  }
  const trailing = new RegExp(
    `^(.+?)\\s*(\\d+(?:\\.\\d+)?|[一二两三四五六七八九十]{1,3})\\s*(${SHOPPING_UNITS})$`,
  ).exec(text);
  if (trailing) {
    const n = parseSmallNumber(trailing[2]!);
    const name = cleanPhrase(trailing[1]!);
    if (n && n > 0 && name) return { name, qty: String(n), unit: trailing[3]! };
  }
  return { name: text, qty: '1', unit: '份' };
}

function stripBookMarks(text: string): string {
  return cleanPhrase(text.replace(/^[《「『"']+|[》」』"']+$/g, ''));
}

export function matchReminder(query: string, today: string): Tier0IntentMatch | null {
  if (/^(?:提醒|提醒中心|待提醒|库存提醒|加一条提醒)$/.test(query)) return null;
  const hasReminderTrigger =
    /^(?:请|帮我)?(?:加个|加一条|新建|设个|设一条|定个)?提醒(?:我|一下|家里|爸妈|大家)?(?:\s|[：:]|.{2,})/.test(query) ||
    /(?:提醒(?:我|一下|家里|爸妈|大家)|提醒(?=\s*\S{2,}))/.test(query);
  if (!hasReminderTrigger || /低于多少提醒/.test(query)) return null;

  const dateSlot = extractDateSlot(query, today);
  const afterDate = dateSlot ? dateSlot.rest : query;
  const timeSlot = extractTimeSlot(afterDate, dateSlot?.dayPart);
  const rawBody = timeSlot ? timeSlot.rest : afterDate;
  const title = cleanPhrase(
    rawBody
      .replace(/^(?:请|帮我)?\s*(?:加个|加一条|新建|设个|设一条|定个)?\s*提醒(?:我|一下|家里|爸妈|大家)?\s*[：:]?\s*/, '')
      .replace(/(?:提醒(?:我|一下|家里|爸妈|大家)?)\s*[：:]?\s*/, ' ')
      .replace(/^(?:去|要|记得|别忘了)\s*/, ''),
  ).slice(0, 60);
  if (!title || /^(?:一下|我|什么|啥|事|事项)$/.test(title)) return null;

  const targetDate = dateSlot && dateSlot.date >= today ? dateSlot.date : today;
  const dateLabel = dateSlot && dateSlot.date >= today ? dateSlot.label : '今天';
  const params = new URLSearchParams({ create: '1', q: title, date: targetDate });
  if (timeSlot) params.set('time', timeSlot.time);
  return {
    intentId: 'reminders.create',
    confidence: 0.93,
    kind: 'action',
    label: `设一条提醒：${title}`,
    hint: `本机直达 · ${dateLabel}${timeSlot ? ` ${timeSlot.time}` : ''}`,
    to: `/schedule/reminders?${params.toString()}`,
  };
}

export function matchMediaWatchlist(query: string): Tier0IntentMatch | null {
  if (/^(?:想看|片单|家庭片单|追剧|加一部想看的影视进片单)$/.test(query)) return null;
  const m =
    /^(?:请|帮我|家里)?(?:往|向|在)?(?:家庭)?片单(?:里)?(?:加|添加|新增)(?:一部|个)?\s*(电影|电视剧|剧集|美剧|日剧|韩剧|动漫|番剧)?\s*[：:]?\s*(.+)$/.exec(
      query,
    ) ??
    /^(?:请|帮我)?(?:加进片单|加入片单)\s*[：:]?\s*(.+)$/.exec(query) ??
    /^(?:请|帮我|我们|周末)?(想看|想追)\s*(?:一部|个)?\s*(电影|电视剧|剧集|美剧|日剧|韩剧|动漫|番剧)?\s*[：:]?\s*(.+)$/.exec(
      query,
    );
  if (!m) return null;

  let kindHint = '';
  let rawTitle: string;
  if (m.length === 4) {
    kindHint = `${m[1] ?? ''}${m[2] ?? ''}`;
    rawTitle = m[3]!;
  } else if (m.length === 3) {
    kindHint = m[1] ?? '';
    rawTitle = m[2]!;
  } else {
    rawTitle = m[1]!;
  }
  const title = stripBookMarks(rawTitle).slice(0, 80);
  if (!title || /^(?:什么|啥|电影|电视剧|剧集|片子|一部)$/.test(title)) return null;
  const type: MediaType = /追|剧|动漫|番|季/.test(kindHint) || /第[一二三四五六七八九十\d]+季/.test(title) ? 'series' : 'movie';
  const params = new URLSearchParams({ create: '1', title, type });
  return {
    intentId: 'media.add-watchlist',
    confidence: 0.92,
    kind: 'action',
    label: `加进片单：《${title}》`,
    hint: `本机直达 · ${type === 'series' ? '剧集' : '电影'}`,
    to: `/life/media/watchlist?${params.toString()}`,
  };
}

export function matchMemoryRecord(query: string, today: string): Tier0IntentMatch | null {
  if (/^(?:回忆|家庭回忆|记一条回忆)$/.test(query)) return null;
  const m =
    /^(?:请|帮我)?(?:记一条|记个|记下|记录(?:一条)?|写一条|留一条)(?:家庭)?回忆\s*[：:，,]?\s*(.+)$/.exec(query) ??
    /^(?:家庭)?回忆\s*[：:]\s*(.+)$/.exec(query);
  if (!m) return null;
  const rawBody = cleanPhrase(m[1]!);
  if (!rawBody) return null;
  const leadingDate = /^(今天|今日|昨天|昨日|前天|\d{4}-\d{2}-\d{2}|\d{1,2}月\d{1,2}[日号])\s*[，,：:]?\s*(.+)$/.exec(
    rawBody,
  );
  const dateSlot = leadingDate ? extractDateSlot(leadingDate[1]!, today) : extractDateSlot(rawBody, today);
  const title = cleanPhrase(leadingDate ? leadingDate[2]! : rawBody).slice(0, 80);
  if (!title) return null;
  const targetDate = dateSlot && dateSlot.date <= today ? dateSlot.date : today;
  const params = new URLSearchParams({ create: '1', title, date: targetDate });
  return {
    intentId: 'memories.record',
    confidence: 0.93,
    kind: 'action',
    label: `记一条回忆：${title}`,
    hint: `本机直达${dateSlot && dateSlot.date <= today ? ` · ${dateSlot.label}` : ''}`,
    to: `/life/memories?${params.toString()}`,
  };
}

export function matchInventory(query: string, today: string): Tier0IntentMatch | null {
  if (/^(?:入库|库存|新增家庭库存|登记批次|登记保质期|登记食品保质期批次)$/.test(query)) return null;

  const batchMatch =
    /^(?:请|帮我)?(?:登记(?:食品)?(?:保质期|批次)|记(?:一下)?保质期)\s*[：:]?\s*(.+)$/.exec(query);
  if (batchMatch) {
    const dateSlot = extractDateSlot(batchMatch[1]!, today);
    const name = cleanPhrase(
      (dateSlot ? dateSlot.rest : batchMatch[1]!).replace(/(?:到期|过期|保质期到?)\s*$/, ''),
    ).slice(0, 30);
    if (!name) return null;
    const params = new URLSearchParams({ create: '1', kind: 'batch', name });
    if (dateSlot) params.set('expiresOn', dateSlot.date);
    return {
      intentId: 'inventory.batch',
      confidence: 0.92,
      kind: 'action',
      label: `登记保质期批次：${name}`,
      hint: `本机直达${dateSlot ? ` · ${dateSlot.label}到期` : ''}`,
      to: `/house/inventory?${params.toString()}`,
    };
  }

  const stockMatch =
    /^(?:请|帮我|家里)?(?:新?入库|加库存|新增库存|补库存)\s*[：:]?\s*(.+)$/.exec(query) ??
    /^(?:家里|厨房|冰箱|储物间)(?:还剩|还有)\s*(.+)$/.exec(query);
  if (!stockMatch) return null;
  const parsed = parseQuantityItem(stockMatch[1]!);
  if (!parsed || !parsed.name || parsed.name.length > 30 || /^(?:东西|什么|啥)$/.test(parsed.name)) return null;
  const params = new URLSearchParams({
    create: '1',
    name: parsed.name,
    qty: parsed.qty,
    unit: parsed.unit,
  });
  const spec = parsed.qty === '1' && parsed.unit === '份' ? '' : `（${parsed.qty} ${parsed.unit}）`;
  return {
    intentId: 'inventory.create',
    confidence: 0.92,
    kind: 'action',
    label: `新增家庭库存：${parsed.name}${spec}`,
    hint: '本机直达',
    to: `/house/inventory?${params.toString()}`,
  };
}
