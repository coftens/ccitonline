# 宿舍私人两盆位服务端验收

日期：2026-11-09。分支：`feat/dorm-garden-server`。共享协议 `d14306e`；固定锚依赖 `66e5c18`（本分支摘取 `828159d`），全部房间可用性与前景修复 `444a6de`（本分支 `15950f5`）。本记录仅说明共享与服务端交付，客户端交互和美术由独立任务验收。

## 实现

- `gardenMigration.ts` 在事务内逐字段重建原 `farm_pots`，保存同一 ID/owner、土肥/水量/种源/周期/植株；农田与宿舍位置严格互斥。保留旧索引、本表及跨表依赖触发器。无效坐标、孤儿茶、未知列、复制差异整次回滚，不推时间、不删数据。
- 两个账号级唯一地址索引、绑定一致性和茶宿主保护触发器；绑定为游戏私人盆栽角，和真实住宿、房号编辑、roommate 权限无关。一个房间两桌沿，所有位置合计 128 盆、128 茶。
- `GardenLocationResolver` 按真实地址解析环境。无坐标盆/茶内容和采收核心给宿舍使用；原 FarmView 适配器仅接纳 farm 行。宿舍无雨、喷灌和稻沟，普通作物缺水停长，茶的成熟/季末/满叶游标保持原规则。
- `Garden` 私人消息支持绑定、照料、精确背包种肥、原水壶水量/镰刀资格、清株确认、茶操作、空盆回收、跨场景同 ID 搬运。5 分钟意图绑定控制会话/进程/源位置/revision/植株与茶身份；源先结算再搬，失败保源。与树/原盆搬运互斥。
- `main.ts` 使用真实 Player 身份/位置，独立 gardenControllers 保留本人农田→校园→门/楼梯/电梯的合法移动。换号/换线/断线/骑乘/进入他人菜园取消。动作仅回本人，保留食堂 S02/S08 消息接线。
- 锚失效保留室内资产；仅主人从农田入口发起恢复，实际走到合法农格后移回同一盆。农田碰撞、树/杂物占位、温室旧址、蜂箱花源只读 farm 行，补领和容量看 allRows。概览单独 dorm 汇总，不伪造第三种农田坐标，也不把未采收产物合计为可用库存。

## 已执行

| 命令 | 结果 |
| --- | --- |
| `npm run typecheck -w @cziu/server` | 通过 |
| `npx tsx apps/server/scripts/check-garden.ts` | 16 组通过 |
| `npx tsx apps/server/scripts/check-garden-ws.ts` | 9 组通过 |
| `npx tsx apps/server/scripts/check-farming-planter-move.ts` | 21 组通过；不变内容比较排除新增的真实位置列 farm_space |
| `npx tsx apps/server/scripts/check-farming-tea-processing.ts` | 10 组通过 |
| `npx tsx apps/server/scripts/check-farming-pots-tea.ts` | 30 组通过 |
| `npx tsx apps/server/scripts/check-farming-stats.ts` | 20 组通过 |
| `npx tsx apps/server/scripts/check-farming-bees.ts` | 23 组通过 |

DB 包括完整旧库迁移/重复启动/外部 trigger、异常迁移回滚、位置 CHECK/唯一/绑定/宿主、防复制保活/水肥/种源、准确材料扣除、室内干土/室外拒绝、私层/伪造层/同号、两位/128、冬季茶游标、互斥/过期、晚提交失败回滚与 rid 可重试、失效锚恢复、概览隔离。预期的 `garden expected late failure` 日志来自专门注入的回滚测试。

WS 真实运行临时生产服务：本人农田放盆→begin→离园→受支持的校园地图旅行→宿舍一楼大门→二楼楼梯→实际室内路径→绑定→放盆；种肥浇水采收后通过楼梯/门回到农田。验证另一窗口拒绝、私动作不向同行广播、重复 rid、空闲离房后释放控制、换线/换号取消、过期和主动取消拒重放、无效操作不抢控制、断线保源。使用独立端口/DB/账号，结束后关闭进程。

独立初审补强：未知 `garden.op` 在动作分发前拒绝，不能落入茶采收分支；失败消息不能抢占 gardenControllers。茶的画面阶段/状态/下一叶时间使用 `max(now,last_at)`，回拨不变幼苗。迁移枚举所有表的外部 FK；发现指向原盆表的未知外键则保留原库并中止，避免 `DROP` 的级联副作用。新增外键级联保全与伪操作/茶回拨反例。

## 证据与边界

原始报告：`C:/www/online-tea-processing/output/dorm-garden-20261109/garden-db-report.json`、`garden-ws-report.json`。DB 的 actor 位置与时间是明确夹具；WS 的材料、清空农田、等级、一次成熟时钟和一条已过期 intent 时间是明确夹具，WS 跨门/楼梯和二进制走路均由真实消息执行，没有注入服务器玩家位置。没有声称自然等待、实体手机、学生留存或线上并发验证。客户端场景渲染、背包选择、触摸和像素反馈仍须由客户端任务实际验收。本服务端分支尝试客户端类型检查时，唯一失败是 T1 客户端尚未整合导致 `FarmFacilitiesLayer.ts:19` 缺 `truffle_shelter` 深度项；交由整合主任务合入 T1 客户端后复验，不在宿舍任务重复修改。未推送、未部署。
