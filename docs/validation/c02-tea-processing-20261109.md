# C02 腌茶叶加工验收 · 2026-11-09

工作分支 `codex/c02-tea-processing`，隔离目录 `C:/www/online-tea-processing`，起点 `54e9ea0`。规则见 [茶叶腌制与校园分享](../茶叶腌制与校园分享-20261109.md)。

## 已执行

| 检查 | 结果 |
| --- | --- |
| `npm run typecheck -w @cziu/client` | 通过 |
| `npm run typecheck -w @cziu/server` | 通过 |
| `node --import tsx apps/server/scripts/check-farming-tea-processing.ts` | 10 组通过 |
| `node --import tsx apps/server/scripts/check-farming-production.ts` | 19 组通过 |
| `node --import tsx apps/server/scripts/check-farming-pots-tea.ts` | 30 组通过 |
| `node --import tsx apps/server/scripts/check-farm-sharing.ts` | 26 组通过，包含独立连接争抢剩余份数 |
| `npm run build -w @cziu/client` | 通过，273 modules |
| 生产图标/设备浮层浏览器夹具 | 每个尺寸 14 项断言通过；桌面鼠标、390/320 宽模拟触摸实际点现有投入按钮，发出精确 `farm_tea_leaf` 消息 |
| 视口与报错 | 1280×720、390×844、320×740 均无水平溢出，浮层右边界 312px；最终三组页面均无 console error/pageerror |

## 真实库存链路

新数据库测试购买 6 株茶苗（按真实每次 1–5 株限制分两次），种下并用注入时钟推进至季末，实际收取 12 份普通茶叶。随后验证绿茶旧配方 1→1、腌制罐 1→2、22 饱腹消耗、关系分享领取和未领份数回收。该主链没有直接发放茶叶或成品。

等级、币和设备制作材料为隔离测试前置夹具，成长/加工等待使用注入时钟。仅独立的生产者耗时检查额外发放 1 份原叶；该检查不宣称覆盖成长。测试通过真正 `Farming.handle`、`FarmSharing.handle`、`Game.use` 与 SQLite 事务，没有触碰生产库或用户存档。

异常链路包括：同一 rid 重放、第二次领取、访客领取/采叶、超距领取、未完成领取、忙碌再次投料、假品质茶叶、错误加工设备/原料、空库存、写入失败回滚和同请求重试、SQLite 关闭重开。料斗放入绿茶和普通叶时只取普通叶；离线跨过多日不会补跑多批，成品领取后下一批从领取时间起计时。

## 浏览器复现

从当前 worktree 根目录启动 Vite（端口可另选）：

```powershell
$env:VITE_PORT='5224'
npm run dev -w @cziu/client -- --host 127.0.0.1
```

在实际浏览器打开 `http://127.0.0.1:5224/@fs/C:/www/online-tea-processing/tools/qa/tea-processing.html`。其他 checkout 替换该绝对路径。页面使用相对模块路径，不依赖主 worktree 的源码。

Playwright CLI 在已打开该页的命名会话运行：

```powershell
npx --package @playwright/cli playwright-cli -s=c02-tea-ui run-code --filename=tools/qa/check-tea-processing-browser.js
```

`tools/qa/tea-processing.html` 包含素材、配方与浮层消息断言；`check-tea-processing-browser.js` 以三个独立浏览器 context 复现桌面/触摸视口、实际点击/轻点与截图。场景状态为夹具；没有把点击夹具的送出消息当服务端扣料。

## 本地证据

目录 `C:/www/online-tea-processing/output/tea-processing-20261109/`（Git 忽略）：

- `tea-processing-db-report.json`：10 组新用例与当前目录数 194 机器配方/583 农耕物品/687 全部物品。
- `tea-processing-browser-report.json`、`visual-result.txt`：三个尺寸逐项结果、输入消息、溢出与错误列表。
- `desktop.png`、`touch390.png`、`touch320.png`：已查看的最终图标与浮层截图。
- `source-pages.json`、`research-result.txt`：三个 Wiki 页面的 HTTP 200、正文/表格摘录及实际修订号。

## 限制

首批仅覆盖数据库与组件；下节续批已补真实桌面主场景和 WebSocket 新配方链路。390/320 仍是组件的浏览器触摸模拟，不是实体手机或手机完整场景。未进行自然等待、生产并发、学生留存或线上发布验收。仅关闭 C02 腌茶叶子链，不关闭跨空间花盆/宿舍、其他尚未确认的原作机制或整套农耕目标。

## 续批：实际游戏与 WebSocket

先在干净工作分支 merge 根任务 `8aadbf1`，得到 `44da950`，没有 reset；本节验证该组合基线。生产代码未增加测试入口、面板或交互分支。

新增受版本管理脚本：

- `apps/server/scripts/check-farming-tea-processing-ws.ts`：启动独立随机端口生产服、临时 SQLite、新主人/朋友账号；4 组真实 WS 验收通过。
- `tools/qa/check-tea-processing-live.js`：运行真正游戏，10 项断言通过；只有公共门口定位和显示日光使用现有 test hook，进入农田、选快捷格、投料、领成品、背包食用都实际点 DOM/Canvas。

实际桌面链：原叶 2 → 1；机器保存 `preserve_tea_leaf`、`source=bag`、300000ms、成品 2；没有打开机器管理浮层。领取后收到服务器 harvest effect，成品库存 0 → 2；打开背包选择腌茶叶并点「吃掉（饱腹 +22）」后 2 → 1，客户端饱腹显示 20 → 42，数据库为 41.9538667（在线自然衰减）。场景上完成物品图标和领取提示已查看截图，最终页面无 console error/pageerror。

WS 的另外两账号完成：主人投料、早领拒绝、关系访客不可见私有 job/不能领、同 rid 不重复扣付；完成领 2；放 1 份进仅关系分享篮，朋友领取后发实际 `use` 消耗，重复领取拒绝。该次没有新增生产代码 bug。

前置夹具清空新账号农田杂物/地块，提供 2 份普通原叶、1 个罐、背包排序和初始饱腹。罐通过真实 `facility-place` 放下；没有直接发任何腌茶叶。只有确认已有批次的输入、输出、数量后才调整该批 startedAt/readyAt；不宣称自然等待。浏览器请求一次只读 `farm state` 更新倒计时。WS 与浏览器的账号相互隔离；没有操作根任务 `5208/8807` 或 g05-live 数据。

复现：

```powershell
node --import tsx apps/server/scripts/check-farming-tea-processing-ws.ts
node --import tsx apps/server/scripts/check-farming-tea-processing-ws.ts --preview
```

第二条会保持独立测试服、Vite 和仅 localhost 的夹具服务，打印无凭证的 `clientUrl`、`fixtureUrl`。浏览器打开该 `clientUrl`，保留查询参数，再执行：

```powershell
npx --package @playwright/cli playwright-cli -s=c02-tea-live open "<输出的 clientUrl>" --headed
npx --package @playwright/cli playwright-cli -s=c02-tea-live run-code --filename=tools/qa/check-tea-processing-live.js
```

脚本从隔离夹具内部取得新账号会话，不输出 token。结束向打印的 `fixtureUrl/stop` 发 POST，或在启动终端 Ctrl+C，退出子进程并清理本次临时库。不要把该测试服务部署或代理到公网。

新增证据仍在同一 ignored 输出目录：`tea-processing-ws-report.json`（4 组）、`tea-processing-live-report.json`/`live-result.txt`（10 项）、`live-working.png`、`live-ready.png`、`live-eaten.png`。测试预览信息在 `tea-preview.json`，是一次运行的地址信息，不是长期有效服务器。

本续批没有检查移动中点罐、离开空间的浮层生命周期、完整手机场景、旁观者拾取动画或生产并发；相关旧系统不因本次茶配方关闭未验项。
