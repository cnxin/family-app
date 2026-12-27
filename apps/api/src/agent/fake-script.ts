// 本地确定性助理的「剧本」：看成员原话决定调哪个工具（至多一个），再按工具结果拼回答。
// FakeAgentRuntime 直接照它执行；native 运行时的剧本 provider（native/scripted-provider.ts）把它翻成
// 模型的 tool_call / 正文，所以同一批黑盒在 fake 与 native 两种运行时下得到逐字相同的回答（J4.2）。
import {
  addDays,
  formatHouseholdOffsetIso,
  householdToday,
  normalizeHouseholdTimezone,
} from '@family/shared';

export type FakeScriptStep =
  | { readonly kind: 'answer'; readonly content: string }
  | {
      readonly kind: 'tool';
      readonly tool: string;
      readonly args: Record<string, unknown>;
      readonly render: (result: unknown) => string;
    };

function asRows(value: unknown) {
  return Array.isArray(value) ? value : value ? [value] : [];
}

function dateFrom(text: string, timezone: string) {
  const explicit = text.match(/\b\d{4}-\d{2}-\d{2}\b/)?.[0];
  if (explicit) return explicit;
  const today = householdToday(timezone);
  if (text.includes('后天')) return addDays(today, 2);
  if (text.includes('明天') || text.includes('明日')) return addDays(today, 1);
  return today;
}

function clockIsoFrom(text: string, date: string, timezone: string): string | undefined {
  const hm = text.match(/(?:(上午|早上|下午|晚上)\s*)?(\d{1,2})\s*(?:[:：](\d{2})|点(?:半|(\d{1,2})分?)?)/);
  if (!hm) return undefined;
  let hour = Number(hm[2]);
  const minute = hm[3] ? Number(hm[3]) : hm[0].includes('点半') ? 30 : hm[4] ? Number(hm[4]) : 0;
  if ((hm[1] === '下午' || hm[1] === '晚上') && hour < 12) hour += 12;
  if (hour < 0 || hour > 23 || minute < 0 || minute > 59) return undefined;
  return formatHouseholdOffsetIso(timezone, date, hour, minute);
}

const answer = (content: string): FakeScriptStep => ({ kind: 'answer', content });
const tool = (
  name: string,
  args: Record<string, unknown>,
  render: (result: unknown) => string,
): FakeScriptStep => ({ kind: 'tool', tool: name, args, render });

export function fakeAgentScript(
  message: string,
  canUse: (tool: string) => boolean,
  rawTimezone?: string,
): FakeScriptStep {
  const tz = normalizeHouseholdTimezone(rawTimezone);
  const text = message.toLocaleLowerCase('zh-CN');
  if (/(创建|新增|安排|记一项).{0,8}任务|任务[：:]/.test(text)) {
    if (!canUse('propose_task')) {
      return answer('当前家庭没有开放任务提案，请联系家庭管理员。');
    }
    const startsOn = dateFrom(message, tz);
    let cleaned = message
      .replace(/\b\d{4}-\d{2}-\d{2}\b/g, '')
      .replace(/^(请|帮我|给我|我们)?\s*(创建|新增|安排|记一项)?\s*(一个|一项)?\s*(带积分的|积分)?(家庭)?任务\s*[：:]?/i, '');
    const pointsMatch = cleaned.match(/[，,\s]*(?:奖励\s*)?(\d{1,5})\s*(?:个)?积分\s*(?:的)?/);
    const rewardPoints = pointsMatch
      ? Math.min(10_000, Math.max(0, Number(pointsMatch[1])))
      : undefined;
    if (pointsMatch) cleaned = cleaned.replace(pointsMatch[0], ' ');
    cleaned = cleaned.trim();
    let recurrence: 'once' | 'daily' | 'weekly' | 'monthly' = 'once';
    if (/^(每天|每日)\s*/.test(cleaned)) {
      recurrence = 'daily';
      cleaned = cleaned.replace(/^(每天|每日)\s*/, '');
    } else if (/^每周\s*/.test(cleaned)) {
      recurrence = 'weekly';
      cleaned = cleaned.replace(/^每周\s*/, '');
    } else if (/^每月\s*/.test(cleaned)) {
      recurrence = 'monthly';
      cleaned = cleaned.replace(/^每月\s*/, '');
    }
    const title = cleaned.replace(/的任务$/, '').trim().slice(0, 120);
    if (title) {
      return tool(
        'propose_task',
        {
          title,
          startsOn,
          recurrence,
          ...(rewardPoints !== undefined ? { rewardPoints } : {}),
        },
        () => `我整理了一份「${title}」任务提案。请先核对预计变化，再在下方明确确认或放弃。`,
      );
    }
  }
  if (/(创建|新增|添加|记一下|记一条).{0,8}(日程|日历|事件)|日程[：:]/.test(text)) {
    if (!canUse('propose_calendar_event')) {
      return answer('当前家庭没有开放日历日程提案，请联系家庭管理员。');
    }
    const date = dateFrom(message, tz);
    const startsAt = clockIsoFrom(message, date, tz);
    const title = message
      .replace(/\b\d{4}-\d{2}-\d{2}\b/g, '')
      .replace(/^(请|帮我|在日历上|在日历里|我们)?\s*(创建|新增|添加|记一下|记一条)?\s*(一个|一条)?\s*(家庭)?(日程|日历事件|事件|日历)\s*[：:]?/i, '')
      .replace(/^\s*(今天|明天|明日|后天)\s*/, '')
      .replace(/^\s*(?:(上午|早上|下午|晚上)\s*)?\d{1,2}\s*(?:[:：]\d{2}|点(?:半|\d{1,2}分?)?)\s*/, '')
      .trim()
      .slice(0, 120);
    if (title) {
      return tool(
        'propose_calendar_event',
        { date, title, ...(startsAt ? { startsAt } : {}) },
        () => `我整理了一份「${title}」日历日程提案。确认前不会写入日历。`,
      );
    }
  }
  if (
    /(?:兑换|换一个|换一张|用积分换).{0,16}/.test(text) &&
    !/进度|情况|记录|多少|列表|审批|有哪些|能换什么|怎么/.test(text)
  ) {
    const match = message.match(
      /^(?:请|帮我|我想|我要)?\s*(?:用积分)?(?:申请)?(?:兑换|换一个|换一张|用积分换)\s*(?:家庭)?(?:奖励)?\s*[：:]?\s*(.+)$/,
    );
    const rewardName = match?.[1]?.replace(/[。！!？?]+$/, '').trim().slice(0, 120);
    if (rewardName) {
      if (!canUse('propose_reward_redemption')) {
        return answer('当前家庭没有开放奖励兑换提案，请联系家庭管理员。');
      }
      return tool(
        'propose_reward_redemption',
        { rewardName },
        () => `我整理了兑换「${rewardName}」的提案。请核对积分变化后确认或放弃。`,
      );
    }
  }
  if (/(发起|创建|新增).{0,8}投票|投票[：:]/.test(text)) {
    if (!canUse('propose_poll')) {
      return answer('当前家庭没有开放投票提案，请联系家庭管理员。');
    }
    const parts = message.split(/选项\s*[：:]/);
    const title = parts[0]
      .replace(/^(请|帮我|我们)?\s*(发起|创建|新增)?\s*(家庭)?投票\s*[：:]?/i, '')
      .trim()
      .slice(0, 120);
    const options = (parts[1] ?? '')
      .split(/[、,，/]/)
      .map((label) => label.trim())
      .filter(Boolean)
      .slice(0, 12);
    if (title && options.length >= 2) {
      return tool(
        'propose_poll',
        { title, voteMode: 'single', options: options.map((label) => ({ label })) },
        () => `我整理了「${title}」投票提案，共 ${options.length} 个选项。确认前不会发起投票。`,
      );
    }
  }
  if (/(添加|新增|加入).{0,8}(购物|采购)|购物清单[：:]/.test(text)) {
    if (!canUse('propose_shopping_items')) {
      return answer('当前家庭没有开放购物提案，请联系家庭管理员。');
    }
    const raw = message
      .replace(/\b\d{4}-\d{2}-\d{2}\b/g, '')
      .replace(/^(请|帮我|我们)?\s*(添加|新增|加入)?\s*(到)?\s*(购物|采购)?清单\s*[：:]?/i, '')
      .trim();
    const names = raw
      .split(/[、,，/]/)
      .map((name) => name.trim())
      .filter(Boolean)
      .slice(0, 20);
    if (names.length) {
      return tool(
        'propose_shopping_items',
        { date: dateFrom(message, tz), items: names.map((customName) => ({ customName })) },
        () => `我整理了 ${names.length} 个购物清单项。它们不会直接修改库存，请核对后确认。`,
      );
    }
  }
  if (canUse('get_tasks') && /任务|待办|家务/.test(text)) {
    return tool('get_tasks', { start: dateFrom(message, tz), limit: 12 }, (result) => {
      const rows = asRows(result) as { title?: string; dueDate?: string; assigneeName?: string | null }[];
      return rows.length
        ? `近期有 ${rows.length} 项待完成任务：\n${rows
            .map(
              (row) =>
                `- ${row.dueDate ?? ''} ${row.title ?? '家庭任务'}${
                  row.assigneeName ? `（${row.assigneeName}）` : ''
                }`.trim(),
            )
            .join('\n')}`
        : '近期没有待完成的家庭任务。';
    });
  }
  if (canUse('get_shopping_list') && /购物清单|采购清单|买什么|要买/.test(text)) {
    return tool('get_shopping_list', { date: dateFrom(message, tz), limit: 20 }, (result) => {
      const rows = asRows(result) as { name?: string; quantity?: number | null; unit?: string | null }[];
      return rows.length
        ? `购物清单还有 ${rows.length} 项：\n${rows
            .map(
              (row) =>
                `- ${row.name ?? '未命名采购项'}${
                  row.quantity != null ? `：${row.quantity}${row.unit ? ` ${row.unit}` : ''}` : ''
                }`,
            )
            .join('\n')}`
        : '这天的购物清单已经清空，或暂时没有待采购项。';
    });
  }
  if (canUse('get_meal_plan') && /菜单|吃什么|早餐|午餐|晚餐|三餐/.test(text)) {
    return tool('get_meal_plan', { date: dateFrom(message, tz) }, (result) => {
      const rows = asRows(result) as { mealType?: string; chefName?: string | null; items?: { dishName?: string }[] }[];
      const mealLabel: Record<string, string> = {
        breakfast: '早餐',
        lunch: '午餐',
        dinner: '晚餐',
      };
      return rows.length
        ? rows
            .map(
              (row) =>
                `${mealLabel[row.mealType ?? ''] ?? '一餐'}：${
                  row.items?.length
                    ? row.items.map((item) => item.dishName ?? '未命名菜品').join('、')
                    : '还没有点菜'
                }${row.chefName ? `（掌勺：${row.chefName}）` : ''}`,
            )
            .join('\n')
        : '这天还没有安排家庭菜单。';
    });
  }
  if (canUse('search_knowledge') && /知识|说明|怎么|如何|流程|使用/.test(text)) {
    return tool('search_knowledge', { query: message, limit: 8 }, (result) => {
      const rows = asRows(result) as { title?: string; summary?: string | null }[];
      return rows.length
        ? `我在家庭知识库里找到 ${rows.length} 条相关内容：\n${rows
            .map(
              (row, index) =>
                `${index + 1}. ${row.title ?? '未命名'}${row.summary ? `：${row.summary}` : ''}`,
            )
            .join('\n')}`
        : '家庭知识库里暂时没有找到相关内容。';
    });
  }
  if (canUse('get_inventory_alerts') && /库存|缺货|补货|快没|采购/.test(text)) {
    return tool('get_inventory_alerts', { limit: 12 }, (result) => {
      const rows = asRows(result) as { name?: string; quantity?: number; unit?: string }[];
      return rows.length
        ? `目前有 ${rows.length} 项库存需要留意：\n${rows
            .map((row) => `- ${row.name}：${row.quantity} ${row.unit}`)
            .join('\n')}`
        : '目前没有低库存提醒。';
    });
  }
  if (canUse('get_travel_checklist') && /出行|旅行|行程|打包|清单/.test(text)) {
    return tool('get_travel_checklist', {}, (result) => {
      const plan = result as { title?: string; items?: { title?: string; status?: string }[] } | null;
      if (!plan) return '目前没有计划中的家庭行程。';
      const pending = (plan.items ?? []).filter((item) => item.status === 'pending');
      return `「${plan.title ?? '家庭行程'}」还有 ${pending.length} 项待处理${
        pending.length
          ? `：\n${pending.map((item) => `- ${item.title}`).join('\n')}`
          : '。'
      }`;
    });
  }
  if (canUse('get_watch_candidates') && /电影|观影|看什么|片单|剧/.test(text)) {
    return tool('get_watch_candidates', { limit: 10 }, (result) => {
      const rows = asRows(result) as { title?: string; year?: number | null; status?: string }[];
      return rows.length
        ? `家庭片单里有 ${rows.length} 个候选：\n${rows
            .map((row) => `- ${row.title}${row.year ? ` (${row.year})` : ''}`)
            .join('\n')}`
        : '家庭片单里暂时没有待看的候选。';
    });
  }
  if (canUse('get_recent_memories') && /回忆|以前|最近发生/.test(text)) {
    return tool('get_recent_memories', { limit: 8 }, (result) => {
      const rows = asRows(result) as { title?: string; happenedOn?: string }[];
      return rows.length
        ? `最近记录了这些家庭回忆：\n${rows
            .map((row) => `- ${row.happenedOn ?? ''} ${row.title ?? ''}`.trim())
            .join('\n')}`
        : '还没有记录家庭回忆。';
    });
  }
  if (canUse('get_calendar') && /日历|安排|这周|明天|接下来/.test(text)) {
    const start = householdToday(tz);
    return tool(
      'get_calendar',
      { start, end: addDays(start, 6) },
      (result) => {
        const rows = asRows(result) as { date?: string; title?: string }[];
        return rows.length
          ? `接下来一周有 ${rows.length} 项安排：\n${rows
              .map((row) => `- ${row.date ?? ''} ${row.title ?? ''}`.trim())
              .join('\n')}`
          : '接下来一周暂时没有家庭安排。';
      },
    );
  }
  if (canUse('get_points_summary') && /积分|奖励兑换|能换什么|可兑奖励/.test(text)) {
    return tool('get_points_summary', {}, (result) => {
      const summary = result as {
        members?: { name?: string; balance?: number; earnedThisWeek?: number }[];
        pendingRedemptions?: { member?: string; reward?: string; cost?: number }[];
        pendingTaskApprovals?: { member?: string; task?: string; rewardPoints?: number }[];
        availableRewards?: { name?: string; cost?: number; stock?: number | null }[];
      };
      const lines = (summary.members ?? []).map(
        (one) => `- ${one.name}：可用 ${one.balance ?? 0} 分（本周 +${one.earnedThisWeek ?? 0}）`,
      );
      const rewards = summary.availableRewards ?? [];
      if (rewards.length) {
        lines.push(
          `可兑换奖励 ${rewards.length} 项：${rewards
            .map((r) => `${r.name}（${r.cost} 分${r.stock !== null && r.stock !== undefined ? `，余 ${r.stock}` : ''}）`)
            .join('、')}`,
        );
      }
      const redemptions = summary.pendingRedemptions ?? [];
      const approvals = summary.pendingTaskApprovals ?? [];
      if (redemptions.length) {
        lines.push(`待审批兑换 ${redemptions.length} 笔：${redemptions.map((r) => `${r.member}兑换「${r.reward}」`).join('、')}`);
      }
      if (approvals.length) {
        lines.push(`待确认任务积分 ${approvals.length} 笔：${approvals.map((a) => `${a.member}完成「${a.task}」(+${a.rewardPoints})`).join('、')}`);
      }
      return lines.length ? `当前家庭积分情况：\n${lines.join('\n')}` : '当前还没有积分记录。';
    });
  }
  if (
    canUse('get_device_status') &&
    /智能家居|家电|设备|扫地机|机器人|空调|窗帘|洗衣机|烘干机|净水器|滤芯|场景|home\s*assistant/.test(text)
  ) {
    const roomMatch = message.match(/(客厅|主卧|次卧|卧室|儿童房|厨房|餐厅|书房|阳台|卫生间|玄关)/);
    const args = roomMatch ? { room: roomMatch[1] } : {};
    return tool('get_device_status', args, (result) => {
      const payload = result as {
        connection?: string;
        devices?: { name?: string; room?: string | null; kind?: string; status?: string }[];
      };
      const rows = payload.devices ?? [];
      if (!rows.length) {
        return `Home Assistant 状态：${payload.connection ?? '未连接'}。${
          roomMatch ? `「${roomMatch[1]}」没有找到白名单设备。` : '当前白名单里还没有设备。'
        }`;
      }
      const lines = rows.map(
        (d) =>
          `- ${d.room ? `[${d.room}] ` : ''}${d.name ?? '设备'}${d.kind === 'scene' ? '（场景）' : ''}：${d.status ?? '未知'}`,
      );
      return `智能家居状态（${payload.connection ?? '已连接'}）：\n${lines.join('\n')}`;
    });
  }
  if (canUse('find_item') && /放在哪|在哪儿|在哪里|放哪了|找一下/.test(text)) {
    const itemName = message
      .replace(/^(请|帮我|家里)?\s*(找一下|找找)?\s*/, '')
      .replace(/\s*(上次)?(放在哪儿?|在哪儿|在哪里|放哪了)[？?。!！]*$/, '')
      .trim()
      .slice(0, 60);
    if (itemName) {
      return tool('find_item', { name: itemName }, (result) => {
        const found = result as { items?: { name?: string; lastPlacedAt?: string }[] };
        const rows = found.items ?? [];
        return rows.length
          ? rows.map((one) => `${one.name ?? itemName}：${one.lastPlacedAt ?? '还没登记位置'}`).join('\n')
          : `还没有登记「${itemName}」上次放在哪。`;
      });
    }
  }
  if (canUse('get_finance_summary') && /财务|账本|花销|支出|收入|预算|花了多少/.test(text)) {
    const month = message.match(/\b\d{4}-(0[1-9]|1[0-2])\b/)?.[0];
    return tool('get_finance_summary', month ? { month } : {}, (result) => {
      const s = result as { month?: string; totalExpense?: number; totalIncome?: number; totalBalance?: number };
      return `${s.month ?? '本月'}家庭账本：支出 ¥${Number(s.totalExpense ?? 0).toFixed(2)}，收入 ¥${Number(s.totalIncome ?? 0).toFixed(2)}，账户总余额 ¥${Number(s.totalBalance ?? 0).toFixed(2)}。`;
    });
  }
  if (canUse('get_upcoming_visits') && /访客|客人|谁来家里|来访/.test(text)) {
    return tool('get_upcoming_visits', {}, (result) => {
      const rows = asRows(result) as { date?: string; title?: string; guests?: string[] }[];
      return rows.length
        ? `近期来访安排（${rows.length} 项）：\n${rows
            .map((v) => `- ${v.date ?? ''} ${v.title ?? '来访'}${v.guests?.length ? `（${v.guests.join('、')}）` : ''}`.trim())
            .join('\n')}`
        : '近期暂时没有登记访客来访安排。';
    });
  }
  if (!canUse('get_today_summary')) {
    return answer('当前家庭没有开放可用于回答这个问题的只读工具。');
  }
  return tool('get_today_summary', {}, (result) => {
    const summary = result as { entries?: { title?: string; status?: string }[]; inventoryAlerts?: unknown[] };
    const entries = summary.entries ?? [];
    return entries.length
      ? `今天家里有 ${entries.length} 项安排：\n${entries
          .map((entry) => `- ${entry.title ?? '家庭事项'}`)
          .join('\n')}`
      : '今天暂时没有需要特别处理的家庭安排。';
  });
}
