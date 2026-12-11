import { expect, test } from '@playwright/test';
import {
  apiClient,
  expectNoHorizontalOverflow,
  isoDate,
  stamp,
  watchPageErrors,
  withoutLiveEvents,
} from './helpers';

test('点菜口味胶囊、菜单图导出与免登录分享点菜采纳闭环', async ({
  page,
  browser,
  request,
  isMobile,
}) => {
  await withoutLiveEvents(page);
  const errors = watchPageErrors(page);
  const api = apiClient(request);
  const targetDate = isoDate(12);

  const dishMain = await api.post<{ id: string; name: string }>('/dishes', {
    name: stamp('红烧排骨'),
    category: '荤菜',
  });
  const dishShare = await api.post<{ id: string; name: string }>('/dishes', {
    name: stamp('清蒸鲈鱼'),
    category: '荤菜',
  });

  try {
    await page.goto(`/eat/order?date=${targetDate}&meal=dinner`);
    await expectNoHorizontalOverflow(page);

    // 1. 小辈点菜并勾选适老口味胶囊「炖软烂」
    await page.getByPlaceholder('搜菜名').fill(dishMain.name);
    await page.getByRole('button', { name: `把${dishMain.name}加进菜单` }).click();
    if (isMobile) {
      await page.getByRole('button', { name: /你的菜单 · 1 道/ }).click();
    }
    await page.getByRole('button', { name: '炖软烂', exact: true }).click();
    await page.getByRole('button', { name: '提交菜单', exact: true }).click();
    await expect(page.getByText(/已加进晚餐/)).toBeVisible();

    // 2. 打开「导出菜单图」弹窗，确认 Canvas 成功绘制出 1080px 宽的菜单长图
    await page.getByRole('button', { name: '导出菜单图', exact: true }).click();
    const posterDialog = page.getByRole('dialog', { name: '导出菜单图给家人' });
    const previewImg = posterDialog.locator('[data-poster-preview]');
    await expect(previewImg).toBeVisible({ timeout: 10_000 });
    const naturalWidth = await previewImg.evaluate((el: HTMLImageElement) => el.naturalWidth);
    expect(naturalWidth).toBe(1080);
    await posterDialog.getByRole('button', { name: '关闭' }).click();

    // 3. 生成点菜分享链接
    await page.getByRole('button', { name: '分享点菜', exact: true }).click();
    const shareDialog = page.getByRole('dialog', { name: '分享给亲友一起点菜' });
    await shareDialog.getByRole('button', { name: '生成点菜链接与二维码' }).click();
    const createdDialog = page.getByRole('dialog', { name: '点菜分享链接已生成' });
    const shareUrlText = (await createdDialog.locator('[data-share-url]').textContent())?.trim() ?? '';
    expect(shareUrlText).toContain('/share/menu/');
    const sharePath = new URL(shareUrlText).pathname;
    await createdDialog.getByRole('button', { name: '完成' }).click();

    // 4. 亲友在无登录态的新上下文打开分享链接点菜
    const guestContext = await browser.newContext({ storageState: { cookies: [], origins: [] } });
    const guestPage = await guestContext.newPage();
    const guestErrors = watchPageErrors(guestPage);
    await guestPage.goto(sharePath);
    await expect(guestPage.getByText(/这餐家里已点/)).toContainText(dishMain.name);
    await expectNoHorizontalOverflow(guestPage);

    await guestPage.getByPlaceholder('比如：小姨、老张、爸妈').fill('小姨');
    await guestPage.getByPlaceholder('搜想吃的菜名').fill(dishShare.name);
    await guestPage.getByRole('button', { name: `选择${dishShare.name}` }).click();
    await guestPage.getByRole('button', { name: '少盐', exact: true }).click();
    await guestPage.getByRole('button', { name: /提交给.*确认/ }).click();
    await expect(guestPage.getByText('等家里人确认')).toBeVisible();
    expect(guestErrors).toEqual([]);
    await guestContext.close();

    // 5. 家里人在点菜页看到「待确认」列表并点「采纳」写入正式菜单
    await page.goto(`/eat/order?date=${targetDate}&meal=dinner`);
    const pendingBanner = page.locator('[data-pending-share-requests]');
    await expect(pendingBanner).toContainText(dishShare.name);
    await expect(pendingBanner).toContainText('小姨点的');
    await pendingBanner.getByRole('button', { name: '采纳', exact: true }).click();
    await expect(pendingBanner).toBeHidden();

    // 已采纳的菜出现在菜品卡片「已点」标记上
    await page.getByPlaceholder('搜菜名').fill(dishShare.name);
    await expect(page.getByText(/已点 · /).first()).toBeVisible();
    expect(errors).toEqual([]);
  } finally {
    await api.delete(`/dishes/${dishMain.id}`);
    await api.delete(`/dishes/${dishShare.id}`);
  }
});
