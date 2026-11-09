# M1 蘑菇木后端独立审计

日期：2026-11-09。审计者在`C:\www\online-mastery-research` / `test/mushroom-log-audit`独立工作区执行，没有修改后端执行者或根工作区文件。

## 审计版本

首次只读审查为后端`feat/mushroom-log-server`的`f15555abca0f8c426e688fe0236247067bd2e813`加未提交文件：`farming.ts`、`farmingProduction.ts`、`farmingWoodEcology.ts`、`farmingWoodland.ts`和两个旧测试修改，以及未跟踪`farmingMushrooms.ts`/专项脚本。初审结果不能当作完整已提交版本结论。

后端提交`ffa648e439c5c2e871f4058a8f428fd7521490f3`后，审计分支取入共享/后端两个明确提交，映射为`61243db`和`7c7fd53`。下述执行验证基于这两个提交，加本审计的测试脚本；没有改生产实现。

## 实质发现与处理

初审发现P07库存漏项：`farmStatsSummary`原设施分支跳过`mushroom_log`，即使owner快照带了成熟批次，待领菌物也不会进入`machineReady`，工作木未提供下一变化时间。已直接反馈后端和根任务。

`ffa648e`已补：蘑菇木计入现`resources.total/working/ready`，成熟精确品质物品及数量只计一次`machineReady`，未成熟不猜测菌种或生成`plannedOutput`；接入`nextChangeAt/readyAt`。后端新增真实SQLite `FarmingStats.handle`验证已复验通过，不领取、不发库存。

未发现第二个已确认的实质缺陷。以下是实际审查和测试证据，不是“所有组合已经安全”的声明。

## 核查结果

| 风险点 | 证据与结果 |
| --- | --- |
| 成熟时历史树/苔藓是否冻结 | `woodland.beforeAdvance → mushrooms.advance`先结算旧时间/拓扑；`mushroomTreesAt`在完成时刻投影树成长和苔藓，批次保存neighbors/product JSON。已复验后端幼树晚成熟、收苔后再长、ready后拔树和重开库场景 |
| 绿雨加速中途生效 | 独立真实种下橡树(23,20)和绿雨(23,23)，3h15时放木，7h15完成、8h才读。完成时只绿雨苔ready，冻结mossCount=1、qualityChance=3/40；8h实际两棵苔ready，未倒灌到旧批 |
| 整树移植跨成熟时刻 | 成熟前1秒通过真实handler选整树，成熟后1秒提交到范围外(30,20)。批次保原(23,20)树/苔贡献，树实际移动成功；两天后产物仍相同 |
| 倒钟和离线多批 | 先30分钟，再倒退20分钟强制advance，progress与batch不变；到原ready只完成当前批。后端另验离线10日不发物、真实领后从领取now新开一批 |
| 品质白名单污染旧forage/种源 | 独立遍历原`FARM_FORAGE_BASES`四品质，base/quality/food保持。四类新增资源品质均不是可播种crop；金咖啡精确播种、金普通菇制秋种保持；普通3+金2不能拼干燥 |
| 满8/全128设施、ready保物 | 后端16组中真实放8根、第9根不扣；128设施夹具不扣新木；普通收回入口拒绝，未成熟需explicit discard，ready一律先领；重放及事务失败回滚背包/XP/批次/设备 |
| 访客私有信息 | 访客DTO只有working/ready；无产品/邻树细目/品质/数量。实际访客拒领/拒回收，邻园无库存变动 |
| 加工与消费 | 四种可食菌各品质可腌/干，红菇禁止食用/分享/腌/干/制种；无蘑菇汁。后端真实种八树产生五菌，再用实际菌物干燥、做菜、分享吃掉、食堂实际扣料与全局每日上限3 |

当前背包是`item→count`聚合，没有有限空格容量；这里的“满8/128”指设备数量，不把不存在的背包满格规则说成已验证。储物箱/料斗仍用其既有容量和精确品质规则。

## 执行记录

- `npx tsx apps/server/scripts/check-farming-mushroom-log.ts`：正式后端16组通过，含P07修复。
- `npx tsx tools/qa/check-mushroom-log-audit.ts`：首批独立4组通过；根追加state只投影不落库关注后扩为10组，覆盖上表绿雨历史、跨ready移树、倒钟、旧品质/精确种源，以及下述真实变更前持久化。
- `npm run typecheck -w @cziu/server`：通过。
- 审计提交前运行`git diff --check`与`npm run git:check`。

两个脚本都使用一次性真实SQLite账号和注入时钟，等级/树种/木体材料是明确准备。独立第一次第二账号注册失败是夹具重复昵称，改为唯一昵称后全过；不是生产农耕问题。Node SQLite experimental警告保留，不作为玩法失败。

独立报告：`C:\www\online-mastery-research\output\playwright\mushroom-log-audit-20261109\independent-db-report.json`；后端复验报告：同worktree `output\mushroom-log-20261109\mushroom-log-db-report.json`。原始输出不纳入Git。

## state投影与持久化追加检查

`FarmingMushrooms.state()`本身只投影、不save，不能把两次相同hash读出同产品当成冻结证据。追加场景直接通过生产`FarmingProduction.list`读出到期ready，同时SQL确认`farm_mushroom_logs.product_json`仍null；随后使用真实`Farming.handle`执行施育林肥、种树、回收种子、拔整树或跨ready整树移植，直接SQL确认`ready_at/product_json/neighbors_json`已落库且和变更前快照相同。再推进8小时/两日均不改已落库产物。

另有两组开启真实自然散种、只调整预约时间的场景：散种预约分别在菌木完成前一小时和完成后一小时，迟读到完成后二小时，实际`spawn`产生幼树；比较数据库树`planted_at`和位置算应计邻树数，再直接读持久neighbors。完成后的新树排除；完成前已生成的树按范围计入。自然散种候选位置使用生产随机身份与算法，不伪造树记录；预约时间仍为明确时钟夹具，不代表实等一天。

以上在`ffa648e`生产版本上10组通过，没有为这次追加审计修改生产代码。只读state暂不保存并未在这些支持的mutation路径导致历史拓扑丢失；不据此证明任意未来直接调用或新变更入口都已覆盖。

## 未覆盖

本次不含真实WebSocket并发、多连接抢领、自然240分钟/跨天雨候、真实客户端/手机、生产部署或经济留存。当前独立测试是十个定向SQLite场景；不会和后端16组重复累加成新端到端数量。图层与物品美术由另一专题验证，不能代替后端真实来源；此审计也不能代替场景收获和触摸验收。
