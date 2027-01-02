import { expect, test, type APIRequestContext } from '@playwright/test';
import { apiClient, apiURL, expectNoHorizontalOverflow, stamp, watchPageErrors } from './helpers';

interface FakeHomeAssistant {
  url: string;
  devices: Record<string, unknown>[];
  entityRegistry: Record<string, unknown>[];
  states: { entity_id: string; state: string; attributes: Record<string, unknown>; last_changed?: string }[];
  serviceCalls: { domain: string; service: string; data: Record<string, unknown> }[];
  setState(entityId: string, state: string, attributes?: Record<string, unknown>): unknown;
  stop(): Promise<void>;
}

const FAKE_HA_MODULE = new URL('../../api/scripts/fake-ha.mjs', import.meta.url).href;
async function startFakeHomeAssistant(options: { token: string }): Promise<FakeHomeAssistant> {
  const module = (await import(FAKE_HA_MODULE)) as {
    startFakeHomeAssistant(options: { token: string }): Promise<FakeHomeAssistant>;
  };
  return module.startFakeHomeAssistant(options);
}

const TOKEN = 'e2e-home-assistant-experience-token-0099';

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

test('智能家居进阶体验：灯光调光调色温、运行快筛与 24h 曲线、联动行内编辑、设备排序联想与搜索一键直控', async ({
  page,
  request,
  isMobile,
}) => {
  test.setTimeout(90_000);
  const errors = watchPageErrors(page);
  const ha = await startFakeHomeAssistant({ token: TOKEN });
  ha.devices = [
    ...ha.devices,
    {
      id: 'dev_ceiling_light',
      name: '客厅吸顶灯',
      name_by_user: null,
      area_id: 'living_room',
      manufacturer: 'Yeelight',
      model: 'ceiling1',
    },
  ];
  ha.entityRegistry = [
    ...ha.entityRegistry,
    {
      entity_id: 'light.living_room_ceiling',
      device_id: 'dev_ceiling_light',
      area_id: 'living_room',
      entity_category: null,
      disabled_by: null,
      hidden_by: null,
    },
  ];
  ha.states = [
    ...ha.states,
    {
      entity_id: 'light.living_room_ceiling',
      state: 'on',
      attributes: {
        friendly_name: '客厅吸顶灯',
        supported_color_modes: ['color_temp'],
        brightness: 204,
        color_temp_kelvin: 4000,
        min_color_temp_kelvin: 2700,
        max_color_temp_kelvin: 6500,
      },
      last_changed: new Date().toISOString(),
    },
  ];

  const admin = apiClient(request);
  const mapRoomName = stamp('阳光房');
  const mapRoom = await admin.post<{ id: string }>('/locations', { name: mapRoomName });

  try {
    await cleanSmartHome(request);
    await admin.put('/smart-home/connector-settings', { baseUrl: ha.url, credential: TOKEN });

    const light = await admin.post<{ id: string }>('/smart-home/devices', { haDeviceId: 'dev_ceiling_light' });
    await admin.patch(`/smart-home/devices/${light.id}`, {
      displayName: '客厅吸顶灯',
      area: '客厅',
      controllable: true,
      minRole: 'member',
      pinnedToToday: true,
    });
    const purifier = await admin.post<{ id: string }>('/smart-home/devices', { haDeviceId: 'dev_purifier' });
    await admin.patch(`/smart-home/devices/${purifier.id}`, {
      displayName: '厨下净水',
      area: '厨房',
      pinnedToToday: true,
    });

    // 1. 设置页：房间 datalist 自动联想家庭位置房间 + 上下调整设备顺序
    await page.goto('/house/smart-home/settings');
    await expect(page.locator(`#smart-home-room-suggestions option[value="${mapRoomName}"]`)).toHaveCount(1);
    await expect(page.locator('[data-smart-home-whitelisted]').first()).toHaveAttribute(
      'data-smart-home-whitelisted',
      'light.living_room_ceiling',
    );
    await page.getByRole('button', { name: '把厨下净水上移' }).click();
    await expect(page.locator('[data-smart-home-whitelisted]').first()).toHaveAttribute(
      'data-smart-home-whitelisted',
      'sensor.kitchen_purifier_ro_filter_life',
    );

    // 2. 联动页：新建灯光调亮度联动并原地编辑修改（无需删掉重建）
    await page.goto('/house/smart-home/settings?section=linkages');
    const createForm = page.locator('[data-smart-home-link-form]');
    await createForm.getByLabel('联动名字').fill('夜读调光');
    await createForm.getByLabel('标题关键词').fill('阅读');
    await createForm.getByLabel('联动目标设备').selectOption(light.id);
    await createForm.getByLabel('联动动作').selectOption('set_brightness');
    await createForm.getByLabel('联动参数值').fill('40');
    await createForm.getByRole('button', { name: '建这条联动' }).click();

    const linkRow = page.locator('[data-smart-home-link="夜读调光"]');
    await expect(linkRow).toContainText('标题含「阅读」的家务打勾后 → 客厅吸顶灯：调亮度（40%）');
    await linkRow.getByRole('button', { name: '编辑联动夜读调光' }).click();
    const editForm = linkRow.locator('[data-smart-home-link-edit-form]');
    await editForm.getByLabel('标题关键词').fill('睡前阅读');
    await editForm.getByLabel('联动参数值').fill('25');
    await editForm.getByRole('button', { name: '保存修改' }).click();
    await expect(linkRow).toContainText('标题含「睡前阅读」的家务打勾后 → 客厅吸顶灯：调亮度（25%）');

    // 3. 智能家居页：运行中快筛 + 灯光亮度色温面板 + 主面板传感器 24h 曲线
    await page.goto('/house/smart-home');
    const lightCard = page.locator('[data-smart-home-device="light.living_room_ceiling"]');
    const purifierCard = page.locator('[data-smart-home-device="sensor.kitchen_purifier_ro_filter_life"]');
    await expect(lightCard).toContainText('开着 · 80%');
    await expect(purifierCard).toBeVisible();

    const statusFilter = page.getByRole('group', { name: '状态筛选' });
    await statusFilter.getByRole('button', { name: /运行中 1/ }).click();
    await expect(lightCard).toBeVisible();
    await expect(purifierCard).toHaveCount(0);
    await statusFilter.getByRole('button', { name: /全部 2/ }).click();
    await expect(purifierCard).toBeVisible();

    // 打开灯光详情面板调亮度与色温
    await page.getByRole('button', { name: '打开客厅吸顶灯的详情' }).click();
    const lightDialog = page.getByRole('dialog', { name: '客厅吸顶灯' });
    await expect(lightDialog).toContainText('开着 · 80% · 4000K');
    await lightDialog.getByRole('group', { name: '快捷亮度' }).getByRole('button', { name: '25%' }).click();
    await expect
      .poll(() => ha.serviceCalls.some((c) => c.domain === 'light' && c.data.brightness_pct === 25))
      .toBe(true);
    await lightDialog.getByRole('group', { name: '快捷色温' }).getByRole('button', { name: '暖光' }).click();
    await expect
      .poll(() => ha.serviceCalls.some((c) => c.domain === 'light' && c.data.color_temp_kelvin === 3000))
      .toBe(true);
    await lightDialog.getByRole('button', { name: '关闭' }).click();

    // 打开净水器面板展开出水 TDS 的 24h 走势曲线
    await page.getByRole('button', { name: '打开厨下净水的详情' }).click();
    const purifierDialog = page.getByRole('dialog', { name: '厨下净水' });
    await purifierDialog.getByRole('button', { name: '查看出水TDS最近 24 小时走势' }).click();
    await expect(purifierDialog.locator('[data-smart-home-sparkline="sensor.kitchen_purifier_tds"]')).toBeVisible();
    await purifierDialog.getByRole('button', { name: '关闭' }).click();
    await expectNoHorizontalOverflow(page);

    // 4. 今天页快捷搜索 / ⌘K 自然语言一键直控设备
    await page.goto('/');
    if (isMobile) {
      await page.locator('[data-today-search]').click();
    } else {
      await page.keyboard.press(process.platform === 'darwin' ? 'Meta+k' : 'Control+k');
    }
    const palette = page.getByRole('dialog', { name: '快速跳转' });
    const searchInput = palette.getByRole('textbox');
    await searchInput.fill('把客厅吸顶灯关掉');
    await expect(palette.getByRole('button', { name: /客厅吸顶灯：关掉/ })).toBeVisible();
    await searchInput.press('Enter');
    await expect
      .poll(() => ha.serviceCalls.some((c) => c.domain === 'light' && c.service === 'turn_off'))
      .toBe(true);

    expect(errors).toEqual([]);
  } finally {
    await admin.post(`/locations/${mapRoom.id}/archive`, {}).catch(() => undefined);
    await cleanSmartHome(request);
    await ha.stop();
  }
});
