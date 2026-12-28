const BASE = process.env.API_URL || 'http://127.0.0.1:3100';
const PASSWORD = process.env.SEED_ACCOUNT_PASSWORD || 'family1234';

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
  const text = await response.text();
  return {
    status: response.status,
    body: text ? JSON.parse(text) : null,
  };
}

async function login(loginName) {
  const response = await request('/auth/login', null, 'POST', {
    loginName,
    password: PASSWORD,
  });
  assert(response.status === 201, `${loginName}可以登录`);
  return response.body.data;
}

const owner = await login('爸爸');
let member = await login('妈妈');

const managed = await request('/household/members', owner.accessToken);
const dad = managed.body.data.find((item) => item.name === '爸爸');
const mom = managed.body.data.find((item) => item.name === '妈妈');
assert(
  managed.status === 200 &&
    managed.body.data.length === 2 &&
    dad.account.loginName === '爸爸' &&
    mom.account.loginName === '妈妈' &&
    mom.disabledAt === null,
  '管理员可以读取本家庭成员档案、登录账号和家庭状态',
);

const forbiddenList = await request(
  '/household/members',
  member.accessToken,
);
const selfDisable = await request(
  `/household/members/${dad.id}/status`,
  owner.accessToken,
  'PATCH',
  { enabled: false },
);
const selfRole = await request(
  `/household/members/${dad.id}`,
  owner.accessToken,
  'PATCH',
  { role: 'member' },
);
assert(
  forbiddenList.status === 403 &&
    selfDisable.status === 403 &&
    selfRole.status === 403,
  '普通成员不能进入管理接口且管理员不能停用或改掉自己的角色',
);

const updated = await request(
  `/household/members/${mom.id}`,
  owner.accessToken,
  'PATCH',
  {
    name: '妈妈（测试）',
    avatarEmoji: 'M',
    role: 'admin',
    prefersCooking: true,
  },
);
const oldMemberSession = await request('/activities', member.accessToken);
assert(
  updated.status === 200 &&
    updated.body.data.name === '妈妈（测试）' &&
    updated.body.data.role === 'admin' &&
    updated.body.data.prefersCooking === true &&
    oldMemberSession.status === 401,
  '成员档案和角色可统一修改，角色变化会立即撤销旧会话',
);

member = await login('妈妈');
const adminCannotManageOwner = await request(
  `/household/members/${dad.id}`,
  member.accessToken,
  'PATCH',
  { name: '不应修改' },
);
assert(
  member.member.name === '妈妈（测试）' &&
    adminCannotManageOwner.status === 403,
  '登录账号与成员显示名称保持独立且协管成员不能管理家庭管理员',
);

const demoted = await request(
  `/household/members/${mom.id}`,
  owner.accessToken,
  'PATCH',
  { role: 'member' },
);
const disabled = await request(
  `/household/members/${mom.id}/status`,
  owner.accessToken,
  'PATCH',
  { enabled: false },
);
const disabledLogin = await request('/auth/login', null, 'POST', {
  loginName: '妈妈',
  password: PASSWORD,
});
const enabled = await request(
  `/household/members/${mom.id}/status`,
  owner.accessToken,
  'PATCH',
  { enabled: true },
);
assert(
  demoted.status === 200 &&
    disabled.status === 200 &&
    disabled.body.data.disabledAt &&
    disabledLogin.status === 401 &&
    enabled.status === 200 &&
    enabled.body.data.disabledAt === null,
  '家庭身份可停用和恢复，停用期间不能登录该家庭',
);

member = await login('妈妈');
const invitation = await request(
  '/household/invitations',
  owner.accessToken,
  'POST',
  { memberName: '活动测试邀请', role: 'member' },
);
const revoked = await request(
  `/household/invitations/${invitation.body.data.id}`,
  owner.accessToken,
  'DELETE',
);
assert(
  invitation.status === 201 && revoked.status === 200,
  '邀请创建和撤销操作成功',
);

const activities = await request('/activities?scope=members&limit=100', member.accessToken);
const actions = activities.body.data.map((item) => item.action);
const invalidScope = await request('/activities?scope=unknown', member.accessToken);
const invalidLimit = await request('/activities?limit=101', member.accessToken);
assert(
  activities.status === 200 &&
    actions.includes('member_profile_updated') &&
    actions.includes('member_disabled') &&
    actions.includes('member_enabled') &&
    actions.includes('invitation_created') &&
    actions.includes('invitation_revoked') &&
    activities.body.data.every((item) =>
      ['member', 'invitation'].includes(item.module),
    ) &&
    invalidScope.status === 400 &&
    invalidLimit.status === 400,
  '活动记录按家庭范围返回不可变成员审计并校验查询范围',
);

const targetDate = new Date(Date.now() + 3 * 86_400_000).toISOString().slice(0, 10);
const remindAt = new Date(Date.now() + 2 * 86_400_000).toISOString();
const stampSuffix = Date.now().toString(36);
let createdReminderId = null;
let createdEventId = null;
let createdTaskId = null;
let createdShopId = null;
let createdInvId = null;
let createdDishId = null;
let createdPollId = null;

try {
  const calEvent = await request('/calendar-events', owner.accessToken, 'POST', {
    date: targetDate,
    title: `动态验收日程-${stampSuffix}`,
  });
  assert(calEvent.status === 201, '创建日历事件成功');
  createdEventId = calEvent.body.data.id;

  const task = await request('/tasks', owner.accessToken, 'POST', {
    title: `动态验收家务-${stampSuffix}`,
    startsOn: targetDate,
  });
  assert(task.status === 201, '创建任务成功');
  createdTaskId = task.body.data.id;

  const taskDone = await request(
    `/tasks/${createdTaskId}/instances/${targetDate}`,
    owner.accessToken,
    'PATCH',
    { status: 'done' },
  );
  assert(taskDone.status === 200, '完成当日任务实例成功');

  const reminder = await request('/reminders', owner.accessToken, 'POST', {
    sourceModule: 'calendar',
    sourceId: createdEventId,
    remindAt,
    recipientIds: [dad.id],
  });
  assert(reminder.status === 201, '创建日程提醒成功');
  createdReminderId = reminder.body.data.id;

  const shopItem = await request('/shopping-items', owner.accessToken, 'POST', {
    date: targetDate,
    customName: `动态验收抽纸-${stampSuffix}`,
    totalQty: 2,
    unit: '提',
  });
  assert(shopItem.status === 201, '添加手动购物项成功');
  createdShopId = shopItem.body.data.id;

  const shopChecked = await request(
    `/shopping-items/${createdShopId}`,
    owner.accessToken,
    'PATCH',
    { checked: true },
  );
  assert(shopChecked.status === 200, '勾选购物项成功');

  const invItem = await request('/inventory-items', owner.accessToken, 'POST', {
    name: `动态验收洗手液-${stampSuffix}`,
    category: '日用品',
    quantity: 3,
    unit: '瓶',
    lowStockThreshold: 1,
    restockQuantity: 2,
  });
  assert(invItem.status === 201, '创建库存项成功');
  createdInvId = invItem.body.data.id;

  const dish = await request('/dishes', owner.accessToken, 'POST', {
    name: `动态验收番茄汤-${stampSuffix}`,
    category: '汤',
  });
  assert(dish.status === 201, '创建菜品成功');
  createdDishId = dish.body.data.id;

  const poll = await request('/polls', owner.accessToken, 'POST', {
    title: `动态验收周末出游-${stampSuffix}`,
    options: [{ label: '植物园' }, { label: '博物馆' }],
  });
  assert(poll.status === 201, '发起常规投票成功');
  createdPollId = poll.body.data.id;

  const pollVoted = await request(`/polls/${createdPollId}/votes`, member.accessToken, 'POST', {
    optionIds: [poll.body.data.options[0].id],
  });
  assert(pollVoted.status === 200 || pollVoted.status === 201, '参与常规投票成功');

  const allActivities = await request('/activities?scope=all&limit=100', member.accessToken);
  assert(allActivities.status === 200, '读取全部家庭动态成功');
  const rows = allActivities.body.data;
  const expectedEntries = [
    ['calendar_event_created', 'calendar', `/schedule/calendar?date=${targetDate}&eventId=${createdEventId}`],
    ['task_created', 'task', `/schedule/tasks?date=${targetDate}&taskId=${createdTaskId}`],
    ['task_completed', 'task', `/schedule/tasks?date=${targetDate}&taskId=${createdTaskId}`],
    ['reminder_created', 'reminder', '/schedule/reminders'],
    ['shopping_item_added', 'shopping', `/house/shopping?date=${targetDate}`],
    ['shopping_item_checked', 'shopping', `/house/shopping?date=${targetDate}`],
    ['inventory_item_created', 'inventory', '/house/inventory'],
    ['dish_created', 'recipe', `/eat/recipes?dish=${createdDishId}`],
    ['poll_created', 'poll', `/schedule/polls?pollId=${createdPollId}`],
    ['poll_voted', 'poll', `/schedule/polls?pollId=${createdPollId}`],
  ];
  for (const [expectedAction, expectedModule, expectedPath] of expectedEntries) {
    const matched = rows.find(
      (item) =>
        item.action === expectedAction &&
        item.module === expectedModule &&
        item.targetPath === expectedPath,
    );
    assert(Boolean(matched), `家庭动态已记录 ${expectedModule}:${expectedAction} -> ${expectedPath}`);
  }

  const membersOnly = await request('/activities?scope=members&limit=100', member.accessToken);
  assert(
    membersOnly.status === 200 &&
      membersOnly.body.data.every((item) => ['member', 'invitation'].includes(item.module)),
    '成员范围筛选不会被新增的 7 个日常域流水污染',
  );
} finally {
  if (createdReminderId) await request(`/reminders/${createdReminderId}`, owner.accessToken, 'DELETE');
  if (createdEventId) await request(`/calendar-events/${createdEventId}`, owner.accessToken, 'DELETE');
  if (createdTaskId) await request(`/tasks/${createdTaskId}`, owner.accessToken, 'DELETE');
  if (createdShopId) await request(`/shopping-items/${createdShopId}`, owner.accessToken, 'DELETE');
  if (createdInvId) await request(`/inventory-items/${createdInvId}`, owner.accessToken, 'DELETE');
  if (createdDishId) await request(`/dishes/${createdDishId}`, owner.accessToken, 'DELETE');
  if (createdPollId) await request(`/polls/${createdPollId}`, owner.accessToken, 'DELETE');
}

const fakeInvitationToken = 't'.repeat(32);
const badAuthRequests = await Promise.all([
  request('/auth/setup/bootstrap', null, 'POST', {
    bootstrapSecret: 'too-short',
    householdName: '测试家庭',
    ownerName: '管理员',
    loginName: 'owner1',
    password: 'valid-password-1234',
  }),
  request('/auth/setup/bootstrap', null, 'POST', {
    bootstrapSecret: 'x'.repeat(24),
    householdName: '测试家庭',
    ownerName: '管理员',
    loginName: 'owner1',
    password: '1234567',
  }),
  request('/auth/login', null, 'POST', { loginName: '   ', password: PASSWORD }),
  request('/auth/login', null, 'POST', { loginName: '爸爸', password: 'x'.repeat(73) }),
  request('/auth/refresh', null, 'POST', { refreshToken: 'too-short' }),
  request('/auth/invitations/preview', null, 'POST', { invitationToken: 'too-short' }),
  request('/auth/invitations/redeem', null, 'POST', {
    invitationToken: fakeInvitationToken,
    loginName: '   ',
    password: 'valid-password-1234',
  }),
  request('/auth/invitations/redeem', null, 'POST', {
    invitationToken: fakeInvitationToken,
    loginName: 'new-user',
    password: '',
  }),
  request('/household/members/not-a-uuid', owner.accessToken, 'PATCH', { name: '测试' }),
  request(`/household/members/${mom.id}`, owner.accessToken, 'PATCH', {}),
  request(`/household/members/${mom.id}`, owner.accessToken, 'PATCH', { name: '   ' }),
  request(`/household/members/${mom.id}`, owner.accessToken, 'PATCH', { avatarEmoji: '   ' }),
  request('/household/members/not-a-uuid/status', owner.accessToken, 'PATCH', { enabled: true }),
  request(`/household/members/${mom.id}/status`, owner.accessToken, 'PATCH', {}),
  request('/members/me/preferences', member.accessToken, 'PATCH', { prefersCooking: 'yes' }),
  request('/accounts/me/password', member.accessToken, 'PATCH', { newPassword: 'short' }),
  request('/accounts/me/password', member.accessToken, 'PATCH', { newPassword: 'x'.repeat(73) }),
  request('/household/invitations', owner.accessToken, 'POST', { memberName: '   ' }),
  request('/household/invitations', owner.accessToken, 'POST', { memberName: '测试', role: 'owner' }),
  request('/household/invitations', owner.accessToken, 'POST', { memberName: '测试', expiresInHours: 169 }),
  request('/household/invitations/not-a-uuid', owner.accessToken, 'DELETE'),
]);
assert(
  badAuthRequests.every((one) => one.status === 400),
  `认证与成员管理 21 项非法请求参数全部返回 400（实际状态：${badAuthRequests.map((one) => one.status).join(',')}）`,
);

console.log('\n成员管理与家庭活动测试全部通过');
