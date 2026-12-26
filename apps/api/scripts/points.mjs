import { randomUUID } from 'node:crypto';
import pg from 'pg';

const { Client } = pg;
const BASE = process.env.API_URL || 'http://127.0.0.1:3100';
const PASSWORD = process.env.SEED_ACCOUNT_PASSWORD || 'family1234';
const TASK_DATE = '2199-12-18';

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
  const json = text ? JSON.parse(text) : null;
  return { status: response.status, data: json?.data, error: json?.error };
}

async function login(loginName) {
  const response = await request('/auth/login', null, 'POST', {
    loginName,
    password: PASSWORD,
  });
  assert(response.status === 201, `${loginName}可以登录积分模块`);
  return response.data;
}

async function balance(token, memberId) {
  const response = await request('/points/accounts', token);
  return response.data.find((account) => account.memberId === memberId)?.balance;
}

const db = new Client({
  host: process.env.DB_HOST || '127.0.0.1',
  port: Number(process.env.DB_PORT || 5433),
  user: process.env.DB_USER || 'family',
  password: process.env.DB_PASSWORD || 'family123',
  database: process.env.DB_NAME || 'family_app',
});

await db.connect();
const other = {
  householdId: randomUUID(),
  memberId: randomUUID(),
  rewardId: randomUUID(),
};

try {
  const owner = await login('爸爸');
  const member = await login('妈妈');

  console.log('1. 积分账户、权限、幂等与并发');
  const accounts = await request('/points/accounts', member.accessToken);
  assert(
    accounts.status === 200 &&
      accounts.data.length === 2 &&
      accounts.data.every((account) => account.balance === 0),
    '首次读取为家庭成员建立零余额账户',
  );

  const forbiddenAdjustment = await request(
    '/points/adjustments',
    member.accessToken,
    'POST',
    {
      memberId: member.member.id,
      delta: 100,
      idempotencyKey: randomUUID(),
    },
  );
  const forbiddenReward = await request('/rewards', member.accessToken, 'POST', {
    name: '不应创建的奖励',
    cost: 1,
  });
  assert(
    forbiddenAdjustment.status === 403 && forbiddenReward.status === 403,
    '普通成员不能调整积分或维护奖励目录',
  );

  const grantKey = randomUUID();
  const grantBody = {
    memberId: member.member.id,
    delta: 120,
    note: '积分回归初始发放',
    idempotencyKey: grantKey,
  };
  const grant = await request(
    '/points/adjustments',
    owner.accessToken,
    'POST',
    grantBody,
  );
  const duplicateGrant = await request(
    '/points/adjustments',
    owner.accessToken,
    'POST',
    grantBody,
  );
  const conflictingGrant = await request(
    '/points/adjustments',
    owner.accessToken,
    'POST',
    { ...grantBody, delta: 121 },
  );
  assert(
    grant.status === 201 &&
      duplicateGrant.status === 201 &&
      duplicateGrant.data.id === grant.data.id &&
      conflictingGrant.status === 409 &&
      (await balance(owner.accessToken, member.member.id)) === 120,
    '重复幂等键只发放一次且拒绝不同载荷复用',
  );

  const concurrentKey = randomUUID();
  const concurrentBody = {
    memberId: member.member.id,
    delta: 10,
    note: '并发幂等发放',
    idempotencyKey: concurrentKey,
  };
  const concurrent = await Promise.all([
    request('/points/adjustments', owner.accessToken, 'POST', concurrentBody),
    request('/points/adjustments', owner.accessToken, 'POST', concurrentBody),
  ]);
  assert(
    concurrent.every((item) => item.status === 201) &&
      concurrent[0].data.id === concurrent[1].data.id &&
      (await balance(owner.accessToken, member.member.id)) === 130,
    '并发重复请求由幂等锁合并为一笔积分流水',
  );

  console.log('2. 奖励兑换、审批、退回与余额不足');
  const reward = await request('/rewards', owner.accessToken, 'POST', {
    name: `积分回归奖励-${randomUUID().slice(0, 8)}`,
    description: '用于验证兑换完整状态机',
    imageUrl: '/uploads/reward-cover-demo.png',
    cost: 40,
  });
  const badImageReward = await request('/rewards', owner.accessToken, 'POST', {
    name: `非法图片奖励-${randomUUID().slice(0, 8)}`,
    imageUrl: 'javascript:alert(1)',
    cost: 10,
  });
  const expensive = await request('/rewards', owner.accessToken, 'POST', {
    name: `高积分奖励-${randomUUID().slice(0, 8)}`,
    cost: 1000,
  });
  assert(
    reward.status === 201 &&
      reward.data.imageUrl === '/uploads/reward-cover-demo.png' &&
      badImageReward.status === 400 &&
      expensive.status === 201 &&
      expensive.data.imageUrl === null,
    '管理员可以创建带图片的家庭奖励且非法图片链接被拒绝',
  );
  const clearedImage = await request(
    `/rewards/${expensive.data.id}`,
    owner.accessToken,
    'PATCH',
    { imageUrl: '/uploads/temp-reward.jpg' },
  );
  const removedImage = await request(
    `/rewards/${expensive.data.id}`,
    owner.accessToken,
    'PATCH',
    { imageUrl: null },
  );
  assert(
    clearedImage.status === 200 &&
      clearedImage.data.imageUrl === '/uploads/temp-reward.jpg' &&
      removedImage.status === 200 &&
      removedImage.data.imageUrl === null,
    '管理员可以更换或清空家庭奖励图片',
  );

  // 以下三条守的是请求校验管道（points 已从 class-validator DTO 换成契约 schema）。
  const emptyKey = await request(
    `/rewards/${reward.data.id}/redemptions`,
    member.accessToken,
    'POST',
    { idempotencyKey: '' },
  );
  assert(
    emptyKey.status === 400,
    '空幂等键被请求校验拒绝（契约 min(1)，原 DTO 只限了最大长度）',
  );

  const badDecision = await request(
    `/reward-redemptions/${randomUUID()}/decision`,
    owner.accessToken,
    'POST',
    { decision: '再想想', idempotencyKey: randomUUID() },
  );
  assert(badDecision.status === 400, '未知审批动作被请求校验拒绝');

  // rewardsQuery 用 .catch(undefined) 保住了原来的容忍：非 true/false 不报错，按"不含停用项"处理
  const looseFlag = await request('/rewards?includeInactive=yes', owner.accessToken);
  assert(
    looseFlag.status === 200 &&
      looseFlag.data.every((item) => item.isActive),
    '奖励目录对无法识别的 includeInactive 仍按不含停用项处理',
  );

  const redeemKey = randomUUID();
  const redemption = await request(
    `/rewards/${reward.data.id}/redemptions`,
    member.accessToken,
    'POST',
    { note: '第一次兑换', idempotencyKey: redeemKey },
  );
  const duplicateRedemption = await request(
    `/rewards/${reward.data.id}/redemptions`,
    member.accessToken,
    'POST',
    { note: '第一次兑换', idempotencyKey: redeemKey },
  );
  const insufficient = await request(
    `/rewards/${expensive.data.id}/redemptions`,
    member.accessToken,
    'POST',
    { idempotencyKey: randomUUID() },
  );
  assert(
    redemption.status === 201 &&
      redemption.data.status === 'pending' &&
      duplicateRedemption.data.id === redemption.data.id &&
      insufficient.status === 400 &&
      (await balance(member.accessToken, member.member.id)) === 90,
    '兑换申请立即扣分、重复申请不重复扣分且余额不足被拒绝',
  );

  const decisionKey = randomUUID();
  const approved = await request(
    `/reward-redemptions/${redemption.data.id}/decision`,
    owner.accessToken,
    'POST',
    { decision: 'approve', note: '回归确认通过', idempotencyKey: decisionKey },
  );
  const duplicateDecision = await request(
    `/reward-redemptions/${redemption.data.id}/decision`,
    owner.accessToken,
    'POST',
    { decision: 'approve', note: '回归确认通过', idempotencyKey: decisionKey },
  );
  const conflictingDecision = await request(
    `/reward-redemptions/${redemption.data.id}/decision`,
    owner.accessToken,
    'POST',
    { decision: 'reject', idempotencyKey: randomUUID() },
  );
  assert(
    approved.status === 201 &&
      duplicateDecision.status === 201 &&
      duplicateDecision.data.status === 'approved' &&
      conflictingDecision.status === 409 &&
      (await balance(member.accessToken, member.member.id)) === 90,
    '审批操作幂等且已确认兑换不会重复扣分或改判',
  );

  const reversed = await request(
    `/reward-redemptions/${redemption.data.id}/reverse`,
    owner.accessToken,
    'POST',
    { note: '管理员撤销履约', idempotencyKey: randomUUID() },
  );
  assert(
    reversed.status === 201 &&
      reversed.data.status === 'reversed' &&
      (await balance(member.accessToken, member.member.id)) === 130,
    '管理员撤销已确认兑换并通过反向流水退回积分',
  );

  const rejectedRequest = await request(
    `/rewards/${reward.data.id}/redemptions`,
    member.accessToken,
    'POST',
    { idempotencyKey: randomUUID() },
  );
  const rejected = await request(
    `/reward-redemptions/${rejectedRequest.data.id}/decision`,
    owner.accessToken,
    'POST',
    { decision: 'reject', note: '本次不批准', idempotencyKey: randomUUID() },
  );
  const cancelledRequest = await request(
    `/rewards/${reward.data.id}/redemptions`,
    member.accessToken,
    'POST',
    { idempotencyKey: randomUUID() },
  );
  const cancelled = await request(
    `/reward-redemptions/${cancelledRequest.data.id}/cancel`,
    member.accessToken,
    'POST',
    { note: '申请人主动取消', idempotencyKey: randomUUID() },
  );
  assert(
    rejected.status === 201 &&
      rejected.data.status === 'rejected' &&
      cancelled.status === 201 &&
      cancelled.data.status === 'cancelled' &&
      (await balance(member.accessToken, member.member.id)) === 130,
    '拒绝和申请人取消都会写反向流水并完整退回积分',
  );

  const memberRedemptions = await request('/reward-redemptions', member.accessToken);
  const notifications = await request('/notifications?includeRead=true', member.accessToken);
  assert(
    memberRedemptions.data.every((item) => item.memberId === member.member.id) &&
      notifications.data.some(
        (item) => item.module === 'points' && item.sourceId === redemption.data.id,
      ),
    '成员只能读取自己的兑换且能收到审批状态通知',
  );

  // 库存上限与每人每周限兑：兑完阻断、取消恢复库存、每周上限生效、拒绝恢复余额与库存
  const limitedReward = await request('/rewards', owner.accessToken, 'POST', {
    name: `限量限兑奖励-${randomUUID().slice(0, 8)}`,
    cost: 5,
    stock: 1,
    weeklyLimitPerMember: 1,
  });
  const firstLimited = await request(
    `/rewards/${limitedReward.data.id}/redemptions`,
    member.accessToken,
    'POST',
    { note: '测试库存扣减', idempotencyKey: randomUUID() },
  );
  const soldOutAttempt = await request(
    `/rewards/${limitedReward.data.id}/redemptions`,
    member.accessToken,
    'POST',
    { idempotencyKey: randomUUID() },
  );
  const cancelledLimited = await request(
    `/reward-redemptions/${firstLimited.data.id}/cancel`,
    member.accessToken,
    'POST',
    { note: '取消后退回库存', idempotencyKey: randomUUID() },
  );
  const afterCancelRewards = await request('/rewards', member.accessToken);
  const restoredLimited = afterCancelRewards.data.find(
    (item) => item.id === limitedReward.data.id,
  );
  const secondLimited = await request(
    `/rewards/${limitedReward.data.id}/redemptions`,
    member.accessToken,
    'POST',
    { note: '再次兑换消耗库存', idempotencyKey: randomUUID() },
  );
  const restockedLimited = await request(
    `/rewards/${limitedReward.data.id}`,
    owner.accessToken,
    'PATCH',
    { stock: 3 },
  );
  const weeklyBlocked = await request(
    `/rewards/${limitedReward.data.id}/redemptions`,
    member.accessToken,
    'POST',
    { idempotencyKey: randomUUID() },
  );
  const rejectedLimited = await request(
    `/reward-redemptions/${secondLimited.data.id}/decision`,
    owner.accessToken,
    'POST',
    { decision: 'reject', note: '恢复测试余额', idempotencyKey: randomUUID() },
  );
  assert(
    limitedReward.status === 201 &&
      limitedReward.data.stock === 1 &&
      limitedReward.data.weeklyLimitPerMember === 1 &&
      firstLimited.status === 201 &&
      soldOutAttempt.status === 400 &&
      cancelledLimited.status === 201 &&
      restoredLimited?.stock === 1 &&
      secondLimited.status === 201 &&
      restockedLimited.status === 200 &&
      weeklyBlocked.status === 400 &&
      rejectedLimited.status === 201 &&
      (await balance(member.accessToken, member.member.id)) === 130,
    '奖励库存兑完阻断、取消或拒绝自动回补库存，且每人每周限兑次数生效',
  );

  console.log('3. 任务积分、恢复冲销与管理员配置边界');
  const forbiddenPointTask = await request('/tasks', member.accessToken, 'POST', {
    title: '普通成员不应配置积分',
    startsOn: TASK_DATE,
    recurrence: 'once',
    rewardPoints: 10,
  });
  const task = await request('/tasks', owner.accessToken, 'POST', {
    title: '积分免审回归任务',
    startsOn: TASK_DATE,
    recurrence: 'once',
    defaultAssigneeId: member.member.id,
    rewardPoints: 30,
    requiresPointsApproval: false,
  });
  const completed = await request(
    `/tasks/${task.data.id}/instances/${TASK_DATE}`,
    member.accessToken,
    'PATCH',
    { status: 'done' },
  );
  const duplicateComplete = await request(
    `/tasks/${task.data.id}/instances/${TASK_DATE}`,
    member.accessToken,
    'PATCH',
    { status: 'done' },
  );
  assert(
    forbiddenPointTask.status === 403 &&
      task.status === 201 &&
      task.data.requiresPointsApproval === false &&
      completed.data.pointsAwarded === true &&
      duplicateComplete.data.pointsAwarded === true &&
      (await balance(member.accessToken, member.member.id)) === 160,
    '只有管理员可配置任务积分且免审任务重复完成不会重复发放',
  );
  const restored = await request(
    `/tasks/${task.data.id}/instances/${TASK_DATE}`,
    member.accessToken,
    'PATCH',
    { status: 'pending' },
  );
  const completedAgain = await request(
    `/tasks/${task.data.id}/instances/${TASK_DATE}`,
    member.accessToken,
    'PATCH',
    { status: 'done' },
  );
  assert(
    restored.status === 200 &&
      restored.data.pointsAwarded === false &&
      completedAgain.status === 200 &&
      completedAgain.data.pointsAwarded === true &&
      (await balance(member.accessToken, member.member.id)) === 160,
    '恢复任务冲销积分，再次真实完成产生新版本流水',
  );

  const APPROVAL_TASK_DATE = '2199-12-19';
  const approvalTask = await request('/tasks', owner.accessToken, 'POST', {
    title: '需确认积分任务',
    startsOn: APPROVAL_TASK_DATE,
    recurrence: 'once',
    defaultAssigneeId: member.member.id,
    rewardPoints: 25,
  });
  const submittedOnce = await request(
    `/tasks/${approvalTask.data.id}/instances/${APPROVAL_TASK_DATE}`,
    member.accessToken,
    'PATCH',
    { status: 'done' },
  );
  const pendingApprovals1 = await request(
    '/task-points-approvals?status=pending',
    owner.accessToken,
  );
  const firstApproval = pendingApprovals1.data.find(
    (item) => item.taskId === approvalTask.data.id,
  );
  const forbiddenApprove = await request(
    `/task-points-approvals/${firstApproval.id}/decision`,
    member.accessToken,
    'POST',
    { decision: 'approve', idempotencyKey: randomUUID() },
  );
  assert(
    approvalTask.status === 201 &&
      approvalTask.data.requiresPointsApproval === true &&
      submittedOnce.data.pointsAwarded === false &&
      submittedOnce.data.pointsApprovalStatus === 'pending' &&
      Boolean(firstApproval) &&
      forbiddenApprove.status === 403 &&
      (await balance(member.accessToken, member.member.id)) === 160,
    '默认积分任务打卡后进入待确认且不直接加分，普通成员不能自行审批',
  );

  // 审批前成员取消打卡 -> 审批单变为 cancelled，余额不变
  const uncheckedPending = await request(
    `/tasks/${approvalTask.data.id}/instances/${APPROVAL_TASK_DATE}`,
    member.accessToken,
    'PATCH',
    { status: 'pending' },
  );
  const cancelledApprovals = await request(
    '/task-points-approvals?status=cancelled',
    member.accessToken,
  );
  assert(
    uncheckedPending.status === 200 &&
      uncheckedPending.data.pointsApprovalStatus === null &&
      cancelledApprovals.data.some((item) => item.id === firstApproval.id) &&
      (await balance(member.accessToken, member.member.id)) === 160,
    '成员在管理员确认前取消打卡会将待确认记录取消',
  );

  // 重新打卡（附带完成凭证照片）后管理员填原因退回 -> 任务实例退回 pending 并清空实例照片以便重做
  await request(
    `/tasks/${approvalTask.data.id}/instances/${APPROVAL_TASK_DATE}`,
    member.accessToken,
    'PATCH',
    { status: 'done', proofImageUrl: '/uploads/task-proof-demo.jpg' },
  );
  const secondApproval = (
    await request('/task-points-approvals?status=pending', owner.accessToken)
  ).data.find((item) => item.taskId === approvalTask.data.id);
  const rejectedTask = await request(
    `/task-points-approvals/${secondApproval.id}/decision`,
    owner.accessToken,
    'POST',
    { decision: 'reject', note: '垃圾袋还没换新', idempotencyKey: randomUUID() },
  );
  const listedAfterReject = await request(
    `/tasks?start=${APPROVAL_TASK_DATE}&end=${APPROVAL_TASK_DATE}`,
    member.accessToken,
  );
  const rejectedOccurrence = listedAfterReject.data.find(
    (item) => item.taskId === approvalTask.data.id,
  );
  assert(
    secondApproval?.proofImageUrl === '/uploads/task-proof-demo.jpg' &&
      rejectedTask.status === 201 &&
      rejectedTask.data.status === 'rejected' &&
      rejectedTask.data.decisionNote === '垃圾袋还没换新' &&
      rejectedTask.data.proofImageUrl === '/uploads/task-proof-demo.jpg' &&
      rejectedOccurrence?.status === 'pending' &&
      rejectedOccurrence?.pointsApprovalStatus === 'rejected' &&
      rejectedOccurrence?.proofImageUrl === null &&
      (await balance(member.accessToken, member.member.id)) === 160,
    '打卡支持附带凭证照片，管理员退回保留历史照片与退回原因并将任务重置为待办',
  );

  // 重做后再次打卡 -> 管理员幂等确认发放 -> 取消完成时冲销并标为 reversed
  await request(
    `/tasks/${approvalTask.data.id}/instances/${APPROVAL_TASK_DATE}`,
    member.accessToken,
    'PATCH',
    { status: 'done' },
  );
  const thirdApproval = (
    await request('/task-points-approvals?status=pending', owner.accessToken)
  ).data.find((item) => item.taskId === approvalTask.data.id);
  const approveTaskKey = randomUUID();
  const approvedTask = await request(
    `/task-points-approvals/${thirdApproval.id}/decision`,
    owner.accessToken,
    'POST',
    { decision: 'approve', note: '干净利落', idempotencyKey: approveTaskKey },
  );
  const duplicateApproveTask = await request(
    `/task-points-approvals/${thirdApproval.id}/decision`,
    owner.accessToken,
    'POST',
    { decision: 'approve', note: '干净利落', idempotencyKey: approveTaskKey },
  );
  assert(
    approvedTask.status === 201 &&
      approvedTask.data.status === 'approved' &&
      duplicateApproveTask.status === 201 &&
      duplicateApproveTask.data.creditLedgerId === approvedTask.data.creditLedgerId &&
      (await balance(member.accessToken, member.member.id)) === 185,
    '管理员确认后才真正发放任务积分且重复幂等键不重复发分',
  );
  const reversedApprovedTask = await request(
    `/tasks/${approvalTask.data.id}/instances/${APPROVAL_TASK_DATE}`,
    owner.accessToken,
    'PATCH',
    { status: 'pending' },
  );
  const reversedApprovals = await request(
    '/task-points-approvals?status=reversed',
    owner.accessToken,
  );
  assert(
    reversedApprovedTask.status === 200 &&
      reversedApprovedTask.data.pointsAwarded === false &&
      reversedApprovals.data.some((item) => item.id === thirdApproval.id) &&
      (await balance(member.accessToken, member.member.id)) === 160,
    '已确认发分的任务被恢复待办时写反向流水冲销积分并标为已撤销',
  );

  // 管理员本人打卡自己的积分任务：即使开启需确认，本人完成也自动免审直接到账，恢复待办正常冲销
  const SELF_TASK_DATE = '2199-12-20';
  const managerSelfTask = await request('/tasks', owner.accessToken, 'POST', {
    title: '管理员本人免审任务',
    startsOn: SELF_TASK_DATE,
    recurrence: 'once',
    defaultAssigneeId: owner.member.id,
    rewardPoints: 15,
    requiresPointsApproval: true,
  });
  const managerSelfDone = await request(
    `/tasks/${managerSelfTask.data.id}/instances/${SELF_TASK_DATE}`,
    owner.accessToken,
    'PATCH',
    { status: 'done' },
  );
  const pendingForSelf = (
    await request('/task-points-approvals?status=pending', owner.accessToken)
  ).data.find((item) => item.taskId === managerSelfTask.data.id);
  const ownerBalanceAfterSelf = await balance(owner.accessToken, owner.member.id);
  const managerSelfUndo = await request(
    `/tasks/${managerSelfTask.data.id}/instances/${SELF_TASK_DATE}`,
    owner.accessToken,
    'PATCH',
    { status: 'pending' },
  );
  assert(
    managerSelfTask.status === 201 &&
      managerSelfDone.status === 200 &&
      managerSelfDone.data.pointsAwarded === true &&
      managerSelfDone.data.pointsApprovalStatus === 'approved' &&
      !pendingForSelf &&
      ownerBalanceAfterSelf === 15 &&
      managerSelfUndo.status === 200 &&
      (await balance(owner.accessToken, owner.member.id)) === 0,
    '管理员本人打卡自己的积分任务自动免审直接到账，取消打卡同样冲销',
  );

  console.log('4. 家庭隔离、手工撤销与数据库不可变保护');
  await db.query('INSERT INTO households (id, name, slug) VALUES ($1, $2, $3)', [
    other.householdId,
    '积分隔离测试家庭',
    `points-${other.householdId}`,
  ]);
  await db.query(
    `INSERT INTO members (id, "householdId", name, "avatarEmoji", role)
     VALUES ($1, $2, '其他家庭成员', 'O', 'owner')`,
    [other.memberId, other.householdId],
  );
  await db.query(
    `INSERT INTO rewards (id, "householdId", name, cost, "createdById")
     VALUES ($1, $2, '其他家庭奖励', 1, $3)`,
    [other.rewardId, other.householdId, other.memberId],
  );
  const crossRedeem = await request(
    `/rewards/${other.rewardId}/redemptions`,
    member.accessToken,
    'POST',
    { idempotencyKey: randomUUID() },
  );
  const crossUpdate = await request(
    `/rewards/${other.rewardId}`,
    owner.accessToken,
    'PATCH',
    { cost: 2 },
  );
  assert(
    crossRedeem.status === 404 && crossUpdate.status === 404,
    '跨家庭奖励读取和修改统一按不存在处理',
  );

  const reverseKey = randomUUID();
  const manualReverse = await request(
    `/points/ledger/${grant.data.id}/reverse`,
    owner.accessToken,
    'POST',
    { note: '撤销初始手工发放', idempotencyKey: reverseKey },
  );
  const duplicateReverse = await request(
    `/points/ledger/${grant.data.id}/reverse`,
    owner.accessToken,
    'POST',
    { note: '撤销初始手工发放', idempotencyKey: reverseKey },
  );
  assert(
    manualReverse.status === 201 &&
      duplicateReverse.data.id === manualReverse.data.id &&
      (await balance(member.accessToken, member.member.id)) === 40,
    '管理员可幂等撤销手工积分且原流水仍保留',
  );

  let updateBlocked = false;
  let deleteBlocked = false;
  try {
    await db.query('UPDATE points_ledger SET note = $1 WHERE id = $2', [
      '不应写入',
      grant.data.id,
    ]);
  } catch (error) {
    updateBlocked = error?.code === '55000';
  }
  try {
    await db.query('DELETE FROM points_ledger WHERE id = $1', [grant.data.id]);
  } catch (error) {
    deleteBlocked = error?.code === '55000';
  }
  const pointActivities = await request('/activities?scope=all&limit=100', owner.accessToken);
  assert(
    updateBlocked &&
      deleteBlocked &&
      pointActivities.data.some((item) => item.module === 'points'),
    '数据库拒绝更新或删除积分流水且积分操作进入家庭活动',
  );

  console.log('\n积分、奖励与兑换回归测试全部通过');
} finally {
  await db.query('DELETE FROM rewards WHERE id = $1', [other.rewardId]);
  await db.query('DELETE FROM members WHERE id = $1', [other.memberId]);
  await db.query('DELETE FROM households WHERE id = $1', [other.householdId]);
  await db.end();
}
