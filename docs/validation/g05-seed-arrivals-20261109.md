# G05 新树落种表现验证

日期：2026-11-09。分支`fix/g05-seed-fall-visual`；独立worktree `C:\www\online-mastery-research`，基于根`8f5ae5e`正常merge后实施。本批只改育林图层、独立快照判定helper和验证文件，无服务端/协议/库存改动。

## 行为

- 连续已渲染同owner、同本人/访客身份、同field快照，才检查新ID；必须seed阶段、没有matureAt、`0 <= now-plantedAt <= 65000ms`，并且`plantedAt >= 上一快照now`。初版4000ms在真实静止菜园中漏播，已修正，见下节。
- 初始快照、尚未渲染前连续快照、null/换owner/换space/回钟、显式重连基线不播。seen ID移植、消失重现与重复setView不重播。
- 最多两粒同时/同批；先排队，下一update中树图像已定位后才生成。屏外、已删除/移动/变阶段或排队超过500ms跳过，不在日后入屏补播。
- 复用现原种子像素，320ms落地、轻弹、四粒淡土屑，总700ms销毁。没有交互对象、碰撞、私有奖励或库存改动，访客只见出现过程。
- 原苔藓、采集器、产物与`bounds()`保留；`resetContinuity()`清理动画及判定基线但保留静态树。主场景offline/welcome接线由并行`g05_input_final`完成，本提交未改WorldScene。

## 实际检查

1. 初版`node tools/check-farm-seed-arrivals.ts`：9组通过，后续修复扩为13组，涵盖65秒边界、18秒/60秒真实调度延迟、上一快照历史界线、未来/旧/非种阶段、初始/换主/访客/重连、重复/移植/重现、每批上限与回钟。Node给出既有无根type字段导致的MODULE_TYPELESS警告，不改全项目配置解决此专项。
2. `npm run typecheck -w @cziu/client`：通过。
3. 独立Vite端口5197加载`tools/qa/g05-seed-arrivals.html`，真实Phaser WebGL+生产FarmWoodlandLayer+生产素材。`tools/qa/g05-seed-arrivals-check.js`最终24项通过、pageerror为空。覆盖坐标不在0,0、触地轻弹、重复不重启、过期清理、访客无私有产物、离场/空间/重连、屏外跳过、移植、原苔藓/采集器/bounds和destroy释放。
4. 已实际查看`falling.png`和`soil-contact.png`；原种子可见，土粒轻量，无新常驻UI。

原始报告：`C:\www\online-mastery-research\output\playwright\g05-seed-arrivals-20261109\browser-report.json`，两图同目录。原日志含早期夹具错误：zoom后setScroll使目标在视口外；对象计数把替换旧树误计为只新增；补原苔藓后切owner触发基线导致清理断言失败。均修正夹具，最终通过；没有把这些说成生产缺陷。

## 真实静止菜园漏播修复

主任务实测发现两株自然散种已入数据库（59,40及60,44），但静止菜园`view.now`晚于`plantedAt`约18秒，4秒窗口因此拒绝动画。观察超时保存在根`output/farming-special-woodland-20261109/live-spread-observe-result.txt`；该文件本身只记录等待超时，时间与坐标来自主任务的快照/数据库核对，不把超时文件冒充完整DB报告。

只读核对`apps/server/src/main.ts`：连接中的静止菜园确实在`setInterval(...,60_000)`里advance并sendFarm。修复仅把客户端新种年龄上限设65秒（60秒周期＋5秒容差），同时加上`plantedAt >= lastNow`，防止宽窗把上一快照以前的历史树补播。服务端时钟、自然散种预约时间和广播频率均未改。

修复专项新增18秒、60秒、65秒等于边界、65秒外、早于上一快照1ms五项生产Phaser图层检查；使用合成时间快照覆盖根实测时序，不假称本子任务重新自然等24小时。修复最终结果单独保存在同目录`broadcast-delay-browser-report.json`，原24项报告保留。WorldScene离线/欢迎接线仍由并行任务整合。

修复后13组纯规则检查、29项真实Phaser生产图层检查、客户端类型检查通过，最终浏览器`pageerror=[]`。未重跑无关全量构建；未修改服务端。

复现：自己的依赖安装后，在client启动独立Vite；打开`/@fs/<本worktree>/tools/qa/g05-seed-arrivals.html`，使用Playwright CLI `run-code --filename tools/qa/g05-seed-arrivals-check.js`。截图输出目录先建立。夹具依赖Vite根/src与workspace相对shared路径，不依赖根工作区源码。

## 范围限制

本验证使用合成服务器快照，但渲染对象/素材/生命周期是生产实现。没有宣称自然24小时散种、真实WebSocket成树、实体手机或线上性能已验。完整断线接线必须与WorldScene同批整合验证；没有这两处调用，短重连快照无法靠图层单独判断连接变化。没有运行全量构建或无关游戏回归。

## 根任务真实分钟广播补验

根将修复 `4c1ea69` 整合为 `b57d482` 后，在真实游戏成长页开启自然散种，再只把已启用预约提前至5秒后。保持原服务器60秒广播与正常生成事务，不插入树行、不改游标、不发种子。原6棵变8棵，本轮新增2棵均为种阶段；生产图层真实录到新ID的落种与土粒，700ms后清理、背包不变。`output/farming-special-woodland-20261109/live-spread-observe.json` 的4项通过，实际截图 `output/playwright/g05-real-natural-seed-arrival.png` 已打开目视。复现脚本是 `tools/qa/g05-live-spread-observe.js`，它观察已有隔离场景，不自行创建实体。

首次4秒窗口的真实观察超时保留为 `live-spread-4sec-window-failure.txt`。当轮服务器正常生成2树，但快照晚于预约18秒，揭示了只在组件里立即送快照不足以证明线上调度接线。修复不改24小时规则，提前预约仍属明确时间夹具；本条不声称实等一天，其他外部验收保持未完成。
