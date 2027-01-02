import { expect, test, type APIRequestContext } from '@playwright/test';
import { randomUUID } from 'node:crypto';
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

const TOKEN = 'e2e-smart-home-v2-token-0102';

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

test('智能家居二期深化：风扇精调面板、全屋与房间一键关灯群控、按家庭时区每日定时联动', async ({
  page,
  request,
}) => {
  test.setTimeout(90_000);
  const errors = watchPageErrors(page);
  const ha = await startFakeHomeAssistant({ token: TOKEN });
  ha.devices = [
    ...ha.devices,
    { id: 'dev_l1', name: '主灯', name_by_user: null, area_id: 'living_room', manufacturer: 'Yeelight', model: 'l1' },
    { id: 'dev_l2', name: '氛围灯带', name_by_user: null, area_id: 'living_room', manufacturer: 'Yeelight', model: 'l2' },
    { id: 'dev_fan1', name: '空气循环扇', name_by_user: null, area_id: 'living_room', manufacturer: 'Xiaomi', model: 'fan1' },
  ];
  ha.entityRegistry = [
    ...ha.entityRegistry,
    { entity_id: 'light.main_light', device_id: 'dev_l1', area_id: 'living_room', entity_category: null, disabled_by: null, hidden_by: null },
    { entity_id: 'light.strip_light', device_id: 'dev_l2', area_id: 'living_room', entity_category: null, disabled_by: null, hidden_by: null },
    { entity_id: 'fan.circulation_fan', device_id: 'dev_fan1', area_id: 'living_room', entity_category: null, disabled_by: null, hidden_by: null },
  ];
  ha.states = [
    ...ha.states,
    {
      entity_id: 'light.main_light',
      state: 'on',
      attributes: { friendly_name: '客厅主灯', supported_color_modes: ['brightness'], brightness: 204 },
      last_changed: new Date().toISOString(),
    },
    {
      entity_id: 'light.strip_light',
      state: 'on',
      attributes: { friendly_name: '客厅灯带', supported_color_modes: ['brightness'], brightness: 128 },
      last_changed: new Date().toISOString(),
    },
    {
      entity_id: 'fan.circulation_fan',
      state: 'on',
      attributes: {
        friendly_name: '空气循环扇',
        supported_features: 11,
        percentage: 50,
        percentage_step: 1,
        oscillating: false,
        preset_mode: 'normal',
        preset_modes: ['normal', 'natural', 'sleep'],
      },
      last_changed: new Date().toISOString(),
    },
  ];

  const admin = apiClient(request);
  try {
    await cleanSmartHome(request);
    await admin.put('/smart-home/connector-settings', { baseUrl: ha.url, credential: TOKEN });

    const light1 = await admin.post<{ id: string }>('/smart-home/devices', { haDeviceId: 'dev_l1' });
    await admin.patch(`/smart-home/devices/${light1.id}`, { displayName: '客厅主灯', area: '客厅', controllable: true, minRole: 'member' });
    const light2 = await admin.post<{ id: string }>('/smart-home/devices', { haDeviceId: 'dev_l2' });
    await admin.patch(`/smart-home/devices/${light2.id}`, { displayName: '客厅灯带', area: '客厅', controllable: true, minRole: 'member' });
    const fan = await admin.post<{ id: string }>('/smart-home/devices', { haDeviceId: 'dev_fan1' });
    await admin.patch(`/smart-home/devices/${fan.id}`, { displayName: '空气循环扇', area: '客厅', controllable: true, minRole: 'member' });

    // 1. 设置页建一条「每天定时」联动（工作日 23:00 关客厅主灯）
    await page.goto('/house/smart-home/settings?section=linkages');
    const form = page.locator('[data-smart-home-link-form]');
    await form.getByRole('tab', { name: '每天定时' }).click();
    await form.getByLabel('联动名字').fill('夜里关主灯');
    await form.getByLabel('定时时间').fill('23:00');
    await form.getByLabel('重复周期').selectOption('1');
    await form.getByLabel('联动目标设备').selectOption(light1.id);
    await form.getByLabel('联动动作').selectOption('turn_off');
    await form.getByRole('button', { name: '建这条联动' }).click();
    await expect(page.locator('[data-smart-home-link="夜里关主灯"]')).toContainText('工作日 23:00 → 客厅主灯：关掉');

    // 2. 智能家居页：风扇精调面板（风速 75% + 摇头开关）与全屋一键关灯群控
    await page.goto('/house/smart-home');
    await expect(page.locator('[data-smart-home-device="fan.circulation_fan"]')).toContainText('开着 · 50%');
    await page.getByRole('button', { name: '打开空气循环扇的详情' }).click();
    const fanDialog = page.getByRole('dialog', { name: '空气循环扇' });
    await fanDialog.getByRole('group', { name: '快捷风速' }).getByRole('button', { name: '75%' }).click();
    await expect
      .poll(() => ha.serviceCalls.some((c) => c.domain === 'fan' && c.service === 'set_percentage' && c.data.percentage === 75))
      .toBe(true);
    await fanDialog.getByRole('switch', { name: '左右摇头' }).click();
    await expect
      .poll(() => ha.serviceCalls.some((c) => c.domain === 'fan' && c.service === 'oscillate' && c.data.oscillating === true))
      .toBe(true);
    await fanDialog.getByRole('button', { name: '关闭', exact: true }).click();

    // 点「全屋关灯 2」：两盏灯同时关掉，循环扇保持开启
    await page.locator('[data-smart-home-batch="all-lights-off"]').click();
    await expect
      .poll(() => ha.serviceCalls.filter((c) => c.domain === 'light' && c.service === 'turn_off').length)
      .toBe(2);
    await expectNoHorizontalOverflow(page);
    expect(errors).toEqual([]);
  } finally {
    await cleanSmartHome(request);
    await ha.stop();
  }
});

test('家庭地图抽屉一键换位置与桌面画布拖拽换柜子', async ({ page, request, isMobile }) => {
  test.setTimeout(90_000);
  const errors = watchPageErrors(page);
  const admin = apiClient(request);
  const tag = randomUUID().slice(0, 4);
  await admin.put('/map', { viewBox: { w: 1000, h: 1000 }, clearShapes: true });
  const living = await admin.post<{ id: string; name: string }>('/locations', { name: `客厅${tag}` });
  const cabA = await admin.post<{ id: string; name: string }>('/locations', { parentId: living.id, name: '电视柜', kind: 'container' });
  const cabB = await admin.post<{ id: string; name: string }>('/locations', { parentId: living.id, name: '餐边柜', kind: 'container' });
  await admin.patch(`/locations/${living.id}/shape`, {
    mapShape: { type: 'polygon', points: [[60, 60], [640, 60], [640, 560], [60, 560]] },
  });
  await admin.patch(`/locations/${cabA.id}/shape`, { mapShape: { type: 'rect', x: 100, y: 120, w: 180, h: 80 } });
  await admin.patch(`/locations/${cabB.id}/shape`, { mapShape: { type: 'rect', x: 100, y: 360, w: 180, h: 80 } });
  const item = await admin.post<{ id: string; name: string }>('/inventory-items', {
    name: stamp('备用充电头'),
    category: '其他',
    quantity: 2,
    unit: '个',
    lowStockThreshold: 0,
    restockQuantity: 1,
    defaultLocationId: cabA.id,
  });

  try {
    // 1. 双视口通用：抽屉行内「换位置」一跳从电视柜挪到餐边柜
    await page.goto(`/house/map?focus=${cabA.id}`);
    const moveBtn = page.getByRole('button', { name: `把${item.name}换个位置` });
    await expect(moveBtn).toBeVisible();
    await moveBtn.click();
    const picker = page.getByRole('dialog', { name: `把「${item.name}」放到哪儿？` });
    await picker.getByLabel('搜位置').fill('餐边柜');
    await picker.locator(`[data-location-option="${cabB.id}"]`).click();
    await expect
      .poll(async () => {
        const rows = await admin.get<{ id: string; defaultLocationId: string | null }[]>('/inventory-items');
        return rows.find((r) => r.id === item.id)?.defaultLocationId;
      })
      .toBe(cabB.id);

    // 2. 桌面端：直接从餐边柜抽屉把物品拖到画布上的「电视柜」
    if (!isMobile) {
      await page.goto(`/house/map?focus=${cabB.id}`);
      const row = page.locator(`[data-map-drawer-item="i${item.id}"]`);
      const targetCab = page.locator(`[data-map-container="${cabA.id}"]`);
      await expect(row).toBeVisible();
      await expect(targetCab).toBeVisible();
      await row.dragTo(targetCab);
      await expect
        .poll(async () => {
          const rows = await admin.get<{ id: string; defaultLocationId: string | null }[]>('/inventory-items');
          return rows.find((r) => r.id === item.id)?.defaultLocationId;
        })
        .toBe(cabA.id);
    }

    expect(errors).toEqual([]);
  } finally {
    await admin.delete(`/inventory-items/${item.id}`).catch(() => undefined);
    for (const id of [cabA.id, cabB.id, living.id]) {
      await admin.post(`/locations/${id}/archive`, {}).catch(() => undefined);
    }
  }
});

test('全域体验收口：库存与观影 ⌘K 快捷动作、回忆与知识库已归档深链展开、回忆未保存退出确认', async ({
  page,
  request,
  isMobile,
}) => {
  test.setTimeout(90_000);
  const errors = watchPageErrors(page);
  const admin = apiClient(request);

  const memory = await admin.post<{ id: string; version: number; title: string }>('/memories', {
    title: stamp('归档老照片'),
    happenedOn: '2026-10-01',
    category: 'daily',
    story: '值得珍藏的一天',
    tags: [],
    idempotencyKey: `e2e-mem-${randomUUID()}`,
  });
  await admin.post(`/memories/${memory.id}/archive`, {
    expectedVersion: memory.version,
    idempotencyKey: `e2e-mem-arch-${randomUUID()}`,
  });

  const article = await admin.post<{ id: string; version: number; title: string }>('/knowledge-articles', {
    title: stamp('旧路由器说明'),
    category: 'appliance',
    summary: '已退役设备',
    content: '后台地址 192.168.1.1',
    referenceUrl: null,
    tags: [],
    idempotencyKey: `e2e-know-${randomUUID()}`,
  });
  await admin.post(`/knowledge-articles/${article.id}/archive`, {
    expectedVersion: article.version,
    idempotencyKey: `e2e-know-arch-${randomUUID()}`,
  });

  // 1. ⌘K 新增家庭库存与观影片单动作
  await page.goto('/');
  if (isMobile) await page.getByRole('button', { name: '快速跳转', exact: true }).click();
  else await page.keyboard.press(process.platform === 'darwin' ? 'Meta+k' : 'Control+k');
  const palette = page.getByRole('dialog', { name: '快速跳转' });
  await palette.getByRole('textbox').fill('新增家庭库存');
  await expect(palette.getByRole('button', { name: /新增家庭库存/ })).toBeVisible();
  await palette.getByRole('textbox').press('Enter');
  await expect(page).toHaveURL(/\/house\/inventory$/);
  const invDialog = page.getByRole('dialog', { name: '新增库存' });
  await expect(invDialog).toBeVisible();
  await invDialog.getByRole('button', { name: '关闭', exact: true }).click();

  if (isMobile) await page.getByRole('button', { name: '快速跳转', exact: true }).click();
  else await page.keyboard.press(process.platform === 'darwin' ? 'Meta+k' : 'Control+k');
  const palette2 = page.getByRole('dialog', { name: '快速跳转' });
  await palette2.getByRole('textbox').fill('加一部想看的影视进片单');
  await expect(palette2.getByRole('button', { name: /加一部想看的影视进片单/ })).toBeVisible();
  await palette2.getByRole('textbox').press('Enter');
  await expect(page).toHaveURL(/\/life\/media\/watchlist$/);
  await expect(page.getByRole('dialog')).toBeVisible();

  // 2. 已归档回忆与知识库深链自动切到「已归档」并打开详情
  await page.goto(`/life/memories?memoryId=${memory.id}`);
  await expect(page).toHaveURL(/\/life\/memories$/);
  await expect(page.getByRole('tab', { name: '已归档' })).toHaveAttribute('aria-selected', 'true');
  const memDetail = page.getByRole('dialog', { name: memory.title });
  await expect(memDetail).toBeVisible();
  await memDetail.getByRole('button', { name: '关闭', exact: true }).click();

  // 3. 回忆编辑器未保存退出二次确认
  await page.getByRole('button', { name: '+ 记一条' }).click();
  const memEditor = page.getByRole('dialog', { name: '记一条回忆' });
  await memEditor.getByLabel('标题').fill('写了一半的回忆');
  await memEditor.getByRole('button', { name: '关闭', exact: true }).click();
  const discardDialog = page.getByRole('dialog', { name: '放弃未保存的修改？' });
  await expect(discardDialog).toBeVisible();
  await discardDialog.getByRole('button', { name: '继续编辑' }).click();
  await expect(memEditor.getByLabel('标题')).toHaveValue('写了一半的回忆');
  await memEditor.getByRole('button', { name: '关闭', exact: true }).click();
  await page.getByRole('dialog', { name: '放弃未保存的修改？' }).getByRole('button', { name: '放弃修改' }).click();
  await expect(memEditor).toHaveCount(0);

  await page.goto(`/life/knowledge?articleId=${article.id}`);
  await expect(page).toHaveURL(/\/life\/knowledge$/);
  await expect(page.getByRole('tab', { name: '已归档' })).toHaveAttribute('aria-selected', 'true');
  await expect(page.getByRole('dialog', { name: article.title })).toBeVisible();

  expect(errors).toEqual([]);
});
