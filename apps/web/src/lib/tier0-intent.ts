import type { MealType } from '@family/contracts';
import { addDays } from '@family/shared';
import {
  SHOPPING_UNITS,
  WEEKDAY_ISO,
  cleanPhrase,
  extractDateSlot,
  extractMoneySlot,
  extractTimeSlot,
  isoWeekday,
  parseSmallNumber,
} from './tier0-slots';

// J3 第 0 档本机规则引擎（docs/architecture.md §2、§4 J3）：
// 零网络、零模型延迟，在 ⌘K 里把家里人常说的自然短句解析出槽位并拼好目标页预填深链；不认识的话一律返回 null。

export interface Tier0IntentMatch {
  intentId: string;
  confidence: number;
  kind: 'action' | 'find-item';
  label: string;
  hint: string;
  to: string;
  itemKeyword?: string;
}

const MEAL_LABEL: Record<MealType, string> = { breakfast: '早餐', lunch: '午餐', dinner: '晚餐' };

function matchFindItem(query: string): Tier0IntentMatch | null {
  const m =
    /^(.{1,24}?)\s*(?:上次)?(?:放在哪(?:儿|里)?|放哪(?:儿|里)?了?|在哪(?:儿|里)?|收哪(?:儿|里)?(?:去了|了)?|搁哪(?:儿|里)?了?)[？?。！!]*$/.exec(query) ??
    /^(?:请|帮我)?(?:找一下|找找|查一下)\s*(.{1,24}?)(?:\s*(?:上次)?(?:放在哪(?:儿|里)?|放哪(?:儿|里)?了?|在哪(?:儿|里)?))?[？?。！!]*$/.exec(query) ??
    /^(?:家里)?哪(?:儿|里)有\s*(.{1,24}?)[？?。！!]*$/.exec(query);
  if (!m) return null;
  const itemKeyword = cleanPhrase(
    m[1]!.replace(/^(?:请问|帮我看看|帮我找|帮我|家里的|家里|我的|那个|那把|那盒|那瓶)\s*/, ''),
  );
  if (!itemKeyword || itemKeyword.length > 20 || /^(?:东西|什么|啥|谁|哪儿|哪里)$/.test(itemKeyword)) return null;
  return {
    intentId: 'locations.find-item',
    confidence: 0.94,
    kind: 'find-item',
    itemKeyword,
    label: `去库存找「${itemKeyword}」`,
    hint: '本机直达',
    to: '/house/inventory',
  };
}

function matchFinance(query: string, today: string): Tier0IntentMatch | null {
  const incomeTrigger =
    /记一笔收入|记收入|发工资|工资到账|报销到账|奖金到账|红包收入|兼职收入|进账|(?:^|\s)收入(?=\s*[\d¥￥]|\s+\S)/.exec(query);
  const expenseVerb =
    /记一笔(?:支出|账)?|记笔账|记账|花了|花费|消费了?|开销|付款|付了|(?:^|\s)支出(?=\s*[\d¥￥]|\s+\S)/.test(query);
  const hasCurrencyUnit = /[¥￥]\s*\d|\d+(?:\.\d{1,2})?\s*(?:块钱|块|元)/.test(query);
  if (!incomeTrigger && !expenseVerb && !hasCurrencyUnit) return null;

  const mode: 'income' | 'expense' = incomeTrigger ? 'income' : 'expense';
  const dateSlot = extractDateSlot(query, today);
  const afterDate = dateSlot ? dateSlot.rest : query;
  const money = extractMoneySlot(afterDate, Boolean(incomeTrigger || expenseVerb));
  if (!money) return null;

  let fallbackTitle = '';
  if (incomeTrigger) {
    if (incomeTrigger[0].includes('工资')) fallbackTitle = '工资';
    else if (incomeTrigger[0].includes('报销')) fallbackTitle = '报销';
    else if (incomeTrigger[0].includes('奖金')) fallbackTitle = '奖金';
    else if (incomeTrigger[0].includes('红包')) fallbackTitle = '红包';
  }
  const stripped = cleanPhrase(
    money.rest
      .replace(/^(?:请|帮我|家里)?\s*(?:记一笔(?:支出|收入|账)?|记笔账|记收入|记账|收入|支出|进账)/, '')
      .replace(/(?:发工资|工资到账|报销到账|奖金到账|红包收入|兼职收入)/, '')
      .replace(/(?:花了|花费|消费了?|开销|付款|付了)\s*$/, '')
      .replace(/^(?:花了|花费|消费了?|付款|付了)\s*/, '')
      .replace(/^[的了：:\s]+|[的了]\s*$/g, ''),
  );
  const title = (stripped || fallbackTitle).slice(0, 60);
  if (!incomeTrigger && !expenseVerb) {
    if (!title || /^(?:请|帮我|家里|去|要|记得)?买\s*(?:\d+|[一二两三四五六七八九十]+)\s*块\s*\S+/.test(query)) {
      return null;
    }
  }

  const params = new URLSearchParams({ create: '1', kind: mode, amount: money.amount });
  if (title) params.set('title', title);
  if (dateSlot) params.set('date', dateSlot.date);
  return {
    intentId: mode === 'income' ? 'finance.record-income' : 'finance.record-expense',
    confidence: incomeTrigger || expenseVerb ? 0.95 : 0.88,
    kind: 'action',
    label: `${mode === 'income' ? '记一笔收入' : '记一笔支出'}：${title ? `${title} ` : ''}¥${money.amount}`,
    hint: `本机直达${dateSlot ? ` · ${dateSlot.label}` : ''}`,
    to: `/house/finance?${params.toString()}`,
  };
}

function matchMenuOrder(query: string, today: string): Tier0IntentMatch | null {
  if (/[¥￥]|块钱|块|元|花了|记一笔|记账/.test(query)) return null;
  const dateSlot = extractDateSlot(query, today);
  const restAfterDate = dateSlot ? dateSlot.rest : query;
  const mealMatch = /(早饭|早餐|早上|午饭|午餐|中饭|中午|晚饭|晚餐|晚上)/.exec(restAfterDate);
  const meal: MealType | null = mealMatch
    ? mealMatch[1]!.startsWith('早')
      ? 'breakfast'
      : mealMatch[1]!.startsWith('晚')
        ? 'dinner'
        : 'lunch'
    : dateSlot?.dayPart === 'morning'
      ? 'breakfast'
      : dateSlot?.dayPart === 'evening'
        ? 'dinner'
        : null;
  const hasOrderVerb =
    /(?:点菜|点个\S+|点道\S+|点餐|吃什么|想吃|安排.{0,4}(?:早饭|早餐|午饭|午餐|中饭|晚饭|晚餐|点菜))/.test(query) ||
    Boolean((dateSlot || mealMatch) && /(?:吃)\S+/.test(restAfterDate));
  if (!hasOrderVerb) return null;
  const dishRaw = cleanPhrase(
    (mealMatch ? restAfterDate.replace(mealMatch[0], ' ') : restAfterDate)
      .replace(/^\s*(?:请|帮我|家里|我们)?\s*(?:安排(?:一下|一餐)?|去)?\s*/, '')
      .replace(/(?:点菜|点个菜|点餐|吃什么)\s*$/, '')
      .replace(/^\s*(?:点菜|点个菜|点个|点道|点餐|想吃|吃)\s*/, ''),
  );
  const dish = dishRaw && !/^(?:一餐|一下|什么|啥)$/.test(dishRaw) ? dishRaw.slice(0, 30) : '';
  if (!dateSlot && !mealMatch && !dish) return null;

  const targetDate = dateSlot && dateSlot.date >= today ? dateSlot.date : today;
  const dateLabel = dateSlot && dateSlot.date >= today ? dateSlot.label : '今天';
  const targetMeal: MealType = meal ?? 'dinner';
  const params = new URLSearchParams({ date: targetDate, meal: targetMeal });
  if (dish) params.set('q', dish);
  return {
    intentId: 'menus.order',
    confidence: 0.91,
    kind: 'action',
    label: `去点菜：${dateLabel}${MEAL_LABEL[targetMeal]}${dish ? ` · ${dish}` : ''}`,
    hint: '本机直达',
    to: `/eat/order?${params.toString()}`,
  };
}

function parseShoppingItem(raw: string): { name: string; qty: string; unit: string } | null {
  const text = cleanPhrase(raw);
  if (!text) return null;
  const leading = new RegExp(`^(\\d+(?:\\.\\d+)?|[一二两三四五六七八九十]{1,3})\\s*(${SHOPPING_UNITS})(?:的)?\\s*(.+)$`).exec(text);
  if (leading) {
    const n = parseSmallNumber(leading[1]!);
    const name = cleanPhrase(leading[3]!);
    if (n && n > 0 && name) return { name, qty: String(n), unit: leading[2]! };
  }
  const trailing = new RegExp(`^(.+?)\\s*(\\d+(?:\\.\\d+)?|[一二两三四五六七八九十]{1,3})\\s*(${SHOPPING_UNITS})$`).exec(text);
  if (trailing) {
    const n = parseSmallNumber(trailing[2]!);
    const name = cleanPhrase(trailing[1]!);
    if (n && n > 0 && name) return { name, qty: String(n), unit: trailing[3]! };
  }
  return { name: text, qty: '1', unit: '份' };
}

function matchShopping(query: string, today: string): Tier0IntentMatch | null {
  if (/[¥￥]|块钱|元|花了|花费|记一笔|记账|兑换|积分/.test(query)) return null;
  const dateSlot = extractDateSlot(query, today);
  const rest = cleanPhrase(dateSlot ? dateSlot.rest : query);
  const verbMatch =
    /^(?:请|帮我|家里)?(?:往|向|在)?(?:购物清单|采购清单)(?:里)?(?:加|添加|新增|记)?\s*[：:]?\s*(.+)$/.exec(rest) ??
    /^(?:请|帮我|家里|去|要|记得)?(?:买点|买些|采购|补货)\s*(.+)$/.exec(rest) ??
    /^(?:请|帮我|家里|去|要|记得)?买\s*(.+)$/.exec(rest);
  if (!verbMatch) return null;
  const candidate = cleanPhrase(verbMatch[1]!);
  if (!candidate || /^(?:菜|东西|点东西|些东西|吃的|什么|啥|单)$/.test(candidate)) return null;
  const parsed = parseShoppingItem(candidate);
  if (!parsed || parsed.name.length > 30) return null;

  const params = new URLSearchParams({ create: '1', name: parsed.name, qty: parsed.qty, unit: parsed.unit });
  if (dateSlot && dateSlot.date >= today) params.set('date', dateSlot.date);
  const spec = parsed.qty === '1' && parsed.unit === '份' ? '' : `（${parsed.qty} ${parsed.unit}）`;
  return {
    intentId: 'shopping.add',
    confidence: 0.92,
    kind: 'action',
    label: `加进购物清单：${parsed.name}${spec}`,
    hint: `本机直达${dateSlot && dateSlot.date >= today ? ` · ${dateSlot.label}` : ''}`,
    to: `/house/shopping?${params.toString()}`,
  };
}

function matchCalendar(query: string, today: string): Tier0IntentMatch | null {
  const explicit =
    /^(?:请|帮我|在日历上|在日历里)?(?:加个|加一条|新建|添加|创建|记个|记一条)?(?:家庭)?(?:日程|日历事件|家庭事件)\s*[：:]?\s*(.+)$/.exec(
      query,
    );
  const body = explicit ? explicit[1]! : query;
  const dateSlot = extractDateSlot(body, today);
  const afterDate = dateSlot ? dateSlot.rest : body;
  const timeSlot = extractTimeSlot(afterDate, dateSlot?.dayPart);
  if (!explicit && (!dateSlot || !timeSlot || dateSlot.date < today)) return null;

  const title = cleanPhrase(
    (timeSlot ? timeSlot.rest : afterDate).replace(/^(?:去|有|要|参加|安排)\s*/, ''),
  ).slice(0, 60);
  if (!title || (!explicit && title.length < 2) || /^(?:买|记一笔|记账|任务|待办)/.test(title)) return null;

  const targetDate = dateSlot ? dateSlot.date : today;
  const dateLabel = dateSlot ? dateSlot.label : '今天';
  const params = new URLSearchParams({ create: '1', date: targetDate, title });
  if (timeSlot) params.set('time', timeSlot.time);
  return {
    intentId: 'calendar.create',
    confidence: explicit ? 0.94 : 0.9,
    kind: 'action',
    label: `加到日历：${title}`,
    hint: `本机直达 · ${dateLabel}${timeSlot ? ` ${timeSlot.time}` : ' 全天'}`,
    to: `/schedule/calendar?${params.toString()}`,
  };
}

function matchTask(query: string, today: string): Tier0IntentMatch | null {
  const recurring =
    /^(?:请|帮我)?(每天|每日|每周[一二三四五六日天]?|每月)\s*(?:早上|上午|中午|下午|晚上)?\s*(?:记得|要)?\s*(.{2,40})$/.exec(
      query,
    );
  if (recurring) {
    const token = recurring[1]!;
    const recurrence: 'daily' | 'weekly' | 'monthly' = token.includes('月')
      ? 'monthly'
      : token.startsWith('每周')
        ? 'weekly'
        : 'daily';
    const weekdayChar = token.length === 3 ? token[2] : undefined;
    const startsOn =
      weekdayChar && weekdayChar in WEEKDAY_ISO
        ? addDays(today, (WEEKDAY_ISO[weekdayChar]! - isoWeekday(today) + 7) % 7)
        : today;
    const title = cleanPhrase(recurring[2]!).slice(0, 60);
    if (!title) return null;
    const params = new URLSearchParams({ create: '1', title, startsOn, recurrence });
    return {
      intentId: 'tasks.create',
      confidence: 0.92,
      kind: 'action',
      label: `加一件任务：${token} · ${title}`,
      hint: '本机直达',
      to: `/schedule/tasks?${params.toString()}`,
    };
  }

  const explicit =
    /^(?:请|帮我)?(?:加个|加一件|新建|创建|记个|记一件)(?:家庭)?(?:任务|待办|家务)\s*[：:]?\s*(.+)$/.exec(query) ??
    /^(?:家庭)?(?:任务|待办)\s*[：:]\s*(.+)$/.exec(query) ??
    /^((?:今天|明天|明日|后天|今晚|明早|明晚)\s*(?:记得|别忘了)\s*.{2,40})$/.exec(query);
  if (!explicit) return null;
  const dateSlot = extractDateSlot(explicit[1]!, today);
  const title = cleanPhrase(
    (dateSlot ? dateSlot.rest : explicit[1]!).replace(/^\s*(?:记得|别忘了|去|要)\s*/, ''),
  ).slice(0, 60);
  if (!title) return null;
  const startsOn = dateSlot && dateSlot.date >= today ? dateSlot.date : today;
  const params = new URLSearchParams({ create: '1', title, startsOn, recurrence: 'once' });
  return {
    intentId: 'tasks.create',
    confidence: 0.91,
    kind: 'action',
    label: `加一件任务：${title}`,
    hint: `本机直达${dateSlot && dateSlot.date >= today ? ` · ${dateSlot.label}` : ''}`,
    to: `/schedule/tasks?${params.toString()}`,
  };
}

export function matchTier0Intent(rawQuery: string, options: { today: string }): Tier0IntentMatch | null {
  const query = rawQuery.trim();
  if (query.length < 2 || query.length > 120) return null;
  return (
    matchFindItem(query) ??
    matchFinance(query, options.today) ??
    matchMenuOrder(query, options.today) ??
    matchShopping(query, options.today) ??
    matchCalendar(query, options.today) ??
    matchTask(query, options.today)
  );
}
