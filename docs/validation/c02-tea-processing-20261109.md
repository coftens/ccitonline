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

这次未跑完整游戏主场景里的快捷栏点机器、移动中操作、空间切换或真实 WebSocket 新配方链路；生产交互代码未改。390/320 是浏览器触摸模拟，不是实体手机。未进行自然等待、生产并发、学生留存或线上发布验收。仅关闭 C02 腌茶叶子链，不关闭跨空间花盆/宿舍、其他尚未确认的原作机制或整套农耕目标。
