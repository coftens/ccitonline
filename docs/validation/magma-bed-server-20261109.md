# M2 温育熔岩菇共享与服务端

日期：2026-11-09。分支 `feat/magma-bed-server`。协议提交 `6749eed`，参考证据路径更新 `0802c8e`。规则与原作/校园差异见《温育菌床M2实施合同-20261109.md》。此记录不代表客户端、美术、触摸或自然经济验收完成。

## 实现

- 本人已修温室、8级制作与放置，硬木8/石10/铁锭2/精炼石英2、0币。1格最多2台、总设施128。沿既有合法格、占位、人物与路径验证；所有新模块不改通用占地算法。
- 独立 `FarmingMagmaBeds` 持久化 revision/单批精确四料/开始与到期/单调时钟，空→working→ready→空。16种红紫品质组合只消耗所选ID，木2煤1；120分钟普通熔岩菇2，无XP/专精/雨速/自动续批/料斗。成熟先领；工作回收需明确本批ID。
- 所有动作在原 `Farming.handle` 事务/rid下，验证真实设施ID/坐标/状态/主人/空间/距离。异常完整保留材料、批次、库存和可重试请求。访客只有外观ready状态，读不到品质/批号。
- 熔岩菇支持四品质兼容，但床只产普通。原蘑菇木五菌池和校验仍限原五种，不混熔岩。新增干/腌两配方、菇干汤饭自动接S04上灶目录、实际食用与分享。食堂同每日fungi身份、总3委托，库存加真实当前批足够3且已发现后才给新鲜熔岩采购；空床不算来源。
- 概览区分working已投原料、plannedOutput与ready machineReady；完成后不再重复记录已消耗原料。

## 已执行与进行中

| 检查 | 结果 |
| --- | --- |
| `npm run typecheck -w @cziu/server` | 通过 |
| `npx tsx apps/server/scripts/check-farming-magma-bed.ts` | 16组通过 |
| `npx tsx apps/server/scripts/check-farming-mushroom-log.ts` | 原18组通过；旧“熔岩/松露不存在”断言更新为不存在的钻石品质ID，其余原五菌断言保留 |
| `npx tsx apps/server/scripts/check-farming-stats.ts` | 原20组通过 |
| `npx tsx apps/server/scripts/check-farming-magma-bed-ws.ts` | 正在验证，未作为全链通过证据 |

DB包括16精确品质组合、8级/温室/2台/128/作物占位、错料/缺料/额外ID/伪品质、不加速、不自动续/回拨、访客/远距/重复/失效身份、料斗不投、弃批确认、三种晚失败回滚、真实3次菌床收6普通→5干燥→S04火候/装盘→分享食用、真实采购扣3、重开存档。库存/等级/修复温室与推进时钟明确为夹具。

报告：`C:/www/online-tea-processing/output/magma-bed-20261109/magma-db-report.json`。WS初次用错不合法第11行设备位、第二次脚本读取 `self.cooking` 而实际字段是 `self.farmCook`；均是测试脚本定位/字段问题，生产规则保持，正在修正后完整重跑。没有借这些失败声称联机通过。客户端新增设施枚举需要接图/深度和操作，主任务负责，当前不报整项目构建完成。未推送、未部署。
