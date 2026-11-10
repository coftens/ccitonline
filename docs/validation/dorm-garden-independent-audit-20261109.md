# 宿舍盆栽独立服务端审计

日期：2026-11-09。分支：`test/dorm-garden-server-audit`。生产基线 `7ebccb0`；修复来源 `f6a9880`，本分支等价摘取为 `655e1c4`。只新增独立测试与本记录，生产修复由服务端工作分支集中完成。

## 先失败后通过

在未修复的 `7ebccb0` 上，`apps/server/scripts/audit-dorm-garden.ts` 的 9 组独立断言有 4 组失败：

| 独立反例 | 原结果 | `f6a9880` 后 |
| --- | --- | --- |
| 旧盆表有外部 `ON DELETE CASCADE` 引用 | 迁移 DROP 父表清除了外部 receipt 行 | 检出 FK 后中止并回滚，原表与 receipt 完整 |
| 旧盆表有外部 `ON DELETE SET NULL` 引用 | receipt.pot 被清为 null | 同上，指向原 potId 的关联保持 |
| 未知 garden.op 携带本人的有效盆茶身份 | 当作 tea-harvest 成功领取两叶 | 返回失败，叶数、revision、背包不变 |
| 成熟茶已结算后服务器时钟回拨 | 显示 stage 从 4 回到 0 | 仍成熟，叶数与 last_at 不回拨 |

外部 FK 是**隔离迁移兼容性夹具**；仓库当前生产 schema 未发现已有表引用 farm_pots 的 FK，不能据此宣称用户的真实数据库发生过丢失。未知操作测试仅涉及测试账号自己的叶片，没有越权访问其他账号。

其余五组在前后版本都通过：

1. 外部 `NO ACTION` FK 阻止迁移时原表、记录与 schema 完整回滚。
2. 室外春夏交界时先按源环境枯萎，再搬进宿舍；plantId 保持，浇水不复活。
3. 跨冬季产叶日从露天搬进宿舍，不补发源环境没有资格得到的当日叶；下一个室内产叶日只长一叶。
4. 仙人掌拒绝搬到室外后保留同一 live pot 与搬运 intent，再选合法温室地址可成功。
5. 原桌缺失时私人盆保留室内环境、干土停止增长、植株不枯，普通浇水关闭；没有自动换桌或把盆转成背包道具。

修复后 9/9 组通过，另执行服务端类型检查通过。未重复服务端已有 16 组 DB 主流程或 WS 全旅程；这些结果仍由其独立验收记录负责。

## SQL 与调用边界只读核对

- `farmingPots.ts` 的 farm `row/at/rows/list` 明确限制 `location_kind='farm'`，`allRow/allRows/countAll` 保留全位置，用于资产总容量、内容结算、私人状态与补领检查。
- `farmingGreenhouse.ts`、`farmingOrchard.ts`、`farmingSimulation.ts`、`farmingWoodland.ts`、`farmingRestoration.ts` 中读盆 c/r 的占位与迁移 SQL 明确限制农场位置。
- `ownStatsSnapshot` 的 pots 与蜂箱来源走 farm list，宿舍盆另从 garden.dormPots 汇总。`FarmingStats` 按本人账号请求，未发现把宿舍盆坐标塞回 field/greenhouse 的分支。
- `FarmingTea` 的盆茶通过 resolver 继承宿主位置和环境；farm tea list 只输出裸地茶，农场盆茶留在 pot view 中。搬运使用同一 potId，目标提交前先结算源环境，不用 begin 时的内容覆盖活体。
- 本次审计不重复根已经指出并由服务端修正的跨空间 placement 快照问题。

## 复现与证据

```powershell
$env:AUDIT_PHASE='fixed-f6a9880'
node --import tsx apps/server/scripts/audit-dorm-garden.ts
npm run typecheck -w @cziu/server
```

原始结果保存在 `C:\www\online-mastery-research\output\dorm-garden-independent\baseline-7ebccb0.json` 与 `fixed-f6a9880.json`。测试使用真实 SQLite 和生产 Garden/Farming 服务，账号、材料、位置、时钟均为显式隔离夹具；不会读写用户运行库或复用凭据。临时 DB 在经过绝对路径前缀和专用目录名核验后清理。

剩余边界：未执行浏览器/实体手机、未独立重复真实 WS 跨楼路径；不评价客户端渲染、输入或线上留存。修复在未知外键场景采用中止保源，因此这种非标准旧库需要另写专门迁移，不能强行启动后删除关联记录。
