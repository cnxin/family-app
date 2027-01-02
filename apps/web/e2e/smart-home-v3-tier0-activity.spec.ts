import { expect, test, type APIRequestContext, type Page } from '@playwright/test';
import { randomUUID } from 'node:crypto';
import { apiClient, apiURL, expectNoHorizontalOverflow, isoDate, stamp, watchPageErrors } from './helpers';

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

const TOKEN = 'e2e-smart-home-v3-token-0102';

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

async function openCommandPalette(page: Page, isMobile: boolean) {
  if (isMobile) {
    await page.getByRole('button', { name: '快速跳转', exact: true }).click();
  } else {
    await page.keyboard.press(process.platform === 'darwin' ? 'Meta+k' : 'Control+k');
  }
  const palette = page.getByRole('dialog', { name: '快速跳转' });
  await expect(palette).toBeVisible();
  return palette;
}

test('智能家居三期打磨：今天页设备区运行态与一键关灯、⌘K 带参数调光直控、最近操作与控制审计透出参数值', async ({
  page,
  request,
  isMobile,
}) => {
  test.setTimeout(90_000);
  const errors = watchPageErrors(page);
  const ha = await startFakeHomeAssistant({ token: TOKEN });
  ha.devices = [
    ...ha.devices,
    { id: 'dev_v3_l1', name: '客厅主灯', name_by_user: null, area_id: 'living_room', manufacturer: 'Yeelight', model: 'v3l1' },
    { id: 'dev_v3_l2', name: '书房台灯', name_by_user: null, area_id: 'living_room', manufacturer: 'Yeelight', model: 'v3l2' },
  ];
  ha.entityRegistry = [
    ...ha.entityRegistry,
    { entity_id: 'light.v3_main', device_id: 'dev_v3_l1', area_id: 'living_room', entity_category: null, disabled_by: null, hidden_by: null },
    { entity_id: 'light.v3_desk', device_id: 'dev_v3_l2', area_id: 'living_room', entity_category: null, disabled_by: null, hidden_by: null },
  ];
  ha.states = [
    ...ha.states,
    {
      entity_id: 'light.v3_main',
      state: 'on',
      attributes: { friendly_name: '客厅主灯', supported_color_modes: ['brightness'], brightness: 204 },
      last_changed: new Date().toISOString(),
    },
    {
      entity_id: 'light.v3_desk',
      state: 'on',
      attributes: { friendly_name: '书房台灯', supported_color_modes: ['brightness'], brightness: 180 },
      last_changed: new Date().toISOString(),
    },
  ];

  const admin = apiClient(request);
  try {
    await cleanSmartHome(request);
    await admin.put('/smart-home/connector-settings', { baseUrl: ha.url, credential: TOKEN });

    const light1 = await admin.post<{ id: string }>('/smart-home/devices', { haDeviceId: 'dev_v3_l1' });
    await admin.patch(`/smart-home/devices/${light1.id}`, {
      displayName: '客厅主灯',
      area: '客厅',
      controllable: true,
      minRole: 'member',
      pinnedToToday: true,
    });
    const light2 = await admin.post<{ id: string }>('/smart-home/devices', { haDeviceId: 'dev_v3_l2' });
    await admin.patch(`/smart-home/devices/${light2.id}`, {
      displayName: '书房台灯',
      area: '书房',
      controllable: true,
      minRole: 'member',
      pinnedToToday: false,
    });

    // 1. 今天页「家里的设备」展示运行中台数与一键「关灯 2」按钮
    await page.goto('/');
    const todaySection = page.locator('[data-today-devices]');
    await expect(todaySection).toBeVisible();
    await expect(todaySection.locator('[data-today-devices-running]')).toContainText('在运行');
    const quickLightsOff = todaySection.locator('[data-today-lights-off]');
    await expect(quickLightsOff).toHaveText('关灯 2');

    // 2. 在 ⌘K 输入自然语言「客厅主灯调到 40%」直接下发亮度参数
    const palette = await openCommandPalette(page, isMobile);
    await palette.getByRole('textbox').fill('客厅主灯调到 40%');
    await expect(palette.getByRole('button', { name: /客厅主灯：调亮度（40%）/ })).toBeVisible();
    await palette.getByRole('textbox').press('Enter');
    await expect
      .poll(() =>
        ha.serviceCalls.some(
          (c) => c.domain === 'light' && c.service === 'turn_on' && c.data.entity_id === 'light.v3_main' && c.data.brightness_pct === 40,
        ),
      )
      .toBe(true);

    // 3. 在今天页直接点「关灯 2」一键关掉全屋两盏亮着的灯
    await quickLightsOff.click();
    await expect
      .poll(() => ha.serviceCalls.filter((c) => c.domain === 'light' && c.service === 'turn_off').length)
      .toBe(2);

    // 4. 打开设备详情的「最近操作」以及设置页「最近的操作」控制审计，均透出「调亮度（40%）」
    await todaySection.getByRole('button', { name: '打开客厅主灯的详情' }).click();
    const detailDialog = page.getByRole('dialog', { name: '客厅主灯' });
    await expect(detailDialog.locator('[data-smart-home-recent]')).toContainText('调亮度（40%）');
    await detailDialog.getByRole('button', { name: '关闭', exact: true }).click();

    await page.goto('/house/smart-home/settings');
    await expect(page.locator('[data-smart-home-commands]')).toContainText('客厅主灯 · 调亮度（40%）');
    await expectNoHorizontalOverflow(page);
    expect(errors).toEqual([]);
  } finally {
    await cleanSmartHome(request);
    await ha.stop();
  }
});

test('第 0 档自然语言扩容与动态流水闭环：红包记账、片单、回忆、入库预填，以及财务与出行变更进家庭动态', async ({
  page,
  request,
  isMobile,
}) => {
  test.setTimeout(90_000);
  const errors = watchPageErrors(page);
  const admin = apiClient(request);
  const catName = stamp('爱宠开销').slice(0, 20);
  const tripTitle = stamp('海岛春游');
  const packItemTitle = stamp('防晒霜');

  const category = await admin.post<{ id: string; version: number; name: string }>('/finance/categories', {
    name: catName,
    kind: 'expense',
  });
  const trip = await admin.post<{ id: string; version: number }>('/travel-plans', {
    title: tripTitle,
    startDate: isoDate(5),
    endDate: isoDate(8),
    idempotencyKey: `e2e-trip-${randomUUID()}`,
  });
  await admin.post(`/travel-plans/${trip.id}/items`, {
    title: packItemTitle,
    category: 'toiletries',
    quantity: 1,
    idempotencyKey: `e2e-trip-item-${randomUUID()}`,
  });

  try {
    await page.goto('/');

    // 1. 「收红包 666」→ 财务新建收入并自动填好 666 与「红包」
    let palette = await openCommandPalette(page, isMobile);
    await palette.getByRole('textbox').fill('收红包 666');
    await expect(palette.getByRole('button', { name: /记一笔收入：红包 ¥666/ })).toBeVisible();
    await palette.getByRole('textbox').press('Enter');
    await expect(page).toHaveURL(/\/house\/finance$/);
    const finDialog = page.getByRole('dialog');
    await expect(finDialog.getByLabel('金额')).toHaveValue('666');
    await expect(finDialog.getByLabel('账目名称')).toHaveValue('红包');
    await finDialog.getByRole('button', { name: '关闭', exact: true }).click();

    // 2. 「想看《星际穿越》」→ 片单新建弹窗自动带入片名并在切手动填写时预填好片名
    palette = await openCommandPalette(page, isMobile);
    await palette.getByRole('textbox').fill('想看《星际穿越》');
    await expect(palette.getByRole('button', { name: /加进片单：《星际穿越》/ })).toBeVisible();
    await palette.getByRole('textbox').press('Enter');
    await expect(page).toHaveURL(/\/life\/media\/watchlist$/);
    const mediaDialog = page.getByRole('dialog', { name: '加进家庭片单' });
    await expect(mediaDialog.getByLabel('搜索在线影视')).toHaveValue('星际穿越');
    await mediaDialog.getByRole('button', { name: '都没有？手动填' }).click();
    await expect(mediaDialog.getByLabel('影视名称')).toHaveValue('星际穿越');
    await mediaDialog.getByRole('button', { name: '关闭', exact: true }).click();

    // 3. 「记一条回忆 宝宝学会骑自行车」→ 回忆编辑器预填标题
    palette = await openCommandPalette(page, isMobile);
    await palette.getByRole('textbox').fill('记一条回忆 宝宝学会骑自行车');
    await expect(palette.getByRole('button', { name: /记一条回忆：宝宝学会骑自行车/ })).toBeVisible();
    await palette.getByRole('textbox').press('Enter');
    await expect(page).toHaveURL(/\/life\/memories$/);
    const memDialog = page.getByRole('dialog', { name: '记一条回忆' });
    await expect(memDialog.getByLabel('标题')).toHaveValue('宝宝学会骑自行车');
    await memDialog.getByRole('button', { name: '关闭', exact: true }).click();
    await page.getByRole('dialog', { name: '放弃未保存的修改？' }).getByRole('button', { name: '放弃修改' }).click();

    // 4. 「入库 3 袋东北大米」→ 新增库存弹窗自动填好名称、余量 3、单位「袋」
    palette = await openCommandPalette(page, isMobile);
    await palette.getByRole('textbox').fill('入库 3 袋东北大米');
    await expect(palette.getByRole('button', { name: /新增家庭库存：东北大米（3 袋）/ })).toBeVisible();
    await palette.getByRole('textbox').press('Enter');
    await expect(page).toHaveURL(/\/house\/inventory$/);
    const invDialog = page.getByRole('dialog', { name: '新增库存' });
    await expect(invDialog.getByLabel('名称')).toHaveValue('东北大米');
    await expect(invDialog.getByLabel('当前余量')).toHaveValue('3');
    await expect(invDialog.getByLabel('单位')).toHaveValue('袋');
    await invDialog.getByRole('button', { name: '关闭', exact: true }).click();

    // 5. 家庭动态页展示刚补齐的财务分类与出行清单项动态流水
    await page.goto('/me/activity');
    await expect(page.getByText(new RegExp(`新增了支出分类「${catName}」`))).toBeVisible();
    await expect(page.getByText(new RegExp(`在「${tripTitle}」新增了清单项「${packItemTitle}」`))).toBeVisible();
    await expectNoHorizontalOverflow(page);
    expect(errors).toEqual([]);
  } finally {
    await admin
      .patch(`/finance/categories/${category.id}`, { expectedVersion: category.version, isActive: false })
      .catch(() => undefined);
    await admin
      .post(`/travel-plans/${trip.id}/archive`, {
        expectedVersion: 1,
        idempotencyKey: `e2e-trip-arch-${randomUUID()}`,
      })
      .catch(() => undefined);
  }
});
