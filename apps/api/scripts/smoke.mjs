// 冒烟测试：妈妈点 3 道菜 → 家人认领 2 道 → 生成购物清单 → 验证合并与常备过滤
const BASE = process.env.API_URL || 'http://localhost:3100';
const today = process.env.SMOKE_DATE || new Date().toISOString().slice(0, 10);

let token = null;
async function api(path, method = 'GET', body) {
  const res = await fetch(`${BASE}${path}`, {
    method,
    headers: {
      'Content-Type': 'application/json',
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    },
    body: body ? JSON.stringify(body) : undefined,
  });
  const json = await res.json();
  if (!res.ok) throw new Error(`${method} ${path} → ${res.status}: ${JSON.stringify(json)}`);
  return json.data;
}

function assert(cond, msg) {
  if (!cond) throw new Error(`断言失败: ${msg}`);
  console.log(`  ✓ ${msg}`);
}

const session = await api('/auth/login', 'POST', {
  loginName: '爸爸',
  password: 'family1234',
});
({ token } = session);
assert(session.householdTimezone === 'Asia/Shanghai', '登录会话附带家庭时区');
const members = await api('/members');
const mom = members.find((m) => m.name === '妈妈');

console.log('0. 清场：划掉今天已有的菜（保证可重复跑）');
({ token } = await api('/auth/login', 'POST', {
  loginName: '爸爸',
  password: 'family1234',
}));
for (const meal of await api(`/menus?date=${today}`)) {
  for (const item of meal.items) {
    if (item.status !== 'rejected' && item.status !== 'done') {
      await api(`/menu-items/${item.id}`, 'PATCH', {
        status: 'rejected',
        reason:
          item.status === 'accepted' || item.status === 'cooking'
            ? '冒烟测试清场'
            : undefined,
      });
    }
  }
}

console.log('1. 妈妈登录点菜');
({ token } = await api('/auth/login', 'POST', {
  loginName: '妈妈',
  password: 'family1234',
}));
const dishes = await api('/dishes');
assert(dishes.length >= 15, `菜谱库有 ${dishes.length} 道菜`);

// 选番茄炒蛋 + 番茄鸡蛋面（食材重叠,验证合并）+ 麻婆豆腐（带备注）
const pick = ['番茄炒蛋', '番茄鸡蛋面', '麻婆豆腐'].map((n) => dishes.find((d) => d.name === n));
assert(pick.every(Boolean), '找到 3 道目标菜');

const menu = await api(`/menus?date=${today}&mealType=dinner`);
await api(`/menus/${menu.id}/items`, 'POST', {
  items: [
    { dishId: pick[0].id },
    { dishId: pick[1].id },
    { dishId: pick[2].id, note: '少辣' },
  ],
});
const menuAfter = await api(`/menus?date=${today}&mealType=dinner`);
assert(menuAfter.items.length >= 3, `晚餐菜单有 ${menuAfter.items.length} 道菜`);
assert(menuAfter.items.some((i) => i.note === '少辣'), '备注「少辣」已保存');

console.log('2. 爸爸账号登录认领');
({ token } = await api('/auth/login', 'POST', {
  loginName: '爸爸',
  password: 'family1234',
}));
const ours = pick.map((dish) =>
  menuAfter.items.find(
    (item) =>
      item.dishId === dish.id &&
      item.requestedBy.id === mom.id &&
      item.status === 'pending',
  ),
);
assert(ours.every(Boolean), '按菜品和点菜成员找到本次 3 条点菜记录');
await api(`/menu-items/${ours[0].id}`, 'PATCH', { status: 'accepted' });
await api(`/menu-items/${ours[1].id}`, 'PATCH', { status: 'accepted' });
await api(`/menu-items/${ours[2].id}`, 'PATCH', { status: 'rejected' });
console.log('  ✓ 接单 2 道（番茄炒蛋+番茄鸡蛋面），划掉 1 道（麻婆豆腐）');

console.log('3. 生成购物清单');
const list = await api('/shopping-list/generate', 'POST', { date: today });
const names = list.map((i) => i.ingredient?.name ?? i.customName);
console.log(`  清单: ${list.map((i) => `${i.ingredient?.name}×${Number(i.totalQty)}${i.unit}`).join(', ')}`);

// 番茄炒蛋(番茄2/鸡蛋3/葱/糖) + 番茄鸡蛋面(面2/番茄2/鸡蛋2)；葱糖是常备调料
const tomato = list.find((i) => i.ingredient?.name === '番茄');
const egg = list.find((i) => i.ingredient?.name === '鸡蛋');
assert(tomato && Number(tomato.totalQty) === 4, '番茄合并为 4 个 (2+2)');
assert(egg && Number(egg.totalQty) === 5, '鸡蛋合并为 5 个 (3+2)');
assert(!names.includes('葱') && !names.includes('糖'), '常备调料（葱/糖）不进清单');
assert(!names.includes('豆腐'), '被划掉的麻婆豆腐食材不进清单');

console.log('4. 勾选与手动加项');
await api(`/shopping-items/${tomato.id}`, 'PATCH', { checked: true });
await api('/shopping-items', 'POST', { date: today, customName: '垃圾袋' });
const finalList = await api(`/shopping-list?date=${today}`);
assert(finalList.find((i) => i.id === tomato.id)?.checked === true, '番茄已勾选');
assert(finalList.some((i) => i.customName === '垃圾袋'), '手动项「垃圾袋」已添加');

// 重新生成后勾选状态保留
const regen = await api('/shopping-list/generate', 'POST', { date: today });
assert(
  regen.find((i) => i.ingredient?.name === '番茄')?.checked === true,
  '重新生成后勾选状态保留',
);

console.log('5. 菜单请求契约校验');
async function rawStatus(path, method = 'GET', body) {
  const res = await fetch(`${BASE}${path}`, {
    method,
    headers: {
      'Content-Type': 'application/json',
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  await res.text();
  return res.status;
}
const [
  invertedRangeStatus,
  badCalendarDateStatus,
  emptyOrderItemsStatus,
  badDishUuidStatus,
  badItemStatusCode,
  badMenuItemIdStatus,
  emptyChefBodyStatus,
  badChefUuidStatus,
  badCompleteIdStatus,
  badEventsIdStatus,
] = await Promise.all([
  rawStatus('/menu-dates?start=2026-12-10&end=2026-12-01'),
  rawStatus('/menus?date=2026-02-29'),
  rawStatus(`/menus/${menu.id}/items`, 'POST', { items: [] }),
  rawStatus(`/menus/${menu.id}/items`, 'POST', { items: [{ dishId: 'not-a-uuid' }] }),
  rawStatus(`/menu-items/${ours[0].id}`, 'PATCH', { status: 'invalid' }),
  rawStatus('/menu-items/not-a-uuid', 'PATCH', { status: 'accepted' }),
  rawStatus(`/menus/${menu.id}/chef`, 'PATCH', {}),
  rawStatus(`/menus/${menu.id}/chef`, 'PATCH', { chefId: 'not-a-uuid' }),
  rawStatus('/menus/not-a-uuid/complete', 'POST'),
  rawStatus('/menus/not-a-uuid/events'),
]);
assert(
  [
    invertedRangeStatus,
    badCalendarDateStatus,
    emptyOrderItemsStatus,
    badDishUuidStatus,
    badItemStatusCode,
    badMenuItemIdStatus,
    emptyChefBodyStatus,
    badChefUuidStatus,
    badCompleteIdStatus,
    badEventsIdStatus,
  ].every((code) => code === 400),
  '菜单区间/日期、空点菜数组、主厨必填键、非法状态与路径 UUID 均返回 400',
);

console.log('6. 库存与批次请求契约校验');
const inv400 = await Promise.all([
  rawStatus('/inventory-items', 'POST', {
    name: '   ',
    category: '其他',
    quantity: 1,
    unit: '份',
    lowStockThreshold: 0,
    restockQuantity: 1,
  }),
  rawStatus('/inventory-items', 'POST', {
    name: '超限库存',
    category: '其他',
    quantity: 100_000_000,
    unit: '份',
    lowStockThreshold: 0,
    restockQuantity: 1,
  }),
  rawStatus('/inventory-items/not-a-uuid', 'PATCH', { unit: '份' }),
  rawStatus('/inventory-items/00000000-0000-4000-8000-000000000099', 'PATCH', {
    idempotencyKey: 'only-key',
  }),
  rawStatus('/inventory-items/not-a-uuid', 'DELETE'),
  rawStatus('/inventory-transactions?limit=0'),
  rawStatus('/inventory-transactions?inventoryItemId=not-a-uuid'),
  rawStatus('/inventory-batches?status=unknown'),
  rawStatus('/inventory-batches?days=91'),
  rawStatus('/inventory-batches', 'POST', {
    inventoryItemId: '00000000-0000-4000-8000-000000000099',
    quantity: 1,
    idempotencyKey: '   ',
  }),
  rawStatus('/inventory-batches', 'POST', {
    inventoryItemId: '00000000-0000-4000-8000-000000000099',
    quantity: 1,
    receivedOn: '2026-02-30',
    idempotencyKey: 'bad-date-batch',
  }),
  rawStatus('/inventory-batches/not-a-uuid', 'PATCH', { expectedVersion: 1 }),
  rawStatus('/inventory-batches/00000000-0000-4000-8000-000000000099/location', 'PATCH', {}),
  rawStatus(`/shopping-items/${tomato.id}/inventory-preview?inventoryItemId=not-a-uuid`),
  rawStatus('/shopping-items/not-a-uuid/confirm-stock', 'POST', {}),
  rawStatus('/menus/not-a-uuid/inventory-preview'),
  rawStatus('/menus/not-a-uuid/confirm-consumption', 'POST'),
  rawStatus('/inventory-transactions/not-a-uuid/reverse', 'POST'),
]);
assert(
  inv400.every((code) => code === 400),
  '库存项、批次、流水、购物入库与菜单扣库契约非法参数均返回 400',
);

console.log('7. 购物清单请求契约校验');
const shopping400 = await Promise.all([
  rawStatus('/shopping-list'),
  rawStatus('/shopping-list?date=2026-02-29'),
  rawStatus('/shopping-list?date=2026-12-04T10:00:00.000Z'),
  rawStatus('/shopping-list/generate', 'POST', {}),
  rawStatus('/shopping-list/generate', 'POST', { date: '2026-02-29' }),
  rawStatus('/shopping-items', 'POST', { date: today, customName: '   ' }),
  rawStatus('/shopping-items', 'POST', { date: '2026-02-30', customName: '纸巾' }),
  rawStatus('/shopping-items', 'POST', { date: today, customName: '纸巾', totalQty: 0 }),
  rawStatus('/shopping-items', 'POST', {
    date: today,
    customName: '纸巾',
    totalQty: 100_000_000,
  }),
  rawStatus(`/shopping-items/${tomato.id}`, 'PATCH', { checked: 'yes' }),
  rawStatus(`/shopping-items/${tomato.id}`, 'PATCH', {}),
  rawStatus('/shopping-items/not-a-uuid', 'PATCH', { checked: true }),
  rawStatus('/shopping-items/not-a-uuid', 'DELETE'),
]);
assert(
  shopping400.every((code) => code === 400),
  '购物清单查询、自动生成、手动加项（空白名称/数量越界）与勾选删除非法参数均返回 400',
);

console.log('\n全部通过 ✅');
