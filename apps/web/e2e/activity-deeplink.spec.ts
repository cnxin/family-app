import { expect, test } from '@playwright/test';
import { addDays, householdToday } from '@family/shared';
import {
  apiClient,
  expectNoHorizontalOverflow,
  stamp,
  watchPageErrors,
  withoutLiveEvents,
} from './helpers';

test('家庭动态新域流水与七处深链落地页：直达目标视图、高亮条目并清理查询参数', async ({
  page,
  request,
}) => {
  test.setTimeout(90_000);
  await withoutLiveEvents(page);
  const errors = watchPageErrors(page);
  const api = apiClient(request);

  const futureDate = addDays(householdToday('Asia/Shanghai'), 3);
  const eventTitle = stamp('日历深链');
  const shopName = stamp('购物深链');
  const assetName = stamp('资产深链');
  const guestName = stamp('访客深链');
  const visitTitle = stamp('来访深链');
  const mediaTitle = stamp('观影深链');

  const event = await api.post<{ id: string }>('/calendar-events', {
    date: futureDate,
    title: eventTitle,
  });
  const shopItem = await api.post<{ id: string }>('/shopping-items', {
    date: futureDate,
    customName: shopName,
    totalQty: 2,
    unit: '盒',
  });
  const asset = await api.post<{ id: string }>('/assets', {
    name: assetName,
    category: 'appliance',
  });
  const guest = await api.post<{ id: string }>('/guests', {
    name: guestName,
  });
  const visit = await api.post<{ id: string }>('/visits', {
    title: visitTitle,
    startsAt: `${futureDate}T10:00:00.000Z`,
    guestIds: [guest.id],
  });
  const media = await api.post<{ id: string }>('/media', {
    type: 'movie',
    title: mediaTitle,
  });

  try {
    // 1. 家庭动态页展示新增核心域流水；点击日程动态跳到日历页对应日期弹层并高亮目标事件、清掉参数
    await page.goto('/life/activity');
    await expect(page.locator('main')).toContainText(`添加了日程「${eventTitle}」`);
    await expect(page.locator('main')).toContainText(`把「${shopName}」加进了购物清单`);
    await page.getByRole('link', { name: new RegExp(eventTitle) }).first().click();
    await expect(page).toHaveURL(/\/schedule\/calendar$/);
    const highlightedEvent = page
      .getByRole('dialog')
      .locator(`[data-event-id="${event.id}"][data-highlighted="true"]`);
    await expect(highlightedEvent).toBeVisible();
    await expect(highlightedEvent).toContainText(eventTitle);
    await expectNoHorizontalOverflow(page);

    // 2. 购物清单 ?date=YYYY-MM-DD 切换到对应日期并抹掉参数
    await page.goto(`/house/shopping?date=${futureDate}`);
    await expect(page).toHaveURL(/\/house\/shopping$/);
    await expect(page.getByLabel('选择日期')).toHaveValue(futureDate);
    await expect(page.locator('main')).toContainText(shopName);

    // 3. 资产列表 ?assetId=&planId= 重定向到资产详情页
    await page.goto(
      `/house/assets?assetId=${asset.id}&planId=00000000-0000-4000-8000-000000000000`,
    );
    await expect(page).toHaveURL(new RegExp(`/house/assets/${asset.id}$`));
    await expect(page.locator('main h1')).toHaveText(assetName);

    // 4. 访客页 ?visitId= 切换到来访视图、高亮目标卡片并抹掉参数
    await page.goto(`/house/guests?visitId=${visit.id}`);
    await expect(page).toHaveURL(/\/house\/guests$/);
    const visitCard = page.locator(`[data-visit-id="${visit.id}"][data-highlighted="true"]`);
    await expect(visitCard).toBeVisible();
    await expect(visitCard).toContainText(visitTitle);

    // 5. 出行页 ?view=templates 切到打包模板分段并抹掉参数
    await page.goto('/life/travel?view=templates');
    await expect(page).toHaveURL(/\/life\/travel$/);
    await expect(page.getByRole('button', { name: '+ 新建模板' })).toBeVisible();

    // 6. 观影页 ?mediaId= 跳转到片单页打开该条目编辑框并抹掉参数
    await page.goto(`/life/media?mediaId=${media.id}`);
    await expect(page).toHaveURL(/\/life\/media\/watchlist$/);
    await expect(
      page.getByRole('dialog', { name: `编辑「${mediaTitle}」的安排` }),
    ).toBeVisible();

    // 7. 消息页 ?view=settings 兼容别名切到外部渠道视图并抹掉参数
    await page.goto('/schedule/notifications?view=settings');
    await expect(page).toHaveURL(/\/schedule\/notifications$/);
    await expect(page.getByRole('button', { name: '+ 新增渠道' })).toBeVisible();
    await expectNoHorizontalOverflow(page);

    expect(errors).toEqual([]);
  } finally {
    await api.delete(`/calendar-events/${event.id}`);
    await api.delete(`/shopping-items/${shopItem.id}`);
    await api.patch(`/assets/${asset.id}`, { status: 'retired' });
    await api.patch(`/visits/${visit.id}`, { status: 'cancelled' });
    await api.patch(`/guests/${guest.id}`, { isActive: false });
    await api.delete(`/media/${media.id}`);
  }
});
