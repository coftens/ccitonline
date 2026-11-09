# G05 远程采集动作与产物反馈

日期：2026-11-09。分支 `codex/g05-remote-actions`，起点 `2bf25007bb7129b32c6ca37543de00a632fbf116`。生产修改仅限 `apps/client/src/world/ForestryLayer.ts` 与 `apps/client/src/world/Avatars.ts`，没有修改体育、钓鱼渲染路径或服务端交易。

## 行为

- `RemotePlayers.forestAct(id, dir, grade, now, tool = 'axe', allowMovement = false)` 支持斧头、镰刀和徒手。旧四参数公共采木调用保持兼容；不同工具用对应身体阶段与持续时间，镰刀在 520ms 收势，斧头/徒手按各自 620ms 时间线。
- ForestryLayer 使用实际工具原图，镰刀限定三档渲染；徒手事件保留身体动作但不绘制斧头。镰采、摇种保留叶片反馈，不产生伪木屑。
- 私田 `wood:` 消息允许步行中播放；动作与命中时仍检查距离树不超过 5m 加原有 0.1m 表现容差。公共树继续要求原地和原操作距离；坐姿、骑车、离场等旧取消条件保持。
- 掉落从真实 `ITEM_BY_ID` 校验并按需加载 `farmItemCanvas`，支持硬木、普通/红/紫蘑菇、蕨菜、苔藓、种子和糖浆；局部纹理在销毁时释放。收获名称使用物品注册名称，不再将所有非木料称为树液。
- 远程掉落飞向采集者，不创建观察者收获通知或修改库存；清场、角色消失和显式取消移除其演出。相同连接的账号改变时，RemotePlayers 取消原身体动作。

## 根任务接线要求

本分支不修改 `WorldScene.ts` 或服务端 `main.ts`，根任务整合时仍需核对：

1. `forestAct` 第六参数对 `wood:` 消息传 `true`，私田等待插值位置时按当前仍在树范围内判断，公共树保留 0.6m 停步等待。
2. 私田 `ForestryLayer.hit` 调用传第四参数实际工具（axe/scythe/harvest）；公共采木调用可保留默认 axe。
3. 服务端 `farm-wood-anim.grade` 按实际工具取值；原代码一律取 axe，镰刀应取 scythe，徒手取 0。
4. 同 peer 账号变化时，场景同时调用 `cancelRemoteForestry(id)`，取消图层和延迟回调；图层本身没有账号信息，不能仅依赖身体动作取消。

## 验证

- `npm run typecheck -w @cziu/client` 通过，消除了当前基线 WorldScene 第五参数的 TS2554。
- `npm run build` 通过，270 模块，产物 `index-Dx87DbZ4.js`。这是本分支构建，不代替最终 G05 整合构建。
- `git diff --check` 通过，两个旧生产文件保持原 CRLF，不做无关格式重写。
- 用真实 Phaser Canvas、生产 RemotePlayers/ForestryLayer 和实际素材运行 50 项图层检查：旧公共斧头兼容、镰刀 4 方向 × 3 档及收势、徒手无斧、事件重复、防未知工具、14 类产物图标/拾取、名称、角色消失、账号变化、资源释放、私田移动/超距与公共移动拒绝等均通过。
- 已目视截图中斧头、镰刀与徒手三种实际姿势。浏览器控制台仅 Phaser 启动日志，没有运行错误。

可复现夹具：`tools/qa/remote-forest-actions.html`。启动独立 Vite 端口后，打开 `http://localhost:5221/@fs/C:/www/online-g05-remote/tools/qa/remote-forest-actions.html`；换工作目录时替换 URL 中完整路径。读取 `window.remoteForestReview` 得到逐项结果。夹具直接调用已确认事件的生产展示接口，不绕过真实游戏操作去假装完成服务器交易。

本机原始结果：

- `C:\www\online-g05-remote\output\g05-remote-actions-20261109\browser-result.json`
- `C:\www\online-g05-remote\output\g05-remote-actions-20261109\browser-result.txt`
- `C:\www\online-g05-remote\output\playwright\g05-remote-actions.png`

最初两次夹具运行分别误写了蕨菜/蕨种物品 ID，以及要求 14 个错峰掉落在同一时刻全部进入吸附期；已改为实际 ID，并单独检查单份物品吸附路径。没有为满足夹具更改生产规则。历史浏览器日志保留。

未覆盖：真实双人 WS 端到端的场景接线、全角色全方向整体审美、手机触控/夜景、学生留存、自然经济、线上负载。未部署，不据此关闭全量 UI 或 G05 总账。
