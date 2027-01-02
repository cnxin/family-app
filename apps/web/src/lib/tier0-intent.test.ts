import { describe, expect, it } from 'vitest';
import { matchTier0Intent } from './tier0-intent';

// 2026-12-27 是周日（ISO weekday = 7）
const TODAY = '2026-12-27';

function parseTo(to: string) {
  const [path, raw = ''] = to.split('?');
  return { path, params: Object.fromEntries(new URLSearchParams(raw).entries()) };
}

describe('matchTier0Intent', () => {
  it('extracts item keywords from natural find-item questions', () => {
    expect(matchTier0Intent('牙膏放哪了', { today: TODAY })).toMatchObject({
      intentId: 'locations.find-item',
      kind: 'find-item',
      itemKeyword: '牙膏',
    });
    expect(matchTier0Intent('剪刀上次放在哪里？', { today: TODAY })?.itemKeyword).toBe('剪刀');
    expect(matchTier0Intent('找一下家里的备用钥匙', { today: TODAY })?.itemKeyword).toBe('备用钥匙');
    expect(matchTier0Intent('哪里有创可贴', { today: TODAY })?.itemKeyword).toBe('创可贴');
    expect(matchTier0Intent('周末去哪玩', { today: TODAY })).toBeNull();
    expect(matchTier0Intent('去哪', { today: TODAY })).toBeNull();
  });

  it('parses expense and income utterances without hijacking bare static keywords', () => {
    const basic = matchTier0Intent('记一笔 38 买菜', { today: TODAY });
    expect(basic?.intentId).toBe('finance.record-expense');
    expect(basic?.label).toBe('记一笔支出：买菜 ¥38');
    expect(parseTo(basic!.to)).toEqual({
      path: '/house/finance',
      params: { create: '1', kind: 'expense', amount: '38', title: '买菜' },
    });

    const yesterday = matchTier0Intent('昨天午饭花了 35.5 元', { today: TODAY });
    expect(parseTo(yesterday!.to)).toEqual({
      path: '/house/finance',
      params: { create: '1', kind: 'expense', amount: '35.5', title: '午饭', date: '2026-12-26' },
    });

    const withQty = matchTier0Intent('买 2 盒牛奶花了 26', { today: TODAY });
    expect(parseTo(withQty!.to)).toEqual({
      path: '/house/finance',
      params: { create: '1', kind: 'expense', amount: '26', title: '买 2 盒牛奶' },
    });

    const spokenMoney = matchTier0Intent('打车 28块5', { today: TODAY });
    expect(parseTo(spokenMoney!.to)).toEqual({
      path: '/house/finance',
      params: { create: '1', kind: 'expense', amount: '28.5', title: '打车' },
    });

    const salary = matchTier0Intent('发工资 12000', { today: TODAY });
    expect(salary?.intentId).toBe('finance.record-income');
    expect(parseTo(salary!.to)).toEqual({
      path: '/house/finance',
      params: { create: '1', kind: 'income', amount: '12000', title: '工资' },
    });

    const redPacket = matchTier0Intent('收红包 500', { today: TODAY });
    expect(redPacket?.intentId).toBe('finance.record-income');
    expect(parseTo(redPacket!.to)).toEqual({
      path: '/house/finance',
      params: { create: '1', kind: 'income', amount: '500', title: '红包' },
    });

    const refund = matchTier0Intent('收到退款 128.5 外套', { today: TODAY });
    expect(refund?.intentId).toBe('finance.record-income');
    expect(parseTo(refund!.to)).toEqual({
      path: '/house/finance',
      params: { create: '1', kind: 'income', amount: '128.5', title: '外套' },
    });

    expect(matchTier0Intent('记一', { today: TODAY })).toBeNull();
    expect(matchTier0Intent('记一笔', { today: TODAY })).toBeNull();
    expect(matchTier0Intent('记一笔支出', { today: TODAY })).toBeNull();
  });

  it('parses meal ordering with relative dates, meals, and dish keywords', () => {
    const tomorrowDinner = matchTier0Intent('明天晚饭点菜', { today: TODAY });
    expect(tomorrowDinner?.intentId).toBe('menus.order');
    expect(parseTo(tomorrowDinner!.to)).toEqual({
      path: '/eat/order',
      params: { date: '2026-12-28', meal: 'dinner' },
    });

    const satLunch = matchTier0Intent('周六中午吃什么', { today: TODAY });
    expect(parseTo(satLunch!.to)).toEqual({
      path: '/eat/order',
      params: { date: '2027-01-02', meal: 'lunch' },
    });

    const tonightDish = matchTier0Intent('今晚点个红烧肉', { today: TODAY });
    expect(parseTo(tonightDish!.to)).toEqual({
      path: '/eat/order',
      params: { date: '2026-12-27', meal: 'dinner', q: '红烧肉' },
    });

    expect(matchTier0Intent('安排一餐点菜', { today: TODAY })).toBeNull();
    expect(matchTier0Intent('点菜', { today: TODAY })).toBeNull();
  });

  it('parses shopping list additions with Arabic or Chinese quantities and units', () => {
    const milk = matchTier0Intent('买 2 盒牛奶', { today: TODAY });
    expect(milk?.intentId).toBe('shopping.add');
    expect(milk?.label).toBe('加进购物清单：牛奶（2 盒）');
    expect(parseTo(milk!.to)).toEqual({
      path: '/house/shopping',
      params: { create: '1', name: '牛奶', qty: '2', unit: '盒' },
    });

    const soy = matchTier0Intent('明天买两瓶酱油', { today: TODAY });
    expect(parseTo(soy!.to)).toEqual({
      path: '/house/shopping',
      params: { create: '1', name: '酱油', qty: '2', unit: '瓶', date: '2026-12-28' },
    });

    const tofu = matchTier0Intent('买 2 块豆腐', { today: TODAY });
    expect(tofu?.intentId).toBe('shopping.add');
    expect(parseTo(tofu!.to).params).toMatchObject({ name: '豆腐', qty: '2', unit: '块' });

    expect(matchTier0Intent('买菜', { today: TODAY })).toBeNull();
    expect(matchTier0Intent('买东西', { today: TODAY })).toBeNull();
  });

  it('parses timed and explicit calendar events including year rollover', () => {
    const meeting = matchTier0Intent('明天下午三点家长会', { today: TODAY });
    expect(meeting?.intentId).toBe('calendar.create');
    expect(parseTo(meeting!.to)).toEqual({
      path: '/schedule/calendar',
      params: { create: '1', date: '2026-12-28', title: '家长会', time: '15:00' },
    });

    const nextYear = matchTier0Intent('1月5号晚上7点半家庭聚餐', { today: TODAY });
    expect(parseTo(nextYear!.to)).toEqual({
      path: '/schedule/calendar',
      params: { create: '1', date: '2027-01-05', title: '家庭聚餐', time: '19:30' },
    });

    const allDay = matchTier0Intent('加个日程后天奶奶生日', { today: TODAY });
    expect(parseTo(allDay!.to)).toEqual({
      path: '/schedule/calendar',
      params: { create: '1', date: '2026-12-29', title: '奶奶生日' },
    });
  });

  it('parses recurring and one-off household tasks', () => {
    const daily = matchTier0Intent('每天晚上倒垃圾', { today: TODAY });
    expect(daily?.intentId).toBe('tasks.create');
    expect(parseTo(daily!.to)).toEqual({
      path: '/schedule/tasks',
      params: { create: '1', title: '倒垃圾', startsOn: '2026-12-27', recurrence: 'daily' },
    });

    const weekly = matchTier0Intent('每周六擦玻璃', { today: TODAY });
    expect(parseTo(weekly!.to)).toEqual({
      path: '/schedule/tasks',
      params: { create: '1', title: '擦玻璃', startsOn: '2027-01-02', recurrence: 'weekly' },
    });

    const remindTask = matchTier0Intent('明天记得收衣服', { today: TODAY });
    expect(parseTo(remindTask!.to)).toEqual({
      path: '/schedule/tasks',
      params: { create: '1', title: '收衣服', startsOn: '2026-12-28', recurrence: 'once' },
    });
  });

  it('parses spoken reminders, watchlist additions, memories, and inventory stock-in/batches', () => {
    const remind = matchTier0Intent('明天早上八点提醒我拿快递', { today: TODAY });
    expect(remind?.intentId).toBe('reminders.create');
    expect(parseTo(remind!.to)).toEqual({
      path: '/schedule/reminders',
      params: { create: '1', q: '拿快递', date: '2026-12-28', time: '08:00' },
    });

    const remindTonight = matchTier0Intent('今晚九点半提醒取干洗衣服', { today: TODAY });
    expect(parseTo(remindTonight!.to)).toEqual({
      path: '/schedule/reminders',
      params: { create: '1', q: '取干洗衣服', date: '2026-12-27', time: '21:30' },
    });

    const movie = matchTier0Intent('想看《星际穿越》', { today: TODAY });
    expect(movie?.intentId).toBe('media.add-watchlist');
    expect(parseTo(movie!.to)).toEqual({
      path: '/life/media/watchlist',
      params: { create: '1', title: '星际穿越', type: 'movie' },
    });

    const series = matchTier0Intent('想追庆余年', { today: TODAY });
    expect(parseTo(series!.to)).toEqual({
      path: '/life/media/watchlist',
      params: { create: '1', title: '庆余年', type: 'series' },
    });

    const memory = matchTier0Intent('记一条回忆 昨天全家去海边露营', { today: TODAY });
    expect(memory?.intentId).toBe('memories.record');
    expect(parseTo(memory!.to)).toEqual({
      path: '/life/memories',
      params: { create: '1', title: '全家去海边露营', date: '2026-12-26' },
    });

    const stockIn = matchTier0Intent('入库 2 袋东北大米', { today: TODAY });
    expect(stockIn?.intentId).toBe('inventory.create');
    expect(parseTo(stockIn!.to)).toEqual({
      path: '/house/inventory',
      params: { create: '1', name: '东北大米', qty: '2', unit: '袋' },
    });

    const batch = matchTier0Intent('登记保质期 鲜牛奶 1月15号到期', { today: TODAY });
    expect(batch?.intentId).toBe('inventory.batch');
    expect(parseTo(batch!.to)).toEqual({
      path: '/house/inventory',
      params: { create: '1', kind: 'batch', name: '鲜牛奶', expiresOn: '2027-01-15' },
    });

    expect(matchTier0Intent('提醒', { today: TODAY })).toBeNull();
    expect(matchTier0Intent('库存提醒', { today: TODAY })).toBeNull();
    expect(matchTier0Intent('想看', { today: TODAY })).toBeNull();
    expect(matchTier0Intent('记一条回忆', { today: TODAY })).toBeNull();
    expect(matchTier0Intent('新增家庭库存', { today: TODAY })).toBeNull();
  });

  it('returns null for gibberish and static page searches', () => {
    expect(matchTier0Intent('呜啦啦不存在的东西', { today: TODAY })).toBeNull();
    expect(matchTier0Intent('财务', { today: TODAY })).toBeNull();
    expect(matchTier0Intent('备份', { today: TODAY })).toBeNull();
    expect(matchTier0Intent('积分任务打卡', { today: TODAY })).toBeNull();
  });
});
