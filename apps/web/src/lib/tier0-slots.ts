import { addDays, isDateOnly } from '@family/shared';

// 第 0 档本机规则的槽位归一化（J3）：中文小数字、相对与显式日期、时刻、金额。

const CN_DIGIT: Record<string, number> = {
  零: 0, 一: 1, 二: 2, 两: 2, 三: 3, 四: 4, 五: 5, 六: 6, 七: 7, 八: 8, 九: 9,
};
export const WEEKDAY_ISO: Record<string, number> = {
  一: 1, 二: 2, 三: 3, 四: 4, 五: 5, 六: 6, 日: 7, 天: 7,
};
export const SHOPPING_UNITS =
  '盒|瓶|袋|包|斤|公斤|千克|克|个|只|根|把|桶|箱|罐|卷|提|支|块|片|双|套|份|条|颗|粒';

export function parseSmallNumber(raw: string): number | null {
  const trimmed = raw.trim();
  if (/^\d+(?:\.\d+)?$/.test(trimmed)) return Number(trimmed);
  if (trimmed === '十') return 10;
  if (trimmed.length === 1 && trimmed in CN_DIGIT) return CN_DIGIT[trimmed]!;
  const tens = /^([一二三四五六七八九])?十([一二三四五六七八九])?$/.exec(trimmed);
  if (tens) return (tens[1] ? CN_DIGIT[tens[1]]! : 1) * 10 + (tens[2] ? CN_DIGIT[tens[2]]! : 0);
  return null;
}

export function isoWeekday(dateStr: string): number {
  const [y, m, d] = dateStr.split('-').map(Number);
  const day = new Date(Date.UTC(y!, m! - 1, d!)).getUTCDay();
  return day === 0 ? 7 : day;
}

export interface DateSlot {
  date: string;
  label: string;
  rest: string;
  dayPart?: 'morning' | 'evening';
}

export function extractDateSlot(text: string, today: string): DateSlot | null {
  const iso = /\b(\d{4}-\d{2}-\d{2})\b/.exec(text);
  if (iso && isDateOnly(iso[1]!)) {
    return { date: iso[1]!, label: iso[1]!, rest: text.replace(iso[0], ' ') };
  }
  const md = /(\d{1,2})月(\d{1,2})[日号]/.exec(text);
  if (md) {
    const year = Number(today.slice(0, 4));
    const mm = String(Number(md[1])).padStart(2, '0');
    const dd = String(Number(md[2])).padStart(2, '0');
    let candidate = `${year}-${mm}-${dd}`;
    if (!isDateOnly(candidate)) return null;
    if (candidate < addDays(today, -60)) {
      const rolled = `${year + 1}-${mm}-${dd}`;
      if (isDateOnly(rolled)) candidate = rolled;
    }
    return { date: candidate, label: `${Number(md[1])}月${Number(md[2])}日`, rest: text.replace(md[0], ' ') };
  }
  const compound: [RegExp, number, string, 'morning' | 'evening'][] = [
    [/明早/, 1, '明天', 'morning'],
    [/明晚/, 1, '明天', 'evening'],
    [/今早/, 0, '今天', 'morning'],
    [/今晚/, 0, '今天', 'evening'],
    [/昨晚/, -1, '昨天', 'evening'],
  ];
  for (const [re, delta, label, dayPart] of compound) {
    if (re.test(text)) return { date: addDays(today, delta), label, dayPart, rest: text.replace(re, ' ') };
  }
  const relative: [RegExp, number, string][] = [
    [/大后天/, 3, '大后天'],
    [/后天/, 2, '后天'],
    [/明天|明日/, 1, '明天'],
    [/今天|今日/, 0, '今天'],
    [/前天/, -2, '前天'],
    [/昨天|昨日/, -1, '昨天'],
  ];
  for (const [re, delta, label] of relative) {
    if (re.test(text)) return { date: addDays(today, delta), label, rest: text.replace(re, ' ') };
  }
  const nextWeek = /下(?:周|星期|礼拜)([一二三四五六日天])/.exec(text);
  if (nextWeek) {
    const offset = 7 - isoWeekday(today) + WEEKDAY_ISO[nextWeek[1]!]!;
    return { date: addDays(today, offset), label: `下周${nextWeek[1]}`, rest: text.replace(nextWeek[0], ' ') };
  }
  const thisWeek = /(?:这|本)?(?:周|星期|礼拜)([一二三四五六日天])/.exec(text);
  if (thisWeek) {
    const offset = (WEEKDAY_ISO[thisWeek[1]!]! - isoWeekday(today) + 7) % 7;
    return { date: addDays(today, offset), label: `周${thisWeek[1]}`, rest: text.replace(thisWeek[0], ' ') };
  }
  const weekend = /(?:这|本)?周末/.exec(text);
  if (weekend) {
    const offset = (6 - isoWeekday(today) + 7) % 7;
    return { date: addDays(today, offset), label: '周末', rest: text.replace(weekend[0], ' ') };
  }
  return null;
}

export function extractTimeSlot(text: string, fallbackPart?: 'morning' | 'evening'): { time: string; rest: string } | null {
  const hm =
    /(?:(上午|早上|清晨|中午|下午|傍晚|晚上|夜里)\s*)?(\d{1,2}|[一二两三四五六七八九十]{1,3})\s*(?:[:：](\d{2})|点(?:(半)|(\d{1,2}|[一二三四五六七八九十]{1,2})分?)?)/.exec(
      text,
    );
  if (!hm) return null;
  let hour = parseSmallNumber(hm[2]!);
  if (hour === null || !Number.isInteger(hour)) return null;
  const minute = hm[3] ? Number(hm[3]) : hm[4] ? 30 : hm[5] ? (parseSmallNumber(hm[5]) ?? -1) : 0;
  if (!Number.isInteger(minute) || minute < 0 || minute > 59) return null;
  const period = hm[1] ?? (fallbackPart === 'evening' ? '晚上' : fallbackPart === 'morning' ? '早上' : '');
  if ((period === '下午' || period === '傍晚' || period === '晚上' || period === '夜里') && hour < 12) hour += 12;
  else if (period === '中午' && hour >= 1 && hour <= 3) hour += 12;
  else if ((period === '晚上' || period === '夜里') && hour === 12) hour = 0;
  if (hour < 0 || hour > 23) return null;
  return {
    time: `${String(hour).padStart(2, '0')}:${String(minute).padStart(2, '0')}`,
    rest: text.replace(hm[0], ' '),
  };
}

export function extractMoneySlot(text: string, allowBare: boolean): { amount: string; rest: string } | null {
  const spoken = /(\d+)\s*(?:块|元)\s*([1-9])(?![\d.])/.exec(text);
  if (spoken) {
    const val = Number(`${spoken[1]}.${spoken[2]}`);
    if (val > 0 && val <= 999_999_999.99) return { amount: String(val), rest: text.replace(spoken[0], ' ') };
  }
  const marked = /[¥￥]\s*(\d+(?:\.\d{1,2})?)(?![\d.])|(\d+(?:\.\d{1,2})?)\s*(?:块钱|块|元)(?![\d.])/.exec(text);
  if (marked) {
    const val = Number(marked[1] ?? marked[2]!);
    if (val > 0 && val <= 999_999_999.99) {
      return { amount: String(Number(val.toFixed(2))), rest: text.replace(marked[0], ' ') };
    }
  }
  if (!allowBare) return null;
  const afterVerb =
    /(?:记一笔(?:支出|收入|账)?|记笔账|记收入|记账|花了|花费|消费了?|开销|付款|付了|收入|支出|进账|发工资|工资到账|报销到账|奖金到账|收红包|收到红包|红包到账|红包收入|收到退款|退款到账|退费到账|理财收益|利息到账|分红到账)\s*(\d+(?:\.\d{1,2})?)(?![\d.])/.exec(
      text,
    );
  if (afterVerb) {
    const val = Number(afterVerb[1]);
    if (val > 0 && val <= 999_999_999.99) {
      const idx = afterVerb.index + afterVerb[0].length - afterVerb[1]!.length;
      return { amount: String(Number(val.toFixed(2))), rest: `${text.slice(0, idx)} ${text.slice(idx + afterVerb[1]!.length)}` };
    }
  }
  const bare = new RegExp(
    `(?:^|[^\\d.])(\\d+(?:\\.\\d{1,2})?)(?![\\d.]|\\s*(?:${SHOPPING_UNITS}|点|分|月|日|号|年|周|天|人|次))`,
  ).exec(text);
  if (!bare) return null;
  const val = Number(bare[1]);
  if (!(val > 0 && val <= 999_999_999.99)) return null;
  const idx = bare.index + bare[0].length - bare[1]!.length;
  return { amount: String(Number(val.toFixed(2))), rest: `${text.slice(0, idx)} ${text.slice(idx + bare[1]!.length)}` };
}

export function cleanPhrase(raw: string): string {
  return raw
    .replace(/^[，,、：:。！!？?\s]+|[，,、：:。！!？?\s]+$/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}
