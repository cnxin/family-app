import { randomUUID } from 'node:crypto';
import pg from 'pg';

const { Client } = pg;
const BASE = process.env.API_URL || 'http://127.0.0.1:3100';
const PASSWORD = process.env.SEED_ACCOUNT_PASSWORD || 'family1234';
const MCP_KEY = process.env.AGENT_MCP_KEY || 'family-app-local-agent-mcp-key';
const DATABASE = process.env.DB_NAME || 'family_app';
const MONTH = '2199-11';
const DATE = `${MONTH}-18`;

if (!DATABASE.startsWith('family_app_test_')) {
  throw new Error('finance.mjs 只允许在 API 临时测试库中运行');
}

function assert(condition, message) {
  if (!condition) throw new Error(`断言失败: ${message}`);
  console.log(`  ✓ ${message}`);
}

async function request(path, token, method = 'GET', body, extraHeaders = {}) {
  const response = await fetch(`${BASE}${path}`, {
    method,
    headers: {
      'Content-Type': 'application/json',
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      ...extraHeaders,
    },
    body: body == null ? undefined : JSON.stringify(body),
  });
  const text = await response.text();
  const json = text ? JSON.parse(text) : null;
  return { status: response.status, data: json?.data, error: json?.error, body: json };
}

async function login(loginName) {
  const response = await request('/auth/login', null, 'POST', {
    loginName,
    password: PASSWORD,
  });
  assert(response.status === 201, `${loginName}可以登录家庭财务模块`);
  return response.data;
}

async function mcp(body) {
  const response = await fetch(`${BASE}/internal/agent/mcp`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Accept: 'application/json, text/event-stream',
      Authorization: `Bearer ${MCP_KEY}`,
    },
    body: JSON.stringify(body),
  });
  const text = await response.text();
  const dataLine = text.split(/\r?\n/).find((line) => line.startsWith('data: '));
  const payload = dataLine ? dataLine.slice(6) : text;
  return { status: response.status, body: payload ? JSON.parse(payload) : null };
}

function toolCall(id, name, runId, args = {}) {
  return {
    jsonrpc: '2.0',
    id,
    method: 'tools/call',
    params: { name, arguments: { runId, ...args } },
  };
}

function toolResult(response) {
  const text = response.body?.result?.content?.[0]?.text;
  return typeof text === 'string' ? JSON.parse(text) : null;
}

function closeEnough(left, right) {
  return Math.abs(Number(left) - Number(right)) < 0.001;
}

const db = new Client({
  host: process.env.DB_HOST || '127.0.0.1',
  port: Number(process.env.DB_PORT || 5433),
  user: process.env.DB_USER || 'family',
  password: process.env.DB_PASSWORD || 'family123',
  database: DATABASE,
});
await db.connect();

const other = {
  householdId: randomUUID(),
  memberId: randomUUID(),
  accountId: randomUUID(),
  categoryId: randomUUID(),
};

try {
  const owner = await login('爸爸');
  const member = await login('妈妈');

  // UTC 和上海已进入十月，洛杉矶仍在九月；默认月界须随家庭而非服务器走。
  const householdId = owner.member.householdId;
  const originalTimezone = (await db.query('SELECT timezone FROM households WHERE id = $1', [householdId])).rows[0].timezone;
  await db.query('UPDATE households SET timezone = $1 WHERE id = $2', ['America/Los_Angeles', householdId]);
  try {
    const frozen = { 'x-test-clock': '2026-10-01T06:30:00Z' };
    const summaryAtBoundary = await request('/finance/summary', owner.accessToken, 'GET', undefined, frozen);
    assert(summaryAtBoundary.status === 200 && summaryAtBoundary.data.month === '2026-09',
      '财务默认摘要按家庭时区划定月份，而非 UTC 或固定上海');
    const transactionsAtBoundary = await request('/finance/transactions', owner.accessToken, 'GET', undefined, frozen);
    assert(transactionsAtBoundary.status === 200 && Array.isArray(transactionsAtBoundary.data),
      '财务默认流水在非上海家庭月界可读取');
  } finally {
    await db.query('UPDATE households SET timezone = $1 WHERE id = $2', [originalTimezone, householdId]);
  }

  console.log('1. 默认分类、账户权限和家庭范围');
  const categories = await request('/finance/categories', member.accessToken);
  const food = categories.data.find((entry) => entry.systemKey === 'expense_food');
  const salary = categories.data.find((entry) => entry.systemKey === 'income_salary');
  assert(
    categories.status === 200 && categories.data.length >= 12 && food && salary,
    '首次读取幂等建立家庭默认收支分类',
  );

  const forbiddenAccount = await request('/finance/accounts', member.accessToken, 'POST', {
    name: '普通成员不应创建',
    type: 'cash',
  });
  const cash = await request('/finance/accounts', owner.accessToken, 'POST', {
    name: `家庭现金-${randomUUID().slice(0, 6)}`,
    type: 'cash',
    openingBalance: 500,
  });
  const bank = await request('/finance/accounts', owner.accessToken, 'POST', {
    name: `家庭银行卡-${randomUUID().slice(0, 6)}`,
    type: 'bank',
    openingBalance: 1000,
  });
  const duplicateAccount = await request('/finance/accounts', owner.accessToken, 'POST', {
    name: cash.data.name,
    type: 'cash',
  });
  assert(
    forbiddenAccount.status === 403 && cash.status === 201 && bank.status === 201 && duplicateAccount.status === 409,
    '普通成员不能管理账户，管理员可建账户且同名被拒绝',
  );

  await db.query('INSERT INTO households (id, name, slug) VALUES ($1, $2, $3)', [
    other.householdId,
    '财务隔离家庭',
    `finance-${other.householdId}`,
  ]);
  await db.query(
    `INSERT INTO members (id, "householdId", name, "avatarEmoji", role)
     VALUES ($1, $2, '财务隔离成员', 'F', 'owner')`,
    [other.memberId, other.householdId],
  );
  await db.query(
    `INSERT INTO finance_accounts
       (id, "householdId", name, type, "openingBalance", "createdById")
     VALUES ($1, $2, '其他家庭账户', 'cash', 0, $3)`,
    [other.accountId, other.householdId, other.memberId],
  );
  await db.query(
    `INSERT INTO finance_categories
       (id, "householdId", name, kind, "createdById")
     VALUES ($1, $2, '其他家庭分类', 'expense', $3)`,
    [other.categoryId, other.householdId, other.memberId],
  );
  const crossHousehold = await request('/finance/transactions', member.accessToken, 'POST', {
    type: 'expense',
    amount: 1,
    accountId: other.accountId,
    categoryId: other.categoryId,
    title: '跨家庭不应写入',
    occurredOn: DATE,
    idempotencyKey: randomUUID(),
  });
  assert(crossHousehold.status === 404, '跨家庭账户和分类按不存在处理');

  console.log('2. 收入、支出、转账、余额和幂等');
  const expenseKey = randomUUID();
  const expenseBody = {
    type: 'expense',
    amount: 120,
    accountId: cash.data.id,
    categoryId: food.id,
    title: '家庭聚餐',
    note: '财务回归支出',
    occurredOn: DATE,
    idempotencyKey: expenseKey,
  };
  const expense = await request('/finance/transactions', member.accessToken, 'POST', expenseBody);
  const replay = await request('/finance/transactions', member.accessToken, 'POST', expenseBody);
  const conflict = await request('/finance/transactions', member.accessToken, 'POST', {
    ...expenseBody,
    amount: 121,
  });
  const income = await request('/finance/transactions', member.accessToken, 'POST', {
    type: 'income',
    amount: 1000,
    accountId: bank.data.id,
    categoryId: salary.id,
    title: '家庭收入',
    occurredOn: DATE,
    idempotencyKey: randomUUID(),
  });
  const transfer = await request('/finance/transactions', member.accessToken, 'POST', {
    type: 'transfer',
    amount: 200,
    accountId: bank.data.id,
    toAccountId: cash.data.id,
    title: '转入家庭现金',
    occurredOn: DATE,
    idempotencyKey: randomUUID(),
  });
  const invalidTransfer = await request('/finance/transactions', member.accessToken, 'POST', {
    type: 'transfer',
    amount: 1,
    accountId: cash.data.id,
    toAccountId: cash.data.id,
    title: '无效转账',
    occurredOn: DATE,
    idempotencyKey: randomUUID(),
  });
  const summary = await request(`/finance/summary?month=${MONTH}`, member.accessToken);
  const cashBalance = summary.data.accounts.find((entry) => entry.id === cash.data.id)?.balance;
  const bankBalance = summary.data.accounts.find((entry) => entry.id === bank.data.id)?.balance;
  assert(
    expense.status === 201 && replay.data.id === expense.data.id && conflict.status === 409 &&
      income.status === 201 && transfer.status === 201 && transfer.data.postings.length === 2 &&
      invalidTransfer.status === 400 && closeEnough(cashBalance, 580) && closeEnough(bankBalance, 1800) &&
      closeEnough(summary.data.income, 1000) && closeEnough(summary.data.expense, 120) &&
      closeEnough(summary.data.net, 880) && closeEnough(summary.data.totalBalance, 2380),
    '三类流水正确过账，重复键只写一次且余额和月度汇总一致',
  );

  console.log('3. 月度预算、反向撤销和不可变保护');
  const budget = await request('/finance/budgets', owner.accessToken, 'PUT', {
    categoryId: food.id,
    month: MONTH,
    amount: 300,
  });
  const staleBudget = await request('/finance/budgets', owner.accessToken, 'PUT', {
    categoryId: food.id,
    month: MONTH,
    amount: 350,
    expectedVersion: 99,
  });
  const budgetSummary = await request(`/finance/summary?month=${MONTH}`, owner.accessToken);
  const foodBudget = budgetSummary.data.budgets.find((entry) => entry.categoryId === food.id);
  const memberBudget = await request('/finance/budgets', member.accessToken, 'PUT', {
    categoryId: food.id,
    month: MONTH,
    amount: 1,
    expectedVersion: budget.data.version,
  });
  assert(
    budget.status === 200 && staleBudget.status === 409 && memberBudget.status === 403 &&
      closeEnough(foodBudget.spent, 120) && closeEnough(foodBudget.remaining, 180) && closeEnough(foodBudget.ratio, 40),
    '预算按分类统计实际支出并使用版本冲突保护',
  );

  const forbiddenReverse = await request(
    `/finance/transactions/${expense.data.id}/reverse`,
    member.accessToken,
    'POST',
    { idempotencyKey: randomUUID() },
  );
  const reverseKey = randomUUID();
  const reversed = await request(
    `/finance/transactions/${expense.data.id}/reverse`,
    owner.accessToken,
    'POST',
    { note: '撤销测试支出', idempotencyKey: reverseKey },
  );
  const reverseReplay = await request(
    `/finance/transactions/${expense.data.id}/reverse`,
    owner.accessToken,
    'POST',
    { note: '撤销测试支出', idempotencyKey: reverseKey },
  );
  const reverseConflict = await request(
    `/finance/transactions/${expense.data.id}/reverse`,
    owner.accessToken,
    'POST',
    { idempotencyKey: randomUUID() },
  );
  const reversedSummary = await request(`/finance/summary?month=${MONTH}`, owner.accessToken);
  assert(
    forbiddenReverse.status === 403 && reversed.status === 201 && reverseReplay.data.id === reversed.data.id &&
      reverseConflict.status === 409 && closeEnough(reversedSummary.data.expense, 0) &&
      closeEnough(reversedSummary.data.totalBalance, 2500),
    '只有管理员可通过幂等反向流水撤销，原流水保留且统计恢复',
  );

  // 权限口径（architecture §8.6 第 3 条）：成员能看、能记；账户、分类、预算、冲销只有管理员
  const memberReads = await Promise.all([
    request(`/finance/summary?month=${MONTH}`, member.accessToken),
    request('/finance/accounts', member.accessToken),
    request('/finance/categories', member.accessToken),
    request(`/finance/transactions?month=${MONTH}`, member.accessToken),
  ]);
  const memberWrites = await Promise.all([
    request(`/finance/accounts/${cash.data.id}`, member.accessToken, 'PATCH', { name: '成员不应改名', expectedVersion: cash.data.version }),
    request('/finance/categories', member.accessToken, 'POST', { name: '成员不应建分类', kind: 'expense' }),
    request(`/finance/categories/${food.id}`, member.accessToken, 'PATCH', { name: '成员不应改分类', expectedVersion: food.version }),
    request(`/finance/budgets/${budget.data.id}?expectedVersion=${budget.data.version}`, member.accessToken, 'DELETE'),
  ]);
  assert(
    memberReads.every((one) => one.status === 200) && memberWrites.every((one) => one.status === 403),
    '普通成员可读摘要、账户、分类、流水；改账户、建改分类、删预算一律 403',
  );

  let transactionUpdateBlocked = false;
  let postingDeleteBlocked = false;
  // K5 起名称、分类、备注、日期、商户可以原地改（见 finance-edit.mjs）；金额等动钱的列仍然不许改
  try {
    await db.query('UPDATE finance_transactions SET amount = $1 WHERE id = $2', [1, income.data.id]);
  } catch (error) {
    transactionUpdateBlocked = error?.code === '55000';
  }
  try {
    await db.query('DELETE FROM finance_postings WHERE "transactionId" = $1', [income.data.id]);
  } catch (error) {
    postingDeleteBlocked = error?.code === '55000';
  }
  assert(transactionUpdateBlocked && postingDeleteBlocked, '数据库拒绝改交易金额或删除过账明细');

  console.log('4. Hermes 财务查询和确认式记账提案');
  await request('/agent/settings', owner.accessToken);
  await request('/agent/profile', member.accessToken);
  const conversation = await request('/agent/conversations', member.accessToken, 'POST', {
    title: '家庭财务提案回归',
  });
  const profile = await db.query(
    `SELECT id FROM agent_member_profiles WHERE "householdId" = $1 AND "memberId" = $2`,
    [member.member.householdId, member.member.id],
  );
  const runId = randomUUID();
  await db.query(
    `INSERT INTO agent_runs (
       id, "householdId", "conversationId", "requestedByMemberId", "agentProfileId",
       "clientRequestId", "runtimeKind", "runtimeVersion", "modelAlias", status,
       "allowedTools", "authorizationExpiresAt", "startedAt"
     ) VALUES ($1, $2, $3, $4, $5, $6, 'fake', 'finance-contract', 'hermes-agent',
       'running', $7, now() + interval '10 minutes', now())`,
    [
      runId,
      member.member.householdId,
      conversation.data.id,
      member.member.id,
      profile.rows[0].id,
      `finance-agent:${runId}`,
      JSON.stringify(['get_finance_summary', 'propose_finance_transaction']),
    ],
  );
  const toolSummary = toolResult(await mcp(toolCall(1, 'get_finance_summary', runId, { month: MONTH })));
  assert(
    toolSummary.accounts.some((entry) => entry.id === cash.data.id) &&
      toolSummary.categories.some((entry) => entry.id === food.id),
    'Hermes 只读工具返回真实账户、分类和月度财务数据',
  );

  const agentTitle = `Hermes记账-${randomUUID().slice(0, 6)}`;
  const proposal = toolResult(await mcp(toolCall(2, 'propose_finance_transaction', runId, {
    type: 'expense',
    amount: 12.34,
    accountId: cash.data.id,
    categoryId: food.id,
    title: agentTitle,
    note: '必须确认后才落库',
    occurredOn: DATE,
  })));
  const beforeConfirm = await db.query(
    `SELECT id FROM finance_transactions WHERE "householdId" = $1 AND title = $2`,
    [member.member.householdId, agentTitle],
  );
  const confirmed = await request(
    `/agent/proposals/${proposal.id}/confirm`,
    member.accessToken,
    'POST',
    { expectedVersion: proposal.version, clientRequestId: randomUUID() },
  );
  const afterConfirm = await db.query(
    `SELECT id, "sourceType", "sourceId" FROM finance_transactions
     WHERE "householdId" = $1 AND title = $2`,
    [member.member.householdId, agentTitle],
  );
  assert(
    proposal.actionType === 'finance' && proposal.status === 'pending' && beforeConfirm.rowCount === 0 &&
      confirmed.status === 201 && confirmed.data.status === 'executed' &&
      afterConfirm.rowCount === 1 && afterConfirm.rows[0].sourceType === 'agent' &&
      afterConfirm.rows[0].sourceId === proposal.id,
    'Hermes 只能生成财务提案，成员明确确认后才通过 FinanceService 写入一笔流水',
  );

  const activities = await request('/activities?scope=all&limit=100', owner.accessToken);
  assert(activities.data.some((entry) => entry.module === 'finance'), '账户和记账操作进入家庭活动审计');

  console.log('5. 默认分类补齐（K0）：新家庭 27 个；老家庭缺的补上，改过名的不动');
  const K0_KEYS = [
    'expense_clothing', 'expense_education', 'expense_childcare', 'expense_pet', 'expense_telecom', 'expense_utilities',
    'expense_housing', 'expense_insurance', 'expense_repair', 'expense_travel', 'expense_digital', 'expense_snacks',
    'income_investment', 'income_refund', 'income_red_packet',
  ];
  const systemRows = async () =>
    (await db.query(
      `SELECT "systemKey", name, kind FROM finance_categories WHERE "householdId" = $1 AND "systemKey" IS NOT NULL ORDER BY "systemKey"`,
      [owner.member.householdId],
    )).rows;
  const seeded = await systemRows();
  assert(
    seeded.length === 27 && K0_KEYS.every((key) => seeded.some((row) => row.systemKey === key)) &&
      seeded.filter((row) => row.kind === 'expense').length === 20 && seeded.filter((row) => row.kind === 'income').length === 7,
    '默认分类 27 个（支出 20、收入 7），K0 新加的 15 个都在',
  );
  // 模拟升级前的老家庭：去掉 K0 新加的 15 个（都还没被流水引用），再把一个老的内置分类改名
  await db.query(
    `DELETE FROM finance_categories WHERE "householdId" = $1 AND "systemKey" = ANY($2::text[])`,
    [owner.member.householdId, K0_KEYS],
  );
  const foodBefore = (await request('/finance/categories?includeInactive=true', owner.accessToken)).data;
  const foodRow = (await db.query(
    `SELECT id, version FROM finance_categories WHERE "householdId" = $1 AND "systemKey" = 'expense_food'`,
    [owner.member.householdId],
  )).rows[0];
  const renamedName = `吃饭-${randomUUID().slice(0, 6)}`;
  // 上一步的读取已经把缺的补上了，这里再删一次，确保改名之后的那次读取才是「升级后第一次」
  await db.query(
    `DELETE FROM finance_categories WHERE "householdId" = $1 AND "systemKey" = ANY($2::text[])`,
    [owner.member.householdId, K0_KEYS],
  );
  const renamed = await request(`/finance/categories/${foodRow.id}`, owner.accessToken, 'PATCH', {
    name: renamedName,
    expectedVersion: foodRow.version,
  });
  const afterUpgrade = await request('/finance/categories?includeInactive=true', member.accessToken);
  const upgradedRows = await systemRows();
  assert(
    foodBefore.length >= 27 && renamed.status === 200 && afterUpgrade.status === 200 && upgradedRows.length === 27 &&
      K0_KEYS.every((key) => upgradedRows.some((row) => row.systemKey === key)) &&
      upgradedRows.find((row) => row.systemKey === 'expense_food')?.name === renamedName &&
      !afterUpgrade.data.some((entry) => entry.name === '餐饮' && entry.kind === 'expense'),
    '老家庭第一次读分类时补上缺的 15 个；改过名的「餐饮」保持新名字，也不会再冒出一个「餐饮」',
  );
  const restoredFood = await request(`/finance/categories/${foodRow.id}`, owner.accessToken, 'PATCH', {
    name: '餐饮',
    expectedVersion: renamed.data.version,
  });
  assert(restoredFood.status === 200, '把「餐饮」改回原名，不影响后续脚本');

  console.log('6. 余额核对平账、沿用历史预算与 Beancount 账本导出');
  const beforeReconcile = await request(`/finance/summary?month=${MONTH}`, owner.accessToken);
  const cashBefore = beforeReconcile.data.accounts.find((one) => one.id === cash.data.id).balance;
  const memberReconcile = await request(`/finance/accounts/${cash.data.id}/reconcile`, member.accessToken, 'POST', {
    actualBalance: cashBefore + 50,
    idempotencyKey: randomUUID(),
  });
  const crossReconcile = await request(`/finance/accounts/${other.accountId}/reconcile`, owner.accessToken, 'POST', {
    actualBalance: 100,
    idempotencyKey: randomUUID(),
  });
  const noOpReconcile = await request(`/finance/accounts/${cash.data.id}/reconcile`, owner.accessToken, 'POST', {
    actualBalance: cashBefore,
    idempotencyKey: randomUUID(),
  });
  const reconcileKey = randomUUID();
  const reconciled = await request(`/finance/accounts/${cash.data.id}/reconcile`, owner.accessToken, 'POST', {
    actualBalance: cashBefore + 66.5,
    note: '核对抽屉现金',
    occurredOn: DATE,
    idempotencyKey: reconcileKey,
  });
  const reconcileReplay = await request(`/finance/accounts/${cash.data.id}/reconcile`, owner.accessToken, 'POST', {
    actualBalance: cashBefore + 66.5,
    note: '核对抽屉现金',
    occurredOn: DATE,
    idempotencyKey: reconcileKey,
  });
  const reconcileConflict = await request(`/finance/accounts/${cash.data.id}/reconcile`, owner.accessToken, 'POST', {
    actualBalance: cashBefore + 80,
    note: '核对抽屉现金',
    occurredOn: DATE,
    idempotencyKey: reconcileKey,
  });
  const afterReconcile = await request(`/finance/summary?month=${MONTH}`, owner.accessToken);
  const adjustmentRows = await request(`/finance/transactions?month=${MONTH}&type=adjustment`, owner.accessToken);
  assert(
    memberReconcile.status === 403 && crossReconcile.status === 404 && noOpReconcile.status === 400 &&
      reconciled.status === 201 && reconciled.data.transaction.type === 'adjustment' &&
      closeEnough(reconciled.data.account.balance, cashBefore + 66.5) &&
      reconcileReplay.status === 201 && reconcileReplay.data.transaction.id === reconciled.data.transaction.id &&
      reconcileConflict.status === 409 &&
      closeEnough(afterReconcile.data.income, beforeReconcile.data.income) &&
      closeEnough(afterReconcile.data.expense, beforeReconcile.data.expense) &&
      closeEnough(afterReconcile.data.net, beforeReconcile.data.net) &&
      closeEnough(afterReconcile.data.totalBalance, beforeReconcile.data.totalBalance + 66.5) &&
      adjustmentRows.status === 200 && adjustmentRows.data.some((row) => row.id === reconciled.data.transaction.id),
    '管理员核对余额落 adjustment 流水：幂等重放与冲突正常，账户与总余额更新，但不计入当月日常收支与预算',
  );
  const memberDeleteAdj = await request(`/finance/transactions/${reconciled.data.transaction.id}`, member.accessToken, 'DELETE');
  const ownerDeleteAdj = await request(`/finance/transactions/${reconciled.data.transaction.id}`, owner.accessToken, 'DELETE');
  const afterDeleteAdj = await request(`/finance/summary?month=${MONTH}`, owner.accessToken);
  assert(
    memberDeleteAdj.status === 403 && ownerDeleteAdj.status === 200 &&
      closeEnough(afterDeleteAdj.data.totalBalance, beforeReconcile.data.totalBalance),
    '平账流水仅管理员可删，删除后余额恢复原值',
  );

  // 2199-11 已有一条 food 预算（300 元），切到 2199-12 应提示可沿用
  const NEXT_MONTH = '2199-12';
  const nextSummaryBefore = await request(`/finance/summary?month=${NEXT_MONTH}`, owner.accessToken);
  const memberCopyBudgets = await request('/finance/budgets/copy-previous', member.accessToken, 'POST', { month: NEXT_MONTH });
  const copiedBudgets = await request('/finance/budgets/copy-previous', owner.accessToken, 'POST', { month: NEXT_MONTH });
  const nextSummaryAfter = await request(`/finance/summary?month=${NEXT_MONTH}`, owner.accessToken);
  assert(
    nextSummaryBefore.data.copyableBudgets?.sourceMonth === MONTH &&
      nextSummaryBefore.data.copyableBudgets?.count >= 1 &&
      memberCopyBudgets.status === 403 &&
      copiedBudgets.status === 201 && copiedBudgets.data.sourceMonth === MONTH && copiedBudgets.data.copied >= 1 &&
      copiedBudgets.data.budgets.some((one) => one.categoryId === food.id && closeEnough(one.amount, 300)) &&
      nextSummaryAfter.data.copyableBudgets === null,
    '新月份可一键沿用最近历史月份的预算（成员 403），沿用后 copyableBudgets 归空',
  );
  for (const item of copiedBudgets.data.budgets) {
    await request(`/finance/budgets/${item.id}?expectedVersion=${item.version}`, owner.accessToken, 'DELETE');
  }

  // Beancount 账本导出（全量与按月）
  const anonExport = await fetch(`${BASE}/finance/export/beancount`);
  const fullExport = await fetch(`${BASE}/finance/export/beancount`, {
    headers: { Authorization: `Bearer ${owner.accessToken}` },
  });
  const fullText = await fullExport.text();
  const monthExport = await fetch(`${BASE}/finance/export/beancount?month=${MONTH}`, {
    headers: { Authorization: `Bearer ${member.accessToken}` },
  });
  const monthText = await monthExport.text();
  assert(
    anonExport.status === 401 &&
      fullExport.status === 200 && fullExport.headers.get('content-type')?.includes('text/plain') &&
      fullText.includes('option "operating_currency" "CNY"') &&
      fullText.includes('open Equity:Opening-Balances CNY') &&
      fullText.includes('balance ') &&
      !fullText.includes('其他家庭账户') &&
      monthExport.status === 200 && monthText.includes(`${MONTH} 月初结转`),
    'Beancount 导出：未登录 401，本家庭全量与按月账本格式完整且严格隔离跨家庭账户',
  );

  console.log('\n家庭财务与 Hermes 记账回归测试全部通过');
} finally {
  await db.query('DELETE FROM finance_categories WHERE id = $1', [other.categoryId]);
  await db.query('DELETE FROM finance_accounts WHERE id = $1', [other.accountId]);
  await db.query('DELETE FROM members WHERE id = $1', [other.memberId]);
  await db.query('DELETE FROM households WHERE id = $1', [other.householdId]);
  await db.end();
}
