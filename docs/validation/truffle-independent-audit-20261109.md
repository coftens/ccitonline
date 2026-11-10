# T1 松露服务端独立审计

日期：2026-11-09。分支 `test/truffle-foraging-audit`，工作区 `C:\www\online-mastery-research`。

## 审计基点与边界

- 独立美术基点 `c12ab23`，含根 `0bb6db7` 和共享冻结协议 `9f38e69`。
- 按授权摘取共享 `62fc2b2 → db82a37`、服务端 `046d7e2 → 2583631`；没有重复摘等价的 `e859160 / 0bb6db7`。
- 独立回归脚本提交 `8686ced`，夹具修正 `5ea84b3`。审计者只读生产实现，核心修复由服务端代理提供 `f18a9ad → 01c4549`。
- 本轮没有再刷已有 16 DB / 6 WS 全套，而是增加独立边界、对照实际 SQLite 库存和状态；两项发现都先在原实现复现，再在修复后通过相同断言。

## 找到并修复的两项问题

### 时钟回拨重复累计嗅探

原 `tick` 虽把负 elapsed 归零，却仍把 `online.at` 写回更早时刻。先处理时间 T，再观察 T−100ms，最后处理 T+100ms，会把最后一步算成 200ms；真实新增时间只有 100ms。

独立测试 `a backward clock observation cannot cause the same interval to be credited twice` 在 `046d7e2` 失败。服务端将同控制器高水位保持单调，出发与成功挖取重置时也不回退。修复后只多记 100ms。

### 外层事务回滚后丢失挖取授权

原挖取先给物、加 XP、保存出行，再删除内存 dig 凭据；其后的 `Farming.bump()` 仍在同一个外层 SQLite 事务内。如最终 revision 写入失败，数据库会回滚库存/XP/出行和 rid，但内存凭据已经丢失，同 rid 立即重试被错误拒绝。

独立测试在前置生态结算结束后，用 `before update of revision on farm_accounts` 触发器仅打断晚期 bump，核对数据库无产物、无 XP 增量、index 未推进，并要求同请求直接重试成功。原实现失败；`f18a9ad` 在 handle/tick 外层失败时恢复该 owner 的 online/dig 临时快照，修复后通过且只给一份。

## 独立验证结果

执行：

```powershell
node --import tsx apps/server/scripts/check-farming-truffle-independent.ts
npm run typecheck -w @cziu/server
npx tsc --noEmit --strict --module esnext --target es2022 --moduleResolution bundler --skipLibCheck --lib es2022 --types node apps/server/scripts/check-farming-truffle-independent.ts
```

最终 **12/12 组通过**，服务端类型检查与审计脚本严格类型检查通过。

| 范围 | 独立证据 |
| --- | --- |
| 2×2 正反向占地 | 四格分别已有空盆时不能盖棚，库存不变；四格分别站访客时不能盖棚；连续旧木栏堵住南门时拒绝放置 |
| G05 整树移植 | 成熟木树向棚的四格提交均拒绝，源 ID/坐标和移植 intent 保留，不只检查西北锚点 |
| C03 带株搬运 | 已播土豆的花盆和地栽茶各自向四格提交均拒绝，原植株保留，intent 不丢 |
| 幼树净空与导航 | 棚东南占格附近幼树成长净空计算覆盖完整四格；棚外合法位置仍允许，南侧原通道仍可达 |
| 活跃时间 | 状态读取、超过 2 秒的缺口、离线 30 天、新控制器首次接管不送离线时长；连续在线 1200ms/500ms准确累计 |
| 时钟回拨 | 旧高水位不回退，不把相同区间二次积分 |
| 目标重选 | 连续四次把已发现目标翻耕，旧 revision/挖取身份失效，新点保存同一 outing/index/item，品质不重抽、背包无暗发 |
| 访客隐私 | 只见 active/pig，pig 只含当前坐标/phase/route/remaining/target；无品质、物品、配额、未来三点身份；访客挖取拒绝 |
| rid 与控制器 | 第二控制器不能拿走挖取授权；相同 finish rid、另一个旧点 rid 不给第二份/第二次 7XP |
| 晚期回滚 | 数据库及内存授权共同回滚，原请求直接安全重试 |
| 回棚与冷却 | 第三点取完仍以 index=3、target=null 沿实际碰撞路径回棚；回棚后 outing 清空，收回重摆不刷新次数和两小时出发间隔 |

每个寻路 tick 还验证共享碰撞扫掠，并独立采样 4m×4m 棚体外扩 0.28m 的矩形，避免只复用同一个碰撞函数获得循环自证。没有最终松露/松露油直接发放夹具，所有被挖物来自真实20秒累计发现；原始种子、设备、粮包、级别和时钟是明确测试夹具。

## 夹具纠正与证据保存

- 首轮“两个花盆堵门”的断言不成立：两个独立花盆之间确有窄缝，真实导航允许通过。改为横向连续旧木栏，生产实现无需修改。
- 旧 `account()` 会重置测试时钟；访客先于主人 outing 创建，避免把无关夹具初始化误当成真实 8 小时回拨。
- 晚期失败触发器前先 `farm.advance(a,now,true)`，保证它专测挖取后的 bump，而不被前置生态结算提前击中。断言强度保持。
- 单独 TS 命令第一次未启 strict，与工程配置不同并引出一批旧 SQLite 断言诊断；改成与项目一致的 strict 后通过。不把该次临时命令当新增生产错误。

原始 10/12 失败证据：`C:\www\online-mastery-research\output\truffle-audit\run-KnjMSc\report.json`。

修复后 12/12 证据：`C:\www\online-mastery-research\output\truffle-audit\run-8IL0zL\report.json`。

每次运行用新的本机隔离数据库，位于对应 `run-*` 目录；数据库/账号不提交、不输出。复现脚本会收集所有失败而非第一个失败即退出，报告有失败时进程返回 1。

## 美术实际场景复核

已实际打开客户端代理提供的三张真实游戏截图，未复用其登录态、未操作它的测试账户：

- `C:\www\online-g05-input\output\playwright\truffle-client-20261109\shelter-preview.png`
- 同目录 `shelter-placed.png`
- 同目录 `pig-start.png`

目视结论：2×2 棚与人物比例相符，原瓦/木/草/水槽细节清晰；放置虚影与实体脚线稳定，猪门口待机及走离棚时没有被棚盖住。当前不需要额外修改美术源。此处只证明截图所示放置/出发外观，不证明后续嗅探、人物锄挖、吸附、雨夜与旁观者动画已完成。

## 未覆盖

本轮是独立真实 SQLite/生产 handler 审计，在线与时钟由测试显式驱动；不代替实时20秒网络计时、浏览器端动作/取消、实体手机、低端机性能或真实留存。没有重跑完整 G05/C03，只验证它们与新增四格棚的交叉边界。持续挖取演出及触摸验收留给客户端整合流程；没有推送、部署或修改公共校园数据。
