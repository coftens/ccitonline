# HUD、七不思议门票与任务追踪

更新：2026-11-12。七不思议门票价格调整为 10000 校园币。

## 玩家流程

1. 第一食堂三楼学生服务中心的活动柜台（靠近显示“活动门票 · E”）提供七不思议门票。
2. 领取时同时满足：护照 20 枚全部集齐、16 个现有成就中完成至少 10 个、累计完成至少 9 个每日委托、持有至少 10000 校园币。
3. 点击领取后扣除 10000 校园币，背包增加 `wonders_ticket`。不接取任务、不限制建筑、不切换剧情场景。
4. 背包选择门票，点击“使用门票 · 永久开放”：消耗该物品，保存账号永久资格，并接取校园调查。此时仍可自由进出校园建筑。
5. 完成入社考核后，保留原有文博楼 502 组队和学生认证规则。每位队员准备后，由队长主动开始独立剧情；此时才启用剧情区域限制。
6. 暂停、续档和重玩不再支付门票费用。完成故事后从已接任务移除，已开放活动仍可从任务手账再次进入。

旧版“直接领取任务”协议不再有效。服务端检查领票位置、四个条件、物品数量和永久资格；重复请求不会重复发票或扣费。付费与发放、消耗与资格记录分别在 SQLite 事务内完成。

## 界面

- 保留木框、羊皮纸、像素字体与方形按钮；没有改成独立的现代卡片主题。
- 地点、个人状态、作息整合为左上状态区；地图可收起；五个常用入口为手账、背包、任务、聊天、校园菜单。
- 面板互斥显示，避免多个窗口叠在一起。帮助有触屏关闭按钮。
- `K` 打开统一任务手账。左侧任务栏只显示已接、未完成的任务，空列表自动隐藏；手机默认收起。
- 排序：大型剧情 → 学期主线 → 校园支线 / 制作目标 → 每日委托 → 正在进行的勤工俭学。
- 支持任务详情和导航。制作 / 捐赠完成后移除对应目标；每日委托完成或放弃后移除；学期主线毕业后移除。
- 未使用门票时，任务栏和手账不展示七不思议。门票只能在学生服务中心领取。
- 门票有 16×16 像素背包图标，以及金色纸张、校园印章、07 票根和齿孔的大图预览。

## 进度与兼容

- 护照编号和 16 个成就的判断提取到共享规则，档案和门票检查采用同一口径。
- 成就沿用原有探索记录系统，新增账号同步、账号隔离和本机旧记录迁移；这些探索记录仍采用已有的客户端同步信任模型，不是独立的服务端反作弊证明。
- 新增 `accounts.quest_total`，每完成一次委托增加一次，跨天不清空且不受每日声望上限影响。
- 升级时以已有 `rep_log` 委托记录，加上当前保存的当天未被日志计入的完成任务回填。更早且未被旧版保存的声望封顶后完成次数无法可靠恢复，未虚构补足。
- 原有七不思议线索和存档保留，首次启用新门票规则后仍需满足门票条件并使用，才恢复入口。
- 新增 `wonder_tickets` 保存领取、使用时间；原有 `wonder_enrollment` 保存调查 / 暂停状态。
- 前端和服务端需要一起更新，并重启服务端运行迁移。

## 主要文件

- `packages/shared/src/progress.ts`：护照、成就和门票条件。
- `packages/shared/src/tasks.ts`：已接任务列表与排序。
- `packages/shared/src/{play,protocol,semester,index}.ts`：门票物品、协议与任务状态。
- `apps/server/src/game.ts`：累计委托、账号探索记录、门票交易与永久资格。
- `apps/server/src/wonders.ts`：柜台位置、门票入口、组队开始检查及退出恢复。
- `apps/server/src/{main,semester}.ts`：消息接入、接取与完成任务。
- `apps/client/src/ui/{Tasks,Ticket,Wonders,Book,Passport,Semester,Play}.ts`：任务栏、门票外观、背包使用与进度展示。
- `apps/client/src/ui/Panels.ts` 及各面板调用点：统一面板切换。
- `apps/client/src/WorldScene.ts`、`apps/client/src/hud.ts`、`apps/client/src/style.css`、`apps/client/index.html`、`apps/client/src/art/items.ts`：HUD 整合、键位和像素物品图标。

## 2026-11-05 历史验证

以下保留原版 100 校园币票价时期的实际验收记录，不代表 2026-11-12 新票价验收；新版本边界与发布结果见 `docs/validation/` 的本次记录。

- `npm run build`：通过，含前端类型检查。
- `npm run typecheck -w @cziu/server`：通过。
- `node --import tsx apps/server/scripts/check-wonder-ticket.ts`：7 组通过，覆盖门槛、位置、扣费、重复请求、使用、永久资格、累计委托、任务排序与柜台可达位置。
- `node --import tsx apps/server/scripts/wonders-check.ts`：15 组通过，覆盖组队准备、建筑限制、退出恢复及已有剧情回归。
- Playwright 使用独立数据库 `output/playwright/hud-wonders-test.db` 实测：条件不足按钮禁用、150→50 校园币且仅发一张门票、用票前任务栏隐藏、用票后永久开放、刷新资格保留、多类任务排序。
- 桌面、390×844、320×568 和触屏布局验证；最新页面无 JavaScript 错误，只有既有 Canvas 性能提示。
- 没有重新完整跑完约两小时的所有剧情；原有剧情由回归脚本覆盖。

截图位于 `output/playwright/`：`ticket-counter-locked.png`、`wonders-ticket-inventory.png`、`task-tracker-desktop.png`、`task-summary-desktop.png`、`task-tracker-mobile.png`、`task-summary-mobile.png`。

修改前备份：`output/backups/hud-wonders-20261105-033131/` 与 `output/backups/ticket-tasks-20261105-044930/`。工作目录没有 Git 元数据；恢复请按文件局部合并，避免覆盖其他修改。
