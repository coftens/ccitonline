# C02/C03 活体跨空间搬运：shared/server 验收

日期：2026-11-09。独立分支 `codex/c02-tea-processing`，根基线 `8f5ae5e` 普通合并后实施；合同见 [带株花盆茶丛跨空间搬运](../带株花盆茶丛跨空间搬运合同-20261109.md)。本记录只证明 shared/server 与协议，客户端由并行任务单独接线验收。

## 本包行为

主人可在 5 米内选中整盆或裸茶，取得 5 分钟服务器意图，穿本人已修复温室门后在目标附近落下。源实体提交前保留，取消、失败、离场或断线没有背包变化。盆中茶只跟宿主盆一起走；不返普通盆/苗、不复制植物。树搬运与盆搬运意图互斥，上农机取消意图。

`farm_pots`、`farm_tea_bushes` 增加缺省 0 的操作 revision。自动成长/产叶/水分衰减不改 revision，人工播种、浇水、施肥、采收、摘菜、清株或移位会改变；盆茶的人工操作还改变父盆 revision。旧 `pot-move`/`tea-move` 保留同空间用途但必须明确 `expectedRevision`。

提交先按源气候结算到当前时间，再搬原行，保 ID、plantId、cycle、seed_source、水肥、保水、再生、成熟时刻、茶叶/产叶游标和访客领取记录。室内限定或当前季节不适露天的健康盆株不能搬到室外；枯株可以搬但不会复活。雨天目标从落地时刻起湿盆，不追溯增长。源/目标分别跑原安全摆放检查，不覆盖人、门、水槽或堵通路。128 盆/128 茶是原账户总容量，搬运不增加计数。

宿舍已经选定“个人窗边两个固定盆位”校园方案；本包没有单位置 resolver、宿舍锚位和权限接线，不关闭 C03 宿舍要求。

## 已执行结果

| 命令/检查 | 结果 |
| --- | --- |
| `npm run typecheck -w @cziu/server` | 通过 |
| 两份新脚本与本次改动回归脚本的严格 TypeScript 检查 | 通过（临时 tsconfig 继承服务端严格选项） |
| `node --import tsx apps/server/scripts/check-farming-planter-move.ts` | 21 组通过 |
| `node --import tsx apps/server/scripts/check-farming-planter-move-ws.ts` | 7 组通过 |
| `node --import tsx apps/server/scripts/check-farming-pots-tea.ts` | 30 组通过 |
| `node --import tsx apps/server/scripts/check-farming-fertilizers.ts` | 31 组通过 |
| `node --import tsx apps/server/scripts/check-farming-remaining-crops.ts` | 31 组通过 |
| `node --import tsx apps/server/scripts/check-farming-tea-processing.ts` | 10 组通过 |
| `node --import tsx apps/server/scripts/check-farming-pots-tea-ws.ts` | 10 组通过 |
| `node --import tsx apps/server/scripts/check-farming-seed-groups-ws.ts` | 11 组通过 |

新 DB 测试包含半熟/成熟/再生、品质抽样 ID 与周期、已被摘菜盆、湿土/保水肥、带叶盆茶、裸茶、冬茶无当日倒补、季节与雨边界、干纤维、野生种来源、枯株不复活、满 128 盆、源状态变更、超距/访客/controller、取消/过期/重启、重放与事务故障回滚。完整茶篱只留一个缺口，移动裸茶堵缺口时会拒绝，且提示通路而非仅“同学站在目标格”。

新 WS 使用独立临时生产服与真实连接，实际发送二进制行走，从农田入口走到温室门，穿门后提交；再穿门搬回。确认普通活盆、3 叶盆茶和裸茶始终只有原实体，前后 ID/成熟度/游标保持。第二个账号窗口被拒绝；断线清意图、重连恢复原物；旧 rid 不重复移位；明确取消、离场后旧 intent 均失败。访客收到源消失/目标变化的空间快照，但不收到主人私有搬运意图。

## 回归脚本修正

旧测试的同空间移动补上实际当前 `expectedRevision`，避免因为旧消息被拒绝却只检查“原身份没变”而得到假通过；野生盆 WS 额外断言确实到新列。

旧 C07 测试依赖 ignored `current-code-audit.json`，且把总料理/机器数锁在历史 44/189，已改为自包含的本批范围检查：46 核心、61 植物、15 野生、6 种源、8 果树、5 巨型、9 新作物的材料注册、9 本批料理 ID 和 28 本批田作加工配方 ID 集合。后续 34 路实际加工用例继续含两种热带果树。没有伪造历史基线、删除 C07 功能测试或仅更改总数。删除了确实未使用的测试导入/辅助函数，生产玩法未因此修改。

旧茶盆/野生种 WS 曾在当前雨天把已湿土误判为应扣 1 水；已按服务器返回的真实湿态检查：已湿不扣、无效果；干土扣 1 并有水效果。没有改生产雨水规则，也不把雨天无效浇水说成成功人工浇水。

## 证据与限制

- `C:/www/online-tea-processing/output/living-pot-move-20261109/planter-move-db-report.json`：21 组。
- 同目录 `planter-move-ws-report.json`：7 组、独立随机端口与 fixture 说明。
- 相关旧测试将结果写入各自原 `output/farming-*` 目录，未提交原始日志或数据库。

所有账号与数据库均为一次性隔离测试；原始盆/茶种子、肥料、温室所有权、等级和清空地块是前置夹具。DB 使用注入时钟；WS 只有盆茶成熟/3 叶是明确计时/储量夹具，植物种植与所有搬运通过真实消息，未直接注入移动后的副本。没有触碰根任务 `5208/8807` 或在线存档。

本分支未接并行客户端前执行 client typecheck，会在旧 `Farming.ts` 的无 revision `pot-move` 发送点失败，这是新协议明确要求的接线缺口，不能声称整个客户端已通过。最终根整合须拿客户端提交再做类型/构建和真实桌面/触摸画面验收。未证明实体手机、自然等待、宿舍放置、生产多机并发或学生留存。
