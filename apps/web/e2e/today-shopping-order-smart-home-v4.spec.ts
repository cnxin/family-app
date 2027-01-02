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

const TOKEN = 'e2e-smart-home-v4-token-0102';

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

test('今天页原地勾购物与点提醒直达、购物清单未买快筛与一键清理已买项、点菜提交确认条闭环', async ({
  page,
  request,
  isMobile,
}) => {
  test.setTimeout(90_000);
  const errors = watchPageErrors(page);
  const admin = apiClient(request);
  const today = householdToday('Asia/Shanghai');
  const priorShopping = await admin.get<{ id: string; checked: boolean }[]>(`/shopping-list?date=${today}`);
  const temporarilyChecked: string[] = [];
  for (const existing of priorShopping.filter((row) => !row.checked).slice(2)) {
    await admin.patch(`/shopping-items/${existing.id}`, { checked: true });
    temporarilyChecked.push(existing.id);
  }

  const buyA = await admin.post<{ id: string }>('/shopping-items', {
    date: today,
    customName: `00-${stamp('鲜草莓')}`,
    totalQty: 2,
    unit: '盒',
  });
  const buyB = await admin.post<{ id: string }>('/shopping-items', {
    date: today,
    customName: `01-${stamp('纯牛奶')}`,
    totalQty: 1,
    unit: '箱',
  });
  const buyAName = (await admin.get<{ id: string; customName: string }[]>(`/shopping-list?date=${today}`)).find(
    (row) => row.id === buyA.id,
  )!.customName;

  const task = await admin.post<{ id: string; title: string }>('/tasks', {
    title: stamp('换净水滤芯'),
    startsOn: today,
    recurrence: 'once',
  });
  const soon = new Date(Date.now() + 5 * 60_000);
  const soonShDate = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Shanghai' }).format(soon);
  const remindAt = soonShDate === today ? soon.toISOString() : `${today}T23:55:00+08:00`;
  const reminder = await admin.post<{ id: string }>('/reminders', {
    sourceModule: 'task',
    sourceId: task.id,
    occurrenceDate: today,
    remindAt,
    recipientIds: [admin.memberId],
  });
  const dish = await admin.post<{ id: string; name: string }>('/dishes', {
    name: stamp('清蒸鲈鱼'),
    category: '荤菜',
  });

  try {
    // 1. 今天页：待提醒可点击一跳直达任务页，要买的可原地打勾完成
    await page.goto('/');
    const reminderLink = page.locator(`[data-today-reminder="${reminder.id}"]`);
    await expect(reminderLink).toBeVisible();
    await reminderLink.click();
    await expect(page).toHaveURL(/\/schedule\/tasks/);

    await page.goto('/');
    const buyRow = page.locator(`[data-today-shopping-item="${buyA.id}"]`);
    await expect(buyRow).toBeVisible();
    await buyRow.getByRole('checkbox', { name: `勾选${buyAName}` }).click();
    await expect(buyRow).toHaveCount(0);
    await expect(page.locator(`[data-today-shopping-item="${buyB.id}"]`)).toBeVisible();

    for (const id of temporarilyChecked) {
      await admin.patch(`/shopping-items/${id}`, { checked: false }).catch(() => undefined);
    }
    temporarilyChecked.length = 0;

    // 2. 购物清单页（独立日期）：「只看未买」快筛与「清理已买 1 项」批量移除
    const isolatedDate = isMobile ? '2099-06-16' : '2099-06-15';
    const orderDate = isMobile ? '2099-06-18' : '2099-06-17';
    const isoA = await admin.post<{ id: string }>('/shopping-items', {
      date: isolatedDate,
      customName: stamp('有机菠菜'),
      totalQty: 1,
      unit: '把',
    });
    const isoB = await admin.post<{ id: string }>('/shopping-items', {
      date: isolatedDate,
      customName: stamp('土鸡蛋'),
      totalQty: 2,
      unit: '盒',
    });
    await admin.patch(`/shopping-items/${isoA.id}`, { checked: true });
    const isoList = await admin.get<{ id: string; customName: string }[]>(`/shopping-list?date=${isolatedDate}`);
    const isoAName = isoList.find((row) => row.id === isoA.id)!.customName;
    const isoBName = isoList.find((row) => row.id === isoB.id)!.customName;

    try {
      await page.goto(`/house/shopping?date=${isolatedDate}`);
      await expect(page.getByText(isoAName)).toBeVisible();
      await expect(page.getByText(isoBName)).toBeVisible();

      await page.getByRole('tab', { name: /只看未买/ }).click();
      await expect(page.getByText(isoAName)).toHaveCount(0);
      await expect(page.getByText(isoBName)).toBeVisible();

      await page.getByRole('tab', { name: '全部' }).click();
      await expect(page.getByText(isoAName)).toBeVisible();
      await expect(page.locator('[data-shopping-clear-bought]')).toHaveText('清理已买 1 项');
      await page.locator('[data-shopping-clear-bought]').click();
      const clearDialog = page.getByRole('dialog', { name: '清理 1 项已买物品？' });
      await expect(clearDialog).toBeVisible();
      await clearDialog.getByRole('button', { name: '确认清理' }).click();
      await expect(page.getByText(isoAName)).toHaveCount(0);
      await expect(page.getByText(isoBName)).toBeVisible();
    } finally {
      await admin.delete(`/shopping-items/${isoA.id}`).catch(() => undefined);
      await admin.delete(`/shopping-items/${isoB.id}`).catch(() => undefined);
    }

    // 3. 点菜页（独立远期晚餐，避免污染今天午餐卡空白态断言）：提交菜单后展示确认条与快捷入口，手机端浮条高亮显示本餐已点
    await page.goto(`/eat/order?date=${orderDate}&meal=dinner`);
    await expect(page.getByLabel('选择日期')).toHaveValue(orderDate);
    await expect(page.getByRole('button', { name: '晚餐', exact: true })).toHaveAttribute('aria-pressed', 'true');
    await page.getByPlaceholder('搜菜名').fill(dish.name);
    await page.getByRole('button', { name: `把${dish.name}加进菜单` }).click();
    if (isMobile) {
      await page.getByRole('button', { name: /你的菜单 · 1 道/ }).click();
    }
    await page.getByRole('button', { name: '提交菜单', exact: true }).click();
    const banner = page.locator('[data-order-submitted-banner]');
    await expect(banner).toBeVisible();
    await expect(banner).toContainText(dish.name);
    await expect(banner.getByRole('link', { name: /去厨房看这一餐/ })).toHaveAttribute(
      'href',
      `/eat/kitchen?date=${orderDate}&meal=dinner`,
    );
    if (isMobile) {
      await expect(page.getByRole('button', { name: /本餐已点 .* 道 · 查看或加菜/ })).toBeVisible();
    }

    await expectNoHorizontalOverflow(page);
    expect(errors).toEqual([]);
  } finally {
    for (const id of temporarilyChecked) {
      await admin.patch(`/shopping-items/${id}`, { checked: false }).catch(() => undefined);
    }
    await admin.delete(`/shopping-items/${buyA.id}`).catch(() => undefined);
    await admin.delete(`/shopping-items/${buyB.id}`).catch(() => undefined);
    await admin.delete(`/reminders/${reminder.id}`).catch(() => undefined);
    await admin.delete(`/tasks/${task.id}`).catch(() => undefined);
    await admin.delete(`/dishes/${dish.id}`).catch(() => undefined);
  }
});

test('智能家居四期提效：设备详情管理区直跳预选设备配联动，联动规则一键复制派生', async ({
  page,
  request,
  isMobile,
}) => {
  test.setTimeout(90_000);
  const errors = watchPageErrors(page);
  const ha = await startFakeHomeAssistant({ token: TOKEN });
  ha.devices = [
    ...ha.devices,
    { id: 'dev_v4_l1', name: '客厅主灯', name_by_user: null, area_id: 'living_room', manufacturer: 'Yeelight', model: 'v4l1' },
    { id: 'dev_v4_l2', name: '餐厅吊灯', name_by_user: null, area_id: 'living_room', manufacturer: 'Yeelight', model: 'v4l2' },
  ];
  ha.entityRegistry = [
    ...ha.entityRegistry,
    { entity_id: 'light.v4_living', device_id: 'dev_v4_l1', area_id: 'living_room', entity_category: null, disabled_by: null, hidden_by: null },
    { entity_id: 'light.v4_dining', device_id: 'dev_v4_l2', area_id: 'living_room', entity_category: null, disabled_by: null, hidden_by: null },
  ];
  ha.states = [
    ...ha.states,
    {
      entity_id: 'light.v4_living',
      state: 'on',
      attributes: { friendly_name: '客厅主灯', supported_color_modes: ['brightness'], brightness: 200 },
      last_changed: new Date().toISOString(),
    },
    {
      entity_id: 'light.v4_dining',
      state: 'on',
      attributes: { friendly_name: '餐厅吊灯', supported_color_modes: ['brightness'], brightness: 180 },
      last_changed: new Date().toISOString(),
    },
  ];

  const admin = apiClient(request);
  try {
    await cleanSmartHome(request);
    await admin.put('/smart-home/connector-settings', { baseUrl: ha.url, credential: TOKEN });

    const livingLight = await admin.post<{ id: string }>('/smart-home/devices', { haDeviceId: 'dev_v4_l1' });
    await admin.patch(`/smart-home/devices/${livingLight.id}`, {
      displayName: '客厅主灯',
      area: '客厅',
      controllable: true,
      minRole: 'member',
    });
    const diningLight = await admin.post<{ id: string }>('/smart-home/devices', { haDeviceId: 'dev_v4_l2' });
    await admin.patch(`/smart-home/devices/${diningLight.id}`, {
      displayName: '餐厅吊灯',
      area: '餐厅',
      controllable: true,
      minRole: 'member',
    });

    // 1. 打开餐厅吊灯详情 → 点「去配联动 ›」→ 自动跳到联动页并在新建表单里预选餐厅吊灯
    await page.goto(`/house/smart-home?device=${diningLight.id}`);
    const detail = page.getByRole('dialog', { name: '餐厅吊灯' });
    await expect(detail).toBeVisible();
    if (isMobile) {
      await detail.getByRole('button', { name: '拉到全屏' }).click();
    }
    await detail.locator('[data-smart-home-device-linkages]').click();
    await expect(page).toHaveURL(/\/house\/smart-home\/settings\?section=linkages$/);

    const createForm = page.locator('[data-smart-home-link-form]');
    await expect(createForm.getByLabel('联动目标设备')).toHaveValue(diningLight.id);

    // 2. 建一条工作日定时关餐厅灯联动，再用「复制」一键派生周末关客厅主灯联动
    await createForm.getByRole('tab', { name: '每天定时' }).click();
    await createForm.getByLabel('联动名字').fill('工作日关餐厅灯');
    await createForm.getByLabel('定时时间').fill('22:30');
    await createForm.getByLabel('重复周期').selectOption('1');
    await createForm.getByLabel('联动动作').selectOption('turn_off');
    await createForm.getByRole('button', { name: '建这条联动' }).click();
    await expect(page.locator('[data-smart-home-link="工作日关餐厅灯"]')).toContainText('工作日 22:30 → 餐厅吊灯：关掉');

    await page.getByRole('button', { name: '复制联动工作日关餐厅灯' }).click();
    await expect(createForm.getByLabel('联动名字')).toHaveValue('工作日关餐厅灯（副本）');
    await expect(createForm.getByLabel('定时时间')).toHaveValue('22:30');
    await expect(createForm.getByLabel('重复周期')).toHaveValue('1');

    await createForm.getByLabel('联动名字').fill('周末关客厅主灯');
    await createForm.getByLabel('重复周期').selectOption('2');
    await createForm.getByLabel('联动目标设备').selectOption(livingLight.id);
    await createForm.getByRole('button', { name: '建这条联动' }).click();
    await expect(page.locator('[data-smart-home-link="周末关客厅主灯"]')).toContainText('周末 22:30 → 客厅主灯：关掉');

    // 3. 回到客厅主灯详情，管理区显示「已关联 1 条：周末关客厅主灯」
    await page.goto(`/house/smart-home?device=${livingLight.id}`);
    const livingDetail = page.getByRole('dialog', { name: '客厅主灯' });
    await expect(livingDetail).toContainText('已关联 1 条：周末关客厅主灯');

    await expectNoHorizontalOverflow(page);
    expect(errors).toEqual([]);
  } finally {
    await cleanSmartHome(request);
    await ha.stop();
  }
});
