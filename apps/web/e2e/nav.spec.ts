import { expect, test, type Page } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { authFiles, expectNoHorizontalOverflow } from './helpers';

const coreLabels = ['今天', '点菜', '厨房', '购物', '日历', '任务', '消息'];
const shelf = [
  ['菜谱', '/eat/recipes'], ['库存', '/house/inventory'], ['提醒', '/schedule/reminders'],
  ['投票', '/schedule/polls'], ['积分', '/house/points'], ['观影', '/life/media'],
  ['资产', '/house/assets'], ['财务', '/house/finance'], ['访客', '/house/guests'],
  ['出行', '/life/travel'], ['知识库', '/life/knowledge'], ['回忆', '/life/memories'],
  ['家庭动态', '/life/activity'], ['问问小管家', '/me/assistant'],
];

async function search(page: Page, isMobile: boolean) {
  if (isMobile) await page.getByRole('button', { name: '快速跳转', exact: true }).click();
  else await page.keyboard.press(process.platform === 'darwin' ? 'Meta+k' : 'Control+k');
  const input = page.getByRole('textbox', { name: '搜索页面或菜品' });
  await expect(input).toBeVisible();
  return input;
}

test('桌面侧栏：七项平铺，设置和头像在底部', async ({ page, isMobile }) => {
  test.skip(isMobile, '侧栏只在桌面出现');
  await page.goto('/');
  const sidebar = page.getByRole('navigation', { name: '功能导航' });
  await expect(sidebar.getByRole('link')).toHaveCount(coreLabels.length);
  for (const [index, label] of coreLabels.entries()) {
    const name = label === '消息' ? /^消息/ : label;
    await expect(sidebar.getByRole('link').nth(index)).toHaveAccessibleName(name);
  }
  await expect(sidebar.getByRole('button')).toHaveCount(0);
  await expect(sidebar.getByText('我钉住的')).toHaveCount(0);
  await sidebar.getByRole('link', { name: '任务', exact: true }).click();
  await expect(page).toHaveURL(/\/schedule\/tasks$/);
  await expect(sidebar.getByRole('link', { name: '任务', exact: true })).toHaveAttribute('aria-current', 'page');
  const footer = page.getByRole('navigation', { name: '家庭与设置' });
  await footer.getByRole('link', { name: '家里（全部功能）', exact: true }).click();
  await expect(page).toHaveURL(/\/home$/);
  await expect(page.locator('main h1')).toHaveText('家里');
  await footer.getByRole('link', { name: '家庭设置', exact: true }).click();
  await expect(page).toHaveURL(/\/settings$/);
  await expect(page.locator('main h1')).toHaveText('家庭设置');
  await page.locator('aside').getByRole('link', { name: '个人设置', exact: true }).click();
  await expect(page).toHaveURL(/\/me\/profile$/);
  await page.locator('aside').getByRole('button', { name: '问问小管家', exact: true }).click();
  await expect(page).toHaveURL(/\/me\/assistant$/);
  await page.goto('/');
  await page.keyboard.press(process.platform === 'darwin' ? 'Meta+j' : 'Control+j');
  await expect(page).toHaveURL(/\/me\/assistant$/);
});

test('手机五格悬浮底栏（中置小管家）；吃饭与日程只留 core，购物仍用原路径', async ({ page, isMobile }) => {
  test.skip(!isMobile, '底部 tab 只在手机出现');
  await page.goto('/');
  const nav = page.getByRole('navigation', { name: '主导航' });
  const tabs = nav.getByRole('button');
  await expect(tabs).toHaveCount(5);
  for (const [index, label] of ['今天', '吃饭', '小管家', '日程', '家里'].entries()) {
    await expect(tabs.nth(index)).toHaveAccessibleName(label);
  }
  const boxes = await tabs.evaluateAll((nodes) => nodes.map((node) => {
    const { width, height, top } = node.getBoundingClientRect();
    return { width, height, top, centerY: top + height / 2 };
  }));
  for (const box of boxes) {
    expect(box.width).toBeGreaterThanOrEqual(44);
    expect(box.height).toBeGreaterThanOrEqual(44);
    expect(box.centerY).toBeCloseTo(boxes[0].centerY, 1);
  }
  // 四个常规 tab 保持等宽，中间「小管家」为独立圆形 C 位按钮
  for (const idx of [1, 3, 4]) {
    expect(boxes[idx].width).toBeCloseTo(boxes[0].width, 1);
  }
  await nav.getByRole('button', { name: '小管家', exact: true }).dispatchEvent('pointerdown');
  await expect(page).toHaveURL(/\/me\/assistant$/);
  await expect(nav.getByRole('button', { name: '小管家', exact: true })).toHaveAttribute('aria-current', 'page');
  await nav.getByRole('button', { name: '今天', exact: true }).dispatchEvent('pointerdown');
  await expect(page).toHaveURL(/\/$/);
  await nav.getByRole('button', { name: '吃饭', exact: true }).dispatchEvent('pointerdown');
  const eat = page.getByRole('menu', { name: '吃饭的功能' });
  await expect(eat.getByRole('link')).toHaveText(['点菜', '厨房', '购物']);
  await eat.getByRole('link', { name: '购物', exact: true }).click();
  await expect(page).toHaveURL(/\/house\/shopping$/);
  await expect(eat).toBeHidden();
  await expect(nav.getByRole('button', { name: '吃饭', exact: true })).toHaveAttribute('aria-current', 'page');
  await nav.getByRole('button', { name: '日程', exact: true }).dispatchEvent('pointerdown');
  const schedule = page.getByRole('menu', { name: '日程的功能' });
  await expect(schedule.getByRole('link')).toHaveText(['日历', '任务', /^消息/]);
  await schedule.getByRole('link', { name: /^消息/ }).click();
  await expect(page).toHaveURL(/\/schedule\/notifications$/);
  await expect(schedule).toBeHidden();
  await expectNoHorizontalOverflow(page);
});

test('手机今天与家里按下直达，键盘也能导航；今天头像是个人入口', async ({ page, isMobile }) => {
  test.skip(!isMobile, '手机导航');
  await page.goto('/schedule/tasks');
  const nav = page.getByRole('navigation', { name: '主导航' });
  await expect(page.getByRole('link', { name: '个人设置', exact: true })).toBeHidden();
  await nav.getByRole('button', { name: '家里', exact: true }).dispatchEvent('pointerdown');
  await expect(page).toHaveURL(/\/home$/);
  await expect(page.getByRole('menu')).toHaveCount(0);
  await nav.getByRole('button', { name: '今天', exact: true }).dispatchEvent('pointerdown');
  await expect(page).toHaveURL(/\/$/);
  await page.locator('main').getByRole('link', { name: '个人设置', exact: true }).click();
  await expect(page).toHaveURL(/\/me\/profile$/);
  await expect(nav.locator('[aria-current="page"]')).toHaveCount(0);
  await nav.getByRole('button', { name: '家里', exact: true }).press('Enter');
  await expect(page).toHaveURL(/\/home$/);
  await nav.getByRole('button', { name: '吃饭', exact: true }).press('Space');
  await expect(page.getByRole('menu', { name: '吃饭的功能' })).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.getByRole('menu')).toBeHidden();
});

test('⌘K：所有 shelf 均可搜索到并打开，个人设置也保留', async ({ page, isMobile }) => {
  await page.goto('/');
  for (const [name, path] of [...shelf, ['个人设置', '/me/profile']]) {
    await page.keyboard.press('Escape');
    const input = await search(page, isMobile);
    await input.fill(name);
    const dialog = page.getByRole('dialog', { name: '快速跳转' });
    const pageHit = dialog.getByRole('button', { name: new RegExp(`^${name}\\s+(页面|设置)$`) });
    await expect(pageHit).toBeVisible();
    await pageHit.click();
    await expect(page).toHaveURL(new RegExp(`${path}$`));
    await expect(input).toBeHidden();
  }
});

test('旧场景根路径保留各自落点；叶子路径与旧深链保持兼容', async ({ page }) => {
  const roots = [
    ['/eat', '/eat/order'], ['/schedule', '/schedule/calendar'],
    ['/house', '/home'], ['/me', '/home'], ['/life', '/life/media'],
  ];
  for (const [from, to] of roots) {
    await page.goto(`${from}?from=legacy`);
    await expect.poll(() => new URL(page.url()).pathname + new URL(page.url()).search).toBe(`${to}?from=legacy`);
    await expect(page.locator('main h1')).toBeVisible();
  }
  const aliases = [
    ['/eat/shopping?date=2026-09-20', '/house/shopping?date=2026-09-20'],
    ['/eat/inventory', '/house/inventory'],
    ['/eat/media/watchlist?filter=all', '/life/media/watchlist?filter=all'],
    ['/me/activity', '/life/activity'],
  ];
  for (const [from, to] of aliases) {
    await page.goto(from);
    await expect.poll(() => new URL(page.url()).pathname + new URL(page.url()).search).toBe(to);
  }
});

test('普通成员：保留本人设置与小管家，导航/搜索不暴露管理员入口', async ({ page, isMobile }) => {
  const session = JSON.parse(readFileSync(authFiles.sessions, 'utf8'))['妈妈'];
  await page.addInitScript((value) => {
    localStorage.setItem('family-app.session', JSON.stringify(value));
  }, session);
  await page.goto('/');
  await expect(page.locator('main h1')).toContainText('妈妈');
  await expect(page.getByRole('navigation', { name: '家庭与设置' }).getByRole('link', { name: '家庭设置', exact: true })).toHaveCount(0);
  const input = await search(page, isMobile);
  for (const name of ['成员', '备份']) {
    await input.fill(name);
    await expect(page.getByRole('dialog', { name: '快速跳转' }).getByRole('button', { name: new RegExp(name) })).toHaveCount(0);
  }
  await input.fill('问问小管家');
  await input.press('Enter');
  await expect(page).toHaveURL(/\/me\/assistant$/);
  await page.goto('/settings');
  await expect(page).toHaveURL(/\/me\/profile$/);
  const profile = await search(page, isMobile);
  await profile.fill('个人设置');
  await profile.press('Enter');
  await expect(page).toHaveURL(/\/me\/profile$/);
});

test('⌘K：空输入时候选上方有一行「试试直接说」，输入后消失', async ({ page, isMobile }) => {
  test.skip(isMobile, '桌面验一次');
  await page.goto('/');
  const input = await search(page, isMobile);
  const hint = page.getByRole('dialog', { name: '快速跳转' }).getByText('试试直接说：记一笔 38 买菜、牙膏放哪了', { exact: true });
  await expect(hint).toBeVisible();
  await input.fill('记一笔');
  await expect(hint).toHaveCount(0);
  await input.fill('');
  await expect(hint).toBeVisible();
});
