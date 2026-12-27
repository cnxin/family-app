// J1b 单测（API 没有单测框架，和 check-schema-drift.ts 一样经 tsc 预编译跑、node:assert 断言）：
// 内核的门面注册表、事务内钩子注册表，以及从插件目录搬进 @family/shared 的两个纯函数。
// run-api-tests.mjs 全量模式里执行；单独跑：node scripts/build-scripts.mjs && node dist-scripts/scripts/kernel-units.check.js
import assert from 'node:assert/strict';
import type { ModelEvent } from '@family/agent-core';
import { buildRecipeSnapshot, taskOccursOn, type TaskRecurrenceRule } from '@family/shared';
import type { EntityManager } from 'typeorm';
import { InProcessEventBus } from '../src/events/event-bus';
import {
  householdDayBounds,
  nextScheduledAt,
  nextWeeklyAfter,
} from '../src/agent/agent-routine.helpers';
import { fakeAgentScript } from '../src/agent/fake-script';
import { ScriptedModelProvider } from '../src/agent/native/scripted-provider';
import { normalizeLocalModelUrl, parseTier1ModelReply } from '../src/assistant/assistant-tier1.parser';
import type { AgentRoutine, InventoryBatch } from '../src/entities';
import { presentAllocation } from '../src/inventory/inventory-batches.rules';
import { PluginFacadeRegistry } from '../src/system/plugin-facades.registry';
import { TransactionHookRegistry } from '../src/system/transaction-hooks.registry';

let passed = 0;
async function check(name: string, run: () => void | Promise<void>) {
  await run();
  passed += 1;
  console.log(`  ✓ ${name}`);
}

/** 单测用的名字不在 contracts 的名单里：门面 key / 钩子名都按 never 传，绕过类型。 */
const as = <T>(value: unknown) => value as T;
const fakeManager = as<EntityManager>({ tag: 'manager' });

class TestHooks extends TransactionHookRegistry {
  constructor(names: string[], order: Record<string, string[]> = {}) {
    super();
    this.names = new Set(names);
    this.order = order;
  }
}

void (async () => {
  console.log('门面注册表');
  await check('注册后按 key 取回同一个实现', () => {
    const registry = new PluginFacadeRegistry();
    const facade = { hello: () => 'hi' };
    registry.register(as<never>('demo'), as<never>(facade));
    assert.equal(registry.get(as<never>('demo')), facade);
  });
  await check('同一个 key 重复注册报错', () => {
    const registry = new PluginFacadeRegistry();
    registry.register(as<never>('demo'), as<never>({}));
    assert.throws(() => registry.register(as<never>('demo'), as<never>({})), /重复注册/);
  });
  await check('没注册就取报错', () => {
    assert.throws(() => new PluginFacadeRegistry().get(as<never>('missing')), /没有注册/);
  });

  console.log('事务内钩子注册表');
  await check('按注册顺序执行，拿到同一个 payload 与 manager', async () => {
    const hooks = new TestHooks(['demo.happened']);
    const calls: string[] = [];
    hooks.on(as<never>('demo.happened'), as<never>('points'), async (payload, manager) => {
      calls.push(`points:${(payload as { id: string }).id}:${(manager as unknown as { tag: string }).tag}`);
    });
    hooks.on(as<never>('demo.happened'), as<never>('smart-home'), async () => {
      calls.push('smart-home');
    });
    await hooks.run(as<never>('demo.happened'), as<never>({ id: 'x1' }), fakeManager);
    assert.deepEqual(calls, ['points:x1:manager', 'smart-home']);
    assert.deepEqual(hooks.subscribers(as<never>('demo.happened')), ['points', 'smart-home']);
  });
  await check('回调抛错原样向上抛，后面的回调不再执行', async () => {
    const hooks = new TestHooks(['demo.happened']);
    const calls: string[] = [];
    hooks.on(as<never>('demo.happened'), as<never>('points'), async () => {
      throw new Error('积分写失败');
    });
    hooks.on(as<never>('demo.happened'), as<never>('smart-home'), async () => {
      calls.push('smart-home');
    });
    await assert.rejects(hooks.run(as<never>('demo.happened'), as<never>({}), fakeManager), /积分写失败/);
    assert.deepEqual(calls, []);
  });
  await check('同一个插件重复订阅同一个钩子报错', () => {
    const hooks = new TestHooks(['demo.happened']);
    hooks.on(as<never>('demo.happened'), as<never>('points'), async () => undefined);
    assert.throws(() => hooks.on(as<never>('demo.happened'), as<never>('points'), async () => undefined), /重复订阅/);
  });
  await check('不认识的钩子名，订阅和发起都报错', async () => {
    const hooks = new TestHooks(['demo.happened']);
    assert.throws(() => hooks.on(as<never>('demo.unknown'), as<never>('points'), async () => undefined), /TRANSACTION_HOOK_NAMES/);
    await assert.rejects(hooks.run(as<never>('demo.unknown'), as<never>({}), fakeManager), /TRANSACTION_HOOK_NAMES/);
  });
  await check('没有订阅方时 run 什么也不做', async () => {
    await new TestHooks(['demo.happened']).run(as<never>('demo.happened'), as<never>({}), fakeManager);
  });
  await check('写死了顺序的钩子按写死的顺序执行，与注册先后无关；没写的按注册顺序排在后面', async () => {
    const hooks = new TestHooks(['demo.fired'], { 'demo.fired': ['tasks', 'reminders'] });
    const calls: string[] = [];
    for (const owner of ['shopping', 'reminders', 'media', 'tasks']) {
      hooks.on(as<never>('demo.fired'), as<never>(owner), async () => {
        calls.push(owner);
      });
    }
    await hooks.run(as<never>('demo.fired'), as<never>({}), fakeManager);
    assert.deepEqual(calls, ['tasks', 'reminders', 'shopping', 'media']);
  });
  await check('contracts 里 smart-home.link-fired 写死为 任务 → 提醒 → 购物', async () => {
    const hooks = new TransactionHookRegistry();
    const calls: string[] = [];
    for (const owner of ['shopping', 'reminders', 'tasks']) {
      hooks.on('smart-home.link-fired', as<never>(owner), async () => {
        calls.push(owner);
      });
    }
    await hooks.run('smart-home.link-fired', as<never>({}), fakeManager);
    assert.deepEqual(calls, ['tasks', 'reminders', 'shopping']);
  });

  console.log('内核事件总线上的插件事件');
  await check('emit 不等订阅方；订阅方异步收到同一个 payload，一个抛错不影响另一个，退订后收不到', async () => {
    const bus = new InProcessEventBus();
    const received: string[] = [];
    bus.on('tasks.completed', () => {
      throw new Error('订阅方出错');
    });
    const off = bus.on('tasks.completed', (event) => {
      received.push(event.taskId);
    });
    const payload = as<never>({ householdId: 'h', taskId: 't1', dueDate: '2026-10-06', title: '倒垃圾', actor: {} });
    bus.emit('tasks.completed', payload);
    assert.deepEqual(received, []);
    await new Promise((resolve) => setImmediate(resolve));
    assert.deepEqual(received, ['t1']);
    off();
    bus.emit('tasks.completed', payload);
    await new Promise((resolve) => setImmediate(resolve));
    assert.deepEqual(received, ['t1']);
  });

  console.log('taskOccursOn（搬到 @family/shared）');
  const rule = (overrides: Partial<TaskRecurrenceRule>): TaskRecurrenceRule => ({
    startsOn: '2026-10-01', endsOn: null, recurrence: 'once', repeatInterval: 1, ...overrides,
  });
  await check('一次性：只有开始那天', () => {
    assert.equal(taskOccursOn(rule({}), '2026-10-01'), true);
    assert.equal(taskOccursOn(rule({}), '2026-10-02'), false);
    assert.equal(taskOccursOn(rule({}), '2026-09-30'), false);
  });
  await check('每 2 天 / 每周 / 每月 / 结束日期', () => {
    assert.equal(taskOccursOn(rule({ recurrence: 'daily', repeatInterval: 2 }), '2026-10-05'), true);
    assert.equal(taskOccursOn(rule({ recurrence: 'daily', repeatInterval: 2 }), '2026-10-06'), false);
    assert.equal(taskOccursOn(rule({ recurrence: 'weekly' }), '2026-10-15'), true);
    assert.equal(taskOccursOn(rule({ recurrence: 'weekly' }), '2026-10-16'), false);
    assert.equal(taskOccursOn(rule({ recurrence: 'monthly' }), '2026-12-01'), true);
    assert.equal(taskOccursOn(rule({ recurrence: 'monthly', repeatInterval: 2 }), '2026-11-01'), false);
    assert.equal(taskOccursOn(rule({ recurrence: 'daily', endsOn: '2026-10-03' }), '2026-10-04'), false);
  });

  console.log('buildRecipeSnapshot（搬到 @family/shared）');
  await check('食材按名字排序、步骤与链接按位置排序、数量转数字', () => {
    const snapshot = buildRecipeSnapshot({
      id: 'v1', name: '家常做法', authorMemberId: 'm1', author: { name: '妈妈' }, note: null, estMinutes: 20,
      ingredients: [
        { ingredientId: 'i2', quantity: '2.50', unit: '个', ingredient: { name: '鸡蛋', category: '蛋奶', isPantryStaple: false } },
        { ingredientId: 'i1', quantity: '1', unit: '勺', ingredient: { name: '盐', category: '调料', isPantryStaple: true } },
      ],
      steps: [{ position: 2, text: '出锅' }, { position: 1, text: '打散', imageUrl: null }],
      referenceLinks: [{ position: 1, title: null, url: 'https://example.com/a' }],
    });
    assert.deepEqual(snapshot.ingredients.map((one) => [one.name, one.quantity]), [['鸡蛋', 2.5], ['盐', 1]]);
    assert.deepEqual(snapshot.steps.map((one) => one.text), ['打散', '出锅']);
    assert.deepEqual(snapshot.referenceLinks, [{ title: undefined, url: 'https://example.com/a' }]);
    assert.equal(snapshot.authorName, '妈妈');
  });

  console.log('第 1 档本地模型解析器（J5）');
  await check('Ollama 根地址自动补 /v1，已带路径原样保留，非 http(s) 拒绝', () => {
    assert.deepEqual(normalizeLocalModelUrl('http://192.168.1.10:11434'), {
      originRoot: 'http://192.168.1.10:11434',
      v1BaseUrl: 'http://192.168.1.10:11434/v1',
    });
    assert.deepEqual(normalizeLocalModelUrl('http://127.0.0.1:1234/v1/'), {
      originRoot: 'http://127.0.0.1:1234',
      v1BaseUrl: 'http://127.0.0.1:1234/v1',
    });
    assert.equal(normalizeLocalModelUrl('ftp://nas/ollama'), null);
  });
  await check('剥离 <think> 思考块与 Markdown 围栏，仅由严验槽位构建安全深链；低置信度或缺必填槽位一律回 null', () => {
    const expense = parseTier1ModelReply(
      '<think>口语掏了三百二</think>\n```json\n{"intent":"finance.record-expense","confidence":0.92,"slots":{"amount":"320","title":"给车加油","date":"2026-12-26"}}\n```',
      '2026-12-27',
    );
    assert.deepEqual(expense, {
      intentId: 'finance.record-expense',
      confidence: 0.92,
      kind: 'action',
      label: '记一笔支出：给车加油 ¥320',
      hint: '本地模型 · 2026-12-26',
      to: '/house/finance?create=1&kind=expense&amount=320&title=%E7%BB%99%E8%BD%A6%E5%8A%A0%E6%B2%B9&date=2026-12-26',
    });
    const find = parseTier1ModelReply(
      '{"intent":"locations.find-item","confidence":0.85,"slots":{"itemKeyword":"指甲剪"}}',
      '2026-12-27',
    );
    assert.equal(find?.kind, 'find-item');
    assert.equal(find?.itemKeyword, '指甲剪');
    assert.equal(
      parseTier1ModelReply('{"intent":"finance.record-expense","confidence":0.5,"slots":{"amount":"10"}}', '2026-12-27'),
      null,
    );
    assert.equal(
      parseTier1ModelReply('{"intent":"finance.record-expense","confidence":0.9,"slots":{"amount":"-5"}}', '2026-12-27'),
      null,
    );
    assert.equal(parseTier1ModelReply('{"intent":"none","confidence":0.99,"slots":{}}', '2026-12-27'), null);
  });

  console.log('全域家庭时区收口（T3）');
  await check('小管家剧本与例行任务排期按家庭 IANA 时区计算，跨夏令时保持本地时刻不漂移', async () => {
    const laStep = fakeAgentScript(
      '帮我新增日程：2026-07-15 下午3点 家庭牙医检查',
      () => true,
      'America/Los_Angeles',
    );
    assert.equal(laStep.kind, 'tool');
    if (laStep.kind === 'tool') {
      assert.deepEqual(laStep.args, {
        date: '2026-07-15',
        title: '家庭牙医检查',
        startsAt: '2026-07-15T15:00:00-07:00',
      });
    }
    const provider = new ScriptedModelProvider();
    const events: ModelEvent[] = [];
    for await (const ev of provider.chat({
      messages: [
        { role: 'system', content: '你是家庭管理软件中的小管家。当前日期为 2026-12-28（Asia/Kathmandu）。' },
        { role: 'user', content: '帮我新增日程：2026-12-28 上午9点半 物业检修' },
      ],
      tools: [{ name: 'propose_calendar_event', description: 'd', parameters: {} }],
    })) {
      events.push(ev);
    }
    assert.equal(events[0]?.type, 'tool_call');
    if (events[0]?.type === 'tool_call') {
      assert.deepEqual(JSON.parse(events[0].call.arguments), {
        date: '2026-12-28',
        title: '物业检修',
        startsAt: '2026-12-28T09:30:00+05:45',
      });
    }
    // 洛杉矶 2026-03-08 夏令时拨快（23 小时日）：日界起止差 23 小时，周日 20:00 周报推进一周仍保持当地 20:00 PDT
    const dstDay = householdDayBounds('America/Los_Angeles', new Date('2026-03-08T18:00:00.000Z'));
    assert.equal(dstDay.date, '2026-03-08');
    assert.equal(dstDay.end.getTime() - dstDay.start.getTime(), 23 * 3_600_000);
    const beforeSpring = as<AgentRoutine>({
      scheduleHour: 20,
      scheduleMinute: 0,
      nextRunAt: new Date('2026-03-02T04:00:00.000Z'), // 2026-03-01 20:00 PST (-08:00)
    });
    const afterSpring = nextWeeklyAfter(
      beforeSpring,
      new Date('2026-03-02T04:01:00.000Z'),
      'America/Los_Angeles',
    );
    assert.equal(afterSpring.toISOString(), '2026-03-09T03:00:00.000Z'); // 2026-03-08 20:00 PDT (-07:00)
    const nightlyLa = nextScheduledAt(
      21,
      0,
      new Date('2026-07-15T10:00:00.000Z'),
      'America/Los_Angeles',
    );
    assert.equal(nightlyLa.toISOString(), '2026-07-16T04:00:00.000Z'); // 2026-07-15 21:00 PDT
  });
  await check('库存 presentAllocation 按家庭今日日期判定批次临期与过期状态', () => {
    const batch = as<InventoryBatch>({
      id: 'b1',
      receivedOn: '2026-12-20',
      productionDate: null,
      expiresOn: '2026-12-28',
      openedOn: null,
    });
    assert.equal(presentAllocation(batch, 2, 1, 1, '2026-12-20').status, 'fresh');
    assert.equal(presentAllocation(batch, 2, 1, 1, '2026-12-27').status, 'expiring');
    assert.equal(presentAllocation(batch, 2, 1, 1, '2026-12-29').status, 'expired');
  });

  console.log(`内核与共享纯函数单测全部通过（${passed} 条）`);
})().catch((error: unknown) => {
  console.error(error);
  process.exit(1);
});
