import { createHash, createHmac, randomUUID } from 'node:crypto';
import pg from 'pg';
import { changedDomains, openEventStream } from './events-client.mjs';
import { FIXTURE_CREDENTIAL_SNAPSHOT, FIXTURE_PASSWORD_HASH } from './system-modules-fixtures.mjs';

const { Client } = pg;
const BASE = process.env.API_URL || 'http://127.0.0.1:3100';
const JWT_SECRET = process.env.JWT_SECRET || 'family-app-dev-secret';
const TEST_DATE = '2199-12-31';

function assert(condition, message) {
  if (!condition) throw new Error(`断言失败: ${message}`);
  console.log(`  ✓ ${message}`);
}

function encode(value) {
  return Buffer.from(JSON.stringify(value)).toString('base64url');
}

function signToken(payload) {
  const now = Math.floor(Date.now() / 1000);
  const content = `${encode({ alg: 'HS256', typ: 'JWT' })}.${encode({
    ...payload,
    iat: now,
    exp: now + 600,
  })}`;
  const signature = createHmac('sha256', JWT_SECRET)
    .update(content)
    .digest('base64url');
  return `${content}.${signature}`;
}

function sha256(value) {
  return createHash('sha256').update(value, 'utf8').digest('hex');
}

async function request(path, token, method = 'GET', body, extraHeaders = {}) {
  const response = await fetch(`${BASE}${path}`, {
    method,
    headers: {
      'Content-Type': 'application/json',
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      ...extraHeaders,
    },
    body: body == null ? undefined : JSON.stringify(body),
  });
  const json = await response.json();
  return { status: response.status, body: json };
}

const ids = {
  household: randomUUID(),
  account: randomUUID(),
  member: randomUUID(),
  session: randomUUID(),
  activity: randomUUID(),
  ingredient: randomUUID(),
  dish: randomUUID(),
  menu: randomUUID(),
  menuItem: randomUUID(),
  menuEvent: randomUUID(),
  calendarEvent: randomUUID(),
  task: randomUUID(),
  taskInstance: randomUUID(),
  notification: randomUUID(),
  poll: randomUUID(),
  pollOption: randomUUID(),
  pollVote: randomUUID(),
  pollNotification: randomUUID(),
  reminder: randomUUID(),
  reminderRecipient: randomUUID(),
  shoppingItem: randomUUID(),
  inventoryItem: randomUUID(),
  location: randomUUID(),
  mediaTitle: randomUUID(),
  mediaExternalRef: randomUUID(),
  householdMedia: randomUUID(),
  mediaRequest: randomUUID(),
};

const db = new Client({
  host: process.env.DB_HOST || '127.0.0.1',
  port: Number(process.env.DB_PORT || 5433),
  user: process.env.DB_USER || 'family',
  password: process.env.DB_PASSWORD || 'family123',
  database: process.env.DB_NAME || 'family_app',
});

await db.connect();

try {
  await db.query(
    `INSERT INTO accounts
       (id, "loginName", "loginNameNormalized", "passwordHash")
     VALUES ($1, $2, $3, $4)`,
    [ids.account, '隔离测试账号', `isolation-${ids.account}`, FIXTURE_PASSWORD_HASH],
  );
  await db.query(
    'INSERT INTO households (id, name, slug) VALUES ($1, $2, $3)',
    [ids.household, '隔离测试家庭', `isolation-${ids.household}`],
  );
  await db.query(
    'INSERT INTO members (id, "householdId", "accountId", name, "avatarEmoji", role) VALUES ($1, $2, $3, $4, $5, $6)',
    [ids.member, ids.household, ids.account, '隔离测试成员', 'T', 'member'],
  );
  await db.query(
    `INSERT INTO household_activity_logs
       (id, "householdId", "actorId", "actorName", "subjectMemberId", module, action, summary)
     VALUES ($1, $2, $3, $4, $3, 'member', 'isolation_test', $5)`,
    [
      ids.activity,
      ids.household,
      ids.member,
      '隔离测试成员',
      '隔离测试活动',
    ],
  );
  await db.query(
    `INSERT INTO auth_sessions
       (id, "householdId", "accountId", "memberId", "refreshTokenHash", "roleSnapshot",
        "credentialSnapshot", "expiresAt")
     VALUES ($1, $2, $3, $4, $5, 'member', $6, now() + interval '10 minutes')`,
    [
      ids.session,
      ids.household,
      ids.account,
      ids.member,
      sha256('isolation-refresh-token'),
      FIXTURE_CREDENTIAL_SNAPSHOT,
    ],
  );
  await db.query(
    'INSERT INTO ingredients (id, "householdId", name, category, "defaultUnit") VALUES ($1, $2, $3, $4, $5)',
    [ids.ingredient, ids.household, '土豆', '蔬菜', '个'],
  );
  await db.query(
    'INSERT INTO dishes (id, "householdId", name, category) VALUES ($1, $2, $3, $4)',
    [ids.dish, ids.household, '隔离测试菜', '素菜'],
  );
  await db.query(
    'INSERT INTO menus (id, "householdId", date, "mealType") VALUES ($1, $2, $3, $4)',
    [ids.menu, ids.household, TEST_DATE, 'dinner'],
  );
  await db.query(
    'INSERT INTO menu_items (id, "menuId", "dishId", "requestedById", status) VALUES ($1, $2, $3, $4, $5)',
    [ids.menuItem, ids.menu, ids.dish, ids.member, 'accepted'],
  );
  await db.query(
    `INSERT INTO menu_events
       (id, "householdId", "menuId", "menuItemId", "actorId", "recipientId", type, "toValue")
     VALUES ($1, $2, $3, $4, $5, $5, 'item_status_changed', 'rejected')`,
    [ids.menuEvent, ids.household, ids.menu, ids.menuItem, ids.member],
  );
  await db.query(
    `INSERT INTO calendar_events
       (id, "householdId", date, title, note, "createdById")
     VALUES ($1, $2, $3, $4, $5, $6)`,
    [
      ids.calendarEvent,
      ids.household,
      TEST_DATE,
      '隔离测试日历事件',
      '只能由所属家庭读取',
      ids.member,
    ],
  );
  await db.query(
    `INSERT INTO household_tasks
       (id, "householdId", title, "startsOn", recurrence, "createdById", "defaultAssigneeId")
     VALUES ($1, $2, $3, $4, 'once', $5, $5)`,
    [ids.task, ids.household, '隔离测试任务', TEST_DATE, ids.member],
  );
  await db.query(
    `INSERT INTO household_task_instances
       (id, "householdId", "taskId", "dueDate", "assigneeId", status)
     VALUES ($1, $2, $3, $4, $5, 'pending')`,
    [ids.taskInstance, ids.household, ids.task, TEST_DATE, ids.member],
  );
  await db.query(
    `INSERT INTO notifications
       (id, "householdId", "recipientId", module, type, "sourceId", title, "targetPath")
     VALUES ($1, $2, $3, 'task', 'task_assigned', $4, $5, $6)`,
    [
      ids.notification,
      ids.household,
      ids.member,
      ids.task,
      '隔离测试通知',
      `/tasks?date=${TEST_DATE}&taskId=${ids.task}`,
    ],
  );
  await db.query(
    `INSERT INTO reminders
       (id, "householdId", "sourceModule", "sourceId", "remindAt", "createdById")
     VALUES ($1, $2, 'calendar', $3, '2199-12-30T12:00:00.000Z', $4)`,
    [ids.reminder, ids.household, ids.calendarEvent, ids.member],
  );
  await db.query(
    `INSERT INTO reminder_recipients
       (id, "householdId", "reminderId", "memberId")
     VALUES ($1, $2, $3, $4)`,
    [ids.reminderRecipient, ids.household, ids.reminder, ids.member],
  );
  await db.query(
    `INSERT INTO polls
       (id, "householdId", title, category, "voteMode", "maxChoices", "createdById")
     VALUES ($1, $2, $3, 'general', 'single', 1, $4)`,
    [ids.poll, ids.household, '隔离测试投票', ids.member],
  );
  await db.query(
    `INSERT INTO poll_options (id, "pollId", label, "sortOrder")
     VALUES ($1, $2, $3, 0)`,
    [ids.pollOption, ids.poll, '隔离测试候选项'],
  );
  await db.query(
    `INSERT INTO poll_votes
       (id, "householdId", "pollId", "optionId", "memberId")
     VALUES ($1, $2, $3, $4, $5)`,
    [ids.pollVote, ids.household, ids.poll, ids.pollOption, ids.member],
  );
  await db.query(
    `INSERT INTO notifications
       (id, "householdId", "recipientId", module, type, "sourceId", title, "targetPath")
     VALUES ($1, $2, $3, 'poll', 'poll_created', $4, $5, $6)`,
    [
      ids.pollNotification,
      ids.household,
      ids.member,
      ids.poll,
      '隔离测试投票通知',
      `/polls?pollId=${ids.poll}`,
    ],
  );
  await db.query(
    'INSERT INTO shopping_items (id, "householdId", date, "customName", source) VALUES ($1, $2, $3, $4, $5)',
    [ids.shoppingItem, ids.household, TEST_DATE, '隔离测试购物项', 'manual'],
  );
  await db.query(
    'INSERT INTO inventory_items (id, "householdId", name, category) VALUES ($1, $2, $3, $4)',
    [ids.inventoryItem, ids.household, '隔离测试库存', '其他'],
  );
  await db.query(
    `INSERT INTO storage_locations (id, "householdId", "parentId", kind, name) VALUES ($1, $2, NULL, 'room', $3)`,
    [ids.location, ids.household, '隔离测试位置'],
  );
  await db.query(
    `INSERT INTO media_titles
       (id, type, title, year, "dedupeKey")
     VALUES ($1, 'movie', $2, 2099, $3)`,
    [ids.mediaTitle, '隔离测试影片', `movie:2099:isolation-${ids.mediaTitle}`],
  );
  await db.query(
    `INSERT INTO media_external_refs
       (id, "mediaTitleId", provider, "mediaType", "externalId")
     VALUES ($1, $2, 'tmdb', 'movie', $3)`,
    [ids.mediaExternalRef, ids.mediaTitle, `isolation-${ids.mediaTitle}`],
  );
  await db.query(
    `INSERT INTO household_media
       (id, "householdId", "mediaTitleId", status, "scheduledFor", "createdById")
     VALUES ($1, $2, $3, 'scheduled', $4, $5)`,
    [ids.householdMedia, ids.household, ids.mediaTitle, TEST_DATE, ids.member],
  );
  await db.query(
    `INSERT INTO media_requests
       (id, "householdId", "householdMediaId", "connectorKey", season, status,
        "externalRequestId", "requestedById")
     VALUES ($1, $2, $3, 'moviepilot', 0, 'processing', $4, $5)`,
    [
      ids.mediaRequest,
      ids.household,
      ids.householdMedia,
      `isolation-${ids.mediaRequest}`,
      ids.member,
    ],
  );

  const anonymousMembers = await request('/members');
  assert(anonymousMembers.status === 401, '匿名请求不能枚举家庭成员');

  const login = await request('/auth/login', null, 'POST', {
    loginName: '爸爸',
    password: 'family1234',
  });
  assert(login.status === 201, '默认家庭账号登录成功');
  const defaultToken = login.body.data.token;
  const defaultHouseholdId = login.body.data.member.householdId;
  const members = await request('/members', defaultToken);
  const managedMembers = await request('/household/members', defaultToken);
  assert(members.status === 200 && members.body.data.length > 0, '登录后可读取本家庭成员');
  assert(
    members.body.data.every((member) => member.householdId !== ids.household) &&
      managedMembers.status === 200 &&
      managedMembers.body.data.every(
        (member) => member.householdId !== ids.household,
      ),
    '成员列表和管理目录不泄露其他家庭成员',
  );

  const foreignToken = signToken({
    sub: ids.account,
    accountId: ids.account,
    memberId: ids.member,
    householdId: ids.household,
    sid: ids.session,
    name: '隔离测试成员',
    role: 'member',
  });
  const moduleBaseline = await request('/system/modules', defaultToken);
  const foreignModuleBaseline = await request('/system/modules', foreignToken);
  const foreignAssetId = randomUUID();
  const foreignMaintenancePlanId = randomUUID();
  try {
    await db.query(`INSERT INTO home_assets (id,"householdId",name,category,"createdById") VALUES ($1,$2,'隔离资产','appliance',$3)`, [foreignAssetId, ids.household, ids.member]);
    await db.query(`INSERT INTO household_module_overrides (household_id,key,override,updated_by) VALUES ($1,'assets','off',$2)`, [ids.household, ids.member]);
    const localModules = await request('/system/modules', defaultToken);
    const foreignModules = await request('/system/modules', foreignToken);
    assert(JSON.stringify(localModules.body.data) === JSON.stringify(moduleBaseline.body.data), '其他家庭资产及 override 不改变本家庭任一模块状态');
    const assets = foreignModules.body.data.modules.find((row) => row.key === 'assets');
    assert(assets.hasData && assets.override === 'off', '普通成员 GET 能看到自己家庭 hasData 与 override');
    const rejected = await request('/system/modules/assets', foreignToken, 'PATCH', { override: 'on' });
    assert(rejected.status === 403, '普通成员不能覆盖家庭模块显示设置');
    await db.query('DELETE FROM household_module_overrides WHERE household_id=$1', [ids.household]);
    await db.query(
      `INSERT INTO maintenance_plans
         (id,"householdId","assetId",title,"frequencyDays","nextDueDate","createdById")
       VALUES ($1,$2,$3,'隔离维护',30,'2026-09-22',$4)`,
      [foreignMaintenancePlanId, ids.household, foreignAssetId, ids.member],
    );
    const frozen = { 'x-test-clock': '2026-09-21T04:00:00.000Z' };
    const localAttention = await request('/today/attention', defaultToken, 'GET', undefined, frozen);
    const foreignAttention = await request('/today/attention', foreignToken, 'GET', undefined, frozen);
    assert(
      localAttention.status === 200 &&
        !localAttention.body.data.items.some((item) => item.entity?.id === foreignAssetId) &&
        foreignAttention.status === 200 &&
        foreignAttention.body.data.items.some((item) => item.domain === 'assets' && item.entity?.id === foreignAssetId),
      '今天页留意条目不跨家庭泄露',
    );
  } finally {
    await db.query('DELETE FROM household_module_overrides WHERE household_id=$1', [ids.household]);
    await db.query('DELETE FROM maintenance_plans WHERE id=$1', [foreignMaintenancePlanId]);
    await db.query('DELETE FROM home_assets WHERE id=$1', [foreignAssetId]);
  }
  const foreignModuleAfter = await request('/system/modules', foreignToken);
  assert(JSON.stringify(foreignModuleAfter.body.data) === JSON.stringify(foreignModuleBaseline.body.data), '跨家庭夹具清理后恢复原有模块状态');

  const oldToken = signToken({
    sub: ids.account,
    accountId: ids.account,
    memberId: ids.member,
    householdId: ids.household,
    name: '旧令牌',
    role: 'member',
  });

  const defaultDishes = await request('/dishes', defaultToken);
  assert(
    defaultDishes.status === 200 &&
      defaultDishes.body.data.every((dish) => dish.householdId === defaultHouseholdId),
    '菜谱列表只返回当前家庭数据',
  );

  const defaultRecipes = await request('/recipes', defaultToken);
  assert(
    defaultRecipes.status === 200 &&
      defaultRecipes.body.data.every(
        (dish) => dish.householdId === defaultHouseholdId,
      ),
    '独立菜谱只返回当前家庭数据',
  );
  const crossRecipe = await request(`/recipes/${ids.dish}`, defaultToken);
  const crossVariant = await request(
    `/dishes/${ids.dish}/recipe-variants`,
    defaultToken,
    'POST',
    { name: '不应创建' },
  );
  assert(
    crossRecipe.status === 404 && crossVariant.status === 404,
    '不能读取或新增其他家庭的做法',
  );

  const defaultIngredients = await request('/ingredients', defaultToken);
  assert(
    defaultIngredients.status === 200 &&
      defaultIngredients.body.data.every(
        (ingredient) => ingredient.householdId === defaultHouseholdId,
      ),
    '食材列表只返回当前家庭数据',
  );

  const defaultInventory = await request('/inventory', defaultToken);
  assert(
    defaultInventory.status === 200 &&
      defaultInventory.body.data.every(
        (item) => item.householdId === defaultHouseholdId,
      ),
    '库存列表只返回当前家庭数据',
  );

  const defaultShopping = await request(
    `/shopping-list?date=${TEST_DATE}`,
    defaultToken,
  );
  assert(
    defaultShopping.status === 200 && defaultShopping.body.data.length === 0,
    '购物清单不读取其他家庭同日数据',
  );

  const defaultCounts = await request(
    `/menu-dates?start=${TEST_DATE}&end=${TEST_DATE}`,
    defaultToken,
  );
  assert(
    defaultCounts.status === 200 && defaultCounts.body.data.length === 0,
    '日历标记不统计其他家庭菜单',
  );

  const defaultCalendar = await request(
    `/calendar?start=${TEST_DATE}&end=${TEST_DATE}`,
    defaultToken,
  );
  assert(
    defaultCalendar.status === 200 &&
      defaultCalendar.body.data.every(
        (entry) =>
          entry.sourceId !== ids.calendarEvent &&
          entry.sourceId !== ids.task &&
          entry.sourceId !== ids.householdMedia,
      ),
    '统一日历不读取其他家庭事件、任务或观影安排',
  );

  const defaultMedia = await request('/media?status=all', defaultToken);
  const defaultMediaRequests = await request('/media/requests', defaultToken);
  assert(
    defaultMedia.status === 200 &&
      defaultMedia.body.data.every((entry) => entry.id !== ids.householdMedia) &&
      defaultMediaRequests.status === 200 &&
      defaultMediaRequests.body.data.every(
        (entry) => entry.id !== ids.mediaRequest,
      ),
    '家庭片单和订阅请求不读取其他家庭的观影记录',
  );

  const defaultTasks = await request(
    `/tasks?start=${TEST_DATE}&end=${TEST_DATE}`,
    defaultToken,
  );
  const defaultPolls = await request('/polls?status=all', defaultToken);
  const defaultNotifications = await request('/notifications', defaultToken);
  const defaultReminders = await request('/reminders?status=all', defaultToken);
  const defaultActivities = await request('/activities?limit=100', defaultToken);
  const defaultReminderSources = await request(
    `/reminder-sources?start=${TEST_DATE}&end=${TEST_DATE}`,
    defaultToken,
  );
  assert(
    defaultTasks.status === 200 &&
      defaultTasks.body.data.every((item) => item.taskId !== ids.task) &&
      defaultPolls.status === 200 &&
      defaultPolls.body.data.every((poll) => poll.id !== ids.poll) &&
      defaultNotifications.status === 200 &&
      defaultNotifications.body.data.every(
        (item) =>
          item.id !== ids.notification && item.id !== ids.pollNotification,
      ) &&
      defaultReminders.status === 200 &&
      defaultReminders.body.data.every((item) => item.id !== ids.reminder) &&
      defaultActivities.status === 200 &&
      defaultActivities.body.data.every(
        (item) => item.id !== `activity:${ids.activity}`,
      ) &&
      defaultReminderSources.status === 200 &&
      defaultReminderSources.body.data.every(
        (item) =>
          item.sourceId !== ids.calendarEvent &&
          item.sourceId !== ids.task &&
          item.sourceId !== ids.poll,
      ),
    '任务、投票、提醒、活动和通用通知只返回当前家庭数据',
  );

  const foreignMenu = await request(
    `/menus?date=${TEST_DATE}&mealType=dinner`,
    foreignToken,
  );
  assert(
    foreignMenu.status === 200 && foreignMenu.body.data.id === ids.menu,
    '第二个家庭可读取自己的菜单',
  );

  const crossDish = await request(
    `/dishes/${ids.dish}`,
    defaultToken,
    'PATCH',
    { note: '不应写入' },
  );
  assert(crossDish.status === 404, '不能修改其他家庭菜谱');

  const crossMenu = await request(
    `/menus/${ids.menu}/items`,
    defaultToken,
    'POST',
    { items: [{ dishId: defaultDishes.body.data[0].id }] },
  );
  assert(crossMenu.status === 404, '不能向其他家庭菜单点菜');

  const crossMenuItem = await request(
    `/menu-items/${ids.menuItem}`,
    defaultToken,
    'PATCH',
    { status: 'done' },
  );
  assert(crossMenuItem.status === 404, '不能更新其他家庭菜单项');

  const crossChef = await request(
    `/menus/${ids.menu}/chef`,
    defaultToken,
    'PATCH',
    { chefId: members.body.data[0].id },
  );
  const crossComplete = await request(
    `/menus/${ids.menu}/complete`,
    defaultToken,
    'POST',
  );
  const crossEvents = await request(
    `/menus/${ids.menu}/events`,
    defaultToken,
  );
  assert(
    crossChef.status === 404 &&
      crossComplete.status === 404 &&
      crossEvents.status === 404,
    '不能读取或操作其他家庭的主厨、历史和菜单锁定',
  );

  const foreignCalendar = await request(
    `/calendar?start=${TEST_DATE}&end=${TEST_DATE}`,
    foreignToken,
  );
  const crossCalendar = await request(
    `/calendar-events/${ids.calendarEvent}`,
    defaultToken,
    'PATCH',
    { title: '不应写入' },
  );
  assert(
    foreignCalendar.status === 200 &&
      foreignCalendar.body.data.some(
        (entry) => entry.sourceId === ids.calendarEvent,
      ) &&
      foreignCalendar.body.data.some((entry) => entry.sourceId === ids.task) &&
      foreignCalendar.body.data.some(
        (entry) => entry.sourceId === ids.householdMedia,
      ) &&
      crossCalendar.status === 404,
    '家庭事件、任务与观影排期只对所属家庭可见',
  );

  const foreignMedia = await request('/media?status=all', foreignToken);
  const foreignMediaRequests = await request('/media/requests', foreignToken);
  const crossMediaUpdate = await request(
    `/media/${ids.householdMedia}`,
    defaultToken,
    'PATCH',
    { status: 'watching' },
  );
  const crossMediaDelete = await request(
    `/media/${ids.householdMedia}`,
    defaultToken,
    'DELETE',
  );
  const crossMediaRequestRefresh = await request(
    `/media/requests/${ids.mediaRequest}/refresh`,
    defaultToken,
    'POST',
  );
  const crossMediaRequestCancel = await request(
    `/media/requests/${ids.mediaRequest}`,
    defaultToken,
    'DELETE',
  );
  const crossMediaPoll = await request('/polls', defaultToken, 'POST', {
    title: '不应关联其他家庭的影视',
    category: 'movie',
    options: [{ label: '想看' }, { label: '不看' }],
    sourceModule: 'media',
    sourceId: ids.householdMedia,
  });
  assert(
    foreignMedia.status === 200 &&
      foreignMedia.body.data.some((entry) => entry.id === ids.householdMedia) &&
      foreignMediaRequests.status === 200 &&
      foreignMediaRequests.body.data.some(
        (entry) => entry.id === ids.mediaRequest,
      ) &&
      crossMediaUpdate.status === 404 &&
      crossMediaDelete.status === 404 &&
      crossMediaRequestRefresh.status === 404 &&
      crossMediaRequestCancel.status === 404 &&
      crossMediaPoll.status === 404,
    '不能跨家庭读取、修改、删除观影片单、订阅请求或建立来源投票',
  );

  const foreignTasks = await request(
    `/tasks?start=${TEST_DATE}&end=${TEST_DATE}`,
    foreignToken,
  );
  const crossTask = await request(
    `/tasks/${ids.task}`,
    defaultToken,
    'PATCH',
    { title: '不应写入' },
  );
  const crossTaskInstance = await request(
    `/tasks/${ids.task}/instances/${TEST_DATE}`,
    defaultToken,
    'PATCH',
    { status: 'done' },
  );
  const crossGenericNotification = await request(
    `/notifications/${ids.notification}/read`,
    defaultToken,
    'PATCH',
  );
  assert(
    foreignTasks.status === 200 &&
      foreignTasks.body.data.some((item) => item.taskId === ids.task) &&
      crossTask.status === 404 &&
      crossTaskInstance.status === 404 &&
      crossGenericNotification.status === 404,
    '不能跨家庭读取、修改任务实例或处理通知',
  );

  const foreignPolls = await request('/polls?status=all', foreignToken);
  const crossPoll = await request(
    `/polls/${ids.poll}`,
    defaultToken,
    'PATCH',
    { title: '不应写入' },
  );
  const crossPollVote = await request(
    `/polls/${ids.poll}/votes`,
    defaultToken,
    'POST',
    { optionIds: [ids.pollOption] },
  );
  const crossPollClose = await request(
    `/polls/${ids.poll}/close`,
    defaultToken,
    'POST',
  );
  const crossPollNotification = await request(
    `/notifications/${ids.pollNotification}/read`,
    defaultToken,
    'PATCH',
  );
  assert(
    foreignPolls.status === 200 &&
      foreignPolls.body.data.some((poll) => poll.id === ids.poll) &&
      crossPoll.status === 404 &&
      crossPollVote.status === 404 &&
      crossPollClose.status === 404 &&
      crossPollNotification.status === 404,
    '不能跨家庭读取、修改、参与或结束投票及处理投票通知',
  );

  const foreignReminders = await request('/reminders?status=all', foreignToken);
  const crossReminderEdit = await request(
    `/reminders/${ids.reminder}`,
    defaultToken,
    'PATCH',
    { remindAt: '2199-12-30T13:00:00.000Z' },
  );
  const crossReminderCancel = await request(
    `/reminders/${ids.reminder}`,
    defaultToken,
    'DELETE',
  );
  const crossReminderCreate = await request(
    '/reminders',
    defaultToken,
    'POST',
    {
      sourceModule: 'calendar',
      sourceId: ids.calendarEvent,
      remindAt: '2199-12-30T13:00:00.000Z',
      recipientIds: [members.body.data[0].id],
    },
  );
  assert(
    foreignReminders.status === 200 &&
      foreignReminders.body.data.some((item) => item.id === ids.reminder) &&
      crossReminderEdit.status === 404 &&
      crossReminderCancel.status === 404 &&
      crossReminderCreate.status === 404,
    '提醒来源、列表、编辑和取消均遵守家庭边界',
  );

  const crossShopping = await request(
    `/shopping-items/${ids.shoppingItem}`,
    defaultToken,
    'PATCH',
    { checked: true },
  );
  assert(crossShopping.status === 404, '不能更新其他家庭购物项');

  const crossInventory = await request(
    `/inventory-items/${ids.inventoryItem}`,
    defaultToken,
    'PATCH',
    { quantity: 99 },
  );
  assert(crossInventory.status === 404, '不能更新其他家庭库存');

  // I1：位置字典按家庭隔离——看不到、搜不到、改不了、也不能拿来当自家东西的位置
  const ownItem = await request('/inventory-items', defaultToken, 'POST', {
    name: `隔离位置测试-${ids.location.slice(0, 6)}`, category: '其他', quantity: 0, unit: '个', lowStockThreshold: 0, restockQuantity: 1,
  });
  const defaultInventoryItemId = ownItem.body.data.id;
  const [ownLocations, locationSearch, crossLocationEdit, crossLocationContents, crossLocationUse] = await Promise.all([
    request('/locations?includeArchived=true', defaultToken),
    request(`/locations/search?q=${encodeURIComponent('隔离测试位置')}`, defaultToken),
    request(`/locations/${ids.location}`, defaultToken, 'PATCH', { name: '越界改名' }),
    request(`/locations/${ids.location}/contents`, defaultToken),
    request(`/inventory-items/${defaultInventoryItemId}`, defaultToken, 'PATCH', { defaultLocationId: ids.location }),
  ]);
  assert(
    !ownLocations.body.data.some((one) => one.id === ids.location) && locationSearch.body.data.length === 0 &&
      crossLocationEdit.status === 404 && crossLocationContents.status === 404 && crossLocationUse.status === 404,
    '位置字典遵守家庭边界：列表与搜索看不到其他家庭的位置，改名、看内容、引用为自家库存位置都是 404',
  );
  await request(`/inventory-items/${defaultInventoryItemId}`, defaultToken, 'DELETE');

  const oldSession = await request('/dishes', oldToken);
  assert(oldSession.status === 401, '缺少会话 ID 的旧令牌会失效');

  // H2a：事件通道按家庭隔离——本家庭的写入只推给本家庭的连接
  const localStream = await openEventStream(BASE, defaultToken);
  const foreignStream = await openEventStream(BASE, foreignToken);
  await Promise.all([
    localStream.waitFor((frame) => frame.event === 'hello', 2_000),
    foreignStream.waitFor((frame) => frame.event === 'hello', 2_000),
  ]);
  const localSince = localStream.frames.length;
  const foreignSince = foreignStream.frames.length;
  const isolatedItem = await request('/shopping-items', defaultToken, 'POST', {
    date: TEST_DATE,
    customName: '隔离事件测试',
    totalQty: 1,
    unit: '份',
  });
  const [localGot, foreignGot] = await Promise.all([
    localStream.waitFor((frame) => changedDomains(frame).includes('shopping'), 1_000, localSince),
    foreignStream.waitFor((frame) => frame.event === 'changed', 1_000, foreignSince),
  ]);
  localStream.close();
  foreignStream.close();
  if (isolatedItem.body?.data?.id) {
    await request(`/shopping-items/${isolatedItem.body.data.id}`, defaultToken, 'DELETE');
  }
  assert(
    localStream.status === 200 && foreignStream.status === 200 && localGot !== null && foreignGot === null,
    '事件通道只推本家庭：本家庭收到 shopping，其他家庭的连接收不到任何 changed',
  );

  // K3 周期账单：其他家庭的规则列不出、改不动、删不掉、「已付」不了；自家规则也不能挂到别人家的账户上
  const foreignFinance = { account: randomUUID(), category: randomUUID(), recurring: randomUUID() };
  await db.query(
    `INSERT INTO finance_accounts (id, "householdId", name, type, "openingBalance", "createdById") VALUES ($1, $2, '隔离家庭账户', 'cash', 0, $3)`,
    [foreignFinance.account, ids.household, ids.member],
  );
  await db.query(
    `INSERT INTO finance_categories (id, "householdId", name, kind, "createdById") VALUES ($1, $2, '隔离家庭分类', 'expense', $3)`,
    [foreignFinance.category, ids.household, ids.member],
  );
  await db.query(
    `INSERT INTO finance_recurring (id, "householdId", title, type, amount, "accountId", "categoryId", cadence, "anchorOn", "nextDueOn", "createdById", "updatedById")
     VALUES ($1, $2, '隔离家庭房租', 'expense', 100, $3, $4, 'monthly', $5, $5, $6, $6)`,
    [foreignFinance.recurring, ids.household, foreignFinance.account, foreignFinance.category, TEST_DATE, ids.member],
  );
  const ownCategories = await request('/finance/categories', defaultToken);
  const ownExpense = ownCategories.body.data.find((one) => one.kind === 'expense');
  const ownAccount = await request('/finance/accounts', defaultToken, 'POST', {
    name: `隔离测试账户-${randomUUID().slice(0, 6)}`,
    type: 'cash',
  });
  const ownRecurring = await request('/finance/recurring', defaultToken, 'POST', {
    title: '默认家庭物业费',
    type: 'expense',
    amount: 50,
    accountId: ownAccount.body.data.id,
    categoryId: ownExpense.id,
    cadence: 'monthly',
    anchorOn: TEST_DATE,
  });
  const ownRecurringList = await request('/finance/recurring', defaultToken);
  const foreignRecurringList = await request('/finance/recurring', foreignToken);
  const crossRecurring = await Promise.all([
    request(`/finance/recurring/${foreignFinance.recurring}`, defaultToken, 'PATCH', { amount: 1, expectedVersion: 1 }),
    request(`/finance/recurring/${foreignFinance.recurring}?expectedVersion=1`, defaultToken, 'DELETE'),
    request(`/finance/recurring/${foreignFinance.recurring}/pay`, defaultToken, 'POST', { dueOn: TEST_DATE }),
    request(`/finance/recurring/${ownRecurring.body.data.id}/pay`, foreignToken, 'POST', { dueOn: TEST_DATE }),
    request(`/finance/recurring/${foreignFinance.recurring}/retry`, defaultToken, 'POST'),
    request('/finance/recurring', defaultToken, 'POST', {
      title: '挂到别人家账户', type: 'expense', amount: 1, accountId: foreignFinance.account,
      categoryId: ownExpense.id, cadence: 'monthly', anchorOn: TEST_DATE,
    }),
  ]);
  await request(`/finance/recurring/${ownRecurring.body.data.id}?expectedVersion=${ownRecurring.body.data.version}`, defaultToken, 'DELETE');
  await request(`/finance/accounts/${ownAccount.body.data.id}`, defaultToken, 'PATCH', {
    isActive: false,
    expectedVersion: ownAccount.body.data.version,
  });
  assert(
    ownRecurring.status === 201 && ownRecurringList.status === 200 && foreignRecurringList.status === 200 &&
      !ownRecurringList.body.data.some((one) => one.id === foreignFinance.recurring) &&
      !foreignRecurringList.body.data.some((one) => one.id === ownRecurring.body.data.id) &&
      foreignRecurringList.body.data.some((one) => one.id === foreignFinance.recurring) &&
      crossRecurring.every((response) => response.status === 404),
    '周期账单只在本家庭：互相列不出；改、删、「已付」、重试别人家的都是 404，也不能挂到别人家的账户上',
  );
  // K4 信用卡：别人家今天到还款日、欠着钱的卡，不出现在本家庭的账户和留意里
  const foreignCard = randomUUID();
  const todayDay = Number(new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Shanghai' }).format(new Date()).slice(8, 10));
  await db.query(
    `INSERT INTO finance_accounts (id, "householdId", name, type, "openingBalance", "billingDay", "dueDay", "createdById")
     VALUES ($1, $2, '隔离家庭信用卡', 'credit', -500, 1, $3, $4)`,
    [foreignCard, ids.household, todayDay, ids.member],
  );
  const ownAccounts = await request('/finance/accounts?includeInactive=true', defaultToken);
  const ownAttention = await request('/today/attention', defaultToken);
  const foreignAttention = await request('/today/attention', foreignToken);
  assert(
    ownAccounts.status === 200 && !ownAccounts.body.data.some((one) => one.id === foreignCard) &&
      ownAttention.status === 200 && !ownAttention.body.data.items.some((item) => item.entity?.id === foreignCard) &&
      foreignAttention.status === 200 && foreignAttention.body.data.items.some((item) => item.kind === 'credit' && item.entity?.id === foreignCard),
    '信用卡只在本家庭：别人家欠着钱、今天还款的卡不出现在本家庭的账户和留意里（在它自己家里会出现）',
  );
  // K1 账单导入：别人家的批次看不到、选不了列、确认 / 放弃不了；也不能导进别人家的账户
  const importAccount = await request('/finance/accounts', defaultToken, 'POST', {
    name: `隔离导入账户-${randomUUID().slice(0, 6)}`,
    type: 'wechat',
  });
  const uploadStatement = async (token, accountId) => {
    const form = new FormData();
    form.append('source', 'csv');
    form.append('accountId', accountId);
    form.append('file', new Blob(['日期,金额,对方\n2026-09-01,12.50,隔离商户\n']), 'isolation.csv');
    const response = await fetch(`${BASE}/finance/imports`, { method: 'POST', headers: { Authorization: `Bearer ${token}` }, body: form });
    return { status: response.status, body: await response.json() };
  };
  const ownImport = await uploadStatement(defaultToken, importAccount.body.data.id);
  const foreignImport = await uploadStatement(foreignToken, foreignFinance.account);
  const crossImport = await Promise.all([
    uploadStatement(foreignToken, importAccount.body.data.id),
    uploadStatement(defaultToken, foreignFinance.account),
    request(`/finance/imports/${ownImport.body.data.id}`, foreignToken),
    request(`/finance/imports/${ownImport.body.data.id}/mapping`, foreignToken, 'POST', {
      columnMapping: { occurredOn: 0, amount: 1, merchant: 2, direction: null, note: null, externalId: null },
    }),
    request(`/finance/imports/${ownImport.body.data.id}/commit`, foreignToken, 'POST', { rows: [] }),
    request(`/finance/imports/${ownImport.body.data.id}`, foreignToken, 'DELETE'),
    request(`/finance/imports/${foreignImport.body.data.id}`, defaultToken, 'DELETE'),
  ]);
  await request(`/finance/imports/${ownImport.body.data.id}`, defaultToken, 'DELETE');
  await request(`/finance/imports/${foreignImport.body.data.id}`, foreignToken, 'DELETE');
  const ownImports = await request('/finance/imports', defaultToken);
  const foreignImports = await request('/finance/imports', foreignToken);
  await request(`/finance/accounts/${importAccount.body.data.id}`, defaultToken, 'PATCH', {
    isActive: false,
    expectedVersion: importAccount.body.data.version,
  });
  assert(
    ownImport.status === 201 && foreignImport.status === 201 && crossImport.every((response) => response.status === 404) &&
      ownImports.body.data.some((one) => one.id === ownImport.body.data.id) &&
      !ownImports.body.data.some((one) => one.id === foreignImport.body.data.id) &&
      foreignImports.body.data.some((one) => one.id === foreignImport.body.data.id) &&
      !foreignImports.body.data.some((one) => one.id === ownImport.body.data.id),
    '账单导入只在本家庭：导不进别人家的账户；别人家的批次看、选列、确认、放弃都是 404；导入记录互相列不出',
  );

  // K5 流水编辑：别人家的流水改不了、删不了，批量里也只会被跳过；按成员筛也筛不出别人家的
  const editAccount = await request('/finance/accounts', defaultToken, 'POST', {
    name: `隔离改账账户-${randomUUID().slice(0, 6)}`,
    type: 'cash',
  });
  const ownEntry = await request('/finance/transactions', defaultToken, 'POST', {
    type: 'expense', amount: 9, accountId: editAccount.body.data.id, categoryId: ownExpense.id,
    title: '默认家庭的一笔', occurredOn: new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Shanghai' }).format(new Date()),
    idempotencyKey: randomUUID(),
  });
  const crossEdit = await Promise.all([
    request(`/finance/transactions/${ownEntry.body.data.id}`, foreignToken, 'PATCH', { title: '隔离家庭改的' }),
    request(`/finance/transactions/${ownEntry.body.data.id}`, foreignToken, 'DELETE'),
    request('/finance/transactions/batch', foreignToken, 'POST', { ids: [ownEntry.body.data.id], action: 'delete' }),
    request('/finance/transactions/batch', foreignToken, 'POST', {
      ids: [ownEntry.body.data.id], action: 'account', accountId: editAccount.body.data.id,
    }),
    request(`/finance/transactions?memberId=${ownEntry.body.data.actorId}`, foreignToken),
  ]);
  const stillThere = await request(`/finance/transactions/${ownEntry.body.data.id}`, defaultToken, 'PATCH', { note: '还是我的' });
  const crossReconcile = await request(
    `/finance/accounts/${editAccount.body.data.id}/reconcile`,
    defaultToken,
    'POST',
    { actualBalance: 999, idempotencyKey: randomUUID() },
  );
  // foreignOwner 在下方建立后再测跨家庭 reconcile 404；这里先用 foreignToken 验 403，再用 defaultToken 验别人家账户 404
  const foreignMemberReconcile = await request(
    `/finance/accounts/${editAccount.body.data.id}/reconcile`,
    foreignToken,
    'POST',
    { actualBalance: 999, idempotencyKey: randomUUID() },
  );
  const foreignExport = await fetch(`${BASE}/finance/export/beancount`, {
    headers: { Authorization: `Bearer ${foreignToken}` },
  });
  const foreignBeanText = await foreignExport.text();
  await request(`/finance/transactions/${ownEntry.body.data.id}`, defaultToken, 'DELETE');
  await request(`/finance/accounts/${editAccount.body.data.id}`, defaultToken, 'PATCH', {
    isActive: false,
    expectedVersion: editAccount.body.data.version,
  });
  assert(
    ownEntry.status === 201 && crossEdit[0].status === 404 && crossEdit[1].status === 404 &&
      crossEdit[2].status === 201 && crossEdit[2].body.data.done === 0 && crossEdit[2].body.data.skipped[0]?.reason === '财务流水不存在' &&
      crossEdit[3].status === 404 && crossEdit[4].status === 200 && crossEdit[4].body.data.length === 0 &&
      stillThere.status === 200 && stillThere.body.data.title === '默认家庭的一笔' &&
      crossReconcile.status === 201 && foreignMemberReconcile.status === 403 &&
      foreignExport.status === 200 && !foreignBeanText.includes('默认家庭的一笔') && !foreignBeanText.includes(editAccount.body.data.name),
    '流水编辑与账本导出只在本家庭：别人家的流水改、删 404；别人家导出 Beancount 不含本家庭账户与流水',
  );

  // J2 助理原话：两边各记一条，互相列不出、删不掉
  const foreignUtterance = await request('/assistant/utterances', foreignToken, 'POST', {
    clientId: randomUUID(), text: '隔离家庭的原话', source: 'command_palette', outcome: 'no_match',
  });
  const localUtterance = await request('/assistant/utterances', defaultToken, 'POST', {
    clientId: randomUUID(), text: '默认家庭的原话', source: 'command_palette', outcome: 'no_match',
  });
  const localUtterances = await request('/assistant/utterances?limit=200', defaultToken);
  const foreignUtterances = await request('/assistant/utterances?limit=200', foreignToken);
  const crossUtteranceDelete = await request(`/assistant/utterances/${localUtterance.body.data.id}`, foreignToken, 'DELETE');
  await request(`/assistant/utterances/${localUtterance.body.data.id}`, defaultToken, 'DELETE');
  await db.query('DELETE FROM assistant_utterances WHERE id = $1', [foreignUtterance.body.data.id]);
  assert(
    foreignUtterance.status === 201 && localUtterance.status === 201 &&
      !localUtterances.body.data.items.some((item) => item.id === foreignUtterance.body.data.id) &&
      !foreignUtterances.body.data.items.some((item) => item.id === localUtterance.body.data.id) &&
      crossUtteranceDelete.status === 404,
    '助理原话只在本家庭：两边互相列不出，别人家的删不掉',
  );

  // M5-E 外部访问：普通成员无权限返回 403；非首户创建者未建覆盖行时处于 restricted、查设备明细返回 403、删设置返回 404
  const foreignMemberEa = await Promise.all([
    request('/external-access/settings', foreignToken),
    request('/external-access/overview', foreignToken),
    request('/external-access/devices', foreignToken),
    request('/external-access/devices/dev-server-1', foreignToken),
    request('/external-access/settings', foreignToken, 'DELETE'),
  ]);
  assert(
    foreignMemberEa.every((response) => response.status === 403),
    '外部访问隔离：其他家庭普通成员访问管理接口全部返回 403',
  );
  const foreignOwnerAccountId = randomUUID();
  const foreignOwnerMemberId = randomUUID();
  const foreignOwnerSessionId = randomUUID();
  try {
    await db.query(
      `INSERT INTO accounts
         (id, "loginName", "loginNameNormalized", "passwordHash")
       VALUES ($1, $2, $3, $4)`,
      [
        foreignOwnerAccountId,
        '隔离测试户主账号',
        `isolation-owner-${foreignOwnerAccountId}`,
        FIXTURE_PASSWORD_HASH,
      ],
    );
    await db.query(
      'INSERT INTO members (id, "householdId", "accountId", name, "avatarEmoji", role) VALUES ($1, $2, $3, $4, $5, $6)',
      [foreignOwnerMemberId, ids.household, foreignOwnerAccountId, '隔离测试户主', 'O', 'owner'],
    );
    await db.query(
      `INSERT INTO auth_sessions
         (id, "householdId", "accountId", "memberId", "refreshTokenHash", "roleSnapshot",
          "credentialSnapshot", "expiresAt")
       VALUES ($1, $2, $3, $4, $5, 'owner', $6, now() + interval '10 minutes')`,
      [
        foreignOwnerSessionId,
        ids.household,
        foreignOwnerAccountId,
        foreignOwnerMemberId,
        sha256('isolation-owner-refresh-token'),
        FIXTURE_CREDENTIAL_SNAPSHOT,
      ],
    );
    const foreignOwnerToken = signToken({
      sub: foreignOwnerAccountId,
      accountId: foreignOwnerAccountId,
      memberId: foreignOwnerMemberId,
      householdId: ids.household,
      sid: foreignOwnerSessionId,
      name: '隔离测试户主',
      role: 'owner',
    });
    const foreignEaSettings = await request('/external-access/settings', foreignOwnerToken);
    const foreignEaOverview = await request('/external-access/overview', foreignOwnerToken);
    const foreignEaDevices = await request('/external-access/devices', foreignOwnerToken);
    const foreignEaDeviceDetail = await request('/external-access/devices/dev-server-1', foreignOwnerToken);
    const foreignEaDelete = await request('/external-access/settings', foreignOwnerToken, 'DELETE');
    assert(
      foreignEaSettings.status === 200 &&
        foreignEaSettings.body.data.accessScope === 'restricted' &&
        foreignEaSettings.body.data.configured === false &&
        foreignEaOverview.status === 200 &&
        foreignEaOverview.body.data.accessScope === 'restricted' &&
        foreignEaOverview.body.data.devices.length === 0 &&
        foreignEaDevices.status === 200 &&
        foreignEaDevices.body.data.devices.length === 0 &&
        foreignEaDeviceDetail.status === 403 &&
        foreignEaDelete.status === 404,
      '外部访问隔离：其他家庭创建者未配置覆盖时处于 restricted，查设备明细返回 403，删设置返回 404',
    );
  } finally {
    await db.query('DELETE FROM auth_sessions WHERE id = $1', [foreignOwnerSessionId]);
    await db.query('DELETE FROM members WHERE id = $1', [foreignOwnerMemberId]);
    await db.query('DELETE FROM accounts WHERE id = $1', [foreignOwnerAccountId]);
  }

  console.log('\n家庭数据隔离测试全部通过');
} finally {
  await db.query('DELETE FROM integrations WHERE "householdId" = $1', [ids.household]);
  await db.query('DELETE FROM reminders WHERE id = $1', [ids.reminder]);
  await db.query('DELETE FROM notifications WHERE id = $1', [ids.pollNotification]);
  await db.query('DELETE FROM notifications WHERE id = $1', [ids.notification]);
  await db.query('DELETE FROM poll_votes WHERE id = $1', [ids.pollVote]);
  await db.query('DELETE FROM poll_options WHERE id = $1', [ids.pollOption]);
  await db.query('DELETE FROM polls WHERE id = $1', [ids.poll]);
  await db.query('DELETE FROM household_task_instances WHERE id = $1', [
    ids.taskInstance,
  ]);
  await db.query('DELETE FROM household_tasks WHERE id = $1', [ids.task]);
  await db.query('DELETE FROM calendar_events WHERE id = $1', [ids.calendarEvent]);
  await db.query('DELETE FROM menu_events WHERE id = $1', [ids.menuEvent]);
  await db.query('DELETE FROM menu_items WHERE id = $1', [ids.menuItem]);
  await db.query('DELETE FROM shopping_items WHERE "householdId" = $1', [ids.household]);
  await db.query('DELETE FROM inventory_items WHERE "householdId" = $1', [ids.household]);
  await db.query('DELETE FROM storage_locations WHERE "householdId" = $1', [ids.household]);
  await db.query('DELETE FROM media_requests WHERE id = $1', [ids.mediaRequest]);
  await db.query('DELETE FROM household_media WHERE id = $1', [ids.householdMedia]);
  await db.query('DELETE FROM media_external_refs WHERE id = $1', [ids.mediaExternalRef]);
  await db.query('DELETE FROM media_titles WHERE id = $1', [ids.mediaTitle]);
  await db.query('DELETE FROM menus WHERE "householdId" = $1', [ids.household]);
  await db.query('DELETE FROM dish_ingredients WHERE "dishId" = $1', [ids.dish]);
  await db.query('DELETE FROM dishes WHERE "householdId" = $1', [ids.household]);
  await db.query('DELETE FROM ingredients WHERE "householdId" = $1', [ids.household]);
  await db.query('DELETE FROM finance_imports WHERE "householdId" = $1', [ids.household]);
  await db.query('DELETE FROM finance_merchant_rules WHERE "householdId" = $1', [ids.household]);
  await db.query('DELETE FROM finance_recurring WHERE "householdId" = $1', [ids.household]);
  await db.query('DELETE FROM finance_categories WHERE "householdId" = $1', [ids.household]);
  await db.query('DELETE FROM finance_accounts WHERE "householdId" = $1', [ids.household]);
  await db.query('DELETE FROM auth_sessions WHERE "householdId" = $1', [ids.household]);
  await db.query('DELETE FROM members WHERE "householdId" = $1', [ids.household]);
  await db.query('DELETE FROM households WHERE id = $1', [ids.household]);
  await db.query('DELETE FROM accounts WHERE id = $1', [ids.account]);
  await db.end();
}
