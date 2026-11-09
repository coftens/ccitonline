# C03/C02 带株搬运客户端与真实界面验收

日期：2026-11-09。工作区 `C:\www\online-g05-input`，分支 `codex/g05-input-audit`。本批客户端实现以根 `8f5ae5e` 为起点，独立取入已冻结共享 `e02a8f6`（本树 `5824410`）、服务端 `f5cf190`（`d470956`）进行实际联调；这些依赖不算本客户端新增改动。

## 实现范围

- 新 `FarmPlanterMoveController` 统一同空间/跨空间带株搬运，替代原客户端私有的 `pot-move/tea-move` 直发。服务器签发源快照后才预览，操作携带 intent，不创建盆栽背包副本。
- 自己农田和已修复温室之间过门保留意图、清按下目标；按下锁坐标和活体身份，角色移动不取消，拖动/系统取消/错指针/超距不提交。换物、骑乘、离场、换号、离线、结构修订变化取消。已取消ID跨空快照仍记忆，迟到旧状态不恢复预览。
- 源空间检查盆ID/revision/plantId/cycle及盆茶双层ID/revision；裸茶不允许偷换成盆茶。另一私有空间使用已签发源快照，不要求人物回到源物旁。
- `FarmGardenLayer` 继续使用真实盆体、肥土/湿土、前盆沿、作物阶段/再生/枯株、茶芽素材。预览保留源物，标签紧贴真实像素顶部。只有服务器确认才播放空手放置、轻叶晃与落土反馈，不播放种子袋、收获篮或虚假物品飞入。
- 空手长按盆、带叶盆茶或裸茶打开已有小浮层，不要求先采空；短按茶叶仍直接采收。移动按钮锁按下时身份；文案改为带株跨农田/温室，保留破坏性移除/空盆回收独立规则。根 `81ad6ae` 像素浮层避目标/摇杆/快捷栏逻辑完整保留。
- 按根协调，在 `WorldScene` 的真实 welcome/offline 调用 `FarmWoodlandLayer.resetContinuity()`。依赖散种层 `01d9059`（本树 `80a5dc4`）与广播周期修复 `4c1ea69`（`9573401`）；本提交不重算这些层修改。

## 实际结果

| 检查 | 结果 |
| --- | --- |
| `planter-move-input.html` | 61项通过：生产控制器与WorldScene输入方法，身份/周期/双revision/来源删除/换工具/骑乘/断线/到期/账号、跨门清旧hold、自然成熟不误取消、错触点/拖动/缩放/超距、长按管理不采叶 |
| `planter-move-render.html` | 13项真实Phaser WebGL通过：原物保留、湿肥盆/前沿/成熟/再生/枯株/带叶盆茶/无盆裸茶、远离源物可摆、跨空间完整ghost、60帧贴图复用、离场清理、确认落地反馈 |
| 三类真实界面双向搬运 | 每类11项，共33项。成熟湿肥白菜盆 `(64,47)→温室(99,9)→(65,47)`；满3叶盆茶 `(68,47)→(99,6)→(69,47)`；满3叶裸茶 `(72,47)→(99,3)→(73,47)`。实际长按管理、选移动、走门、点目标地，全程保ID/周期/叶/肥/水/库存 |
| 390/320真实页面CDP触摸管理 | 9项通过：浮层避目标和快捷栏、无横溢出、移动按钮44px高、touchCancel不落地、工具槽取消、库存和源revision不变 |
| 390/320触摸落盆与移动并行 | 5项通过：按目标后人物仍移动，释放提交原格；空手且无物品飞入；两次移动只增2次revision，作物ID/cycle和背包不变 |
| 真实WS旧快照/断线 | 7项通过：真实取消空状态之后重放一条先前真实farm快照，预览不复活且只发一次cancel，无幽灵commit；新意图正常；真实离线清预览，恢复重载不续旧意图，源与库存保持 |
| 独立数据库守恒核对 | 9项通过：仍为2盆2茶、无未决intent；盆ID/plant_id/cycle/原成长/土肥/水/枯萎/采收计数不变；盆茶宿主与所有茶的成熟时刻/产叶日游标/3叶保留 |
| 原G05输入回归 | 原28项通过，树移植和木树输入未回退 |
| 类型/构建/Git | 客户端typecheck与278模块生产构建通过；新增JS/CJS语法检查、`git diff --check`、暂存区检查通过 |

已实际打开核对 Phaser 生产素材联系图、温室成熟盆预览、320小浮层等截图。原始结果不是“实际手机”证据。

## 独立环境与证据

Vite `5223`、服务端 `8823`、浏览器会话 `planter-input`；隔离数据库与截图结果在 `C:\www\online-g05-input\output\planter-move-20261109\`。没有操作根 `5208/8807`、其账号或数据库。

`tools/qa/planter-move-server.cjs` 启动独立服务；浏览器脚本由 Playwright CLI `run-code --filename` 执行。注册后 `planter-move-fixture.cjs supplies` 准备原料和温室资格；`planter-move-plant-live.js` 通过真实背包拖放、地面点击摆2盆、种盆茶/裸茶和白菜。`mature` 只准备成熟/满叶/湿肥状态，不把这些时钟准备伪称自然等待。`planter-move-roundtrip-live.js` 使用 `window.planterCase='crop'|'potted'|'tea'` 选择单条路线；手机和网络脚本在这些成功之后执行。`snapshot before-moves/after-moves` 和 `planter-move-verify.cjs` 核对只读数据库状态。

原始证据：`input-result.txt`、`render-result.txt`、`tree-regression-result.txt`、`crop/potted/tea-roundtrip-result.txt`、`mobile-result.txt`、`touch-place-result.txt`、`network-result.txt`、`conservation-result.json`。截图包含三类温室预览/落地/返回、`popup-390.png`、`popup-320.png`、`touch-placed-390.png`、`touch-placed-320.png` 与 `render.png`。SQLite、截图和完整日志按规范留本机，不提交。

## 失败准备与明确边界

- 渲染夹具首次把成熟crop的readyAt设置在其wateredAt前且没有growth字段，加载偏移时落到非法负阶段；第二次又把再生的growthMs仍设满。夹具改为完整生产形状与正确成长后13项通过，没有修改生产阶段算法迎合测试。
- 第一轮触摸落盆脚本在视口改变后立即读相机坐标，长按没有落到目标而等待超时；加入250ms相机稳定时间后真实触摸通过，未改变游戏交互规则。
- `mature` 明确准备作物成熟、保水土、水时限与茶叶；未验证自然成长等待、真实肥料获取经济或温室修复。本机到店定位/行走辅助为QA输入，实际选择/按下/门/释放走真实UI；不宣称真实拇指摇杆操作。
- 旧快照是明确路由重放注入，WebSocket本身有序。DOM/Phaser和CDP模拟触摸不等于实体手机、线上性能或学生留存。
- 宿舍个人窗边两固定位置是下一包，未实装；不把本次农田/温室范围当作完整C03宿舍或C02全部功能完成。服务端更广的季界/并发/安全矩阵以独立后端记录为准，本批没有重复混算。
