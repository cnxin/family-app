import { randomUUID } from 'node:crypto';
import { createRequire } from 'node:module';
import pg from 'pg';
import { ensureApiScriptsBuilt } from './build-scripts.mjs';

ensureApiScriptsBuilt();
const require = createRequire(import.meta.url);
const AppDataSource = require('../dist-scripts/src/database/data-source.js').default;
const {
  decryptAgentContent,
  encryptAgentContent,
} = require('../dist-scripts/src/agent/agent.crypto.js');

const { Client } = pg;
const BASE = process.env.API_URL || 'http://127.0.0.1:3100';
const PASSWORD = process.env.SEED_ACCOUNT_PASSWORD || 'family1234';
const HISTORY_TITLE = 'A7.1 迁移历史密文';
const HISTORY_CONTENT = '迁移前写入的历史消息仍可正常解密';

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
  assert(response.status === 201, `${loginName}可以登录成员档案回归`);
  return response.data;
}

async function runMigrationPhase() {
  await AppDataSource.initialize();
  try {
    // 按已应用的迁移顺序定位专项目标；新增迁移无需再更新本脚本的名称列表。
    const applied = await AppDataSource.query(
      `SELECT name FROM app_migrations ORDER BY id DESC`,
    );
    const targetIndex = applied.findIndex((row) => row.name === 'AddAgentWeeklyReport1785231900000');
    assert(targetIndex >= 0, '专项目标迁移必须已经应用');
    for (const migration of applied.slice(0, targetIndex)) {
      const latestBeforeUndo = await AppDataSource.query(
        `SELECT name FROM app_migrations ORDER BY id DESC LIMIT 1`,
      );
      assert(latestBeforeUndo[0]?.name === migration.name, '只回退目标之后的迁移');
      await AppDataSource.undoLastMigration();
    }
    const latest = await AppDataSource.query(`SELECT name FROM app_migrations ORDER BY id DESC LIMIT 1`);
    assert(
      latest[0]?.name === 'AddAgentWeeklyReport1785231900000',
      '专项演练从 A7.4-B 周报迁移开始',
    );
    await AppDataSource.undoLastMigration();
    const routineMigration = await AppDataSource.query(
      `SELECT name FROM app_migrations ORDER BY id DESC LIMIT 1`,
    );
    assert(
      routineMigration[0]?.name === 'AddAgentRoutines1785231800000',
      '回退周报迁移后仍保留 A7.4-B 第一批',
    );
    await AppDataSource.undoLastMigration();
    const memoryMigration = await AppDataSource.query(
      `SELECT name FROM app_migrations ORDER BY id DESC LIMIT 1`,
    );
    assert(
      memoryMigration[0]?.name === 'AddAgentMemory1785231700000',
      '回退 A7.4-B 第一批后仍可演练 A7.2 和 A7.1',
    );
    await AppDataSource.undoLastMigration();
    const profileMigration = await AppDataSource.query(
      `SELECT name FROM app_migrations ORDER BY id DESC LIMIT 1`,
    );
    assert(
      profileMigration[0]?.name === 'AddAgentMemberProfiles1785231600000',
      '回退 A7.2 后仍可单独演练 A7.1 回填',
    );
    await AppDataSource.undoLastMigration();

    const activeRows = await AppDataSource.query(
      `SELECT id, "householdId" FROM members
       WHERE name = '妈妈' AND "disabledAt" IS NULL
       LIMIT 1`,
    );
    const active = activeRows[0];
    if (!active) throw new Error('找不到迁移专项所需的活动成员');

    const disabledMemberId = randomUUID();
    const disabledConversationId = randomUUID();
    const disabledRunId = randomUUID();
    const activeConversationId = randomUUID();
    const activeRunId = randomUUID();
    const activeMessageId = randomUUID();
    await AppDataSource.query(
      `INSERT INTO members (
         id, "householdId", name, "avatarEmoji", role, "disabledAt"
       ) VALUES ($1, $2, 'A7.1 停用成员', 'D', 'member', now())`,
      [disabledMemberId, active.householdId],
    );
    await AppDataSource.query(
      `INSERT INTO agent_conversations (
         id, "householdId", "createdByMemberId", title, "expiresAt"
       ) VALUES
         ($1, $2, $3, 'A7.1 停用成员历史会话', now() + interval '30 days'),
         ($4, $2, $5, $6, now() + interval '30 days')`,
      [
        disabledConversationId,
        active.householdId,
        disabledMemberId,
        activeConversationId,
        active.id,
        HISTORY_TITLE,
      ],
    );
    await AppDataSource.query(
      `INSERT INTO agent_runs (
         id, "householdId", "conversationId", "requestedByMemberId",
         "clientRequestId", "runtimeKind", "runtimeVersion", "modelAlias",
         status, "authorizationExpiresAt", "startedAt", "finishedAt"
       ) VALUES
         ($1, $2, $3, $4, $5, 'fake', 'migration-contract', 'hermes-agent',
          'completed', now() + interval '5 minutes', now(), now()),
         ($6, $2, $7, $8, $9, 'fake', 'migration-contract', 'hermes-agent',
          'completed', now() + interval '5 minutes', now(), now())`,
      [
        disabledRunId,
        active.householdId,
        disabledConversationId,
        disabledMemberId,
        `profile-disabled:${disabledRunId}`,
        activeRunId,
        activeConversationId,
        active.id,
        `profile-active:${activeRunId}`,
      ],
    );
    const encrypted = encryptAgentContent(
      HISTORY_CONTENT,
      active.householdId,
      activeConversationId,
    );
    if (!encrypted) throw new Error('迁移专项测试环境缺少对话加密密钥');
    await AppDataSource.query(
      `INSERT INTO agent_messages (
         id, "householdId", "conversationId", "memberId", "runId", role,
         "contentCiphertext", "contentNonce", "contentVersion"
       ) VALUES ($1, $2, $3, $4, $5, 'user', $6, $7, $8)`,
      [
        activeMessageId,
        active.householdId,
        activeConversationId,
        active.id,
        activeRunId,
        encrypted.contentCiphertext,
        encrypted.contentNonce,
        encrypted.contentVersion,
      ],
    );

    await AppDataSource.runMigrations();
    const disabledState = await AppDataSource.query(
      `SELECT profile.id, profile.enabled,
              conversation."agentProfileId" AS "conversationProfileId",
              run."agentProfileId" AS "runProfileId"
       FROM agent_member_profiles AS profile
       JOIN agent_conversations AS conversation
         ON conversation."createdByMemberId" = profile."memberId"
        AND conversation."householdId" = profile."householdId"
       JOIN agent_runs AS run
         ON run."requestedByMemberId" = profile."memberId"
        AND run."householdId" = profile."householdId"
       WHERE profile."memberId" = $1
         AND conversation.id = $2
         AND run.id = $3`,
      [disabledMemberId, disabledConversationId, disabledRunId],
    );
    const activeState = await AppDataSource.query(
      `SELECT profile.id,
              conversation."agentProfileId" AS "conversationProfileId",
              run."agentProfileId" AS "runProfileId",
              message."contentCiphertext", message."contentNonce",
              message."contentVersion"
       FROM agent_member_profiles AS profile
       JOIN agent_conversations AS conversation
         ON conversation.id = $2
       JOIN agent_runs AS run ON run.id = $3
       JOIN agent_messages AS message ON message.id = $4
       WHERE profile."householdId" = $1
         AND profile."memberId" = $5`,
      [
        active.householdId,
        activeConversationId,
        activeRunId,
        activeMessageId,
        active.id,
      ],
    );
    const disabled = disabledState[0];
    const migrated = activeState[0];
    assert(
      disabled &&
        disabled.enabled === false &&
        disabled.conversationProfileId === disabled.id &&
        disabled.runProfileId === disabled.id,
      '停用成员也会创建禁用档案并绑定历史会话和运行',
    );
    assert(
      migrated &&
        migrated.conversationProfileId === migrated.id &&
        migrated.runProfileId === migrated.id &&
        migrated.contentCiphertext === encrypted.contentCiphertext &&
        migrated.contentNonce === encrypted.contentNonce &&
        migrated.contentVersion === encrypted.contentVersion &&
        decryptAgentContent(
          migrated.contentCiphertext,
          migrated.contentNonce,
          active.householdId,
          activeConversationId,
        ) === HISTORY_CONTENT,
      '活动成员历史绑定完成且消息密文、Nonce、版本和既有 AAD 均未改变',
    );

    await AppDataSource.query(
      `UPDATE members SET "disabledAt" = NULL WHERE id = $1`,
      [disabledMemberId],
    );
    await AppDataSource.query(`DELETE FROM agent_conversations WHERE id = $1`, [
      disabledConversationId,
    ]);
    await AppDataSource.query(
      `DELETE FROM agent_member_profiles WHERE "memberId" = $1`,
      [disabledMemberId],
    );
    await AppDataSource.query(`DELETE FROM members WHERE id = $1`, [
      disabledMemberId,
    ]);
    console.log('A7.1/A7.2 迁移回退、历史构造和重新迁移专项通过');
  } finally {
    await AppDataSource.destroy();
  }
}

async function runApiPhase() {
  const db = new Client({
    host: process.env.DB_HOST || '127.0.0.1',
    port: Number(process.env.DB_PORT || 5433),
    user: process.env.DB_USER || 'family',
    password: process.env.DB_PASSWORD || 'family123',
    database: process.env.DB_NAME || 'family_app',
  });
  await db.connect();
  try {
    const owner = await login('爸爸');
    const member = await login('妈妈');

    console.log('1. 普通成员自助读取和修改自己的小管家档案');
    const current = await request('/agent/profile', member.accessToken);
    const ownerBefore = await db.query(
      `SELECT id, "assistantName" FROM agent_member_profiles
       WHERE "householdId" = $1 AND "memberId" = $2`,
      [owner.member.householdId, owner.member.id],
    );
    const updated = await request('/agent/profile', member.accessToken, 'PATCH', {
      memberId: owner.member.id,
      householdId: randomUUID(),
      agentProfileId: ownerBefore.rows[0].id,
      assistantName: '\n我的\u0000管家\r',
      responseStyle: 'detailed',
      memorySuggestionEnabled: true,
      expectedVersion: current.data.version,
    });
    const memberRow = await db.query(
      `SELECT id, "memberId", "assistantName", "responseStyle",
              "memorySuggestionEnabled", version
       FROM agent_member_profiles
       WHERE "householdId" = $1 AND "memberId" = $2`,
      [member.member.householdId, member.member.id],
    );
    const ownerAfter = await db.query(
      `SELECT id, "assistantName" FROM agent_member_profiles WHERE id = $1`,
      [ownerBefore.rows[0].id],
    );
    assert(
      current.status === 200 &&
        updated.status === 200 &&
        updated.data.memberId === member.member.id &&
        updated.data.assistantName === '我的管家' &&
        updated.data.responseStyle === 'detailed' &&
        memberRow.rows[0].id === current.data.id &&
        memberRow.rows[0].memberId === member.member.id &&
        memberRow.rows[0].assistantName === '我的管家' &&
        memberRow.rows[0].memorySuggestionEnabled === true &&
        ownerAfter.rows[0].assistantName === ownerBefore.rows[0].assistantName,
      '无 manage_agent 的普通成员可修改自己，身份注入被忽略且称呼控制字符被剥除',
    );

    const stale = await request('/agent/profile', member.accessToken, 'PATCH', {
      assistantName: '过期版本不应生效',
      expectedVersion: current.data.version,
    });
    const settings = await request('/agent/settings', member.accessToken);
    const forbiddenSettings = await request(
      '/agent/settings',
      member.accessToken,
      'PATCH',
      { enabled: true, expectedVersion: settings.data.version },
    );
    assert(
      stale.status === 409 && forbiddenSettings.status === 403,
      '过期档案版本返回 409，普通成员仍不能修改家庭级设置',
    );

    console.log('2. 新会话和新运行绑定发起成员档案');
    const conversation = await request(
      '/agent/conversations',
      member.accessToken,
      'POST',
      { title: 'A7.1 新绑定回归' },
    );
    const run = await request(
      `/agent/conversations/${conversation.data.id}/messages`,
      member.accessToken,
      'POST',
      { message: '验证成员档案绑定', clientRequestId: randomUUID() },
    );
    const binding = await db.query(
      `SELECT conversation."agentProfileId" AS "conversationProfileId",
              run."agentProfileId" AS "runProfileId",
              profile."memberId"
       FROM agent_conversations AS conversation
       JOIN agent_runs AS run ON run.id = $2
       JOIN agent_member_profiles AS profile
         ON profile.id = conversation."agentProfileId"
       WHERE conversation.id = $1`,
      [conversation.data.id, run.data.id],
    );
    assert(
      conversation.status === 201 &&
        run.status === 202 &&
        binding.rows[0].conversationProfileId === memberRow.rows[0].id &&
        binding.rows[0].runProfileId === memberRow.rows[0].id &&
        binding.rows[0].memberId === member.member.id,
      '新会话与新运行的 agentProfileId 非空并指向发起成员',
    );

    console.log('3. 回填后的历史密文仍通过原会话接口返回原文');
    const historical = await db.query(
      `SELECT id, "agentProfileId" FROM agent_conversations
       WHERE "householdId" = $1 AND "createdByMemberId" = $2 AND title = $3`,
      [member.member.householdId, member.member.id, HISTORY_TITLE],
    );
    const historicalDetail = await request(
      `/agent/conversations/${historical.rows[0].id}`,
      member.accessToken,
    );
    assert(
      historical.rows[0].agentProfileId === memberRow.rows[0].id &&
        historicalDetail.status === 200 &&
        historicalDetail.data.messages.some(
          (message) => message.content === HISTORY_CONTENT,
        ),
      '历史会话按创建成员回填档案且原有消息仍可解密返回',
    );

    console.log('4. 智能体与内部渠道请求契约校验');
    const mcpKey = process.env.AGENT_MCP_KEY || 'family-app-local-agent-mcp-key';
    const internalReq = async (path, method, body, key = mcpKey) => {
      const res = await fetch(`${BASE}${path}`, {
        method,
        headers: {
          'Content-Type': 'application/json',
          ...(key ? { Authorization: `Bearer ${key}` } : {}),
        },
        body: body == null ? undefined : JSON.stringify(body),
      });
      await res.text();
      return res.status;
    };
    const [unauthPairStatus, unauthMsgStatus, unauthRunStatus] = await Promise.all([
      internalReq('/internal/agent/channels/pair', 'POST', { pairingCode: 'bad' }, 'wrong-key'),
      internalReq('/internal/agent/channels/not-a-uuid/messages', 'POST', {}, 'wrong-key'),
      internalReq('/internal/agent/channels/not-a-uuid/runs/not-a-uuid', 'GET', null, 'wrong-key'),
    ]);
    assert(
      [unauthPairStatus, unauthMsgStatus, unauthRunStatus].every((code) => code === 401),
      '内部消息渠道端点在参数校验前先做凭据鉴权，非法凭据统一返回 401',
    );

    const badCases = await Promise.all([
      request('/agent/settings', owner.accessToken, 'PATCH', {
        retentionDays: 0,
        expectedVersion: 1,
      }),
      request('/agent/settings', owner.accessToken, 'PATCH', {
        providerBaseUrl: 'ftp://bad.example.com',
        expectedVersion: 1,
      }),
      request('/agent/settings', owner.accessToken, 'PATCH', {
        providerKey: '   short   ',
        expectedVersion: 1,
      }),
      request('/agent/routines/unknown_kind', owner.accessToken, 'PATCH', { expectedVersion: 1 }),
      request('/agent/routines/nightly_digest', owner.accessToken, 'PATCH', {
        scheduleHour: 24,
        expectedVersion: 1,
      }),
      request('/agent/routines/nightly_digest', owner.accessToken, 'PATCH', {
        nextRunAt: '2026-12-04',
        expectedVersion: 1,
      }),
      request('/agent/routines/nightly_digest/delivery', owner.accessToken, 'PUT', {
        enabled: true,
        expectedSettingsVersion: 0,
        expectedRoutineVersion: 1,
      }),
      request('/agent/profile', member.accessToken, 'PATCH', {
        assistantName: '   ',
        expectedVersion: 1,
      }),
      request('/agent/profile', member.accessToken, 'PATCH', {
        responseStyle: 'verbose',
        expectedVersion: 1,
      }),
      request('/agent/memories?status=invalid', member.accessToken),
      request('/agent/memories/candidates', member.accessToken, 'POST', {
        content: '   ',
        memoryKey: 'other',
      }),
      request('/agent/memories/candidates', member.accessToken, 'POST', {
        content: '有效内容',
        memoryKey: 'invalid_key',
      }),
      request('/agent/memories/not-a-uuid/confirm', member.accessToken, 'POST', { expectedVersion: 1 }),
      request('/agent/memories/not-a-uuid', member.accessToken, 'PATCH', {
        content: '有效内容',
        expectedVersion: 1,
      }),
      request('/agent/memories/not-a-uuid', member.accessToken, 'DELETE', { expectedVersion: 1 }),
      request('/agent/conversations/not-a-uuid', member.accessToken),
      request('/agent/conversations/not-a-uuid', member.accessToken, 'DELETE'),
      request(`/agent/conversations/${conversation.data.id}/messages`, member.accessToken, 'POST', {
        message: '   ',
        clientRequestId: randomUUID(),
      }),
      request(`/agent/conversations/${conversation.data.id}/messages`, member.accessToken, 'POST', {
        message: '你好',
        clientRequestId: '   ',
      }),
      request('/agent/runs/not-a-uuid/cancel', member.accessToken, 'POST'),
      request('/agent/runs/not-a-uuid/retry', member.accessToken, 'POST', {
        clientRequestId: randomUUID(),
      }),
      request('/agent/proposals/not-a-uuid/confirm', member.accessToken, 'POST', {
        expectedVersion: 1,
        clientRequestId: randomUUID(),
      }),
      request('/agent/proposal-groups?status=invalid', member.accessToken),
      request('/agent/proposal-groups/not-a-uuid/confirm', member.accessToken, 'POST', {
        expectedVersion: 1,
      }),
      request('/agent/channel-pairings', owner.accessToken, 'POST', {
        memberId: 'not-a-uuid',
        platform: 'telegram',
        idempotencyKey: randomUUID(),
      }),
      request('/agent/channel-pairings', owner.accessToken, 'POST', {
        memberId: member.member.id,
        platform: 'telegram',
        idempotencyKey: '   ',
      }),
      request('/agent/channel-pairings/not-a-uuid/revoke', owner.accessToken, 'POST'),
      request('/agent/channels/not-a-uuid/revoke', member.accessToken, 'POST', {
        expectedVersion: 1,
      }),
    ]);
    const internalBadStatuses = await Promise.all([
      internalReq('/internal/agent/channels/pair', 'POST', {
        pairingCode: '   abc   ',
        externalAccountId: 'acct-1',
      }),
      internalReq('/internal/agent/channels/not-a-uuid/messages', 'POST', {
        externalThreadRef: 't1',
        message: 'hi',
        clientRequestId: randomUUID(),
      }),
      internalReq(`/internal/agent/channels/${randomUUID()}/messages`, 'POST', {
        externalThreadRef: '   ',
        message: 'hi',
        clientRequestId: randomUUID(),
      }),
      internalReq('/internal/agent/channels/not-a-uuid/runs/not-a-uuid', 'GET'),
    ]);
    assert(
      badCases.every((res) => res.status === 400) &&
        internalBadStatuses.every((code) => code === 400),
      '智能体设置/例行/档案/记忆/会话/运行/提案/配对与内部渠道全部 31 项非法参数均返回 400',
    );

    console.log('成员 Agent 档案 API 回归通过');
  } finally {
    await db.end();
  }
}

if (process.argv.includes('--migration')) await runMigrationPhase();
else await runApiPhase();
