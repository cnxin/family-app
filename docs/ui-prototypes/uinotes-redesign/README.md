# 小管家 × UI Notes 2026 — UI 重设计对比审核原型

本目录是面向「小管家」（`apps/web`）视觉与交互重设计的**独立离线预览原型**，**未修改任何生产代码**，用于先对比审核、敲定方向后再分阶段落地。

## 打开方式

- **直接打开**：在 Finder 中双击 [`index.html`](./index.html) 即可（无外部 CDN、无 ES Module CORS 限制）。
- **本地静态服务**：
  ```bash
  python3 -m http.server 4174 --directory docs/ui-prototypes/uinotes-redesign
  ```
  然后访问 `http://127.0.0.1:4174`。

## 包含内容

- **三种对比视角**：`三机并排（Before vs 方案 A vs 方案 B）`、`单机沉浸（390×844）`、`桌面 1280`（快捷键 `1 / 2 / 3` 切方案，`0` 回到并排，`D` 切深浅色，`Esc` 关闭弹层）。
- **两套新方案 + 现状基线**：
  - **Before · 现状基线**：忠实还原当前 `apps/web`（含 2026-12 手绘陶瓷小屋与暖纸水粉插画资产）。
  - **方案 A · 晨光管家（推荐）**：融合 `uinotes.com/app` 中 **灵光 v2.2 × nosh v1.5 × 华为智慧生活** 的设计语言；保留「暖纸 + 深松绿」品牌基因，加入顶部暖杏/松雾环境微光、23px 无框明度分层、编辑感 `12/17` 日期与人话状态简报、聚焦当餐主角卡、聚合「小管家在盯着」留意流、悬浮毛玻璃 4-Tab 胶囊 + 轻巧 AI 输入胶囊。
  - **方案 B · 清风画册（对照）**：融合 **tada v1.16 × 芳圃 v1.0 × Z有钱 v1.3 × iOS 26** 的设计语言；更清爽的云灰白底 + 鼠尾草晴空微光 + 墨黑主按钮锚点、横向情景筛选栏、24px Bento 杂志网格、底部悬浮双岛 Dock（左侧 4-Tab 胶囊 + 右侧独立圆形小管家按钮）。
- **6 个可交互核心页面**：`今天 Today`、`点菜 Order`、`智能家居`、`家里启动台`、`问问小管家`、`家庭财务`；支持真实切换餐次、勾选/认领待办、开关设备、稍后留意、加购菜品、确认/放弃 AI 操作提案、弹出「吃饭/日程」锚点气泡菜单以及唤起小管家快问半屏抽屉。
- **URL 书签参数**：支持 `?mode=compare|single|desktop&variant=before|a|b&page=today|order|smart|home|assistant|finance&theme=light|dark&expanded=1`。

## 工程约束核对

- **OKLCH 对比度**：两套方案所有 `on-accent/accent`、`on-warm/warm`、`on-danger/danger` 在浅深两色下均已按 `apps/web/src/lib/theme-contrast.test.ts` 同款公式校验通过（最低 5.23:1 ≥ 4.5:1）。
- **信息架构**：严格遵循 `docs/ia-plan.md`（桌面 7 个 core 常驻 + 我钉住的，手机 4 个 bottom tab 与「吃饭/日程」上弹气泡，保留全部既有 URL 路由，不新增后端接口）。
- **动效与无障碍**：沿用 `.claude/skills/apple-design` 与 `emil-design-eng` 规范（`cubic-bezier(0.23, 1, 0.32, 1)`、`cubic-bezier(0.32, 0.72, 0, 1)`、支持 `prefers-reduced-motion` 与 `prefers-reduced-transparency`）。

## 目录结构

- `index.html` — 对比审核工作台与设计说明
- `styles.css` — 三套设计系统（`theme-before` / `theme-a` / `theme-b`）浅深色令牌与组件样式
- `icons.js` — 统一 24×24 线性 SVG 图标集
- `data.js` — 与真实业务域一致的演示数据
- `screens-mobile.js` — 390×844 移动端 6 页面与悬浮导航/弹层
- `screens-desktop.js` — 1240×760 桌面宽屏壳层与页面
- `app.js` — 状态管理、事件代理与 URL 参数解析
- `assets/` — 从 `apps/web/src/assets/visuals/` 复制的真实项目水粉视觉素材
