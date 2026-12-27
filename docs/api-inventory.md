# API 端点清单

> 由 `node scripts/api-inventory.mjs` 从 `apps/api/src` 的 Controller 自动生成，请勿手改。
> 用途：重构迁移时逐条对照；`--check` 模式在 CI 里保证清单与代码一致。
> 权限列只反映装饰器（`@Public` / `@RequireCapabilities`）；标"登录"的端点仍可能在 Service 内部用 `assertCapability` 或角色判断做二次校验。

共 365 个端点（POST 146 / GET 120 / PATCH 51 / DELETE 36 / PUT 12），公开端点 31 个，已定义契约 365 个。

| 模块 | 端点数 | 已有契约 |
| --- | ---: | ---: |
| activities | 1 | 1 |
| agent | 41 | 41 |
| assets | 19 | 19 |
| assistant | 7 | 7 |
| auth | 16 | 16 |
| calendar | 4 | 4 |
| dishes | 5 | 5 |
| events | 1 | 1 |
| external-access | 8 | 8 |
| finance | 33 | 33 |
| guests | 21 | 21 |
| households | 1 | 1 |
| inventory | 14 | 14 |
| knowledge | 8 | 8 |
| locations | 18 | 18 |
| media | 32 | 32 |
| memories | 8 | 8 |
| menus | 15 | 15 |
| notifications | 11 | 11 |
| points | 14 | 14 |
| polls | 8 | 8 |
| recipes | 7 | 7 |
| reminders | 5 | 5 |
| shopping | 5 | 5 |
| smart-home | 25 | 25 |
| system | 10 | 10 |
| tasks | 5 | 5 |
| today | 1 | 1 |
| travel | 21 | 21 |
| upload | 1 | 1 |

## activities（1）

| 方法 | 路径 | 处理函数 | 权限 | 契约 | 文件 |
| --- | --- | --- | --- | :-: | --- |
| GET | `/activities` | `ActivitiesController.list` | 登录 | ✓ | `apps/api/src/activities/activities.module.ts` |

## agent（41）

| 方法 | 路径 | 处理函数 | 权限 | 契约 | 文件 |
| --- | --- | --- | --- | :-: | --- |
| GET | `/agent/channel-pairings` | `AgentController.pairings` | `use_agent` `manage_agent` | ✓ | `apps/api/src/agent/agent.controller.ts` |
| POST | `/agent/channel-pairings` | `AgentController.createPairing` | `use_agent` `manage_agent` | ✓ | `apps/api/src/agent/agent.controller.ts` |
| POST | `/agent/channel-pairings/:id/revoke` | `AgentController.revokePairing` | `use_agent` `manage_agent` | ✓ | `apps/api/src/agent/agent.controller.ts` |
| GET | `/agent/channels` | `AgentController.channelsList` | `use_agent` | ✓ | `apps/api/src/agent/agent.controller.ts` |
| POST | `/agent/channels/:id/revoke` | `AgentController.revokeChannel` | `use_agent` | ✓ | `apps/api/src/agent/agent.controller.ts` |
| GET | `/agent/conversations` | `AgentController.conversations` | `use_agent` | ✓ | `apps/api/src/agent/agent.controller.ts` |
| POST | `/agent/conversations` | `AgentController.createConversation` | `use_agent` | ✓ | `apps/api/src/agent/agent.controller.ts` |
| GET | `/agent/conversations/:id` | `AgentController.conversation` | `use_agent` | ✓ | `apps/api/src/agent/agent.controller.ts` |
| DELETE | `/agent/conversations/:id` | `AgentController.archive` | `use_agent` | ✓ | `apps/api/src/agent/agent.controller.ts` |
| POST | `/agent/conversations/:id/messages` | `AgentController.send` | `use_agent` | ✓ | `apps/api/src/agent/agent.controller.ts` |
| GET | `/agent/memories` | `AgentController.memories` | `use_agent` | ✓ | `apps/api/src/agent/agent.controller.ts` |
| DELETE | `/agent/memories` | `AgentController.clearMemories` | `use_agent` | ✓ | `apps/api/src/agent/agent.controller.ts` |
| PATCH | `/agent/memories/:id` | `AgentController.correctMemory` | `use_agent` | ✓ | `apps/api/src/agent/agent.controller.ts` |
| DELETE | `/agent/memories/:id` | `AgentController.forgetMemory` | `use_agent` | ✓ | `apps/api/src/agent/agent.controller.ts` |
| POST | `/agent/memories/:id/confirm` | `AgentController.confirmMemory` | `use_agent` | ✓ | `apps/api/src/agent/agent.controller.ts` |
| POST | `/agent/memories/:id/share` | `AgentController.shareMemory` | `use_agent` | ✓ | `apps/api/src/agent/agent.controller.ts` |
| POST | `/agent/memories/candidates` | `AgentController.createMemoryCandidate` | `use_agent` | ✓ | `apps/api/src/agent/agent.controller.ts` |
| GET | `/agent/profile` | `AgentController.profile` | `use_agent` | ✓ | `apps/api/src/agent/agent.controller.ts` |
| PATCH | `/agent/profile` | `AgentController.updateProfile` | `use_agent` | ✓ | `apps/api/src/agent/agent.controller.ts` |
| GET | `/agent/proposal-groups` | `AgentController.proposalGroupList` | `use_agent` | ✓ | `apps/api/src/agent/agent.controller.ts` |
| GET | `/agent/proposal-groups/:id` | `AgentController.proposalGroup` | `use_agent` | ✓ | `apps/api/src/agent/agent.controller.ts` |
| POST | `/agent/proposal-groups/:id/confirm` | `AgentController.confirmProposalGroup` | `use_agent` | ✓ | `apps/api/src/agent/agent.controller.ts` |
| POST | `/agent/proposal-groups/:id/reject` | `AgentController.rejectProposalGroup` | `use_agent` | ✓ | `apps/api/src/agent/agent.controller.ts` |
| POST | `/agent/proposals/:id/confirm` | `AgentController.confirmProposal` | `use_agent` | ✓ | `apps/api/src/agent/agent.controller.ts` |
| POST | `/agent/proposals/:id/reject` | `AgentController.rejectProposal` | `use_agent` | ✓ | `apps/api/src/agent/agent.controller.ts` |
| GET | `/agent/routines` | `AgentController.routinesList` | `use_agent` `manage_agent` | ✓ | `apps/api/src/agent/agent.controller.ts` |
| PATCH | `/agent/routines/:kind` | `AgentController.updateRoutine` | `use_agent` `manage_agent` | ✓ | `apps/api/src/agent/agent.controller.ts` |
| PUT | `/agent/routines/nightly_digest/delivery` | `AgentController.configureNightlyDelivery` | `use_agent` `manage_agent` | ✓ | `apps/api/src/agent/agent.controller.ts` |
| POST | `/agent/runs/:id/cancel` | `AgentController.cancel` | `use_agent` | ✓ | `apps/api/src/agent/agent.controller.ts` |
| POST | `/agent/runs/:id/retry` | `AgentController.retry` | `use_agent` | ✓ | `apps/api/src/agent/agent.controller.ts` |
| GET | `/agent/settings` | `AgentController.settings` | `use_agent` | ✓ | `apps/api/src/agent/agent.controller.ts` |
| PATCH | `/agent/settings` | `AgentController.patchSettings` | `use_agent` `manage_agent` | ✓ | `apps/api/src/agent/agent.controller.ts` |
| POST | `/agent/settings/provider-check` | `AgentController.checkProvider` | `use_agent` `manage_agent` | ✓ | `apps/api/src/agent/agent.controller.ts` |
| POST | `/agent/settings/provider-models` | `AgentController.providerModels` | `use_agent` `manage_agent` | ✓ | `apps/api/src/agent/agent.controller.ts` |
| GET | `/agent/status` | `AgentController.status` | `use_agent` | ✓ | `apps/api/src/agent/agent.controller.ts` |
| POST | `/internal/agent/channels/:channelId/messages` | `AgentChannelInternalController.message` | 公开 | ✓ | `apps/api/src/agent/agent-channel-internal.controller.ts` |
| GET | `/internal/agent/channels/:channelId/runs/:runId` | `AgentChannelInternalController.run` | 公开 | ✓ | `apps/api/src/agent/agent-channel-internal.controller.ts` |
| POST | `/internal/agent/channels/pair` | `AgentChannelInternalController.pair` | 公开 | ✓ | `apps/api/src/agent/agent-channel-internal.controller.ts` |
| GET | `/internal/agent/mcp` | `AgentMcpController.methodNotAllowedGet` | 公开 | ✓ | `apps/api/src/agent/agent-mcp.controller.ts` |
| POST | `/internal/agent/mcp` | `AgentMcpController.handle` | 公开 | ✓ | `apps/api/src/agent/agent-mcp.controller.ts` |
| DELETE | `/internal/agent/mcp` | `AgentMcpController.methodNotAllowedDelete` | 公开 | ✓ | `apps/api/src/agent/agent-mcp.controller.ts` |

## assets（19）

| 方法 | 路径 | 处理函数 | 权限 | 契约 | 文件 |
| --- | --- | --- | --- | :-: | --- |
| DELETE | `/asset-documents/:id` | `AssetsController.removeDocument` | `manage_assets` | ✓ | `apps/api/src/assets/assets.controller.ts` |
| GET | `/asset-documents/:id/access` | `AssetsController.documentAccess` | 登录 | ✓ | `apps/api/src/assets/assets.controller.ts` |
| GET | `/asset-documents/:id/content` | `AssetsController.documentContent` | 公开 | ✓ | `apps/api/src/assets/assets.controller.ts` |
| GET | `/assets` | `AssetsController.list` | 登录 | ✓ | `apps/api/src/assets/assets.controller.ts` |
| POST | `/assets` | `AssetsController.create` | `manage_assets` | ✓ | `apps/api/src/assets/assets.controller.ts` |
| GET | `/assets/:id` | `AssetsController.get` | 登录 | ✓ | `apps/api/src/assets/assets.controller.ts` |
| PATCH | `/assets/:id` | `AssetsController.update` | `manage_assets` | ✓ | `apps/api/src/assets/assets.controller.ts` |
| POST | `/assets/:id/documents` | `AssetsController.createDocument` | `manage_assets` | ✓ | `apps/api/src/assets/assets.controller.ts` |
| POST | `/assets/:id/documents/upload` | `AssetsController.uploadDocument` | `manage_assets` | ✓ | `apps/api/src/assets/assets.controller.ts` |
| PATCH | `/assets/:id/location` | `AssetsController.setLocation` | `manage_assets` | ✓ | `apps/api/src/assets/assets.controller.ts` |
| POST | `/assets/:id/maintenance-plans` | `AssetsController.createPlan` | `manage_assets` | ✓ | `apps/api/src/assets/assets.controller.ts` |
| POST | `/assets/:id/renew` | `AssetsController.renewSubscription` | `manage_assets` | ✓ | `apps/api/src/assets/assets.controller.ts` |
| PATCH | `/maintenance-consumables/:id` | `AssetsController.updateConsumable` | `manage_assets` `manage_inventory` | ✓ | `apps/api/src/assets/assets.controller.ts` |
| DELETE | `/maintenance-consumables/:id` | `AssetsController.removeConsumable` | `manage_assets` `manage_inventory` | ✓ | `apps/api/src/assets/assets.controller.ts` |
| PATCH | `/maintenance-plans/:id` | `AssetsController.updatePlan` | `manage_assets` | ✓ | `apps/api/src/assets/assets.controller.ts` |
| POST | `/maintenance-plans/:id/complete` | `AssetsController.completePlan` | `manage_assets` | ✓ | `apps/api/src/assets/assets.controller.ts` |
| POST | `/maintenance-plans/:id/consumables` | `AssetsController.createConsumable` | `manage_assets` `manage_inventory` | ✓ | `apps/api/src/assets/assets.controller.ts` |
| GET | `/maintenance-plans/:id/consumables-preview` | `AssetsController.consumablesPreview` | 登录 | ✓ | `apps/api/src/assets/assets.controller.ts` |
| POST | `/maintenance-plans/:id/shopping-items` | `AssetsController.addConsumablesToShopping` | `manage_assets` `manage_shopping` | ✓ | `apps/api/src/assets/assets.controller.ts` |

## assistant（7）

| 方法 | 路径 | 处理函数 | 权限 | 契约 | 文件 |
| --- | --- | --- | --- | :-: | --- |
| POST | `/assistant/tier1/check` | `AssistantTier1Controller.check` | `manage_agent` | ✓ | `apps/api/src/assistant/assistant-utterances.module.ts` |
| POST | `/assistant/tier1/intent` | `AssistantTier1Controller.resolveIntent` | 登录 | ✓ | `apps/api/src/assistant/assistant-utterances.module.ts` |
| GET | `/assistant/utterances` | `AssistantUtterancesController.list` | 登录 | ✓ | `apps/api/src/assistant/assistant-utterances.module.ts` |
| POST | `/assistant/utterances` | `AssistantUtterancesController.create` | 登录 | ✓ | `apps/api/src/assistant/assistant-utterances.module.ts` |
| DELETE | `/assistant/utterances` | `AssistantUtterancesController.clearMine` | 登录 | ✓ | `apps/api/src/assistant/assistant-utterances.module.ts` |
| DELETE | `/assistant/utterances/:id` | `AssistantUtterancesController.remove` | 登录 | ✓ | `apps/api/src/assistant/assistant-utterances.module.ts` |
| GET | `/assistant/utterances/export.csv` | `AssistantUtterancesController.exportCsv` | `manage_agent` | ✓ | `apps/api/src/assistant/assistant-utterances.module.ts` |

## auth（16）

| 方法 | 路径 | 处理函数 | 权限 | 契约 | 文件 |
| --- | --- | --- | --- | :-: | --- |
| PATCH | `/accounts/me/password` | `AuthController.updatePassword` | 登录 | ✓ | `apps/api/src/auth/auth.controller.ts` |
| POST | `/auth/invitations/preview` | `AuthController.previewInvitation` | 公开 | ✓ | `apps/api/src/auth/auth.controller.ts` |
| POST | `/auth/invitations/redeem` | `AuthController.redeemInvitation` | 公开 | ✓ | `apps/api/src/auth/auth.controller.ts` |
| POST | `/auth/login` | `AuthController.login` | 公开 | ✓ | `apps/api/src/auth/auth.controller.ts` |
| POST | `/auth/logout` | `AuthController.logout` | 登录 | ✓ | `apps/api/src/auth/auth.controller.ts` |
| POST | `/auth/refresh` | `AuthController.refresh` | 公开 | ✓ | `apps/api/src/auth/auth.controller.ts` |
| POST | `/auth/setup/bootstrap` | `AuthController.bootstrap` | 公开 | ✓ | `apps/api/src/auth/auth.controller.ts` |
| GET | `/auth/setup/status` | `AuthController.setupStatus` | 公开 | ✓ | `apps/api/src/auth/auth.controller.ts` |
| GET | `/household/invitations` | `AuthController.listInvitations` | `manage_members` | ✓ | `apps/api/src/auth/auth.controller.ts` |
| POST | `/household/invitations` | `AuthController.createInvitation` | `manage_members` | ✓ | `apps/api/src/auth/auth.controller.ts` |
| DELETE | `/household/invitations/:id` | `AuthController.revokeInvitation` | `manage_members` | ✓ | `apps/api/src/auth/auth.controller.ts` |
| GET | `/household/members` | `AuthController.managedMembers` | `manage_members` | ✓ | `apps/api/src/auth/auth.controller.ts` |
| PATCH | `/household/members/:id` | `AuthController.updateManagedMember` | `manage_members` | ✓ | `apps/api/src/auth/auth.controller.ts` |
| PATCH | `/household/members/:id/status` | `AuthController.updateManagedMemberStatus` | `manage_members` | ✓ | `apps/api/src/auth/auth.controller.ts` |
| GET | `/members` | `AuthController.list` | 登录 | ✓ | `apps/api/src/auth/auth.controller.ts` |
| PATCH | `/members/me/preferences` | `AuthController.updatePreferences` | 登录 | ✓ | `apps/api/src/auth/auth.controller.ts` |

## calendar（4）

| 方法 | 路径 | 处理函数 | 权限 | 契约 | 文件 |
| --- | --- | --- | --- | :-: | --- |
| GET | `/calendar` | `CalendarController.list` | 登录 | ✓ | `apps/api/src/calendar/calendar.controller.ts` |
| POST | `/calendar-events` | `CalendarController.create` | 登录 | ✓ | `apps/api/src/calendar/calendar.controller.ts` |
| PATCH | `/calendar-events/:id` | `CalendarController.update` | 登录 | ✓ | `apps/api/src/calendar/calendar.controller.ts` |
| DELETE | `/calendar-events/:id` | `CalendarController.remove` | 登录 | ✓ | `apps/api/src/calendar/calendar.controller.ts` |

## dishes（5）

| 方法 | 路径 | 处理函数 | 权限 | 契约 | 文件 |
| --- | --- | --- | --- | :-: | --- |
| GET | `/dishes` | `DishesController.list` | 登录 | ✓ | `apps/api/src/dishes/dishes.module.ts` |
| POST | `/dishes` | `DishesController.create` | `manage_recipes` | ✓ | `apps/api/src/dishes/dishes.module.ts` |
| PATCH | `/dishes/:id` | `DishesController.update` | `manage_recipes` | ✓ | `apps/api/src/dishes/dishes.module.ts` |
| DELETE | `/dishes/:id` | `DishesController.remove` | `manage_recipes` | ✓ | `apps/api/src/dishes/dishes.module.ts` |
| GET | `/ingredients` | `DishesController.listIngredients` | 登录 | ✓ | `apps/api/src/dishes/dishes.module.ts` |

## events（1）

| 方法 | 路径 | 处理函数 | 权限 | 契约 | 文件 |
| --- | --- | --- | --- | :-: | --- |
| GET | `/events` | `EventsController.stream` | 登录 | ✓ | `apps/api/src/events/events.controller.ts` |

## external-access（8）

| 方法 | 路径 | 处理函数 | 权限 | 契约 | 文件 |
| --- | --- | --- | --- | :-: | --- |
| GET | `/external-access/devices` | `ExternalAccessController.devices` | `manage_integrations` | ✓ | `apps/api/src/external-access/external-access.module.ts` |
| GET | `/external-access/devices/:id` | `ExternalAccessController.device` | `manage_integrations` | ✓ | `apps/api/src/external-access/external-access.module.ts` |
| GET | `/external-access/overview` | `ExternalAccessController.overview` | `manage_integrations` | ✓ | `apps/api/src/external-access/external-access.module.ts` |
| GET | `/external-access/session` | `ExternalAccessController.session` | 登录 | ✓ | `apps/api/src/external-access/external-access.module.ts` |
| GET | `/external-access/settings` | `ExternalAccessController.getSettings` | `manage_integrations` | ✓ | `apps/api/src/external-access/external-access.module.ts` |
| PUT | `/external-access/settings` | `ExternalAccessController.updateSettings` | `manage_integrations` | ✓ | `apps/api/src/external-access/external-access.module.ts` |
| DELETE | `/external-access/settings` | `ExternalAccessController.resetSettings` | `manage_integrations` | ✓ | `apps/api/src/external-access/external-access.module.ts` |
| POST | `/external-access/settings/test` | `ExternalAccessController.testSettings` | `manage_integrations` | ✓ | `apps/api/src/external-access/external-access.module.ts` |

## finance（33）

| 方法 | 路径 | 处理函数 | 权限 | 契约 | 文件 |
| --- | --- | --- | --- | :-: | --- |
| GET | `/finance/accounts` | `FinanceController.accounts` | `view_finance` | ✓ | `apps/api/src/finance/finance.controller.ts` |
| POST | `/finance/accounts` | `FinanceController.createAccount` | `view_finance` `manage_finance` | ✓ | `apps/api/src/finance/finance.controller.ts` |
| PATCH | `/finance/accounts/:id` | `FinanceController.updateAccount` | `view_finance` `manage_finance` | ✓ | `apps/api/src/finance/finance.controller.ts` |
| POST | `/finance/accounts/:id/reconcile` | `FinanceController.reconcileAccount` | `view_finance` `manage_finance` | ✓ | `apps/api/src/finance/finance.controller.ts` |
| GET | `/finance/budgets` | `FinanceController.budgets` | `view_finance` | ✓ | `apps/api/src/finance/finance.controller.ts` |
| PUT | `/finance/budgets` | `FinanceController.upsertBudget` | `view_finance` `manage_finance` | ✓ | `apps/api/src/finance/finance.controller.ts` |
| DELETE | `/finance/budgets/:id` | `FinanceController.deleteBudget` | `view_finance` `manage_finance` | ✓ | `apps/api/src/finance/finance.controller.ts` |
| POST | `/finance/budgets/copy-previous` | `FinanceController.copyPreviousBudgets` | `view_finance` `manage_finance` | ✓ | `apps/api/src/finance/finance.controller.ts` |
| GET | `/finance/categories` | `FinanceController.categories` | `view_finance` | ✓ | `apps/api/src/finance/finance.controller.ts` |
| POST | `/finance/categories` | `FinanceController.createCategory` | `view_finance` `manage_finance` | ✓ | `apps/api/src/finance/finance.controller.ts` |
| PATCH | `/finance/categories/:id` | `FinanceController.updateCategory` | `view_finance` `manage_finance` | ✓ | `apps/api/src/finance/finance.controller.ts` |
| GET | `/finance/export/beancount` | `FinanceController.exportBeancount` | `view_finance` | ✓ | `apps/api/src/finance/finance.controller.ts` |
| GET | `/finance/imports` | `FinanceImportController.list` | `view_finance` `record_finance` | ✓ | `apps/api/src/finance/finance-import.controller.ts` |
| POST | `/finance/imports` | `FinanceImportController.upload` | `view_finance` `record_finance` | ✓ | `apps/api/src/finance/finance-import.controller.ts` |
| GET | `/finance/imports/:id` | `FinanceImportController.preview` | `view_finance` `record_finance` | ✓ | `apps/api/src/finance/finance-import.controller.ts` |
| DELETE | `/finance/imports/:id` | `FinanceImportController.discard` | `view_finance` `record_finance` | ✓ | `apps/api/src/finance/finance-import.controller.ts` |
| POST | `/finance/imports/:id/commit` | `FinanceImportController.commit` | `view_finance` `record_finance` | ✓ | `apps/api/src/finance/finance-import.controller.ts` |
| POST | `/finance/imports/:id/mapping` | `FinanceImportController.map` | `view_finance` `record_finance` | ✓ | `apps/api/src/finance/finance-import.controller.ts` |
| GET | `/finance/recurring` | `FinanceRecurringController.list` | `view_finance` | ✓ | `apps/api/src/finance/finance-recurring.controller.ts` |
| POST | `/finance/recurring` | `FinanceRecurringController.create` | `view_finance` `manage_finance` | ✓ | `apps/api/src/finance/finance-recurring.controller.ts` |
| PATCH | `/finance/recurring/:id` | `FinanceRecurringController.update` | `view_finance` `manage_finance` | ✓ | `apps/api/src/finance/finance-recurring.controller.ts` |
| DELETE | `/finance/recurring/:id` | `FinanceRecurringController.remove` | `view_finance` `manage_finance` | ✓ | `apps/api/src/finance/finance-recurring.controller.ts` |
| POST | `/finance/recurring/:id/pay` | `FinanceRecurringController.pay` | `view_finance` `record_finance` | ✓ | `apps/api/src/finance/finance-recurring.controller.ts` |
| POST | `/finance/recurring/:id/retry` | `FinanceRecurringController.retry` | `view_finance` `manage_finance` | ✓ | `apps/api/src/finance/finance-recurring.controller.ts` |
| POST | `/finance/screenshot-recognize` | `FinanceScreenshotController.recognize` | `view_finance` `record_finance` | ✓ | `apps/api/src/finance/finance-screenshot.controller.ts` |
| GET | `/finance/summary` | `FinanceController.summary` | `view_finance` | ✓ | `apps/api/src/finance/finance.controller.ts` |
| GET | `/finance/transactions` | `FinanceController.transactions` | `view_finance` | ✓ | `apps/api/src/finance/finance.controller.ts` |
| POST | `/finance/transactions` | `FinanceController.createTransaction` | `view_finance` `record_finance` | ✓ | `apps/api/src/finance/finance.controller.ts` |
| PATCH | `/finance/transactions/:id` | `FinanceEditController.update` | `view_finance` `record_finance` | ✓ | `apps/api/src/finance/finance-edit.service.ts` |
| DELETE | `/finance/transactions/:id` | `FinanceEditController.remove` | `view_finance` `record_finance` | ✓ | `apps/api/src/finance/finance-edit.service.ts` |
| GET | `/finance/transactions/:id/attachment` | `FinanceScreenshotController.attachment` | `view_finance` | ✓ | `apps/api/src/finance/finance-screenshot.controller.ts` |
| POST | `/finance/transactions/:id/reverse` | `FinanceController.reverseTransaction` | `view_finance` `manage_finance` | ✓ | `apps/api/src/finance/finance.controller.ts` |
| POST | `/finance/transactions/batch` | `FinanceEditController.batch` | `view_finance` `record_finance` | ✓ | `apps/api/src/finance/finance-edit.service.ts` |

## guests（21）

| 方法 | 路径 | 处理函数 | 权限 | 契约 | 文件 |
| --- | --- | --- | --- | :-: | --- |
| DELETE | `/guest-invitations/:id` | `GuestsController.revokeInvitation` | `manage_guests` | ✓ | `apps/api/src/guests/guests.controller.ts` |
| GET | `/guest-invitations/:token` | `GuestsController.publicInvitation` | 公开 | ✓ | `apps/api/src/guests/guests.controller.ts` |
| GET | `/guest-invitations/:token/meal-options` | `GuestsController.publicMealOptions` | 公开 | ✓ | `apps/api/src/guests/guests.controller.ts` |
| POST | `/guest-invitations/:token/meal-options/:menuItemId/request` | `GuestsController.claimMealOption` | 公开 | ✓ | `apps/api/src/guests/guests.controller.ts` |
| GET | `/guest-invitations/:token/meal-requests` | `GuestsController.publicMealRequests` | 公开 | ✓ | `apps/api/src/guests/guests.controller.ts` |
| POST | `/guest-invitations/:token/meal-requests` | `GuestsController.submitMealRequest` | 公开 | ✓ | `apps/api/src/guests/guests.controller.ts` |
| GET | `/guest-invitations/:token/movie-polls` | `GuestsController.publicMoviePolls` | 公开 | ✓ | `apps/api/src/guests/guests.controller.ts` |
| POST | `/guest-invitations/:token/movie-polls/:pollId/votes` | `GuestsController.voteMoviePoll` | 公开 | ✓ | `apps/api/src/guests/guests.controller.ts` |
| POST | `/guest-invitations/:token/response` | `GuestsController.respond` | 公开 | ✓ | `apps/api/src/guests/guests.controller.ts` |
| PATCH | `/guest-meal-requests/:id` | `GuestsController.reviewMealRequest` | `manage_guests` | ✓ | `apps/api/src/guests/guests.controller.ts` |
| GET | `/guest-wifi-profiles` | `GuestsController.listGuestWifiProfiles` | `manage_guests` | ✓ | `apps/api/src/guests/guests.controller.ts` |
| POST | `/guest-wifi-profiles` | `GuestsController.createGuestWifiProfile` | `manage_guests` | ✓ | `apps/api/src/guests/guests.controller.ts` |
| PATCH | `/guest-wifi-profiles/:id` | `GuestsController.updateGuestWifiProfile` | `manage_guests` | ✓ | `apps/api/src/guests/guests.controller.ts` |
| GET | `/guests` | `GuestsController.listGuests` | `manage_guests` | ✓ | `apps/api/src/guests/guests.controller.ts` |
| POST | `/guests` | `GuestsController.createGuest` | `manage_guests` | ✓ | `apps/api/src/guests/guests.controller.ts` |
| PATCH | `/guests/:id` | `GuestsController.updateGuest` | `manage_guests` | ✓ | `apps/api/src/guests/guests.controller.ts` |
| POST | `/guests/:id/anonymize` | `GuestsController.anonymizeGuest` | `manage_guests` | ✓ | `apps/api/src/guests/guests.controller.ts` |
| GET | `/visits` | `GuestsController.listVisits` | `manage_guests` | ✓ | `apps/api/src/guests/guests.controller.ts` |
| POST | `/visits` | `GuestsController.createVisit` | `manage_guests` | ✓ | `apps/api/src/guests/guests.controller.ts` |
| PATCH | `/visits/:id` | `GuestsController.updateVisit` | `manage_guests` | ✓ | `apps/api/src/guests/guests.controller.ts` |
| POST | `/visits/:id/invitations` | `GuestsController.createInvitation` | `manage_guests` | ✓ | `apps/api/src/guests/guests.controller.ts` |

## households（1）

| 方法 | 路径 | 处理函数 | 权限 | 契约 | 文件 |
| --- | --- | --- | --- | :-: | --- |
| PATCH | `/households/me` | `HouseholdsController.update` | 登录 | ✓ | `apps/api/src/households/households.module.ts` |

## inventory（14）

| 方法 | 路径 | 处理函数 | 权限 | 契约 | 文件 |
| --- | --- | --- | --- | :-: | --- |
| GET | `/inventory` | `InventoryController.list` | 登录 | ✓ | `apps/api/src/inventory/inventory.controller.ts` |
| GET | `/inventory-batches` | `InventoryController.batches` | 登录 | ✓ | `apps/api/src/inventory/inventory.controller.ts` |
| POST | `/inventory-batches` | `InventoryController.createBatch` | `manage_inventory` | ✓ | `apps/api/src/inventory/inventory.controller.ts` |
| PATCH | `/inventory-batches/:id` | `InventoryController.updateBatch` | `manage_inventory` | ✓ | `apps/api/src/inventory/inventory.controller.ts` |
| PATCH | `/inventory-batches/:id/location` | `InventoryController.setBatchLocation` | `manage_inventory` | ✓ | `apps/api/src/inventory/inventory.controller.ts` |
| POST | `/inventory-items` | `InventoryController.create` | `manage_inventory` | ✓ | `apps/api/src/inventory/inventory.controller.ts` |
| PATCH | `/inventory-items/:id` | `InventoryController.update` | `manage_inventory` | ✓ | `apps/api/src/inventory/inventory.controller.ts` |
| DELETE | `/inventory-items/:id` | `InventoryController.remove` | `manage_inventory` | ✓ | `apps/api/src/inventory/inventory.controller.ts` |
| GET | `/inventory-transactions` | `InventoryController.transactions` | 登录 | ✓ | `apps/api/src/inventory/inventory.controller.ts` |
| POST | `/inventory-transactions/:id/reverse` | `InventoryController.reverse` | `manage_inventory` | ✓ | `apps/api/src/inventory/inventory.controller.ts` |
| POST | `/menus/:id/confirm-consumption` | `InventoryController.confirmMenuConsumption` | `manage_inventory` | ✓ | `apps/api/src/inventory/inventory.controller.ts` |
| GET | `/menus/:id/inventory-preview` | `InventoryController.menuPreview` | 登录 | ✓ | `apps/api/src/inventory/inventory.controller.ts` |
| POST | `/shopping-items/:id/confirm-stock` | `InventoryController.confirmShoppingReceipt` | `manage_inventory` | ✓ | `apps/api/src/inventory/inventory.controller.ts` |
| GET | `/shopping-items/:id/inventory-preview` | `InventoryController.shoppingPreview` | 登录 | ✓ | `apps/api/src/inventory/inventory.controller.ts` |

## knowledge（8）

| 方法 | 路径 | 处理函数 | 权限 | 契约 | 文件 |
| --- | --- | --- | --- | :-: | --- |
| GET | `/knowledge-articles` | `KnowledgeController.list` | 登录 | ✓ | `apps/api/src/knowledge/knowledge.controller.ts` |
| POST | `/knowledge-articles` | `KnowledgeController.create` | 登录 | ✓ | `apps/api/src/knowledge/knowledge.controller.ts` |
| GET | `/knowledge-articles/:id` | `KnowledgeController.detail` | 登录 | ✓ | `apps/api/src/knowledge/knowledge.controller.ts` |
| PATCH | `/knowledge-articles/:id` | `KnowledgeController.update` | 登录 | ✓ | `apps/api/src/knowledge/knowledge.controller.ts` |
| POST | `/knowledge-articles/:id/archive` | `KnowledgeController.archive` | 登录 | ✓ | `apps/api/src/knowledge/knowledge.controller.ts` |
| POST | `/knowledge-articles/:id/restore` | `KnowledgeController.restore` | 登录 | ✓ | `apps/api/src/knowledge/knowledge.controller.ts` |
| GET | `/knowledge-articles/:id/revisions` | `KnowledgeController.revisions` | 登录 | ✓ | `apps/api/src/knowledge/knowledge.controller.ts` |
| POST | `/knowledge-articles/:id/revisions/:version/restore` | `KnowledgeController.restoreRevision` | 登录 | ✓ | `apps/api/src/knowledge/knowledge.controller.ts` |

## locations（18）

| 方法 | 路径 | 处理函数 | 权限 | 契约 | 文件 |
| --- | --- | --- | --- | :-: | --- |
| GET | `/locations` | `LocationsController.list` | 登录 | ✓ | `apps/api/src/locations/locations.module.ts` |
| POST | `/locations` | `LocationsController.create` | 登录 | ✓ | `apps/api/src/locations/locations.module.ts` |
| PATCH | `/locations/:id` | `LocationsController.update` | 登录 | ✓ | `apps/api/src/locations/locations.module.ts` |
| DELETE | `/locations/:id` | `LocationsController.remove` | 登录 | ✓ | `apps/api/src/locations/locations.module.ts` |
| POST | `/locations/:id/archive` | `LocationsController.archive` | 登录 | ✓ | `apps/api/src/locations/locations.module.ts` |
| GET | `/locations/:id/contents` | `LocationsController.contents` | 登录 | ✓ | `apps/api/src/locations/locations.module.ts` |
| POST | `/locations/:id/merge` | `LocationsController.merge` | 登录 | ✓ | `apps/api/src/locations/locations.module.ts` |
| PATCH | `/locations/:id/photo` | `LocationsController.setPhoto` | 登录 | ✓ | `apps/api/src/locations/locations.module.ts` |
| PATCH | `/locations/:id/shape` | `LocationsController.setShape` | 登录 | ✓ | `apps/api/src/locations/locations.module.ts` |
| POST | `/locations/:id/split` | `LocationsController.split` | 登录 | ✓ | `apps/api/src/locations/locations.module.ts` |
| GET | `/locations/find` | `LocationsController.find` | 登录 | ✓ | `apps/api/src/locations/locations.module.ts` |
| GET | `/locations/search` | `LocationsController.search` | 登录 | ✓ | `apps/api/src/locations/locations.module.ts` |
| GET | `/map` | `MapController.get` | 登录 | ✓ | `apps/api/src/locations/map.controller.ts` |
| PUT | `/map` | `MapController.put` | 登录 | ✓ | `apps/api/src/locations/map.controller.ts` |
| GET | `/map/background` | `MapController.background` | 登录 | ✓ | `apps/api/src/locations/map.controller.ts` |
| POST | `/map/background` | `MapController.uploadBackground` | 登录 | ✓ | `apps/api/src/locations/map.controller.ts` |
| PUT | `/map/decorations` | `MapController.putDecorations` | 登录 | ✓ | `apps/api/src/locations/map.controller.ts` |
| GET | `/map/export` | `MapController.export` | 登录 | ✓ | `apps/api/src/locations/map.controller.ts` |

## media（32）

| 方法 | 路径 | 处理函数 | 权限 | 契约 | 文件 |
| --- | --- | --- | --- | :-: | --- |
| GET | `/media` | `MediaController.list` | 登录 | ✓ | `apps/api/src/media/media.controller.ts` |
| POST | `/media` | `MediaController.create` | 登录 | ✓ | `apps/api/src/media/media.controller.ts` |
| PATCH | `/media/:id` | `MediaController.update` | 登录 | ✓ | `apps/api/src/media/media.controller.ts` |
| DELETE | `/media/:id` | `MediaController.remove` | 登录 | ✓ | `apps/api/src/media/media.controller.ts` |
| POST | `/media/:id/external-refs` | `MediaController.addExternalRefs` | 登录 | ✓ | `apps/api/src/media/media.controller.ts` |
| POST | `/media/:mediaId/requests` | `MediaController.createMediaRequest` | 登录 | ✓ | `apps/api/src/media/media.controller.ts` |
| GET | `/media/connector-settings` | `MediaController.connectorSettings` | `manage_integrations` | ✓ | `apps/api/src/media/media.controller.ts` |
| PUT | `/media/connector-settings/:kind` | `MediaController.updateConnectorSettings` | `manage_integrations` | ✓ | `apps/api/src/media/media.controller.ts` |
| DELETE | `/media/connector-settings/:kind` | `MediaController.resetConnectorSettings` | `manage_integrations` | ✓ | `apps/api/src/media/media.controller.ts` |
| POST | `/media/connector-settings/:kind/test` | `MediaController.testConnectorSettings` | `manage_integrations` | ✓ | `apps/api/src/media/media.controller.ts` |
| POST | `/media/connector-settings/:provider/playback-webhook` | `MediaController.rotatePlaybackWebhook` | `manage_integrations` | ✓ | `apps/api/src/media/media.controller.ts` |
| POST | `/media/connector-settings/moviepilot/webhook` | `MediaController.rotateMoviePilotWebhook` | `manage_integrations` | ✓ | `apps/api/src/media/media.controller.ts` |
| GET | `/media/connectors` | `MediaController.connectors` | 登录 | ✓ | `apps/api/src/media/media.controller.ts` |
| GET | `/media/library` | `MediaController.mediaLibrary` | 登录 | ✓ | `apps/api/src/media/media.controller.ts` |
| POST | `/media/library-availability` | `MediaController.libraryAvailability` | 登录 | ✓ | `apps/api/src/media/media.controller.ts` |
| POST | `/media/library/:libraryItemId/add` | `MediaController.addLibraryItem` | 登录 | ✓ | `apps/api/src/media/media.controller.ts` |
| GET | `/media/library/:libraryItemId/poster` | `MediaController.mediaLibraryPoster` | 公开 | ✓ | `apps/api/src/media/media.controller.ts` |
| POST | `/media/library/sync` | `MediaController.syncMediaLibrary` | `manage_integrations` | ✓ | `apps/api/src/media/media.controller.ts` |
| GET | `/media/metadata-sources` | `MediaController.metadataSources` | `manage_integrations` | ✓ | `apps/api/src/media/media.controller.ts` |
| PUT | `/media/metadata-sources/:provider` | `MediaController.updateMetadataSource` | `manage_integrations` | ✓ | `apps/api/src/media/media.controller.ts` |
| DELETE | `/media/metadata-sources/:provider` | `MediaController.resetMetadataSource` | `manage_integrations` | ✓ | `apps/api/src/media/media.controller.ts` |
| DELETE | `/media/playback-user-mappings/:mappingId` | `MediaController.unmapPlaybackUser` | `manage_integrations` | ✓ | `apps/api/src/media/media.controller.ts` |
| GET | `/media/playback-users` | `MediaController.playbackUsers` | `manage_integrations` | ✓ | `apps/api/src/media/media.controller.ts` |
| PUT | `/media/playback-users/:provider/:externalUserId/mapping` | `MediaController.mapPlaybackUser` | `manage_integrations` | ✓ | `apps/api/src/media/media.controller.ts` |
| GET | `/media/requests` | `MediaController.mediaRequests` | 登录 | ✓ | `apps/api/src/media/media.controller.ts` |
| DELETE | `/media/requests/:requestId` | `MediaController.cancelMediaRequest` | 登录 | ✓ | `apps/api/src/media/media.controller.ts` |
| POST | `/media/requests/:requestId/refresh` | `MediaController.refreshMediaRequest` | 登录 | ✓ | `apps/api/src/media/media.controller.ts` |
| GET | `/media/search` | `MediaController.search` | 登录 | ✓ | `apps/api/src/media/media.controller.ts` |
| GET | `/media/viewing-progress` | `MediaController.viewingProgress` | 登录 | ✓ | `apps/api/src/media/media.controller.ts` |
| GET | `/media/viewing-sessions` | `MediaController.viewingSessions` | 登录 | ✓ | `apps/api/src/media/media.controller.ts` |
| POST | `/media/webhooks/moviepilot/:integrationId/:secret` | `MediaController.receiveMoviePilotWebhook` | 公开 | ✓ | `apps/api/src/media/media.controller.ts` |
| POST | `/media/webhooks/playback/:provider/:integrationId/:secret` | `MediaController.receivePlaybackWebhook` | 公开 | ✓ | `apps/api/src/media/media.controller.ts` |

## memories（8）

| 方法 | 路径 | 处理函数 | 权限 | 契约 | 文件 |
| --- | --- | --- | --- | :-: | --- |
| GET | `/memories` | `MemoriesController.list` | 登录 | ✓ | `apps/api/src/memories/memories.controller.ts` |
| POST | `/memories` | `MemoriesController.create` | 登录 | ✓ | `apps/api/src/memories/memories.controller.ts` |
| GET | `/memories/:id` | `MemoriesController.detail` | 登录 | ✓ | `apps/api/src/memories/memories.controller.ts` |
| PATCH | `/memories/:id` | `MemoriesController.update` | 登录 | ✓ | `apps/api/src/memories/memories.controller.ts` |
| POST | `/memories/:id/archive` | `MemoriesController.archive` | 登录 | ✓ | `apps/api/src/memories/memories.controller.ts` |
| POST | `/memories/:id/photos` | `MemoriesController.uploadPhoto` | 登录 | ✓ | `apps/api/src/memories/memories.controller.ts` |
| POST | `/memories/:id/restore` | `MemoriesController.restore` | 登录 | ✓ | `apps/api/src/memories/memories.controller.ts` |
| GET | `/memories/:memoryId/photos/:photoId/content` | `MemoriesController.photoContent` | 公开 | ✓ | `apps/api/src/memories/memories.controller.ts` |

## menus（15）

| 方法 | 路径 | 处理函数 | 权限 | 契约 | 文件 |
| --- | --- | --- | --- | :-: | --- |
| GET | `/menu-dates` | `MenusController.dateCounts` | 登录 | ✓ | `apps/api/src/menus/menus.controller.ts` |
| PATCH | `/menu-items/:id` | `MenusController.updateItem` | 登录 | ✓ | `apps/api/src/menus/menus.controller.ts` |
| POST | `/menu-share-requests/:id/review` | `MenuSharesController.reviewRequest` | `place_meal_order` | ✓ | `apps/api/src/menus/menu-shares.controller.ts` |
| GET | `/menu-shares/:token` | `MenuSharesController.publicGet` | 公开 | ✓ | `apps/api/src/menus/menu-shares.controller.ts` |
| POST | `/menu-shares/:token/requests` | `MenuSharesController.publicSubmit` | 公开 | ✓ | `apps/api/src/menus/menu-shares.controller.ts` |
| DELETE | `/menu-shares/:token/requests/:requestId` | `MenuSharesController.publicWithdraw` | 公开 | ✓ | `apps/api/src/menus/menu-shares.controller.ts` |
| GET | `/menus` | `MenusController.get` | 登录 | ✓ | `apps/api/src/menus/menus.controller.ts` |
| PATCH | `/menus/:id/chef` | `MenusController.assignChef` | `update_meal_status` | ✓ | `apps/api/src/menus/menus.controller.ts` |
| POST | `/menus/:id/complete` | `MenusController.complete` | `update_meal_status` | ✓ | `apps/api/src/menus/menus.controller.ts` |
| GET | `/menus/:id/events` | `MenusController.events` | 登录 | ✓ | `apps/api/src/menus/menus.controller.ts` |
| POST | `/menus/:id/items` | `MenusController.addItems` | `place_meal_order` | ✓ | `apps/api/src/menus/menus.controller.ts` |
| GET | `/menus/shares` | `MenuSharesController.list` | 登录 | ✓ | `apps/api/src/menus/menu-shares.controller.ts` |
| POST | `/menus/shares` | `MenuSharesController.create` | `place_meal_order` | ✓ | `apps/api/src/menus/menu-shares.controller.ts` |
| DELETE | `/menus/shares/:id` | `MenuSharesController.revoke` | `place_meal_order` | ✓ | `apps/api/src/menus/menu-shares.controller.ts` |
| POST | `/menus/shares/:id/accept-all` | `MenuSharesController.acceptAll` | `place_meal_order` | ✓ | `apps/api/src/menus/menu-shares.controller.ts` |

## notifications（11）

| 方法 | 路径 | 处理函数 | 权限 | 契约 | 文件 |
| --- | --- | --- | --- | :-: | --- |
| GET | `/notification-channels` | `ExternalNotificationsController.listChannels` | 登录 | ✓ | `apps/api/src/notifications/external-notifications.controller.ts` |
| POST | `/notification-channels` | `ExternalNotificationsController.createChannel` | `manage_integrations` | ✓ | `apps/api/src/notifications/external-notifications.controller.ts` |
| PATCH | `/notification-channels/:id` | `ExternalNotificationsController.updateChannel` | `manage_integrations` | ✓ | `apps/api/src/notifications/external-notifications.controller.ts` |
| DELETE | `/notification-channels/:id` | `ExternalNotificationsController.deleteChannel` | `manage_integrations` | ✓ | `apps/api/src/notifications/external-notifications.controller.ts` |
| PUT | `/notification-channels/:id/preference` | `ExternalNotificationsController.updatePreference` | 登录 | ✓ | `apps/api/src/notifications/external-notifications.controller.ts` |
| POST | `/notification-channels/:id/test` | `ExternalNotificationsController.testChannel` | `manage_integrations` | ✓ | `apps/api/src/notifications/external-notifications.controller.ts` |
| GET | `/notification-deliveries` | `ExternalNotificationsController.listDeliveries` | 登录 | ✓ | `apps/api/src/notifications/external-notifications.controller.ts` |
| POST | `/notification-deliveries/:id/retry` | `ExternalNotificationsController.retryDelivery` | 登录 | ✓ | `apps/api/src/notifications/external-notifications.controller.ts` |
| GET | `/notifications` | `NotificationsController.list` | 登录 | ✓ | `apps/api/src/notifications/notifications.module.ts` |
| PATCH | `/notifications/:id/read` | `NotificationsController.markRead` | 登录 | ✓ | `apps/api/src/notifications/notifications.module.ts` |
| PATCH | `/notifications/read-all` | `NotificationsController.markAllRead` | 登录 | ✓ | `apps/api/src/notifications/notifications.module.ts` |

## points（14）

| 方法 | 路径 | 处理函数 | 权限 | 契约 | 文件 |
| --- | --- | --- | --- | :-: | --- |
| GET | `/points/accounts` | `PointsController.accounts` | 登录 | ✓ | `apps/api/src/points/points.controller.ts` |
| POST | `/points/adjustments` | `PointsController.adjust` | `manage_points` | ✓ | `apps/api/src/points/points.controller.ts` |
| GET | `/points/ledger` | `PointsController.ledger` | 登录 | ✓ | `apps/api/src/points/points.controller.ts` |
| POST | `/points/ledger/:id/reverse` | `PointsController.reverseLedger` | `manage_points` | ✓ | `apps/api/src/points/points.controller.ts` |
| GET | `/reward-redemptions` | `PointsController.redemptions` | 登录 | ✓ | `apps/api/src/points/points.controller.ts` |
| POST | `/reward-redemptions/:id/cancel` | `PointsController.cancel` | 登录 | ✓ | `apps/api/src/points/points.controller.ts` |
| POST | `/reward-redemptions/:id/decision` | `PointsController.decide` | `manage_points` | ✓ | `apps/api/src/points/points.controller.ts` |
| POST | `/reward-redemptions/:id/reverse` | `PointsController.reverseRedemption` | `manage_points` | ✓ | `apps/api/src/points/points.controller.ts` |
| GET | `/rewards` | `PointsController.rewards` | 登录 | ✓ | `apps/api/src/points/points.controller.ts` |
| POST | `/rewards` | `PointsController.createReward` | `manage_points` | ✓ | `apps/api/src/points/points.controller.ts` |
| PATCH | `/rewards/:id` | `PointsController.updateReward` | `manage_points` | ✓ | `apps/api/src/points/points.controller.ts` |
| POST | `/rewards/:id/redemptions` | `PointsController.redeem` | 登录 | ✓ | `apps/api/src/points/points.controller.ts` |
| GET | `/task-points-approvals` | `PointsController.taskApprovals` | 登录 | ✓ | `apps/api/src/points/points.controller.ts` |
| POST | `/task-points-approvals/:id/decision` | `PointsController.decideTaskApproval` | `manage_points` | ✓ | `apps/api/src/points/points.controller.ts` |

## polls（8）

| 方法 | 路径 | 处理函数 | 权限 | 契约 | 文件 |
| --- | --- | --- | --- | :-: | --- |
| GET | `/polls` | `PollsController.list` | 登录 | ✓ | `apps/api/src/polls/polls.controller.ts` |
| POST | `/polls` | `PollsController.create` | 登录 | ✓ | `apps/api/src/polls/polls.controller.ts` |
| GET | `/polls/:id` | `PollsController.get` | 登录 | ✓ | `apps/api/src/polls/polls.controller.ts` |
| PATCH | `/polls/:id` | `PollsController.update` | 登录 | ✓ | `apps/api/src/polls/polls.controller.ts` |
| DELETE | `/polls/:id` | `PollsController.archive` | 登录 | ✓ | `apps/api/src/polls/polls.controller.ts` |
| POST | `/polls/:id/close` | `PollsController.close` | 登录 | ✓ | `apps/api/src/polls/polls.controller.ts` |
| POST | `/polls/:id/reopen` | `PollsController.reopen` | 登录 | ✓ | `apps/api/src/polls/polls.controller.ts` |
| POST | `/polls/:id/votes` | `PollsController.vote` | 登录 | ✓ | `apps/api/src/polls/polls.controller.ts` |

## recipes（7）

| 方法 | 路径 | 处理函数 | 权限 | 契约 | 文件 |
| --- | --- | --- | --- | :-: | --- |
| POST | `/dishes/:dishId/recipe-variants` | `RecipesController.createVariant` | 登录 | ✓ | `apps/api/src/recipes/recipes.controller.ts` |
| POST | `/member-dish-skills` | `RecipesController.upsertSkill` | 登录 | ✓ | `apps/api/src/recipes/recipes.controller.ts` |
| DELETE | `/members/:memberId/dish-skills/:dishId` | `RecipesController.removeSkill` | 登录 | ✓ | `apps/api/src/recipes/recipes.controller.ts` |
| PATCH | `/recipe-variants/:id` | `RecipesController.updateVariant` | 登录 | ✓ | `apps/api/src/recipes/recipes.controller.ts` |
| DELETE | `/recipe-variants/:id` | `RecipesController.archiveVariant` | 登录 | ✓ | `apps/api/src/recipes/recipes.controller.ts` |
| GET | `/recipes` | `RecipesController.list` | 登录 | ✓ | `apps/api/src/recipes/recipes.controller.ts` |
| GET | `/recipes/:dishId` | `RecipesController.get` | 登录 | ✓ | `apps/api/src/recipes/recipes.controller.ts` |

## reminders（5）

| 方法 | 路径 | 处理函数 | 权限 | 契约 | 文件 |
| --- | --- | --- | --- | :-: | --- |
| GET | `/reminder-sources` | `RemindersController.listSources` | 登录 | ✓ | `apps/api/src/reminders/reminders.controller.ts` |
| GET | `/reminders` | `RemindersController.list` | 登录 | ✓ | `apps/api/src/reminders/reminders.controller.ts` |
| POST | `/reminders` | `RemindersController.create` | 登录 | ✓ | `apps/api/src/reminders/reminders.controller.ts` |
| PATCH | `/reminders/:id` | `RemindersController.update` | 登录 | ✓ | `apps/api/src/reminders/reminders.controller.ts` |
| DELETE | `/reminders/:id` | `RemindersController.cancel` | 登录 | ✓ | `apps/api/src/reminders/reminders.controller.ts` |

## shopping（5）

| 方法 | 路径 | 处理函数 | 权限 | 契约 | 文件 |
| --- | --- | --- | --- | :-: | --- |
| POST | `/shopping-items` | `ShoppingController.addManual` | `manage_shopping` | ✓ | `apps/api/src/shopping/shopping.module.ts` |
| PATCH | `/shopping-items/:id` | `ShoppingController.check` | `manage_shopping` | ✓ | `apps/api/src/shopping/shopping.module.ts` |
| DELETE | `/shopping-items/:id` | `ShoppingController.remove` | `manage_shopping` | ✓ | `apps/api/src/shopping/shopping.module.ts` |
| GET | `/shopping-list` | `ShoppingController.list` | 登录 | ✓ | `apps/api/src/shopping/shopping.module.ts` |
| POST | `/shopping-list/generate` | `ShoppingController.generate` | `manage_shopping` | ✓ | `apps/api/src/shopping/shopping.module.ts` |

## smart-home（25）

| 方法 | 路径 | 处理函数 | 权限 | 契约 | 文件 |
| --- | --- | --- | --- | :-: | --- |
| GET | `/smart-home/commands` | `SmartHomeController.recentCommands` | `manage_integrations` | ✓ | `apps/api/src/smart-home/smart-home.module.ts` |
| GET | `/smart-home/connector-settings` | `SmartHomeController.connectorSettings` | `manage_integrations` | ✓ | `apps/api/src/smart-home/smart-home.module.ts` |
| PUT | `/smart-home/connector-settings` | `SmartHomeController.updateConnectorSettings` | `manage_integrations` | ✓ | `apps/api/src/smart-home/smart-home.module.ts` |
| DELETE | `/smart-home/connector-settings` | `SmartHomeController.resetConnectorSettings` | `manage_integrations` | ✓ | `apps/api/src/smart-home/smart-home.module.ts` |
| POST | `/smart-home/connector-settings/test` | `SmartHomeController.testConnectorSettings` | `manage_integrations` | ✓ | `apps/api/src/smart-home/smart-home.module.ts` |
| GET | `/smart-home/devices` | `SmartHomeController.devices` | 登录 | ✓ | `apps/api/src/smart-home/smart-home.module.ts` |
| POST | `/smart-home/devices` | `SmartHomeController.addDevice` | `manage_integrations` | ✓ | `apps/api/src/smart-home/smart-home.module.ts` |
| PATCH | `/smart-home/devices/:id` | `SmartHomeController.updateDevice` | `manage_integrations` | ✓ | `apps/api/src/smart-home/smart-home.module.ts` |
| DELETE | `/smart-home/devices/:id` | `SmartHomeController.removeDevice` | `manage_integrations` | ✓ | `apps/api/src/smart-home/smart-home.module.ts` |
| POST | `/smart-home/devices/:id/command` | `SmartHomeController.command` | 登录 | ✓ | `apps/api/src/smart-home/smart-home.module.ts` |
| GET | `/smart-home/devices/:id/history` | `SmartHomeController.history` | 登录 | ✓ | `apps/api/src/smart-home/smart-home.module.ts` |
| GET | `/smart-home/devices/:id/panel` | `SmartHomeController.panel` | 登录 | ✓ | `apps/api/src/smart-home/smart-home.module.ts` |
| GET | `/smart-home/devices/merge-report` | `SmartHomeController.mergeReport` | `manage_integrations` | ✓ | `apps/api/src/smart-home/smart-home.module.ts` |
| GET | `/smart-home/entity-directory` | `SmartHomeController.entityDirectory` | `manage_integrations` | ✓ | `apps/api/src/smart-home/smart-home.module.ts` |
| GET | `/smart-home/links` | `SmartHomeLinksController.list` | `manage_integrations` | ✓ | `apps/api/src/smart-home/smart-home.module.ts` |
| POST | `/smart-home/links` | `SmartHomeLinksController.create` | `manage_integrations` | ✓ | `apps/api/src/smart-home/smart-home.module.ts` |
| PATCH | `/smart-home/links/:id` | `SmartHomeLinksController.update` | `manage_integrations` | ✓ | `apps/api/src/smart-home/smart-home.module.ts` |
| DELETE | `/smart-home/links/:id` | `SmartHomeLinksController.remove` | `manage_integrations` | ✓ | `apps/api/src/smart-home/smart-home.module.ts` |
| POST | `/smart-home/links/:id/run` | `SmartHomeLinksController.testRun` | `manage_integrations` | ✓ | `apps/api/src/smart-home/smart-home.module.ts` |
| GET | `/smart-home/states` | `SmartHomeController.states` | 登录 | ✓ | `apps/api/src/smart-home/smart-home.module.ts` |
| GET | `/smart-home/webhook-settings` | `SmartHomeWebhookController.settings` | `manage_integrations` | ✓ | `apps/api/src/smart-home/smart-home.module.ts` |
| GET | `/smart-home/webhook-settings/events` | `SmartHomeWebhookController.events` | `manage_integrations` | ✓ | `apps/api/src/smart-home/smart-home.module.ts` |
| PUT | `/smart-home/webhook-settings/rules` | `SmartHomeWebhookController.updateRules` | `manage_integrations` | ✓ | `apps/api/src/smart-home/smart-home.module.ts` |
| POST | `/smart-home/webhook-settings/secret` | `SmartHomeWebhookController.rotate` | `manage_integrations` | ✓ | `apps/api/src/smart-home/smart-home.module.ts` |
| POST | `/smart-home/webhook/:householdId` | `SmartHomeWebhookController.receive` | 公开 | ✓ | `apps/api/src/smart-home/smart-home.module.ts` |

## system（10）

| 方法 | 路径 | 处理函数 | 权限 | 契约 | 文件 |
| --- | --- | --- | --- | :-: | --- |
| GET | `/health/live` | `HealthController.live` | 公开 | ✓ | `apps/api/src/system/health.controller.ts` |
| GET | `/health/ready` | `HealthController.ready` | 公开 | ✓ | `apps/api/src/system/health.controller.ts` |
| GET | `/system/backups` | `SystemBackupController.dashboard` | 登录 | ✓ | `apps/api/src/system/system-backup.controller.ts` |
| POST | `/system/backups/capacity-checks` | `SystemBackupController.queueCapacityCheck` | 登录 | ✓ | `apps/api/src/system/system-backup.controller.ts` |
| PUT | `/system/backups/policy` | `SystemBackupController.updatePolicy` | 登录 | ✓ | `apps/api/src/system/system-backup.controller.ts` |
| POST | `/system/backups/runs` | `SystemBackupController.queueBackup` | 登录 | ✓ | `apps/api/src/system/system-backup.controller.ts` |
| PATCH | `/system/backups/runs/:id/cancel` | `SystemBackupController.cancelRun` | 登录 | ✓ | `apps/api/src/system/system-backup.controller.ts` |
| POST | `/system/backups/runs/:id/restore-drills` | `SystemBackupController.queueRestoreDrill` | 登录 | ✓ | `apps/api/src/system/system-backup.controller.ts` |
| GET | `/system/modules` | `SystemModulesController.list` | 登录 | ✓ | `apps/api/src/system/system-modules.controller.ts` |
| PATCH | `/system/modules/:key` | `SystemModulesController.update` | `manage_integrations` | ✓ | `apps/api/src/system/system-modules.controller.ts` |

## tasks（5）

| 方法 | 路径 | 处理函数 | 权限 | 契约 | 文件 |
| --- | --- | --- | --- | :-: | --- |
| GET | `/tasks` | `TasksController.list` | 登录 | ✓ | `apps/api/src/tasks/tasks.controller.ts` |
| POST | `/tasks` | `TasksController.create` | 登录 | ✓ | `apps/api/src/tasks/tasks.controller.ts` |
| PATCH | `/tasks/:id` | `TasksController.update` | 登录 | ✓ | `apps/api/src/tasks/tasks.controller.ts` |
| DELETE | `/tasks/:id` | `TasksController.archive` | 登录 | ✓ | `apps/api/src/tasks/tasks.controller.ts` |
| PATCH | `/tasks/:taskId/instances/:dueDate` | `TasksController.updateOccurrence` | 登录 | ✓ | `apps/api/src/tasks/tasks.controller.ts` |

## today（1）

| 方法 | 路径 | 处理函数 | 权限 | 契约 | 文件 |
| --- | --- | --- | --- | :-: | --- |
| GET | `/today/attention` | `TodayAttentionController.get` | 登录 | ✓ | `apps/api/src/today/today-attention.controller.ts` |

## travel（21）

| 方法 | 路径 | 处理函数 | 权限 | 契约 | 文件 |
| --- | --- | --- | --- | :-: | --- |
| GET | `/travel-plans` | `TravelController.listPlans` | 登录 | ✓ | `apps/api/src/travel/travel.controller.ts` |
| POST | `/travel-plans` | `TravelController.createPlan` | 登录 | ✓ | `apps/api/src/travel/travel.controller.ts` |
| GET | `/travel-plans/:id` | `TravelController.detail` | 登录 | ✓ | `apps/api/src/travel/travel.controller.ts` |
| PATCH | `/travel-plans/:id` | `TravelController.updatePlan` | 登录 | ✓ | `apps/api/src/travel/travel.controller.ts` |
| POST | `/travel-plans/:id/archive` | `TravelController.archivePlan` | 登录 | ✓ | `apps/api/src/travel/travel.controller.ts` |
| POST | `/travel-plans/:id/cancel` | `TravelController.cancelPlan` | 登录 | ✓ | `apps/api/src/travel/travel.controller.ts` |
| POST | `/travel-plans/:id/complete` | `TravelController.completePlan` | 登录 | ✓ | `apps/api/src/travel/travel.controller.ts` |
| POST | `/travel-plans/:id/reopen` | `TravelController.reopenPlan` | 登录 | ✓ | `apps/api/src/travel/travel.controller.ts` |
| POST | `/travel-plans/:id/restore` | `TravelController.restorePlan` | 登录 | ✓ | `apps/api/src/travel/travel.controller.ts` |
| POST | `/travel-plans/:planId/items` | `TravelController.createItem` | 登录 | ✓ | `apps/api/src/travel/travel.controller.ts` |
| PATCH | `/travel-plans/:planId/items/:itemId` | `TravelController.updateItem` | 登录 | ✓ | `apps/api/src/travel/travel.controller.ts` |
| POST | `/travel-plans/:planId/items/:itemId/archive` | `TravelController.archiveItem` | 登录 | ✓ | `apps/api/src/travel/travel.controller.ts` |
| POST | `/travel-plans/:planId/items/:itemId/complete` | `TravelController.completeItem` | 登录 | ✓ | `apps/api/src/travel/travel.controller.ts` |
| POST | `/travel-plans/:planId/items/:itemId/restore` | `TravelController.restoreItem` | 登录 | ✓ | `apps/api/src/travel/travel.controller.ts` |
| POST | `/travel-plans/:planId/items/:itemId/skip` | `TravelController.skipItem` | 登录 | ✓ | `apps/api/src/travel/travel.controller.ts` |
| POST | `/travel-plans/:planId/templates/:templateId/apply` | `TravelController.applyTemplate` | 登录 | ✓ | `apps/api/src/travel/travel.controller.ts` |
| GET | `/travel-templates` | `TravelController.listTemplates` | 登录 | ✓ | `apps/api/src/travel/travel.controller.ts` |
| POST | `/travel-templates` | `TravelController.createTemplate` | 登录 | ✓ | `apps/api/src/travel/travel.controller.ts` |
| PATCH | `/travel-templates/:id` | `TravelController.updateTemplate` | 登录 | ✓ | `apps/api/src/travel/travel.controller.ts` |
| POST | `/travel-templates/:id/archive` | `TravelController.archiveTemplate` | 登录 | ✓ | `apps/api/src/travel/travel.controller.ts` |
| POST | `/travel-templates/:id/restore` | `TravelController.restoreTemplate` | 登录 | ✓ | `apps/api/src/travel/travel.controller.ts` |

## upload（1）

| 方法 | 路径 | 处理函数 | 权限 | 契约 | 文件 |
| --- | --- | --- | --- | :-: | --- |
| POST | `/upload` | `UploadController.upload` | 登录 | ✓ | `apps/api/src/upload/upload.module.ts` |

