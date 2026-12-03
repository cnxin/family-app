import { expect, test, type Page } from '@playwright/test';
import { deflateRawSync } from 'node:zlib';
import { apiClient, expectNoHorizontalOverflow, stamp, watchPageErrors } from './helpers';

/**
 * 财务增强（Phase L）：
 * 1. 概览页「本月花销构成」比例条与点击分类跳对应支出流水；
 * 2. 账户「核对余额」一键平账（不污染本月收支，流水「平账」分段可见）；
 * 3. 微信 .xlsx 账单直接上传预览与入库；
 * 4. 月度预算「沿用历史月份」；
 * 5. 概览页一键导出 .beancount 账本文件。
 */

function waitFor(page: Page, method: string, pathPattern: RegExp) {
  return page.waitForResponse(
    (response) => response.request().method() === method && pathPattern.test(new URL(response.url()).pathname),
  );
}

function buildWechatXlsx(rows: string[][]): Buffer {
  const sheetXml =
    '<worksheet><sheetData>' +
    rows
      .map(
        (row, rIdx) =>
          `<row r="${rIdx + 1}">` +
          row
            .map(
              (cell, cIdx) =>
                `<c r="${String.fromCharCode(65 + cIdx)}${rIdx + 1}" t="inlineStr"><is><t>${cell}</t></is></c>`,
            )
            .join('') +
          '</row>',
      )
      .join('') +
    '</sheetData></worksheet>';
  const nameBuf = Buffer.from('xl/worksheets/sheet1.xml', 'utf8');
  const raw = Buffer.from(sheetXml, 'utf8');
  const comp = deflateRawSync(raw);
  const local = Buffer.alloc(30 + nameBuf.length + comp.length);
  local.writeUInt32LE(0x04034b50, 0);
  local.writeUInt16LE(20, 4);
  local.writeUInt16LE(8, 8);
  local.writeUInt32LE(comp.length, 18);
  local.writeUInt32LE(raw.length, 22);
  local.writeUInt16LE(nameBuf.length, 26);
  nameBuf.copy(local, 30);
  comp.copy(local, 30 + nameBuf.length);

  const central = Buffer.alloc(46 + nameBuf.length);
  central.writeUInt32LE(0x02014b50, 0);
  central.writeUInt16LE(20, 4);
  central.writeUInt16LE(20, 6);
  central.writeUInt16LE(8, 10);
  central.writeUInt32LE(comp.length, 20);
  central.writeUInt32LE(raw.length, 24);
  central.writeUInt16LE(nameBuf.length, 28);
  central.writeUInt32LE(0, 42);
  nameBuf.copy(central, 46);

  const eocd = Buffer.alloc(22);
  eocd.writeUInt32LE(0x06054b50, 0);
  eocd.writeUInt16LE(1, 8);
  eocd.writeUInt16LE(1, 10);
  eocd.writeUInt32LE(central.length, 12);
  eocd.writeUInt32LE(local.length, 16);
  return Buffer.concat([local, central, eocd]);
}

test('财务增强：花销构成跳流水、核对余额平账、微信 xlsx 导入、沿用上月预算与导出 Beancount', async ({
  page,
  request,
}, testInfo) => {
  const errors = watchPageErrors(page);
  const admin = apiClient(request);
  const mobile = testInfo.project.name.startsWith('mobile');
  const run = Date.now().toString(36);
  const accountName = stamp('日常零钱');
  const categoryName = stamp('生鲜');
  const txTitle = stamp('买排骨');

  const today = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Shanghai' }).format(new Date());
  const currentMonth = today.slice(0, 7);
  const [yr, mo] = currentMonth.split('-').map(Number);
  const prevDate = new Date(Date.UTC(yr, mo - 2, 1));
  const prevMonth = `${prevDate.getUTCFullYear()}-${String(prevDate.getUTCMonth() + 1).padStart(2, '0')}`;

  const account = await admin.post<{ id: string; version: number }>('/finance/accounts', {
    name: accountName,
    type: 'wechat',
    openingBalance: 500,
  });
  const category = await admin.post<{ id: string; version: number }>('/finance/categories', {
    name: categoryName,
    kind: 'expense',
    color: '#26734D',
  });
  await admin.post('/finance/transactions', {
    type: 'expense',
    amount: 80,
    accountId: account.id,
    categoryId: category.id,
    title: txTitle,
    occurredOn: today,
    idempotencyKey: `e2e-spend-${run}`,
  });
  // 在上个月给新建分类设一笔预算，测试本月一键沿用
  const prevBudget = await admin.put<{ id: string; version: number }>('/finance/budgets', {
    categoryId: category.id,
    month: prevMonth,
    amount: 600,
  });

  try {
    await page.goto('/house/finance');
    await expect(page.getByText(/本月花销构成/)).toBeVisible();
    if (mobile) await expectNoHorizontalOverflow(page);

    // 1. 点击花销构成里的分类行 → 切到「流水」并自动带上该分类筛选
    await page.getByRole('button', { name: `查看${categoryName}流水` }).click();
    await expect(page.getByRole('button', { name: `去掉筛选 分类：${categoryName}` })).toBeVisible();
    await expect(page.getByRole('article', { name: txTitle, exact: true })).toBeVisible();

    // 2. 传一份真实的微信 .xlsx 账单直接预览并确认
    await page.getByRole('button', { name: '导入账单' }).click();
    const importDialog = page.getByRole('dialog', { name: '导入账单' });
    await importDialog.getByRole('button', { name: accountName }).click();
    const xlsxBuf = buildWechatXlsx([
      ['微信支付账单明细'],
      ['交易时间', '交易类型', '交易对方', '商品', '收/支', '金额(元)', '支付方式', '当前状态', '交易单号'],
      [`${today} 10:00:00`, '商户消费', `瑞幸${run}`, '拿铁', '支出', '¥15.00', '零钱', '支付成功', `XLSX_${run}_1`],
    ]);
    await importDialog.getByLabel('账单文件').setInputFiles({
      name: '微信支付账单.xlsx',
      mimeType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      buffer: xlsxBuf,
    });
    const uploaded = waitFor(page, 'POST', /\/finance\/imports$/);
    await importDialog.getByRole('button', { name: '上传并预览' }).click();
    expect((await uploaded).status()).toBe(201);
    const preview = page.getByRole('dialog', { name: '导入账单 · 预览' });
    await expect(preview).toContainText('共 1 行，建议导入 1');
    const committed = waitFor(page, 'POST', /\/finance\/imports\/[^/]+\/commit$/);
    await preview.getByRole('button', { name: '确认导入 1 笔' }).click();
    expect((await committed).status()).toBe(201);
    await expect(preview).toBeHidden();

    // 3. 切回概览核对账户余额：当前 500 - 80 - 15 = 405，核对成 450（+45 平账），验证平账流水可见
    await page.getByRole('tab', { name: '概览' }).click();
    await page.getByRole('button', { name: `核对${accountName}余额` }).click();
    const reconcileDialog = page.getByRole('dialog', { name: `核对「${accountName}」` });
    await reconcileDialog.getByLabel('实际余额').fill('450');
    await expect(reconcileDialog).toContainText('+¥45.00');
    const reconciled = waitFor(page, 'POST', /\/finance\/accounts\/[^/]+\/reconcile$/);
    await reconcileDialog.getByRole('button', { name: '确认核对并平账' }).click();
    expect((await reconciled).status()).toBe(201);
    await expect(reconcileDialog).toBeHidden();

    await page.getByRole('tab', { name: '流水' }).click();
    await page.getByRole('tab', { name: '平账' }).click();
    await expect(page.getByRole('article', { name: '余额平账' }).filter({ hasText: accountName })).toContainText(
      '+¥45.00',
    );

    // 4. 切到「预算」一键沿用上月预算
    await page.getByRole('tab', { name: '预算' }).click();
    const copyBtn = page.getByRole('button', { name: /^沿用 / });
    await expect(copyBtn).toBeVisible();
    const copied = waitFor(page, 'POST', /\/finance\/budgets\/copy-previous$/);
    await copyBtn.click();
    expect((await copied).status()).toBe(201);
    await expect(page.getByLabel(categoryName, { exact: true })).toContainText('¥600.00');

    // 5. 切回概览导出 Beancount 账本
    await page.getByRole('tab', { name: '概览' }).click();
    const downloadPromise = page.waitForEvent('download');
    await page.getByRole('button', { name: '导出账本' }).click();
    const download = await downloadPromise;
    expect(download.suggestedFilename()).toMatch(/\.beancount$/);
    await expect(page.getByText('已导出 Beancount 账本文件')).toBeVisible();

    expect(errors).toEqual([]);
  } finally {
    try {
      const budgets = await admin.get<{ id: string; categoryId: string; version: number }[]>(
        `/finance/budgets?month=${currentMonth}`,
      );
      for (const one of budgets.filter((b) => b.categoryId === category.id)) {
        await admin.delete(`/finance/budgets/${one.id}?expectedVersion=${one.version}`);
      }
      await admin.delete(`/finance/budgets/${prevBudget.id}?expectedVersion=${prevBudget.version}`);
      const latestAccounts = await admin.get<{ id: string; version: number; isActive: boolean }[]>(
        '/finance/accounts?includeInactive=true',
      );
      const mineAcc = latestAccounts.find((one) => one.id === account.id);
      if (mineAcc?.isActive) {
        await admin.patch(`/finance/accounts/${mineAcc.id}`, { isActive: false, expectedVersion: mineAcc.version });
      }
      const latestCats = await admin.get<{ id: string; version: number; isActive: boolean }[]>(
        '/finance/categories?includeInactive=true',
      );
      const mineCat = latestCats.find((one) => one.id === category.id);
      if (mineCat?.isActive) {
        await admin.patch(`/finance/categories/${mineCat.id}`, { isActive: false, expectedVersion: mineCat.version });
      }
    } catch {
      // 超时关闭浏览器后跳过清理异常，保留主断言栈
    }
  }
});
