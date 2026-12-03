# 小管家 · 财务增强计划（Phase K，交接给执行 agent）

> 放进仓库 `docs/finance-plan.md`。硬规矩、SOP、提交格式沿用 `docs/execution-plan.md` §1～§3，不重复。
> 2026-10-04 King 看了 [HomeLedger](https://github.com/sucraft-hub/homeledger)（自托管家庭记账，Express + EJS + SQLite），觉得有几样可以结合进小管家的财务模块。本计划只借它的**产品设计**，不搬代码：技术栈完全不同（我们是 NestJS/TypeORM + React + zod contracts），而且该仓库页面上没有看到 LICENSE 文件，没有明确许可证的代码不能复制。
> 排期：**排在 J1 / J1b 之后。** K0、K1、K3、K4 不依赖助理层，可以在等家庭试用原话（J3 前置条件）的空档做；K2 的截图识别依赖 J4 的云端档配置与脱敏，放到 J4 之后。
> **King 拍板（2026-10-05）**：同意本计划全部决定——分期 K0→K1→K3→K4→（J4 后）K2、只借设计不搬代码、权限口径、导入先预览再入库、单号去重、K2 走云端档。K1 开工前先拿真实的支付宝/微信导出文件核对 §3-K1 的导出路径与列名。
> **2026-10-06 执行顺序调整为 K0 → K3 → K4 → K1（K1 等真实账单样例）。**
> **2026-10-07 K1 已做**：King 不再提供真实文件，样例按已知格式自造；演示栈升级后由 King 用真实导出文件核对列名（对不上只改 `import-formats.ts`，见 §8.5）。
> 定位：财务是 18 个插件之一（key `finance`），本计划所有改动都落在财务插件自己的表、服务、页面和 manifest 里，不动内核。

---

## 0. 现状与判断

现有财务模块（`apps/api/src/finance/finance.module.ts` 992 行、`packages/contracts/src/finance.ts`、迁移 `1785232100000-add-family-finance.ts`、`apps/web/src/pages/finance.tsx` + 5 个组件）：

| 已有 | 说明 |
| --- | --- |
| 账户 | 5 种 `cash / bank / alipay / wechat / other`，`openingBalance` + postings 求余额，只支持 CNY（CHECK 约束） |
| 分类 | 平铺一层，`kind` 收入/支出，12 个内置 `systemKey`（餐饮、居家、交通、购物、娱乐、医疗、人情、其他；工资、奖金、报销、其他） |
| 流水 | `expense / income / transfer / reversal`，复式 postings（转账两条、冲销反向复制），`idempotencyKey` 去重，`sourceType` 已能标来源：`manual / agent / shopping_item / asset / media_subscription / finance_transaction` |
| 预算 | 按分类的月预算，`today-attention.rules.ts` 已有超预算留意 |
| 汇总 | `GET /finance/summary`：月收支、账户余额、分类花销、预算执行 |
| 助理 | `propose_finance_transaction` 提案工具；`architecture.md` §3.2 已写了 `finance.record-expense` 意图模板（J3 实现） |
| 联动 | 购物清单「买到」可生成流水（`shopping_item`）；资产续费、观影订阅有来源标记 |

**没有的**（对照 HomeLedger，按对家庭使用的价值排序）：支付宝/微信账单导入、截图记账、周期账单自动入账、信用卡账户（额度/账单日/还款日）、更完整的默认分类。AA 分摊、贷款台账、储蓄目标、多币种、对外 Open API 也没有，但本期不做（见 §1）。

判断：家里人不会一笔一笔手录，**导入是决定财务模块会不会被用起来的那一项**，排第一。截图/自然语言记账是第二入口，和助理层的规则引擎思路一致（HomeLedger 的「没配 API 就退回规则解析」正是我们 10-01 拍板的分层）。

---

## 1. 已拍板 / 不做的事

| 已拍板 | 说明 |
| --- | --- |
| 只借设计不搬代码 | 见文首；实现全部按我们现有的实体/契约/测试规矩来 |
| 权限口径沿用 `architecture.md` §8.6 第 3 条 | 普通成员可记账、看流水；账户、预算、冲销仅管理员。**导入、截图记账都算「记账」**，普通成员可用，但只能导入到已存在的账户 |
| 导入必须预览再入库 | 永远不「上传即入库」；预览里逐行可勾选、可改分类，确认后才写 |
| 去重靠交易单号 | 支付宝/微信导出都带唯一单号；`(householdId, sourceType, externalId)` 唯一索引，重复导入同一文件零副作用 |
| 分类映射会学习 | 用户在预览里改过的「商户 → 分类」记下来，下次自动用；不做云端分类 |
| 周期账单与资产续费、观影订阅不合并 | 三者语义不同（固定支出 / 一件东西的续费 / 一个服务的订阅），只在汇总页把三者的「固定支出」合一行展示 |
| 截图识别走云端第 2 档 | 用 J4 的 BYOK 配置、脱敏与每日上限，不单独再做一套 API 配置；没配云端时入口隐藏 |
| 仍只支持 CNY | CHECK 约束不动 |

| 不做 | 原因 |
| --- | --- |
| AA 分摊 | 一家人共用账本，分摊需求弱；真要分摊用 `actor` 字段按人统计已够 |
| 贷款台账、储蓄目标 | 低频；预算 + 账户余额能覆盖大部分 |
| 多币种与汇率 | 自家没有需求，加上去每个金额口都要带币种 |
| 对外 Open API / 机器人入口 | 助理层的 `propose_*` + MCP 已经是这条路，不另开 token 体系 |
| 本地 OCR（Tesseract） | 中文账单截图识别质量差；本地档若要做用 Ollama 视觉模型，排 J5 之后再议 |
| 二级分类 | 平铺一层 + 补齐到 30 个左右够用；二级分类让记账多一步 |
| 把银行流水 / 信用卡账单也做导入 | 格式各家不同，先只做支付宝、微信 + 通用 CSV |

---

## 2. 数据模型

新迁移一份（编号顺延），全部带 `householdId`，家庭隔离测试照旧补。

### 2.1 `finance_transactions` 加列

| 列 | 类型 | 说明 |
| --- | --- | --- |
| externalId | varchar(64) 可空 | 支付宝「交易订单号」/ 微信「交易单号」；`UQ (householdId, sourceType, externalId)` 部分索引（externalId 非空时） |
| merchant | varchar(120) 可空 | 交易对方；导入与截图识别填，手工记账可不填 |
| attachmentPath | varchar(255) 可空 | 截图文件名，文件放 `uploads/.private/finance/<家庭>/`（和地图底图同一套做法，整个 uploads 已在备份里） |

`FINANCE_TRANSACTION_SOURCE_TYPES` 加 `'import'`、`'recurring'`、`'screenshot'`。

### 2.2 `finance_imports` 导入批次

| 列 | 类型 | 说明 |
| --- | --- | --- |
| id / householdId | | |
| source | `alipay` / `wechat` / `csv` | |
| fileName | varchar(255) | 只记名字，原文件不保留 |
| accountId | uuid FK | 导入到哪个账户 |
| status | `previewing` / `committed` / `discarded` | 预览阶段的解析结果放服务端缓存（或 jsonb 列 `preview`），确认后清空 |
| totalRows / importedRows / skippedRows / duplicateRows | int | |
| rangeFrom / rangeTo | date | 文件里的时间范围，展示用 |
| createdById / createdAt / committedAt | | |

### 2.3 `finance_merchant_rules` 商户 → 分类映射

| 列 | 类型 | 说明 |
| --- | --- | --- |
| id / householdId | | |
| pattern | varchar(120) | 商户名归一化后的关键词（去掉「-」后缀、门店编号等） |
| categoryId | uuid FK | |
| hits | int | 命中次数，排序用 |
| updatedAt | | |

内置一份不入库的默认关键词表（美团/饿了么 → 餐饮，滴滴/高德/地铁 → 交通，京东/淘宝/拼多多 → 购物，国家电网/燃气/水务 → 居家，药房/医院 → 医疗……），家庭规则优先于默认表。

### 2.4 `finance_recurring` 周期账单

| 列 | 类型 | 说明 |
| --- | --- | --- |
| id / householdId | | |
| title | varchar(120) | 房租、物业费、水电、视频会员…… |
| type | `expense` / `income` | 收入也有周期（工资） |
| amount | numeric(14,2) | |
| accountId / categoryId | uuid FK | |
| cadence | `weekly` / `monthly` / `quarterly` / `yearly` | |
| anchorOn | date | 第一次应扣日；monthly 取其 day（29～31 日按月末处理） |
| nextDueOn | date | 由 anchorOn + cadence 推进 |
| autoPost | bool | true：到期自动落流水；false：到期只提醒，人点「已付」才落 |
| lastPostedOn | date 可空 | |
| isActive / createdById / updatedById / version | | |

自动落的流水：`sourceType = 'recurring'`，`idempotencyKey = recurring:<id>:<nextDueOn>`，天然幂等。

### 2.5 `finance_accounts` 加信用卡

`type` 加 `'credit'`；加列 `creditLimit numeric 可空`、`billingDay smallint 可空`、`dueDay smallint 可空`（只对 credit 有意义，CHECK 约束非 credit 时为空）。信用卡余额为负表示欠款；还款就是现有的 `transfer`（银行 → 信用卡），不加新流水类型。

### 2.6 分类种子

`DEFAULT_CATEGORIES` 从 12 个补到约 30 个，仍平铺。支出补：服饰、教育、育儿、宠物、通讯、水电燃气、物业房租、保险、维修、旅行、数码、烟酒零食；收入补：理财收益、退款、红包。已存在家庭的补种子沿用现有「按 systemKey 缺则补」逻辑，不覆盖用户改过的名字。

---

## 3. 分期

### K0 分类补齐与契约（XS，半天）

§2.6 的种子；`contracts/finance.ts` 加 `'credit'`、三个新 sourceType、`merchant / externalId / attachmentPath` 字段（可选）；manifest 不变。

### K1 支付宝 / 微信账单导入（M，约 4 天）

**入口**：财务页「导入账单」按钮（`record_finance` 能力）。先选账户、选来源，再传文件。

**解析**（`apps/api/src/finance/import/`，每个来源一个 parser，纯函数、单测覆盖）：

| | 支付宝 | 微信 |
| --- | --- | --- |
| 导出路径 | App → 我的 → 账单 → 右上角 … → 开具交易流水证明 → 用于个人对账 → 邮箱收 CSV | App → 我 → 服务 → 钱包 → 账单 → 常见问题 → 下载账单 → 用于个人对账 |
| 编码 | GBK | UTF-8 |
| 表头前 | 若干行说明文字，到「交易时间」那一行才是表头 | 同上，到「交易时间」 |
| 关键列 | 交易时间、交易分类、交易对方、商品说明、收/支、金额、收/付款方式、交易状态、交易订单号 | 交易时间、交易类型、交易对方、商品、收/支、金额(元)、支付方式、当前状态、交易单号 |
| 金额 | 纯数字 | `¥12.00` 去符号 |

列名以「包含」匹配，不按固定位置，两家改版时只改映射表。通用 CSV：用户在预览前手动指定「日期 / 金额 / 收支 / 对方 / 备注 / 单号」六列对应关系。

**行分类规则**（预览里逐行可改）：

| 原始 | 处理 |
| --- | --- |
| 收/支 = 支出，状态 = 交易成功 | expense，分类按 §2.3 规则 |
| 收/支 = 收入 | income，默认「其他收入」；对方含「退款」→ 分类「退款」 |
| 收/支 = 不计收支 | 默认不勾选（余额宝转入转出、零钱通、信用卡还款、亲友转账）；若对方能对上家庭里另一个账户名，建议 transfer |
| 状态 = 交易关闭 / 退款成功 / 已全额退款 | 默认不勾选 |
| 交易单号已存在（`externalId` 命中） | 标「已导入」，不可勾选 |
| 同账户、同金额、同日已有一笔手工/截图流水 | 标「疑似重复」，默认不勾选，可手动勾上 |

**预览页**：表格列 = 勾选 / 日期 / 对方 / 商品 / 金额 / 收支 / 分类（下拉可改）/ 标记。顶部汇总：共 N 行，建议导入 M 行，已导入 X，疑似重复 Y。底部「确认导入」。改过分类的行，确认时写 `finance_merchant_rules`。

**写入**：事务内批量建流水（走现有 `createTransaction` 的内部方法，复用 postings 逻辑），`sourceType = 'import'`，`idempotencyKey = import:<importId>:<externalId>`。完成后 toast「导入 M 笔，跳过 S 笔」，批次记录可在「导入记录」里看（只列表，不回滚——回滚用现有冲销逐笔做，或下一轮再议「撤销整批」）。

**限制**：文件 ≤ 5 MB、≤ 5000 行；预览缓存 30 分钟过期。

### K2 截图记账（S～M，约 3 天，排 J4 之后）

**入口**：「记一笔」表单顶部「传截图」；仅当家庭已开云端档且配置了支持图像的模型时显示。

**流程**：上传图片（≤ 4 MB，jpg/png/webp）→ 服务端调 J4 的云端适配器（OpenAI 兼容 vision，提示词要求只返回 JSON：`amount / direction / merchant / occurredAt / payMethod / note`）→ 结果预填表单（金额、对方、日期、分类按 §2.3 规则、账户按 payMethod 猜：含「花呗/余额/支付宝」→ alipay，「零钱/微信」→ wechat，「信用卡」→ credit 类账户）→ 用户确认才落流水，`sourceType = 'screenshot'`，截图存 `attachmentPath`，流水详情可看截图。

**与导入的关系**：截图记的流水没有交易单号，之后导入 CSV 时靠 §3-K1 的「疑似重复」规则提示，由人决定。

**自然语言记账**不在本阶段：`finance.record-expense` 模板由 J3 的第 0 档引擎实现；K2 只补一条「截图里的文字也可以喂给第 0 档做兜底」的接口，不实现。

**脱敏**：截图里有卡号、姓名，发云端前不做图片脱敏（做不到），但遵守 J4 的「云端档默认关 + 每日上限」，并在开关说明里写明「截图会发给你配置的模型服务商」。

### K3 周期账单（M，约 3 天）

**页面**：财务页新分段「固定支出」（管理员可增删改，成员只读）：列表 = 标题 / 金额 / 周期 / 下次日期 / 自动记账开关。月汇总页「固定支出」一行 = 周期账单月均 + 资产续费月均 + 观影订阅月均（后两者只读汇总，各自仍在原模块管理）。

**调度**：沿用 agent-routine / 资产续费已有的每日任务机制，每天上海时间 06:00 扫 `nextDueOn <= today && isActive`：`autoPost` 的直接落流水并推进 `nextDueOn`；非 autoPost 的进「留意」（`FinanceRecurringDueProvider`，到期前 3 天到当天），点「已付」落流水并推进。漏跑多天（NAS 关机）时逐期补落，每期一条，靠 idempotencyKey 不重复。

**manifest**：`attention` 列表加这个 provider；`eventRoutes` 不变。

### K4 信用卡账户（S，约 1.5 天）

§2.5 的列；账户卡片对 credit 显示「欠款 / 额度 / 账单日 / 还款日」；留意：还款日前 3 天且欠款 > 0 → 「信用卡 X 还款日 N 日，欠 ¥…」（`FinanceCreditDueProvider`）。还款用现有转账。预算汇总里信用卡消费按流水本身的分类计入，不按还款计入（避免重复算支出）。

### K5 流水编辑与批量整理（M，约 3～4 天；2026-10-07 King 实测 K1 后提出）

**起因**：King 用真实微信账单导入一批后，发现流水只能「撤销」不能改——导入进来的几乎全是「其他支出」，名字和备注里带着订单号、「转账备注:微信转账」之类的垃圾，一笔笔重记不现实。对照一木记账、钱迹等记账 App，它们的共同做法是：点一笔就能改、多选能批量改分类 / 账户 / 删、改过的分类自动学成规则、分类选择一屏可达。本阶段把这四样补上。

**拍板（随 K5 指令一并定）**

| 项 | 口径 |
| --- | --- |
| 改「不动钱」的字段（名称、分类、备注、日期、商户）| 原地改，不产生新流水；成员可改自己记的（含自己导入的），管理员可改任何 |
| 改金额、改账户、改收支方向 | 账本内部仍是「冲销原笔 + 新记一笔」（复式 postings 不破坏），界面上表现为一次编辑，列表只显示新的那笔、旧的和冲销对默认折叠；成员只能对自己记的做，管理员任意 |
| 删除 | 同上走冲销；界面叫「删除」，默认从列表隐藏（筛选里可「显示已删除」）；成员只能删自己记的 |
| 批量 | 多选 → 改分类 / 改账户 / 删除，上限 200 条一次；权限按单条规则逐条校验，不够权限的跳过并提示数量 |
| 分类学习 | 在流水里改分类时写 `finance_merchant_rules`（和导入预览同一张表）；同一商户在列表里还有别的笔时提示「同时把另外 N 笔也改成 X？」 |
| 导入清洗 | 名称 / 备注去掉订单号样式的 token（`Z` + 数字、≥ 16 位纯数字）、去掉「转账备注:」「收款方备注:」「商品说明:」等固定前缀；清洗后为空则不写备注 |
| 分类选择器 | 网格一屏可达，最近用过的 6 个置顶，支出 / 收入分页；记一笔与编辑共用 |
| 搜索 | 流水顶部加关键词搜索（名称 / 商户 / 备注）+ 分类 / 账户 / 成员筛选；筛选与月份叠加 |
| 不做 | 二级分类、标签、多账本、手势侧滑（手机上用多选代替） |

### K6 不做（记录以备后用）

AA 分摊、贷款台账、储蓄目标、多币种、对外 token API、整批撤销导入、本地视觉模型、二级分类、标签。

---

## 4. 权限矩阵（与 §8.6 第 3 条对齐）

| 动作 | 普通成员 | 管理员 |
| --- | --- | --- |
| 记一笔、看流水、看汇总 | ✓ | ✓ |
| 导入账单（到已有账户） | ✓ | ✓ |
| 截图记账 | ✓（家庭开了云端档时） | ✓ |
| 建 / 改 / 停账户（含信用卡） | — | ✓ |
| 预算、冲销 | — | ✓ |
| 周期账单增删改、自动记账开关 | — | ✓ |
| 周期账单「已付」 | ✓ | ✓ |
| 商户映射规则（随预览改分类、流水里改分类自动写） | ✓ | ✓ |
| 改一笔、删一笔、批量改分类 / 账户 / 删除（K5） | 自己记的（周期账单自动记的除外） | ✓ |

能力名：现有 `view_finance / record_finance / manage_finance`，不加新能力；导入、截图、「已付」、改 / 删自己记的流水归 `record_finance`，其余归 `manage_finance`。

---

## 5. 验收（每个子阶段合入前）

- **K0**：新家庭种子 30 个分类；老家庭升级后缺的补上、改过名的不动。
- **K1**：用 `apps/api/test/fixtures/finance/` 下的两份脱敏样例（支付宝 GBK、微信 UTF-8，各 ≥ 50 行，覆盖支出 / 收入 / 不计收支 / 交易关闭 / 退款）：预览行数与标记正确；确认导入后流水数、账户余额正确；**同一文件再导一次 0 新增**；改一行分类后再导相似商户自动命中；普通成员能导入、不能选不存在的账户；e2e：上传 → 预览 → 改分类 → 确认 → 流水里能看到。
- **K2**：mock 云端适配器返回固定 JSON，表单预填正确；未开云端档时入口不渲染；流水详情能打开截图；截图文件在备份里。
- **K3**：建一条月付 autoPost，把系统时间推到到期日跑调度，流水生成一条且再跑不重复；漏跑 3 期补 3 条；非 autoPost 的在留意里出现并能「已付」；汇总页固定支出三项合计正确。
- **K4**：建信用卡账户、记两笔支出、转账还款后欠款归零；还款日前 3 天留意出现；预算汇总不把还款算成支出。
- 全部：家庭隔离测试、Playwright 全量零改动通过、`docs/api-inventory.md` 补新路由。

---

## 6. 工作量与顺序

| 阶段 | 量 | 前置 |
| --- | --- | --- |
| K0 | XS（0.5 天） | J1 财务域迁完 |
| K1 | M（4 天） | K0 |
| K3 | M（3 天） | K0 |
| K4 | S（1.5 天） | K0 |
| K2 | S～M（3 天） | K0、**J4 云端适配器** |

合计约 12 天。顺序：K0 → K1 → K3 → K4 →（J4 之后）K2。K1/K3/K4 互不依赖，可按空档穿插；都不改内核、不改页面骨架，可在家庭试用期间上线。

---

## 7. 从 HomeLedger 借了什么、没借什么

| 借 | 怎么落 |
| --- | --- |
| 支付宝 / 微信 CSV 导入 + 去重 + 分类映射 | K1，去重改为单号唯一索引，映射改为家庭级可学习规则 |
| 截图识别 + 无 API 时退回 | K2 走云端档；「退回」由 J3 第 0 档承担 |
| 周期账单、月均折算 | K3 |
| 信用卡额度 / 账单日 | K4 |
| 209 个分类 | 只借思路，补到 30 个平铺 |

| 没借 | 原因 |
| --- | --- |
| 14 种流水类型、10 种账户类型 | 复式 postings 四种类型已能表达；账户加 credit 一种就够 |
| 多账本 / 邀请制成员 | 小管家已有家庭与成员体系 |
| SSR + SQLite 架构 | 栈不同 |
| Open API token | 由助理层 propose 工具覆盖 |

## 8. 执行记录（Phase K 第一批：K0 → K3 → K4，2026-10-06；第二批：K1；第三批：K5；收尾批，2026-10-07；K2 随 J4 第四批，2026-10-10）

### 8.1 进度

| 阶段 | 状态 | 说明 |
| --- | --- | --- |
| K0 分类补齐与契约 | ☑ | 默认分类 27 个；契约加 credit、import / recurring / screenshot、流水三个可选字段 |
| K3 周期账单 | ☑ | 表与接口、自动记账调度、到期留意、汇总页固定支出、「固定支出」分段 |
| K4 信用卡账户 | ☑ | 额度 / 账单日 / 还款日、「欠 ¥…」、还款日留意、转账还款 |
| K1 账单导入 | ☑ | 第二批（§8.5）：解析器与格式映射表、导入批次 / 商户规则两张表、上传 / 选列 / 预览 / 确认接口、「导入账单」对话框与导入记录；样例自造，待 King 用真实文件核对 |
| K5 流水编辑与批量整理 | ☑ | 第三批（§8.6）：改一笔（原地改 / 冲销重记）、删除、批量、搜索筛选、分类网格；导入清洗与成批写入 |
| K 收尾批 | ☑ | §8.7：资产续费金额、自动记账失败进留意、提示条语气、金额搜索、财务概览按能力预取 |
| K2 截图记账 | ☑ | J4 第四批（§8.8）：内核云端看图（计入每日上限）、识别接口与截图原图、记一笔「传截图」与编辑面板缩略图；试用期只有管理员看得到 |

### 8.2 提交

| 步 | 内容 | 提交 | 合并 | CI |
| --- | --- | --- | --- | --- |
| 收尾 | J1b 演示栈升级记录、执行顺序调整 | `3623461` | `da32c88` | 一次过（#37471521146） |
| K0 | 默认分类 12 → 27、契约 | `7481f2b` | `0f8f1bb` | 一次过（#37472150658） |
| K3.1 | `finance_recurring` 表与增删改 / 「已付」接口 | `da68b9b` | `9091657` | 一次过（#37473856349） |
| K3.2 | 自动记账调度、到期留意、固定支出汇总、资产门面 | `3b4c8e2` | `0d6a2ff` | 一次过（#37475609618） |
| K3.3 | 「固定支出」分段、概览固定支出一行 | `bdadd37` | `4bb7a58` | 一次过（#37476934192） |
| K4 | 信用卡账户；固定支出开关加「自动记账」字样（截图走查补的） | `6b0bc5e`、`9f13e99` | `327040a` | 一次过（#37479543765；`6b0bc5e` 那次 #37478969383 被紧接着推的 `9f13e99` 按并发组取消，以分支头为准） |
| 收口 | 手机上固定支出一行放得下（截图走查补的）、本进度文档 | `461352e`、见本次合并 | 见本次合并 | 见本次合并 |

**新表 / 新列（最终结构）**

- `finance_recurring`（迁移 `AddFinanceRecurring1785233800000`）：`id` / `householdId`；`title` varchar(120)；`type` `expense` / `income`；`amount` numeric(14,2) > 0；`accountId` / `categoryId`（FK，RESTRICT）；`cadence` `weekly` / `monthly` / `quarterly` / `yearly`；`anchorOn` date；`nextDueOn` date（≥ `anchorOn`）；`autoPost` bool 默认 false；`lastPostedOn` date 可空；`isActive` 默认 true；`version` ≥ 1；`createdById` / `updatedById`；`createdAt` / `updatedAt`。索引 `(householdId, isActive, nextDueOn)`。
- `finance_transactions` 加 `externalId` varchar(64)、`merchant` varchar(120)、`attachmentPath` varchar(255)（都可空，K1 / K2 用），部分唯一索引 `(householdId, sourceType, externalId) WHERE externalId IS NOT NULL`；来源 CHECK 加 `import` / `recurring` / `screenshot`。
- `finance_accounts`（迁移 `AddFinanceCreditAccounts1785233900000`）：类型加 `credit`；加 `creditLimit` numeric(14,2)（> 0）、`billingDay` / `dueDay` smallint（1～31）；CHECK 非信用卡三项必须为空。

**接口**：`GET /finance/recurring`（view_finance）；`POST` / `PATCH /finance/recurring/:id` / `DELETE /finance/recurring/:id`（manage_finance，乐观锁）；`POST /finance/recurring/:id/pay`（record_finance，带 `dueOn`，幂等）。`GET /finance/summary` 加 `fixedCosts { recurring, assets, total }`。建 / 改账户可带 `creditLimit` / `billingDay` / `dueDay`。新路由都在 manifest 的 `/finance` 前缀下，事件路由不用改。

**跨插件**：K3 唯一的跨插件点是资产门面 `monthlyRecurringCost(householdId)`（`contracts/plugins/assets.facade.ts`），财务 manifest `dependsOn: ['assets']`，check-plugins 断言一致。

**留意**：`finance.recurring`（`FinanceRecurringDueProvider`）、`finance.credit`（`FinanceCreditDueProvider`），都走 `AttentionRegistry`，kind 与文案在 manifest；都不设能力门槛。J1.7 的留意对比探针在 main 与 K3.2 上对本地库各跑一次（6 份成员 × 角色、16 条），逐字节一致。

### 8.3 与计划不一样的地方

1. **K0 默认分类是 27 个，不是 30**：§2.6 的名单是在原 12 个上补 15 个（支出 12、收入 3），照名单做；没有另编 3 个凑数。
2. **汇总页「固定支出」只有两项**：周期账单（只算在用的支出）+ 资产续费。观影没有订阅费用的数据——观影里的「订阅」是 MoviePilot 的下载订阅，没有金额；视频会员这类付费订阅登记在资产的「订阅」分类里，已算进资产续费——所以没加观影门面，`dependsOn` 只有 `assets`。资产续费月均的口径：在用的订阅类资产，购买价格当作每期续费金额 ÷ 续费间隔月数。
3. **新建周期账单不往回补**：第一次应付日早于今天时，下一期从不早于今天的那一期开始（不然老房租一建就补一年）。「漏跑逐期补」针对的是调度停机（NAS 关机）；验收的「漏跑 3 期补 3 条」在黑盒里把下一期拨回三期前来模拟。
4. **到期没付的继续留在留意里、标逾期**（和资产续费一样），计划写的是「到期前 3 天到当天」。
5. **「已付」的细节**：带上看到的那一期（重复点返回同一笔）；记账日是点的那天，自动落的记账日是那一期的应付日；到期前 3 天起才能点；自动记账的、停用的不能点。
6. **调度**：沿用助理例行任务的进程内定时轮询（默认每分钟），每家按自己时区 06:00 判当天的能不能落（现有家庭都是上海）；自动落的流水记在最早的在用家庭主人名下、显示名「自动记账」。
7. **K3.1 把 `FinanceService` 从 `finance.module.ts` 原样搬进 `finance.service.ts`**（逐字一致）：周期账单服务要用它，留在模块文件里会互相 import。
8. 流水的三列在 K3 的迁移里加（指令写「K3 / K1 的迁移」，K3 先到）。
9. **K4**：信用卡的账单日、还款日必填，额度选填；新建时界面填「当前欠多少」，存成负的初始余额；余额 0 写「已还清」，正数写「多还 ¥…」。信用卡留意的名字里带欠多少（文案模板只有 `{name}` / `{soon}`），「去还款」直接打开转账表单；过了还款日看下个月的，不标逾期。
10. **固定支出列表上的「删除」放在编辑对话框里**（仍二次确认）：390 宽的手机上一行放不下「已付 + 自动记账 + 编辑 / 停用 / 删除」，手机上开关字样也缩成「自动」。
11. 财务留意以前只有一种，这批起会和别的种类合成一张卡：补了 `mixedTitle`（「{n} 件财务的事要看」），`listActionLabel` 改成「去财务看看」（这项只在混合卡上用，以前用不到）。

### 8.4 发现但没修

- ~~资产表没有专门的「续费金额」，资产续费月均借用购买价格；登记订阅时没填价格的不算进去。~~ **已修**（K 收尾 1：`renewalPrice`，§8.7）
- ~~自动记账落失败（比如账户被停用）只记一句日志，同一天不重复报；没有进留意或通知。~~ **已修**（K 收尾 2：记原因、进管理员留意、重试，§8.7）
- 老家庭的新分类在第一次读分类时补（打开财务页、记一笔都会读），升级后不会自己补。

### 8.5 K1 账单导入（第二批，2026-10-07）

样例文件按已知格式自己造（King 不再提供真实文件），放 `apps/api/test/fixtures/finance/`；演示栈升级后由 King 用真实导出文件核对列名。

**提交**

| 步 | 内容 | 提交 | 合并 | CI |
| --- | --- | --- | --- | --- |
| K1.1 | 解析器、格式映射表、三份样例、解析单测（不碰库） | `4947817` | `17c9261` | 一次过（#37502870872） |
| K1.2 | 两张表、`/finance/imports` 六个接口、黑盒、家庭隔离 | `aef9c75` | `7a1b60d` | 一次过（#37507023378） |
| K1.3 | 「导入账单」对话框、导入记录、e2e；导入流水名字改用交易对方 | `294f0c2` | `3189998` | 一次过（#37511009712） |
| K1.4 | 本记录、家里人用法 | 见本次合并 | 见本次合并 | 见本次合并 |

**新表（最终结构，迁移 `AddFinanceImports1785234000000`）**

- `finance_imports`：`id` / `householdId`；`source` `alipay` / `wechat` / `csv`；`fileName` varchar(255)（只记名字）；`accountId`（FK）；`status` `previewing` / `committed` / `discarded`，默认 `previewing`；`totalRows` / `importedRows` / `skippedRows` / `duplicateRows` int ≥ 0；`rangeFrom` / `rangeTo` date；`columnMapping` jsonb 可空（通用 CSV 六列对应）；`preview` jsonb 可空（解析结果，确认 / 放弃后清空）；`processedExternalIds` jsonb 默认 `[]`（确认时这一批的全部单号）；`expiresAt` timestamptz（预览 30 分钟）；`createdById`；`createdAt` / `committedAt`。索引 `(householdId, createdAt)`。原文件只在内存里解析，不落盘。
- `finance_merchant_rules`：`id` / `householdId`；`pattern` varchar(120)（`normalizeMerchant` 归一化后的商户名）；`kind` `expense` / `income`；`categoryId`（FK）；`hits` int ≥ 0；`createdAt` / `updatedAt`。唯一 `(householdId, pattern, kind)`。

**接口**（都要 `view_finance` + `record_finance`，成员可用；都在 manifest 的 `/finance` 前缀下，事件路由不用改）：`POST /finance/imports`（multipart：`file`、`source`、`accountId`）、`POST /finance/imports/:id/mapping`、`GET /finance/imports/:id`、`POST /finance/imports/:id/commit`、`DELETE /finance/imports/:id`、`GET /finance/imports`。

**格式映射表**：`apps/api/src/finance/import/import-formats.ts`，每种来源一条（编码、表头锚点「交易时间」、每个字段的候选列名、收 / 支写法、状态词、平台分类 → 默认分类）。列名先按完全相等找，再按包含找；真实文件列名对不上时只改这里。默认关键词表在 `default-merchant-rules.ts`。

**写入**：确认时一个事务里逐笔走记账核心（`FinanceService.insertWithinTransaction`，复用校验与复式过账），`sourceType = 'import'`、`externalId` = 单号、`merchant` = 交易对方、幂等键 `import:<批次>:<单号或行号>`；流水名字用交易对方，商品说明放备注；家庭动态只记一条「某某导入了微信账单 N 笔」。

**与计划 / 指令不一样的地方**

1. 「同一文件再导一次全部标已导入」：只看流水的单号做不到（当时没勾的不计收支 / 关闭 / 退款行没有流水），所以 `finance_imports` 多一列 `processedExternalIds`，确认时记下整批单号。代价：当时没勾的行再导也勾不上，要补只能手工记一笔。
2. 同一文件里同一单号第二次出现，标「已导入」（不另设标记）。
3. 疑似重复多算一种：没单号的导入流水（通用 CSV 没选单号列）也算进「同账户、同日、同额」，不然同一份无单号的 CSV 导两次就全重了。指令原文是「非 import 流水」。
4. 商户规则多一列 `kind`，唯一键 `(householdId, pattern, kind)`：同一商户的支出、收入分开学（京东网购是支出，京东退款是收入）。只在预览里改过分类时写规则、`hits` +1；按规则建议原样确认不加。
5. 建议分类的顺序：家庭规则（长的优先、收支对得上）→ 内置关键词 → 平台自己的分类（支付宝「交易分类」、微信「交易类型」）→ 其他支出 / 其他收入。收入除计划写的「退款」外，还认红包、工资、理财收益、报销（都是 K0 已有分类）。「宠物」排在「医疗」前面（宠物医院）。
6. 解析单测是 `scripts/finance-import.check.ts`，和 K3 的 `finance-recurring.check.ts` 一样在 `run-api-tests` 全量模式里跑，没并进 `kernel-units.check.ts` 本身。
7. GBK 用 Node 自带的 `TextDecoder('gbk')`（生产镜像 node:22 带完整 ICU，已验证），没加 `iconv-lite`。
8. 只收 `.csv`：zip、xlsx 前后端都拦，分别提示「先解压」「另存为 csv」。超过 5 MB 由 multer 直接拒，返回同一句中文。
9. 页面：「导入账单」放在页头右上（只在「流水」分段出现）；导入记录在流水下方、默认收起、只列确认过的批次（接口也返回放弃的）；确认后流水自动切到账单最后一天所在的月份；改记成收入 / 支出 / 转账都走分类那个下拉（支出分类、收入分类、「转到某账户」）；预览一次摆 100 行，可筛「要导入的 / 有标记的」。
10. 导出路径说明放在 `packages/contracts`（`FINANCE_IMPORT_SOURCE_INFO`），API 的格式表只管怎么读文件。

**发现但没修**

- ~~确认是逐笔走记账核心，约 9 ms 一笔：5000 行要 47 秒左右；一个月一两百笔 1～3 秒。~~ **已修**（K5.2：成批写入，5000 行约 1.2 秒）
- ~~确认只发改过的行；要是在几千行里手动改上千行，请求体可能超过 100 KB 的默认上限。预览里也没有「全选 / 全不选」。~~ **已修**（K5.2：`includeAll` + 全选 / 全不选 / 反选）
- 部分退款：微信「已退款(¥5.00)」那笔消费按原价记，退款到账那行状态是退款、默认不勾（照计划的行规则）；要净额得手动勾上退款那行。
- 真实导出文件没核对过；微信新版若导出的是 xlsx，要先另存为 csv（页面会提示）。
- 导入记录不能整批撤销（计划本来就只列表），导错了用流水上的「撤销」逐笔改。

### 8.6 K5 流水编辑与批量整理（第三批，2026-10-07）

King 用真实微信账单导入后提出：流水只能撤销不能改、分类几乎都落「其他支出」、名称和备注带订单号垃圾。按 §3-K5 拍板表做，顺带收 K1 的两件尾巴（成批写入、确认请求体上限）。

**提交**

| 步 | 内容 | 提交 | 合并 | CI |
| --- | --- | --- | --- | --- |
| K5.1 | 两列 + 账本触发器放宽、改 / 删 / 批量接口、列表筛选、黑盒与隔离 | `6b4fa38` | `17f5ae3` | 一次过（#37589932347；main #37592866416） |
| K5.2 | 导入清洗、关键词补充、成批写入、includeAll 与预览全选、修 write-paths 偶发 | `dfdfc44` | `be6758c` | 一次过（#37592928616；main #37595571718） |
| K5.3 | 改一笔面板、批量模式、分类网格、搜索筛选、e2e | `7ebb789` | `b6610d3` | 一次过（#37596906807） |
| K5.4 | 本记录、家里人用法 | 见本次合并 | 见本次合并 | 见本次合并 |

**表结构**（迁移 `AddFinanceTransactionEdits1785234100000`）：`finance_transactions` 加 `supersededById` uuid 可空（FK 指向本表，部分唯一：一笔只能被替代一次）、`deletedAt` timestamptz 可空；CHECK：两者不能同时有值、撤销笔两者都必须为空。账本触发器 `TRG_finance_transactions_immutable` 换成 `TRG_finance_transactions_guarded`：只许改名称、分类、备注、日期、商户和打删除 / 替代标记、清空单号；金额、类型、币种、记账人、来源、幂等键、指纹、冲销关系、附件、记录时间一律不许改；撤销笔、已删除、已被替代的笔不许再改（删除不能撤回）；流水和分录都不许删，分录仍完全不许改。

**接口**（都在 `/finance` 前缀下）：`PATCH /finance/transactions/:id`、`DELETE /finance/transactions/:id`、`POST /finance/transactions/batch`（≤ 200）；`GET /finance/transactions` 加 `q` / `categoryId` / `memberId` / `includeDeleted`，一页上限仍是 200（页面从 100 改成 200）。确认导入的请求加 `includeAll`。

**改金额 / 账户 / 收支方向**：事务里冲销原笔（冲销笔记在原笔那天）→ 按新值另记一笔（来源、来源 id、单号、商户、记账人、记录时间都沿用原笔，列表里位置不变；幂等键 `edit:<原笔>`）→ 原笔指向新笔。返回新笔；改了分类且有商户时写商户规则，另回 `sameMerchantPending` / `sameMerchantIds`。

**对比（K5.1 合入前）**：本地库复制一份，用 main 代码灌了一批财务数据（4 个账户、3 个月手记流水含转账和撤销、三份样例导入、预算、周期账单「已付」，共 188 笔）做快照；main 与 K5.1 各在快照的新副本上取 138 个视图（每个成员 × 4 个月 × 全部 / 各类型 / 各账户 / limit 5 的流水列表、月汇总、账户余额、财务留意）。结果：除「一笔转账两条分录的先后」外逐字节一致。这个先后在 main 上本来就不稳定（main 在同一快照上跑两次结果不同），K5.1 把它固定成写入顺序（先转出后转入），两次跑完全一致。对比中还抓到一个只在新代码里出现的问题（按分录排序让分页把一笔转账算成两行，5 行的页只回 4 行），已改成在内存里排序。

**与 §3-K5 / 指令不一样的地方**

1. 账本原来由触发器禁止一切 UPDATE / DELETE；「原地改」必须放宽，改成上面的列级守卫（流水不许删、分录不许改不变）。`finance.mjs` 里「改名称被拒」的断言随之改成「改金额被拒」。
2. 改金额另记的新笔沿用原笔的记账人（不是改的人）和记录时间；冲销笔记在原笔那天。动态记「某某修改了流水」。
3. 「显示已删除」只把删除的、被替代的原笔列出来，它们的冲销笔始终不列（账本内部的一对）。老的「撤销」（管理员冲销、不隐藏）照旧显示。
4. `sameMerchantPending` 只算这个人能改的笔（成员只算自己记的、不含自动记账），同时回 `sameMerchantIds` 给前端走批量；规则按收支分开（沿用 K1 的 `kind`）。
5. 批量改分类不写商户规则（只有单笔改分类写）；批量里已经是目标分类 / 账户的算完成，不算跳过。改分类时收支对不上的跳过。
6. 删除导入来的一笔，单号留在原笔上：同一份账单再导时这笔仍标「已导入」，不会把删掉的再导回来。
7. 导入清洗的规则放在 `import-formats.ts` 的 `TEXT_CLEANING`（前缀、占位话、订单号样式），`cleanTitle` / `cleanNote` 是同一套规则；`normalizeMerchant` 也先清洗；关键词改按完整商户名匹配（「淘宝-某某女装旗舰店」要认出女装）。
8. `includeAll` 是三态：true 以全选为底、false 以全不选为底、不传按建议；前端在三种底里挑要发的行最少的。「全选 / 全不选 / 反选」作用于当前筛选出来的行。
9. 分类网格「最近用过」= 本机记忆 + 这个月流水里用得多的；没有另做服务端的分类使用次数接口。
10. 流水上的「撤销」按钮去掉了（接口保留），`write-paths.spec.ts` 财务那条改成「改一笔 → 删除」。
11. 批量工具条浮在屏幕上方（手机在顶栏下，电脑在内容区居中），不贴在流水顶上：流水整页滚动，贴着会滚走，底部又有标签栏和提示条。
12. 一页流水从 100 笔放到 200 笔（接口上限），满 200 时提示用搜索缩小。

**发现但没修**

- 删除不能撤回（触发器禁止把 `deletedAt` 改回空）；删错了只能重记一笔。
- 周期账单「已付」那一笔被改了金额后，同一期如果再被幂等重放，回的是被替代的原笔（正常操作碰不到）。
- ~~搜索只按文字找名称 / 商户 / 备注，不能按金额找。~~ **已修**（K 收尾 4：纯数字按金额、`a-b` 按范围，§8.7）
- ~~提示条没有成功 / 失败两种样式：不带按钮的提示一律红点（原来就这样），成功提示看着像报错。~~ **已修**（K 收尾 3：成功 / 信息 / 失败三种语气，§8.7）

### 8.7 K 收尾批（2026-10-07）

收 §8.4 / §8.6「发现但没修」里的四条和 J1.3 留下的一条；不开新功能、不改架构。

**提交**

| 步 | 内容 | 提交 | 合并 | CI |
| --- | --- | --- | --- | --- |
| 1 | 订阅资产「每次续费金额」，固定支出优先按它折算 | `c909232` | `80ac73e` | 一次过（#37623359949；main #37625746220） |
| 2 | 自动记账落失败记原因、进管理员留意、重试 / 改规则后清空 | `9deda78` | `5f1433a` | 一次过（#37625216308；main #37629111318） |
| 3 | 提示条三种语气 | `a8643ac` | `d6b9386` | 分支 #37627087198 第一次挂在智能家居 webhook 竞态、重跑过；main #37632843169 一次过 |
| 4 | 流水搜索按金额 | `2a9b2f4` | `11457f7` | 一次过（#37629188076；main #37636356557） |
| 5 | 财务概览的意图预取按能力 | `9d9c96e` | `87442a6` | 分支一次过（#37632220934；main #37639245894）；本地全量挂在 webhook 竞态，见「修」 |
| 修 | 智能家居 webhook 写好结果后再推一次 smart-home（挡全量的竞态） | `6658ef2` | `cd2635e` | 分支一次过（#37634449739）；main #37642315153 第一次碰上 GitHub 故障，只建出静态检查一个 job，重跑过 |
| 文档 | 本记录、architecture §9.2 | 见本次合并 | 见本次合并 | 见本次合并 |

**表结构**：`home_assets` 加 `renewalPrice` numeric(14,2) 可空（≥ 0，迁移 `AddAssetRenewalPrice1785234200000`）；`finance_recurring` 加 `lastError` varchar(200)、`lastErrorAt` timestamptz（都可空，迁移 `AddFinanceRecurringErrors1785234300000`）。

**接口**：`POST /finance/recurring/:id/retry`（管理员）；`GET /finance/transactions` 的 `q` 纯数字按金额精确找、`a-b` 按金额范围找。资产增改可带 `renewalPrice`，周期账单回传 `lastError` / `lastErrorAt`。

**留意**：新增 `finance/recurring-failed`（`FinanceRecurringFailedProvider`，manifest 声明、`capability: manage_finance`），「「房租」自动记账失败：账户已停用」，落点固定支出。J1.7 那套留意对比探针（本地库副本，每个成员 × 两种角色）在第 1 笔与第 2 笔的代码上各跑一次：逐字节一致（快照里有一条财务超预算，财务域也在里面）。

**与指令不一样的地方**

1. 提示条：`pushToast` 的第三个参数原来是按钮，现在按指令换成 `tone`，按钮挪到第四个（两处带按钮的调用跟着改）。`role` 仍是 `alert`——不少用例按 alert 找提示，指令要求 Playwright 零改动；读屏语义改用 `aria-live`（失败 assertive，成功 / 信息 polite）。194 处调用：成功 140、失败 34、信息 21（提示性的和拿不准的）。
2. 家里页预取：现在的 main 上，家里页的意图预取对管理员、成员都只拉留意（F5b 已把各格子的列表预取删掉，管理员专属的财务概览预取也不在了），和指令描述的现状不一样。按指令的意思做成：指向财务页的意图（家里页财务格、导航）按 `view_finance` 预取当月汇总与账户，成员也有；进家里页本身仍只拉留意。
3. 自动记账失败后「处理」= 管理员点重试，或改动这条规则（含停用）；改账户 / 分类后调度下一轮会自己再试。调度的失败原因从内存挪进库；内存里的按天去重只在写库失败时兜底。周期账单的控制器搬进 `finance-recurring.controller.ts`（服务文件快 400 行）。`run-api-tests.mjs` 另把 API 输出写到 `API_LOG_FILE`，黑盒用它核「日志只记一次」。
4. 每次续费金额只对订阅类资产生效，改成别的分类时清空；上限和购买价格一样（9,999,999,999.99）。资产详情的「档案」里多一行「每次续费」。
5. 金额搜索：纯数字（最多两位小数）只按金额找；范围认 `-`、`~` 和全角写法，反着写也行，两头都算。
6. 多了一笔「修」：设置页智能家居联动那条 e2e 在第 3 笔 CI、第 5 笔本地全量（两个视口）接连挂，查下来是 webhook 先推事件后写结果的竞态（ping 这类结果写好后不再推，页面停在「—」），不修全量过不了，按「挡部署的缺陷可以直接修、单独提交」处理（refactor-plan 教训 53）。黑盒里卡住这个竞态的断言来自一个并行会话的同题修复，合进本笔；那个会话的分支不再合。

**发现但没修**

- 搜索框纯数字不再按文字找：比如想按名称搜「12306」会被当成金额。
- §8.4 第 3 条（老家庭的新分类第一次读分类时才补）、§8.6 的「删除不能撤回」「周期账单幂等重放回到被替代的原笔」仍在。

### 8.8 K2 截图记账（J4 第四批，2026-10-10）

**提交**

| 步 | 内容 | 提交 | 合并 | CI |
| --- | --- | --- | --- | --- |
| 前置 | 小管家补 5 个读工具（同批，见 architecture §8.2 / §8.3） | `feca3c7` | `5ab9bb4` | 一次过（分支 #38015666018；main #38017410503） |
| K2 | 内核云端看图、识别接口、截图原图、记一笔「传截图」、编辑面板缩略图 | `1176071` | `ea9e73f` | 一次过（分支 #38015666054；main #38019112152） |
| 文档 | 本节、architecture §8.2 / §8.3 / 进度表 | 见本次合并 | 见本次合并 | 见本次合并 |

**接口**

- `POST /finance/screenshot-recognize`（`view_finance` + `record_finance`；且第 2 档对当前成员可用，否则 403）：multipart 字段 `file`，JPG / PNG / WebP ≤ 4 MB（按文件头认，不信声明的类型；超限、非图片 400）。截图存 `uploads/.private/finance/<家庭>/<uuid>.<ext>`（`/uploads` 静态路由不给 `.private`，整个 uploads 在备份里）。返回预填结果 `{ amount, direction, merchant, occurredOn, payMethod, note, title, categoryId, accountId, attachmentPath }`，**不落流水**。识别失败（422 / 429 / 502）时截图删掉。
- `POST /finance/transactions` 可带 `merchant`、`attachmentPath`：带了截图文件名（必须是本家庭截图目录里真有的文件）就记成 `sourceType = 'screenshot'`。K5 改金额 / 账户重记时截图跟到新笔。
- `GET /finance/transactions/:id/attachment`（`view_finance`）：截图原图，`Cache-Control: private, no-store`；前端用 blob URL 显示。
- `GET /agent/status` 加 `visionAvailable`：第 2 档开着（`enabled`）、「测一下」通过、配置齐全、配的服务商收图片（agent-core 差异表：DeepSeek 不收）、并且对当前成员开放（`tier2Scope = all` 或管理员）。与运行方式无关。记一笔表单靠它决定渲不渲染「传截图」。

**识别提示词与 JSON 契约**（`apps/api/src/finance/finance-screenshot.rules.ts`，契约 `financeScreenshotModelOutput`）

- system 固定模板（不带任何家庭数据）：只输出一个 JSON 对象、不用代码块；字段 `amount`（数字，元）、`direction`（`"expense"` / `"income"`）、`merchant`、`occurredAt`（`YYYY-MM-DD HH:mm`）、`payMethod`（付款方式原文）、`note`，看不出给 null；不是交易输出 `{"amount": null}`。user 消息「识别这张截图里的这一笔交易。」+ 图片（data URL 的 `image_url`），`max_tokens` 300，超时 60 秒。
- 解析：取第一个「{」到最后一个「}」按 JSON 解析再按契约校验（金额容忍 ¥ 与千分位、按分四舍五入）；不是 JSON / 金额或收支不对 → 重试一次，仍不行 422「没认出来，手动填吧」。
- 预填：分类走 K1 / K5 的商户规则链（家庭规则 → 内置关键词 → 其他）；账户按付款方式依次：付款方式里写着某个账户名 → 它；「信用卡」→ 信用卡账户（多张按账户名开头的「××银行」挑），「××银行 / 储蓄卡 / 借记卡」→ 银行账户；「花呗 / 余额宝 / 余额 / 支付宝」→ 支付宝类；「零钱 / 微信」→ 微信类。同类多个且名字对不上、写了银行却没有这家的账户都不猜（留空）。日期认「2026-10-09 12:30」「2026/10/09」「2026年10月9日」和不带年份的「10月9日」（按今年，算出来在明天之后当去年）。名称取清洗过的商户名，没有用备注。规则表单测 `scripts/finance-screenshot.check.ts`。

**额度与审计**：识别由小管家内核的 `AgentVisionService` 发出——计入第 2 档每日上限，与对话、渠道、重试同一把锁（每日上限逻辑抽到 `agent/agent-quota.ts`），用完 429「今天小管家的云端额度用完了，明天再问」并记一条被挡下的审计 run；每次识别记一条 `tier = 2`、`runtimeVersion = vision-1` 的 run（挂在一个归档的「截图记账」会话上，不出现在对话列表；不存图片、不存回答），`redacted` 照家庭的脱敏开关记。截图本身不脱敏（做不到），表单里写明「截图会发给家里配置的模型服务商识别，算一次小管家的云端额度」。重试的第二次请求算在同一条 run 里。

**验收**：黑盒 `finance-screenshot.mjs`（假模型服务 `fake-model.mjs` 收到图片回固定 JSON，可切成乱回）：识别成功预填正确、截图在私有目录且匿名拿不到、确认落 screenshot 流水、成员 403、超 4 MB / 非图片 400、两次非 JSON → 422、上限 1 时第 2 次 429；单测 6 项；e2e `finance-screenshot.spec.ts`（桌面、管理员）：传测试图 → 预填 → 确认 → 流水出现、编辑面板有缩略图、点开看原图。

**与计划 / 指令不一样的地方**

1. 「截图会发给你配置的模型服务商」按 §3-K2 应写在开关说明里；小管家设置页本批不能改，写在了记一笔表单「传截图」下面。
2. 「仅当配置了支持图像的模型时显示」按 agent-core 的差异表判服务商（自定义服务一律当能看图）；模型名本身不判。
3. 识别不要求运行方式是「小管家自带」：家里对话仍用本地摘要时，只要云端模型配好测通，截图照样能用（指令的条件里没有运行方式）。
4. 前端除记一笔表单外还改了 K5 的编辑面板（指令第 3 条要的缩略图）；只有带截图的流水才多出这一块。
5. §1「截图记账算记账，普通成员可用」：试用期按指令只对能用第 2 档的人开放（`tier2Scope = admins` 时只有管理员）。

**发现但没修**

- ~~识别成功、成员没点确认就关掉表单时，截图留在私有目录里没人用（没做定时清理）。~~ **已修**（§8.9 孤儿截图清理）。
- 截图内容没有做本地 OCR 兜底；自然语言记账交给 J3（§3-K2 原文）。（不修，按计划）
- ~~api-inventory 的生成器把带多行 `@UseInterceptors` 的处理函数名显示成 `FileInterceptor`（导入账单那条原来就这样）。~~ **已修**（2026-10-21，J6；`scripts/api-inventory.mjs` 补了回归单测）。

### 8.9 第四批收尾（2026-10-11）

不加新功能、不加端点、不改响应形状（api-inventory 无差异）；一个分支 `refactor/batch4-cleanup`，代码一笔、文档一笔。

| 件 | 做了什么 |
| --- | --- |
| 访客名脱敏 | `tier2Redact` 开时，本家庭访客名 → 「访客N」（N 按建档先后）。和成员一样不足 2 字不换；成员与访客同名时成员优先（先出现的保留）；成员、访客合在一起统一按长度降序替换（「王小明」先于「小明」）。单测 2 条；黑盒在 `agent-tools.mjs` 第 6 段：走家里配的模型（假模型服务）问「最近谁来家里」，模型先调 `get_upcoming_visits`，第二次请求里的工具结果不含访客真名、含「访客N」（反向验证：去掉访客名后这条断言失败） |
| 孤儿截图清理 | 财务插件自己的 `FinanceScreenshotCleanup`（不进内核 agent-retention）：启动 5 分钟后首跑、之后每小时一次；修改时间早于 24 小时、没有任何流水的 `attachmentPath` 引用、文件名是识别接口存的格式，才删；每轮最多 200 个，最旧的先删；删不掉只记一行 warn。每轮日志一行 `finance_screenshot_cleanup scanned=… removed=…`。`NODE_ENV=test` 不启动。判定是纯函数 `orphanScreenshots`，单测覆盖「已引用 / 未引用但新 / 未引用且旧 / 不认的文件名」 |
| 设备状态句只留一份 | web 改从 `@family/shared` 引 `smartHomeStateLine` / `deviceStatusLine` / `isPercentEntity`；删掉 `apps/web/src/lib/smart-home-device-copy.ts` 与 `smart-home-copy.ts` 里的重复实现，只给页面用的（主按钮、今天页设备、家里页状态行、百分比短名）并进 `smart-home-copy.ts`。状态句的用例挪到 `packages/shared/tests/smart-home-status.test.mjs`（12 条，node:test 测 dist），页面那几个函数的用例留在 web；shared 的测试接进 `run-api-tests.mjs` 全量（原来的家庭日期测试也一起跑起来了）；删掉 `smart-home-status.check.ts`。智能家居、家里页、今天页 e2e 51 个照过，卡片文案不变 |
| 「资产详情」默认值对齐 | 迁移 `AddAgentAssetDetailDefault1785234700000`：`readToolsEnabled` 默认值换成与 `AGENT_READ_TOOLS` 完全一致的 26 个（含顺序）；只给「⊇ 原来 25 个默认且不含 `get_asset_detail`」的家庭补上。实体默认值手写同样 26 个（实体文件只引 typeorm），`agent-tools.check.ts` 断言「实体默认值 == AGENT_READ_TOOLS」 |
| 设置页说明 | 「云端助理（第 2 档）」服务商一组下面加一行：「开启后，对话内容（已脱敏）和记账截图原图会发给所选服务商」 |

**提交**

| 步 | 内容 | 提交 | 合并 | CI |
| --- | --- | --- | --- | --- |
| 代码 | 上表五件 | `8628e2b` | `df56aab` | 分支 #38065695140、main #38067604580，均一次过 |
| 文档 | 本节、j4-agent-plan §2 第 4 条、architecture §8.3 / 进度表 J6 | 见本次合并 | 见本次合并 | 见本次合并 |

**访客脱敏口径**：访客表 `guests.name`（含已匿名化的）按 `createdAt, id` 编号；替换只在 `tier2Redact` 开、走云端模型时发生，回程不还原；访客的电话等其余字段本来就不进工具结果。

**上一批（第四批）汇报「发现但没修」六条的处理**

1. 识别后没点确认留下的截图 → 已修（孤儿截图清理）。
2. 访客名不在脱敏范围 → 已修（访客名 → 访客N）。
3. 设备一句状态有两份实现 → 已修（只留 `@family/shared` 一份）。
4. 新家庭默认带「资产详情」、库里默认值缺它 → 已修（迁移对齐，实体默认值有单测盯着）。
5. API 清单生成器把上传接口的处理函数显示成 `FileInterceptor` → 2026-10-21 已修（J6）。
6. 本批三个远端分支 → 已删（连同两条更早的 `refactor/i2-*`，五条删前都确认已合进 main）。

**与指令不一样的地方**

1. 迁移的 `down` 只把默认值换回 25 个，不删数据：回填前就带 `get_asset_detail` 的家庭（`ensureSettings` 按 `AGENT_READ_TOOLS` 建的，演示栈那户就是）和本迁移补上的分不出来，一律删会误伤。
2. 设置页那行说明加在 `assistant-tiers.tsx`：「云端助理」分段与服务商一组在这个组件里，`agent-settings-ui.tsx` 只是引用它。
3. `apps/web/src/lib/smart-home-copy.ts`（及其测试）也改了：它里面原本也有一份 `smartHomeStateLine`，要「只留一份」必须去掉；页面专用的函数也并进来。
4. `packages/shared` 里把 `isPercentEntity` 改成导出（原来是内部函数），供 web 的详情面板复用，没有再抄一份。
5. lint：0 error，40 条 warning 全是 API 里 35 个早就超过 400 行的文件的 `max-lines`（本批没新增；`finance.module.ts` 仍在线内；web 0 warning）。指令写的「0 警告」要拆这 35 个文件，不在本批范围。


---

## 9. Phase L 日常体验增强与 Beancount 导出（2026-12-02）

对照 Beancount、Actual Budget、Maybe Finance 与钱迹，保持 `finance` 编译期插件隔离不变（零内核改动、零新增第三方 npm 依赖），补齐 5 项高频体验与互操作能力：

| 项 | 实现要点 |
| --- | --- |
| **L1 概览页本月花销构成** | 后端 `GET /finance/summary` 的 `categorySpending` 按支出金额降序输出；前端抽离 `finance-overview.tsx`，展示横向分段比例条与各分类占比，点击任意分类直接切到「流水」并预筛该分类支出 |
| **L2 微信 `.xlsx` 账单直传** | 新增 `apps/api/src/finance/import/xlsx.ts`（基于 Node 原生 `node:zlib`，支持 `sharedStrings`、`inlineStr`、注音剔除、稀疏列、浮点规整与 Excel 1900 序列日期，内置单条目与总解压大小上限防压缩炸弹）；微信与通用表格导入无需手工另存为 CSV |
| **L3 账户核对余额与一键平账** | 迁移 `AddFinanceBalanceAdjustments1785234800000` 为 `finance_transactions.type` 新增 `'adjustment'`（`categoryId IS NULL`）；`POST /finance/accounts/:id/reconcile`（`manage_finance`，行锁 + 幂等）按真实余额（信用卡按真实欠款）自动落平账分录，修正账户与总余额但不计入当月日常收支和分类预算；仅管理员可在流水中编辑备注或删除恢复 |
| **L4 月度预算一键沿用历史月份** | `GET /finance/summary` 新增 `copyableBudgets { sourceMonth, count }`；`POST /finance/budgets/copy-previous`（`manage_finance`）从最近一个设过预算的历史月份补齐当月尚未设置的在用支出分类，不覆盖当月已有预算 |
| **L5 导出 `.beancount` 纯文本账本** | 新增纯函数 `finance-beancount.ts` 与 `GET /finance/export/beancount`（支持全量导出及 `?month=YYYY-MM` 按月结转导出）：自动映射 `Assets:* / Liabilities:CreditCard:* / Expenses:* / Income:* / Equity:*` 合规科目名、期初余额、四类分录双向配平及次日 `balance` 余额核对断言，可直接交由 Beancount / Fava 分析归档 |
