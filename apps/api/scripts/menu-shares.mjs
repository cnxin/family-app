const BASE = process.env.API_URL || 'http://127.0.0.1:3100';
const SHARE_DATE = '2197-06-15';

function assert(condition, message) {
  if (!condition) throw new Error(`断言失败: ${message}`);
  console.log(`  ✓ ${message}`);
}

async function request(path, token, method = 'GET', body) {
  const response = await fetch(`${BASE}${path}`, {
    method,
    headers: {
      'Content-Type': 'application/json',
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    },
    body: body == null ? undefined : JSON.stringify(body),
  });
  const json = await response.json();
  return { status: response.status, data: json.data, error: json.error };
}

async function login(loginName) {
  const response = await request('/auth/login', null, 'POST', {
    loginName,
    password: 'family1234',
  });
  assert(response.status === 201, `${loginName}登录成功`);
  return response.data;
}

console.log('1. 创建点菜分享链接与公开脱敏读取');
const mom = await login('妈妈');
const dad = await login('爸爸');

const dishesRes = await request('/dishes', mom.token);
assert(dishesRes.status === 200 && dishesRes.data.length >= 3, '读取菜品列表');
const [dishA, dishB, dishC] = dishesRes.data;

// 妈妈先在晚餐点一道 dishA，验证后续采纳同名菜时合并备注而非撞唯一索引
const menuRes = await request(`/menus?date=${SHARE_DATE}&mealType=dinner`, mom.token);
assert(menuRes.status === 200, '准备目标晚餐菜单');
const preOrder = await request(`/menus/${menuRes.data.id}/items`, mom.token, 'POST', {
  items: [{ dishId: dishA.id, note: '少放糖' }],
});
assert(preOrder.status === 201, '家人预先点好第一道菜');

const createdShare = await request('/menus/shares', mom.token, 'POST', {
  menuDate: SHARE_DATE,
  mealType: 'dinner',
  title: '周末家宴，挑几道爱吃的',
  expiresInHours: 24,
});
assert(
  createdShare.status === 201 &&
    typeof createdShare.data.shareToken === 'string' &&
    createdShare.data.share.isActive === true,
  '创建点菜分享链接并仅当次返回明文令牌',
);
const shareToken = createdShare.data.shareToken;
const shareId = createdShare.data.share.id;

const listInitial = await request(`/menus/shares?date=${SHARE_DATE}`, mom.token);
assert(
  listInitial.status === 200 &&
    listInitial.data.shares.some((s) => s.id === shareId) &&
    !('shareToken' in listInitial.data.shares[0]) &&
    !('tokenHash' in listInitial.data.shares[0]),
  '列表查询不回传明文令牌或哈希',
);

const pubView = await request(`/menu-shares/${shareToken}`, null);
assert(
  pubView.status === 200 &&
    pubView.data.allowedMeals.length === 1 &&
    pubView.data.allowedMeals[0] === 'dinner' &&
    pubView.data.existingMeals[0].dishNames.includes(dishA.name) &&
    pubView.data.dishes.length >= 3 &&
    !('householdId' in pubView.data.dishes[0]) &&
    !('recipeSteps' in pubView.data.dishes[0]),
  '免登录公开读取成功且严格裁剪敏感字段',
);

console.log('2. 亲友免登录提交、客户端隔离与撤回');
const wrongMeal = await request(`/menu-shares/${shareToken}/requests`, null, 'POST', {
  guestName: '小姨',
  clientToken: 'client-aunt-token-001',
  mealType: 'breakfast',
  items: [{ dishId: dishB.id }],
});
assert(wrongMeal.status === 400, '未开放的餐次拒绝提交');

const dupDish = await request(`/menu-shares/${shareToken}/requests`, null, 'POST', {
  guestName: '小姨',
  clientToken: 'client-aunt-token-001',
  mealType: 'dinner',
  items: [{ dishId: dishB.id }, { dishId: dishB.id }],
});
assert(dupDish.status === 400, '单次重复选同一道菜被契约拦截');

const auntSubmit = await request(`/menu-shares/${shareToken}/requests`, null, 'POST', {
  guestName: '小姨',
  clientToken: 'client-aunt-token-001',
  mealType: 'dinner',
  items: [
    { dishId: dishA.id, note: '炖软烂' },
    { dishId: dishB.id, note: '免辣' },
    { dishId: dishC.id },
  ],
});
assert(auntSubmit.status === 201 && auntSubmit.data.length === 3, '小姨成功提交 3 道待确认菜品');

const uncleSubmit = await request(`/menu-shares/${shareToken}/requests`, null, 'POST', {
  guestName: '老舅',
  clientToken: 'client-uncle-token-002',
  mealType: 'dinner',
  items: [{ dishId: dishC.id, note: '多加醋' }],
});
assert(uncleSubmit.status === 201 && uncleSubmit.data.length === 1, '老舅独立提交点菜请求');

const auntOwnView = await request(
  `/menu-shares/${shareToken}?clientToken=client-aunt-token-001`,
  null,
);
assert(
  auntOwnView.status === 200 &&
    auntOwnView.data.myRequests.length === 3 &&
    auntOwnView.data.myRequests.every((r) => r.guestName === '小姨'),
  '公开页只返回当前访客自己的请求记录',
);

const crossWithdraw = await request(
  `/menu-shares/${shareToken}/requests/${auntSubmit.data[2].id}?clientToken=client-uncle-token-002`,
  null,
  'DELETE',
);
assert(crossWithdraw.status === 404, '其他访客不能撤回别人的请求');

const ownWithdraw = await request(
  `/menu-shares/${shareToken}/requests/${auntSubmit.data[2].id}?clientToken=client-aunt-token-001`,
  null,
  'DELETE',
);
assert(ownWithdraw.status === 200 && ownWithdraw.data.withdrawn === true, '访客可撤回尚未处理的请求');

console.log('3. 家里人逐条确认、同名菜备注合并与一键全部采纳');
const acceptExistingDish = await request(
  `/menu-share-requests/${auntSubmit.data[0].id}/review`,
  dad.token,
  'POST',
  { action: 'accept' },
);
assert(
  acceptExistingDish.status === 201 && acceptExistingDish.data.status === 'accepted',
  '采纳与本餐已有菜同名的请求成功',
);

const withdrawAfterAccept = await request(
  `/menu-shares/${shareToken}/requests/${auntSubmit.data[0].id}?clientToken=client-aunt-token-001`,
  null,
  'DELETE',
);
assert(withdrawAfterAccept.status === 409, '已被家里人采纳的菜无法再撤回');

const rejectUncle = await request(
  `/menu-share-requests/${uncleSubmit.data[0].id}/review`,
  dad.token,
  'POST',
  { action: 'reject' },
);
assert(rejectUncle.status === 201 && rejectUncle.data.status === 'rejected', '忽略不需要的请求');

const acceptRest = await request(`/menus/shares/${shareId}/accept-all`, dad.token, 'POST');
assert(
  acceptRest.status === 201 && acceptRest.data.acceptedCount === 1,
  '一键采纳剩余全部待确认菜品',
);

const finalMenu = await request(`/menus?date=${SHARE_DATE}&mealType=dinner`, mom.token);
const activeItems = finalMenu.data.items.filter((i) => i.status !== 'rejected');
const mergedDishA = activeItems.find((i) => i.dishId === dishA.id);
const adoptedDishB = activeItems.find((i) => i.dishId === dishB.id);
assert(
  activeItems.length === 2 &&
    mergedDishA?.note === '少放糖；小姨：炖软烂' &&
    adoptedDishB?.note === '小姨：免辣' &&
    adoptedDishB?.recipeSnapshot != null,
  '采纳后同名菜备注合并、新菜自动固化默认做法快照且无重复菜行',
);

console.log('4. 撤销分享链接立即阻断后续访问');
const revoked = await request(`/menus/shares/${shareId}`, mom.token, 'DELETE');
assert(revoked.status === 200 && revoked.data.revoked === true, '关闭分享链接成功');

const afterRevoke = await request(`/menu-shares/${shareToken}`, null);
assert(afterRevoke.status === 404, '已关闭的分享链接不可再访问');
