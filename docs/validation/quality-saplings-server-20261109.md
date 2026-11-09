# 果树品质苗共享与服务端验收

日期：2026-11-09。分支 `feat/quality-saplings-server`，独立目录 `C:\www\online-tea-processing`。基线普通合并自 `6830418`；规则按 `docs/果树品质苗与天气差异研究-20261109.md` 定稿。此记录不代表客户端排版、美术或实体手机验收，也不关闭全量农耕目标。

## 交付与校园公式

- `a8cccd9` 冻结 32 个精确苗物品、共享字段和消息：8 个普通苗 ID 不变，补每种银/金/铱三阶。
- `574aa7f` 实现一次性旧表迁移、倍率成长与有效果龄、精确回收、库存概览期限和数据库矩阵。
- 后续验收提交补真实 WebSocket、P07 检查和历史测试协议适配。没有修改客户端生产文件、图标、总账或新增交易权限。

普通/银/金/铱苗倍率为 1/2/3/5，空旷条件下分别需 6 小时/3 小时/2 小时/72 分钟成熟。`growthMs` 仍表示 0–6 小时的基准有效工作量；阻挡时不积累，解除后只继续余量。一次投影跨过成熟时，先按倍率算出实际成熟毫秒，再单独累加成熟后的有效果龄与每小时结果进度。

初熟果仍为普通品质。成熟后的 `qualityAgeMs` 按苗倍率全年累积，28/56/84 个有效现实日升至银/金/铱；冬季或非结果季不停龄，果实产速仍是原来的每现实小时一份、最多三份。满果没有隐藏积压，收果后重新计时。该有效果龄公式是明确的校园规则，不冒称原游戏源码算法。

回收苗品质为初始种入品质与当前果实品质的较高者，幼苗返原阶；有挂果必须先收果。每次回收只返一苗，无木材，重种的成长与有效果龄都归零。因此高苗不会降级，连续种收不能升级。整树移植仍保 ID、成熟时间、苗品质、成长、有效果龄与挂果，不变成强制回苗。

破坏性雷击维持校园不适用：没有新增毁田、停果四天或强制处理天气的惩罚，也没有把视觉彩蛋写成已实现。

## 协议和旧存档

`tree-plant` 必须携带 `kind` 与精确 `item`。缺失、错树种、未知品质或该栈不足均拒绝，不自动扣其他品质。商店仍只发普通苗；香蕉和芒果继续沿原材料交换入口。

`tree-uproot` 必须携带 `id`、`expectedRevision`、`confirm:true` 和原坐标，服务端验证本人、距离、空间、未骑乘及果实为空。回收写入与库存发放同事务；失败保原树，重复请求不重复发苗。

`FarmFruitTree` 新增 `saplingQuality`、`growthRate`、`qualityAgeMs`、`returnSapling`、`returnQuality`、`matureExpectedAt`、`nextQualityAt`。当前果品和可回收苗品质必须分别展示。共享 helper 为 `farmSaplingItem`、`farmSaplingIdentity`、`farmSaplingMultiplier`、`farmFruitReturnQuality`。种苗不冒充 `farmCropBase` 食材，星标使用 `farmSaplingIdentity(item)?.quality`。

旧 `farm_trees` 在事务 savepoint 内补 `sapling_quality='normal'` 和 `quality_age_ms`。仅首次缺列时，旧成熟树按 `max(0,last_at-mature_at)` 迁移有效果龄；成熟时间、已结算时间、成长、果实、位置和版本均保留。后续正常投影继续加到当前时间，重复初始化不重算年龄。新 SQL 测试夹具同时设置 `quality_age_ms`，不能只改 `mature_at` 便假定新存档仍按日历年龄即时反推。

## 实际执行

| 脚本或检查 | 结果 |
| --- | --- |
| `check-farming-quality-saplings.ts` | 14 组通过：8×4 成长/精确扣苗；8×4 满果跨空间；单次延迟跨成熟；升星边界；阻挡；循环回收；真实旧表迁移；失败回滚；重开；P07 真正期限。 |
| `check-farming-quality-saplings-ws.ts` | 6 组通过：普通商店购苗→真实种植→采金果→实际返金苗→重种→真实双向温室门→重连。 |
| `check-farming-orchard.ts` / `check-farming-orchard-ws.ts` | 25 组 / 9 组通过。旧普通苗行为及回收期望升级为实际品质。 |
| `check-farming-g05-completion.ts` / `check-farming-special-woodland.ts` | 23 组 / 36 组通过。八果树跨季、99% 进度、满果整树移动与生态保持。 |
| `check-farming-planter-move.ts` / `check-farming-pots-tea.ts` | 21 组 / 30 组通过。树与花盆/茶树占地、阻挡与意图互斥保持。 |
| `check-farming-remaining-crops.ts` / `check-farming-restoration.ts` | 31 组 / 28 组通过。原种苗来源与温室修复占地保持。 |
| `check-farming-decorations.ts` / `check-farming-scythe.ts` | 38 组 / 24 组通过。道路阻挡与根部镰刀操作保持。 |
| `check-farming-trellis.ts` / `check-farming-woodland.ts` | 28 组 / 27 组通过。旧棚架、木树覆盖拒绝仍使用有效的精确树苗请求。 |
| 服务端类型检查、新增两脚本 strict TypeScript 检查 | 通过。 |
| `git diff --check` 与暂存区 hooks | 通过。 |

执行方式为仓库根目录 `npx tsx apps/server/scripts/<脚本名>`；服务端使用 `npm run typecheck -w @cziu/server`。新增脚本类型检查使用本机 `output/quality-saplings-20261109/tsconfig.json`，extends 服务端 strict 配置并包含两个新增脚本。

历史测试只补必填 `item`、回收 ID/revision/确认和有效年龄夹具。装饰测试的全局硬编码 686 物品断言在已有目录扩容后过期，改为全局唯一性并保留本模块 12 个配方及实际物品核验。`check-farming-special-woodland-ws.ts`、`check-farming-restoration-ws.ts` 也已适配精确调用，本包没有重跑其完整长流程；真实门和回收链由新增 WS 六组覆盖，不将此说成两份旧脚本全部通过。

## 证据与边界

报告目录 `C:\www\online-tea-processing\output\quality-saplings-20261109`，包括 `quality-saplings-db-report.json`、`quality-saplings-ws-report.json` 和本机类型检查配置。可复现脚本纳入 Git，临时数据库与原始报告不提交。

DB 使用隔离新账户、原始各品质苗、等级、温室资格及受控时钟夹具；真实旧表在生产迁移类初始化前创建。WS 使用真实独立生产进程、真实协议、服务器接受的二进制步行和两个温室门；只购买普通苗，高品质苗由真实回收取得，没有直接发高品质苗。旧树的年龄与挂果、后续成长等待和满果搬运准备是明确的时间/存量夹具。没有自然等待 56 天、实体手机、正式学生账户、生产并发负载或线上发布验证。

旧客户端缺少新必填消息时会收到明确拒绝，因此共享、服务端与对应客户端接入需要一起整合；本分支未推送或部署。
