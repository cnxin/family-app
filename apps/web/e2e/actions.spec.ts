import { expect, test, type Page } from '@playwright/test';
import { mkdirSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { emptyModuleHousehold } from './modules-fixture';
import { apiClient, authFiles, stamp } from './helpers';

test.skip(process.env.E2E_ISOLATED !== '1', '动作搜索只在隔离库验收');

async function openSearch(page: Page, isMobile: boolean) {
  if (isMobile) await page.getByRole('button', { name: '快速跳转', exact: true }).click();
  else await page.keyboard.press(process.platform === 'darwin' ? 'Meta+k' : 'Control+k');
  const input = page.getByRole('dialog', { name: '快速跳转' }).getByRole('textbox');
  await expect(input).toBeVisible();
  return input;
}

test('⌘K 输记一，回车打开记账且地址上没有参数', async ({ page, isMobile }) => {
  await page.goto('/');
  const input = await openSearch(page, isMobile);
  const palette = page.getByRole('dialog', { name: '快速跳转' });
  if (isMobile) {
    const box = await palette.boundingBox();
    const viewport = page.viewportSize();
    expect(box && viewport && viewport.height - (box.y + box.height)).toBeLessThanOrEqual(8);
  }
  await input.fill('记一');
  await expect(palette.getByRole('button').first()).toContainText('记一笔支出');
  await expect(palette.getByRole('button', { name: /交给小管家/ })).toBeVisible();
  await input.press('Enter');
  await expect(page).toHaveURL(/\/house\/finance$/);
  const form = page.getByRole('dialog', { name: '记一笔' });
  await expect(form).toBeVisible();
  await expect(form.getByRole('tab', { name: '支出' })).toHaveAttribute('aria-selected', 'true');
});

test('空库搜索回忆并记下一条后，家里页出现回忆', async ({ page, request }) => {
  await emptyModuleHousehold(page, request);
  await page.goto('/home');
  await expect(page.locator('[data-home-tile="memories"]')).toHaveCount(0);
  await page.getByRole('button', { name: '搜索功能', exact: true }).click();
  const input = page.getByRole('dialog', { name: '快速跳转' }).getByRole('textbox');
  await input.fill('回忆');
  await expect(page.getByRole('button', { name: /记一条回忆/ })).toBeVisible();
  await input.press('Enter');
  await expect(page).toHaveURL(/\/life\/memories$/);
  const form = page.getByRole('dialog', { name: '记一条回忆' });
  await expect(form).toBeVisible();
  const title = stamp('回忆');
  await form.getByLabel('标题').fill(title);
  const saved = page.waitForResponse(
    (response) => response.request().method() === 'POST' && new URL(response.url()).pathname.endsWith('/memories'),
  );
  await form.getByRole('button', { name: '保存回忆' }).click();
  expect((await saved).ok()).toBeTruthy();
  await page.goto('/home');
  await expect(page.locator('[data-home-tile="memories"]')).toBeVisible();
  await expect(page.locator('[data-home-available="memories"]')).toHaveCount(0);
});

// 财务权限口径（architecture §8.6 第 3 条）：成员能记账，⌘K 的记账动作和财务页对成员可用
test('普通成员能搜到记账动作，搜不到管理员入口', async ({ page, isMobile }) => {
  test.setTimeout(120_000);
  const session = JSON.parse(readFileSync(authFiles.sessions, 'utf8'))['妈妈'];
  await page.addInitScript((value) => localStorage.setItem('family-app.session', JSON.stringify(value)), session);
  await page.goto('/');
  const input = await openSearch(page, isMobile);
  const palette = page.getByRole('dialog', { name: '快速跳转' });
  await input.fill('记一笔支出');
  await expect(palette.getByRole('button', { name: /记一笔支出/ })).toBeVisible();
  await input.fill('财务');
  await expect(palette.getByRole('button', { name: /财务/ }).first()).toBeVisible();
  await input.fill('备份');
  await expect(palette.getByRole('button', { name: /备份/ })).toHaveCount(0);
});

test('⌘K 新增的点菜与积分动作：跳到点菜页或积分任务分段并抹掉参数', async ({ page, isMobile }) => {
  await page.goto('/');
  const input = await openSearch(page, isMobile);
  const palette = page.getByRole('dialog', { name: '快速跳转' });
  await input.fill('积分任务打卡');
  await expect(palette.getByRole('button', { name: /积分任务打卡/ })).toBeVisible();
  await input.press('Enter');
  await expect(page).toHaveURL(/\/house\/points$/);
  await expect(page.getByRole('tab', { name: /积分任务/ })).toHaveAttribute('aria-selected', 'true');

  const secondInput = await openSearch(page, isMobile);
  const secondPalette = page.getByRole('dialog', { name: '快速跳转' });
  await secondInput.fill('安排一餐点菜');
  await expect(secondPalette.getByRole('button', { name: /安排一餐点菜/ })).toBeVisible();
  await secondInput.press('Enter');
  await expect(page).toHaveURL(/\/eat\/order$/);
});

test('⌘K 第 0 档自然语言直达：记账、购物、日程与找东西直接预填并抹掉参数，原话带 tier=0', async ({ page, request, isMobile }) => {
  test.setTimeout(120_000);
  const admin = apiClient(request);
  const room = await admin.post<{ id: string }>('/locations', { name: stamp('浴室') });
  const itemName = stamp('牙线棒');
  const item = await admin.post<{ id: string }>('/inventory-items', {
    name: itemName,
    category: '日用品',
    quantity: 2,
    unit: '盒',
    lowStockThreshold: 0,
    restockQuantity: 1,
    defaultLocationId: room.id,
  });
  try {
    await page.goto('/');
    const statusReady = page.waitForResponse((res) => res.url().endsWith('/agent/status') && res.ok());
    const firstInput = await openSearch(page, isMobile);
    await statusReady;
    const palette = page.getByRole('dialog', { name: '快速跳转' });

    // 1. 自然语言记账 → 直达财务页并预填金额与账目名称，原话记录 tier=0
    await firstInput.fill('记一笔 38.5 买水果');
    await expect(palette.getByRole('button').first()).toContainText('记一笔支出：买水果 ¥38.5');
    await expect(palette.getByRole('button').first()).toContainText('本机直达');
    const recorded = page.waitForResponse(
      (res) => res.request().method() === 'POST' && new URL(res.url()).pathname.endsWith('/assistant/utterances'),
    );
    await firstInput.press('Enter');
    const utterance = (await (await recorded).json()) as {
      data: { tier: number; intentId: string; outcome: string; chosenId: string };
    };
    expect(utterance.data).toMatchObject({
      tier: 0,
      intentId: 'finance.record-expense',
      outcome: 'navigated',
      chosenId: 'finance.record-expense',
    });
    await expect(page).toHaveURL(/\/house\/finance$/);
    const financeDialog = page.getByRole('dialog', { name: '记一笔' });
    await expect(financeDialog.getByLabel('金额')).toHaveValue('38.5');
    await expect(financeDialog.getByLabel('账目名称')).toHaveValue('买水果');
    await financeDialog.getByRole('button', { name: '关闭' }).click();
    await expect(financeDialog).toHaveCount(0);

    // 2. 自然语言加购物清单 → 预填物品、数量与单位
    const secondInput = await openSearch(page, isMobile);
    await secondInput.fill('买 2 盒牛奶');
    await expect(page.getByRole('dialog', { name: '快速跳转' }).getByRole('button').first()).toContainText(
      '加进购物清单：牛奶（2 盒）',
    );
    await secondInput.press('Enter');
    await expect(page).toHaveURL(/\/house\/shopping$/);
    await expect(page.getByLabel('物品名称', { exact: true })).toHaveValue('牛奶');
    await expect(page.getByLabel('数量', { exact: true })).toHaveValue('2');
    await expect(page.getByLabel('单位', { exact: true })).toHaveValue('盒');

    // 3. 自然语言加带时刻日程 → 只开事件弹窗（不叠开某天弹层），自动勾上指定时间并填好 15:00
    const thirdInput = await openSearch(page, isMobile);
    await thirdInput.fill('明天下午三点家长会');
    await expect(page.getByRole('dialog', { name: '快速跳转' }).getByRole('button').first()).toContainText(
      '加到日历：家长会',
    );
    await thirdInput.press('Enter');
    await expect(page).toHaveURL(/\/schedule\/calendar$/);
    await expect(page.getByRole('dialog')).toHaveCount(1);
    const eventDialog = page.getByRole('dialog', { name: '添加家庭事件' });
    await expect(eventDialog.getByLabel('名称', { exact: true })).toHaveValue('家长会');
    await expect(eventDialog.getByRole('checkbox', { name: /指定时间/ })).toHaveAttribute('aria-checked', 'true');
    await expect(eventDialog.getByLabel('开始', { exact: true })).toHaveValue('15:00');
    await eventDialog.getByRole('button', { name: '关闭', exact: true }).click();
    await expect(eventDialog).toHaveCount(0);

    // 4. 自然语言找东西（「xx放哪了」）→ 剥掉问句尾巴查出上次放的位置
    const fourthInput = await openSearch(page, isMobile);
    await fourthInput.fill(`${itemName}放哪了`);
    await expect(
      page.getByRole('dialog', { name: '快速跳转' }).getByRole('button', { name: new RegExp(itemName) }),
    ).toContainText('上次放在');
    await page.keyboard.press('Escape');
  } finally {
    await admin.patch(`/inventory-items/${item.id}`, { defaultLocationId: null }).catch(() => undefined);
    await admin.delete(`/inventory-items/${item.id}`).catch(() => undefined);
    await admin.post(`/locations/${room.id}/archive`, {}).catch(() => undefined);
  }
});

test('第 0 档开关关闭时，⌘K 不再做本机自然语言直达', async ({ page, isMobile }) => {
  await page.route('**/api/agent/status', (route) =>
    route.fulfill({
      json: {
        data: {
          enabled: false,
          tier0Enabled: false,
          tier1Available: false,
          captureUtterances: false,
        },
      },
    }),
  );
  await page.goto('/');
  const input = await openSearch(page, isMobile);
  await input.fill('记一笔 38 买菜');
  await expect(page.getByRole('dialog', { name: '快速跳转' })).toContainText('没找到「记一笔 38 买菜」');
});

test('⌘K 第 1 档本地模型兜底：第 0 档未命中时走本地模型提取意图与槽位，原话记 tier=1', async ({ page, isMobile }) => {
  await page.route('**/api/agent/status', (route) =>
    route.fulfill({
      json: {
        data: {
          enabled: false,
          tier0Enabled: true,
          tier1Available: true,
          captureUtterances: true,
        },
      },
    }),
  );
  await page.route('**/api/assistant/tier1/intent', (route) =>
    route.fulfill({
      json: {
        data: {
          matched: true,
          match: {
            intentId: 'finance.record-expense',
            confidence: 0.91,
            kind: 'action',
            label: '记一笔支出：加油 ¥320',
            hint: '本地模型',
            to: '/house/finance?create=1&kind=expense&amount=320&title=%E5%8A%A0%E6%B2%B9',
          },
        },
      },
    }),
  );
  await page.goto('/');
  const input = await openSearch(page, isMobile);
  const palette = page.getByRole('dialog', { name: '快速跳转' });
  await input.fill('刚才给车加油掏了三百二');
  await expect(palette.getByRole('button').first()).toContainText('记一笔支出：加油 ¥320');
  await expect(palette.getByRole('button').first()).toContainText('本地模型');
  const recorded = page.waitForResponse(
    (res) => res.request().method() === 'POST' && new URL(res.url()).pathname.endsWith('/assistant/utterances'),
  );
  await input.press('Enter');
  const utterance = (await (await recorded).json()) as {
    data: { tier: number; intentId: string; outcome: string; chosenId: string };
  };
  expect(utterance.data).toMatchObject({
    tier: 1,
    intentId: 'finance.record-expense',
    outcome: 'navigated',
    chosenId: 'finance.record-expense',
  });
  await expect(page).toHaveURL(/\/house\/finance$/);
  const financeDialog = page.getByRole('dialog', { name: '记一笔' });
  await expect(financeDialog.getByLabel('金额', { exact: true })).toHaveValue('320');
  await expect(financeDialog.getByLabel('账目名称', { exact: true })).toHaveValue('加油');
});

test('今天页快捷搜索条：点开后自然语言直达并把原话来源记为 today_search，设置页显示「今天页搜索」', async ({ page }) => {
  await page.goto('/');
  const searchBar = page.locator('[data-today-search]');
  await expect(searchBar).toBeVisible();
  const status = page.waitForResponse((res) => res.url().endsWith('/agent/status') && res.ok());
  await searchBar.click();
  expect((await status).ok()).toBeTruthy();
  const palette = page.getByRole('dialog', { name: '快速跳转' });
  const input = palette.getByRole('textbox');
  await input.fill('买两提卷纸');
  await expect(palette.getByRole('button').first()).toContainText('加进购物清单：卷纸（2 提）');
  const recorded = page.waitForResponse(
    (res) => res.request().method() === 'POST' && new URL(res.url()).pathname.endsWith('/assistant/utterances'),
  );
  await input.press('Enter');
  const utterance = (await (await recorded).json()) as {
    data: { source: string; tier: number; intentId: string; outcome: string };
  };
  expect(utterance.data).toMatchObject({
    source: 'today_search',
    tier: 0,
    intentId: 'shopping.add',
    outcome: 'navigated',
  });
  await expect(page).toHaveURL(/\/house\/shopping$/);
  await expect(page.getByLabel('物品名称', { exact: true })).toHaveValue('卷纸');
  await expect(page.getByLabel('数量', { exact: true })).toHaveValue('2');
  await expect(page.getByLabel('单位', { exact: true })).toHaveValue('提');

  await page.goto('/me/assistant?settings=1');
  const dialog = page.getByRole('dialog', { name: '小管家设置' });
  const log = dialog.getByRole('list', { name: '原话记录' });
  const row = log.getByRole('listitem').filter({ hasText: '买两提卷纸' }).first();
  await expect(row).toContainText('今天页搜索');
  await expect(row).toContainText('第 0 档');
});

test('小管家未启用时无交给小管家', async ({ page, isMobile }) => {
  test.setTimeout(120_000);
  let reads = 0;
  await page.route('**/api/agent/status', (route) => {
    reads += 1;
    return route.fulfill({ json: { data: { enabled: false } } });
  });
  await page.goto('/');
  expect(reads).toBe(0);
  const input = await openSearch(page, isMobile);
  await expect.poll(() => reads).toBeGreaterThan(0);
  await input.fill('问小管家');
  await expect(page.getByRole('dialog', { name: '快速跳转' }).getByRole('button', { name: /交给小管家/ })).toHaveCount(0);
});

test('手机 ⌘K sheet 亮暗截图', async ({ page, isMobile }) => {
  test.skip(!isMobile, '只检查手机 sheet');
  test.setTimeout(90_000);
  const dir = resolve(process.cwd(), '../../.tmp-shots');
  mkdirSync(dir, { recursive: true });
  for (const theme of ['light', 'dark']) {
    await page.addInitScript((mode) => localStorage.setItem('family-app.theme', mode), theme);
    await page.goto('/');
    const input = await openSearch(page, true);
    await input.fill('记一');
    await expect(page.getByRole('dialog', { name: '快速跳转' })).toBeVisible();
    await page.screenshot({ path: resolve(dir, `f6-sheet-390x844-${theme}.png`), animations: 'disabled' });
  }
});
