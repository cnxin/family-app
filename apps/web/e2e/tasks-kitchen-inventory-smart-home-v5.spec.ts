import { expect, test, type APIRequestContext } from '@playwright/test';
import { householdToday } from '@family/shared';
import { apiClient, apiURL, expectNoHorizontalOverflow, stamp, watchPageErrors } from './helpers';

interface FakeHomeAssistant {
  url: string;
  devices: Record<string, unknown>[];
  entityRegistry: Record<string, unknown>[];
  states: { entity_id: string; state: string; attributes: Record<string, unknown>; last_changed?: string }[];
  serviceCalls: { domain: string; service: string; data: Record<string, unknown> }[];
  stop(): Promise<void>;
}

const FAKE_HA_MODULE = new URL('../../api/scripts/fake-ha.mjs', import.meta.url).href;
async function startFakeHomeAssistant(options: { token: string }): Promise<FakeHomeAssistant> {
  const module = (await import(FAKE_HA_MODULE)) as {
    startFakeHomeAssistant(options: { token: string }): Promise<FakeHomeAssistant>;
  };
  return module.startFakeHomeAssistant(options);
}

const TOKEN = 'e2e-smart-home-v5-token-0102';

async function cleanSmartHome(request: APIRequestContext) {
  const admin = apiClient(request);
  const headers = { Authorization: `Bearer ${admin.accessToken}` };
  for (const link of await admin.get<{ id: string }[]>('/smart-home/links')) {
    await admin.delete(`/smart-home/links/${link.id}`);
  }
  for (const device of await admin.get<{ id: string }[]>('/smart-home/devices')) {
    await admin.delete(`/smart-home/devices/${device.id}`);
  }
  await request.delete(`${apiURL}/smart-home/connector-settings`, { headers });
}

test('家庭任务快捷新建（周期/指派/积分）与快筛、厨房空餐一键去点菜与菜品直跳菜谱页补做法闭环', async ({
  page,
  request,
  isMobile,
}) => {
  test.setTimeout(90_000);
  const errors = watchPageErrors(page);
  const admin = apiClient(request);
  const today = householdToday('Asia/Shanghai');
  const members = await admin.get<{ id: string; name: string }[]>('/members');
  const mom = members.find((m) => m.name === '妈妈')!;
  expect(mom).toBeTruthy();

  const recurringTitle = stamp('整理鞋柜');
  const dadTaskTitle = stamp('浇阳台花');
  const dadTask = await admin.post<{ id: string }>('/tasks', {
    title: dadTaskTitle,
    startsOn: today,
    recurrence: 'once',
    defaultAssigneeId: admin.memberId,
  });
  let createdRecurringTaskId: string | null = null;

  const kitchenDate = isMobile ? '2099-07-16' : '2099-07-15';
  const dish = await admin.post<{ id: string; name: string }>('/dishes', {
    name: stamp('干锅花菜'),
    category: '素菜',
  });

  try {
    // 1. 家庭任务页：展开更多选项新建每日指派带积分任务 + 「我的 / 只看未做」快筛
    await page.goto('/schedule/tasks');
    await page.locator('[data-task-options-toggle]').click();
    const optionsBox = page.locator('[data-task-create-options]');
    await expect(optionsBox).toBeVisible();
    await optionsBox.getByLabel('重复周期').selectOption('daily');
    await optionsBox.getByLabel('指派给').selectOption(mom.id);
    await optionsBox.getByLabel('完成积分').fill('8');
    await expect(page.locator('[data-task-draft-plan]')).toContainText('预设：每天，今天开始，指派给妈妈，+8 积分');

    const created = page.waitForResponse(
      (res) => res.request().method() === 'POST' && new URL(res.url()).pathname.endsWith('/tasks'),
    );
    await page.getByPlaceholder('加一件今天要做的事').fill(recurringTitle);
    await page.getByRole('button', { name: '添加', exact: true }).click();
    const createRes = await created;
    expect(createRes.status()).toBe(201);
    createdRecurringTaskId = ((await createRes.json()) as { data: { id: string } }).data.id;

    const recurringRows = page.locator('[data-task-occurrence]').filter({ hasText: recurringTitle });
    await expect(recurringRows.first()).toBeVisible();
    await expect(recurringRows.first()).toContainText('每天');
    await expect(recurringRows.first()).toContainText('+8');

    // 切到「我的」只看指派给爸爸（当前登录用户）的任务
    await page.getByRole('tab', { name: /^我的/ }).click();
    await expect(page.locator('[data-task-occurrence]').filter({ hasText: dadTaskTitle })).toBeVisible();
    await expect(recurringRows).toHaveCount(0);

    // 把爸爸的任务打勾后切「只看未做」，已完成的任务隐藏、未做的妈妈任务出现
    await page.getByRole('checkbox', { name: `完成${dadTaskTitle}` }).click();
    await page.getByRole('tab', { name: /^只看未做/ }).click();
    await expect(page.locator('[data-task-occurrence]').filter({ hasText: dadTaskTitle })).toHaveCount(0);
    await expect(recurringRows.first()).toBeVisible();

    // 2. 厨房页（独立远期日期）→ 点晚餐去点菜 → 回厨房展开菜品 → 直跳菜谱页补做法
    await page.goto(`/eat/kitchen?date=${kitchenDate}`);
    const emptyOrderDinner = page.locator('[data-kitchen-empty-order="dinner"]');
    await expect(emptyOrderDinner).toBeVisible();
    await emptyOrderDinner.click();

    await expect(page).toHaveURL(/\/eat\/order$/);
    await expect(page.getByLabel('选择日期')).toHaveValue(kitchenDate);
    await expect(page.getByRole('button', { name: '晚餐', exact: true })).toHaveAttribute('aria-pressed', 'true');

    await page.getByPlaceholder('搜菜名').fill(dish.name);
    await page.getByRole('button', { name: `把${dish.name}加进菜单` }).click();
    if (isMobile) {
      await page.getByRole('button', { name: /你的菜单 · 1 道/ }).click();
    }
    await page.getByRole('button', { name: '提交菜单', exact: true }).click();
    await page.locator('[data-order-submitted-banner]').getByRole('link', { name: /去厨房看这一餐/ }).click();

    await expect(page).toHaveURL(/\/eat\/kitchen/);
    await expect(page.locator('[data-kitchen-order-meal="breakfast"]')).toHaveText('去点菜 →');
    await expect(page.locator('[data-kitchen-order-meal="dinner"]')).toHaveText('+ 加菜');

    await page.getByRole('button', { name: new RegExp(dish.name) }).click();
    const recipeLink = page.locator(`[data-kitchen-dish-recipe="${dish.id}"]`);
    await expect(recipeLink).toHaveText('去菜谱页补做法 →');
    await recipeLink.click();

    await expect(page).toHaveURL(/\/eat\/recipes$/);
    const recipeDialog = page.getByRole('dialog', { name: `${dish.name} 的做法` });
    await expect(recipeDialog).toBeVisible();
    await expect(recipeDialog.getByRole('button', { name: '加我的做法' })).toBeVisible();

    await expectNoHorizontalOverflow(page);
    expect(errors).toEqual([]);
  } finally {
    await admin.delete(`/tasks/${dadTask.id}`).catch(() => undefined);
    if (createdRecurringTaskId) {
      await admin.delete(`/tasks/${createdRecurringTaskId}`).catch(() => undefined);
    }
    await admin.delete(`/dishes/${dish.id}`).catch(() => undefined);
  }
});

test('家庭库存统计卡快筛与位置关键词搜索、智能家居白名单按房间快筛与一键打开控制面板预览', async ({
  page,
  request,
}) => {
  test.setTimeout(90_000);
  const errors = watchPageErrors(page);
  const admin = apiClient(request);

  const room = await admin.post<{ id: string; name: string }>('/locations', {
    kind: 'room',
    name: stamp('西厨柜'),
  });
  const normalItem = await admin.post<{ id: string; name: string }>('/inventory-items', {
    name: stamp('烘焙面粉'),
    category: '主食',
    quantity: 5,
    unit: '袋',
    lowStockThreshold: 1,
    restockQuantity: 2,
    defaultLocationId: room.id,
  });
  const lowItem = await admin.post<{ id: string; name: string }>('/inventory-items', {
    name: stamp('黑胡椒碎'),
    category: '调料',
    quantity: 0,
    unit: '瓶',
    lowStockThreshold: 1,
    restockQuantity: 1,
  });

  const ha = await startFakeHomeAssistant({ token: TOKEN });
  ha.devices = [
    ...ha.devices,
    { id: 'dev_v5_l1', name: '客厅吸顶灯', name_by_user: null, area_id: 'living_room', manufacturer: 'Yeelight', model: 'v5l1' },
    { id: 'dev_v5_l2', name: '书房护眼灯', name_by_user: null, area_id: 'study', manufacturer: 'Yeelight', model: 'v5l2' },
  ];
  ha.entityRegistry = [
    ...ha.entityRegistry,
    { entity_id: 'light.v5_living', device_id: 'dev_v5_l1', area_id: 'living_room', entity_category: null, disabled_by: null, hidden_by: null },
    { entity_id: 'light.v5_study', device_id: 'dev_v5_l2', area_id: 'study', entity_category: null, disabled_by: null, hidden_by: null },
  ];
  ha.states = [
    ...ha.states,
    {
      entity_id: 'light.v5_living',
      state: 'on',
      attributes: { friendly_name: '客厅吸顶灯', supported_color_modes: ['brightness'], brightness: 200 },
      last_changed: new Date().toISOString(),
    },
    {
      entity_id: 'light.v5_study',
      state: 'off',
      attributes: { friendly_name: '书房护眼灯', supported_color_modes: ['brightness'], brightness: 0 },
      last_changed: new Date().toISOString(),
    },
  ];

  try {
    // 1. 家庭库存页：点击「待补货」统计卡快筛 + 输入存放位置名称搜索
    await page.goto('/house/inventory');
    const groupRows = page.locator('[data-inventory-group]');
    await expect(groupRows.getByText(normalItem.name)).toBeVisible();
    await expect(groupRows.getByText(lowItem.name)).toBeVisible();

    await page.locator('[data-inventory-stat-filter="low"]').click();
    await expect(page.locator('[data-inventory-stat-filter="low"]')).toHaveAttribute('aria-pressed', 'true');
    await expect(groupRows.getByText(normalItem.name)).toHaveCount(0);
    await expect(groupRows.getByText(lowItem.name)).toBeVisible();

    // 再点一次恢复全部，并按位置关键词搜索
    await page.locator('[data-inventory-stat-filter="low"]').click();
    await expect(page.locator('[data-inventory-stat-filter="all"]')).toHaveAttribute('aria-pressed', 'true');
    await page.locator('[data-inventory-search]').fill(room.name);
    await expect(groupRows.getByText(normalItem.name)).toBeVisible();
    await expect(groupRows.getByText(lowItem.name)).toHaveCount(0);

    // 2. 智能家居白名单：按房间快筛、按关键字搜索、一键打开控制面板预览
    await cleanSmartHome(request);
    await admin.put('/smart-home/connector-settings', { baseUrl: ha.url, credential: TOKEN });
    const livingLight = await admin.post<{ id: string }>('/smart-home/devices', { haDeviceId: 'dev_v5_l1' });
    await admin.patch(`/smart-home/devices/${livingLight.id}`, {
      displayName: '客厅吸顶灯',
      area: '客厅',
      controllable: true,
      minRole: 'member',
    });
    const studyLight = await admin.post<{ id: string }>('/smart-home/devices', { haDeviceId: 'dev_v5_l2' });
    await admin.patch(`/smart-home/devices/${studyLight.id}`, {
      displayName: '书房护眼灯',
      area: '书房',
      controllable: true,
      minRole: 'member',
    });

    await page.goto('/house/smart-home/settings');
    await expect(page.locator('[data-smart-home-whitelisted="light.v5_living"]')).toBeVisible();
    await expect(page.locator('[data-smart-home-whitelisted="light.v5_study"]')).toBeVisible();

    await page.locator('[data-smart-home-whitelist-area="书房"]').click();
    await expect(page.locator('[data-smart-home-whitelisted="light.v5_living"]')).toHaveCount(0);
    const studyRow = page.locator('[data-smart-home-whitelisted="light.v5_study"]');
    await expect(studyRow).toBeVisible();
    // 筛选态下不展示上下排序按钮，避免局部子集错位排序
    await expect(studyRow.getByRole('button', { name: /上移|下移/ })).toHaveCount(0);

    await studyRow.locator(`[data-smart-home-open-panel="${studyLight.id}"]`).click();
    await expect(page).toHaveURL(new RegExp(`/house/smart-home\\?device=${studyLight.id}$`));
    await expect(page.getByRole('dialog', { name: '书房护眼灯' })).toBeVisible();

    await expectNoHorizontalOverflow(page);
    expect(errors).toEqual([]);
  } finally {
    await admin.delete(`/inventory-items/${normalItem.id}`).catch(() => undefined);
    await admin.delete(`/inventory-items/${lowItem.id}`).catch(() => undefined);
    await admin.delete(`/locations/${room.id}`).catch(() => undefined);
    await cleanSmartHome(request);
    await ha.stop();
  }
});
