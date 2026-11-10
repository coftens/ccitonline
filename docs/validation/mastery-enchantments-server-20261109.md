# G09 精通与五种工具效果服务端阶段验证

日期：2026-11-09。实施合同为 `docs/农耕精通附魔G09实施合同-20261109.md`；本记录仅覆盖 G09-A/B 的 shared/server，不代表全部原作精通奖励完成。

## 已实现

- 15000 XP 以上主动经验每 2 XP 计 1 精通，数据库保存整数半点；旧号仅首次按历史总经验兼容迁移，保留 `legacyHalfPoints` 标记。田地手采/镰刀/有人驾驶农机、盆栽、巨型完成、蘑菇木手采、T1 短挖共五条来源统一入账。
- 1000/2500/5000 点能力达到即生效，工坊记录里程碑不消耗精通、币或发放重复奖励。25000 总经验直接保留收获助手资格；G08 自动收获实现由独立分支对接。
- 轻快、强力、精采、广域、活水单工具单槽，实扣 30 币 + 精炼石英 2 + 金锭 1，免费移除不返材。限制工具种类、精通、金属档、版本与请求重放。
- 工具升级保效果并提高版本；换效果/升级清除旧蓄力和采菌挖掘凭据。公共与私有树保留原恢复规则，精采只在完成时多一份主材。广域第五次蓄力 1900 毫秒提供 25 格，满范围最多 6 水；活水装卸、补水不增加原水量，田地/花盆/宿舍盆都可零水操作。
- 回包提供工具效果、版本和动作时长比例；客户端须携 `toolRevision` 并消费时长字段。尚未据此宣称浏览器动画完成。

## 已执行

| 命令 | 结果 |
| --- | --- |
| `npm run typecheck -w @cziu/server` | 通过 |
| `npx tsx apps/server/scripts/check-farming-mastery.ts` | 19 组通过 |
| `npx tsx apps/server/scripts/check-farming-mastery-ws.ts` | 6 组通过，真实隔离生产 WS |
| `npx tsx apps/server/scripts/check-farming-truffle.ts` | 18 组通过 |
| `npx tsx apps/server/scripts/check-farming-pots-tea.ts` | 30 组通过 |
| `npx tsx apps/server/scripts/check-farming-giant-scythe.ts` | 27 组通过 |
| `npx tsx apps/server/scripts/check-forestry.ts` | 15 组通过 |
| `npx tsx apps/server/scripts/check-farming-woodland.ts` | 27 组通过 |
| `npx tsx apps/server/scripts/check-farming-mushroom-log.ts` | 18 组通过 |
| `npx tsx apps/server/scripts/check-garden.ts` | 16 组通过（前轮同生产实现） |

新 19 组包括真实 handlers 的跨 15000 XP、奇数半点、访客零精通、三斧巨型、蘑菇木 5 XP、真实 T1 路径/在线嗅闻后 488 毫秒挖取 7 XP、移动蓄力、25 格实浇、活水真实 `refill` 拒绝、宿舍零水浇灌、公共树 488 毫秒、材料精确扣除、旧版本拒绝、装配与收获晚失败全事务回滚、同 rid 重试和 SQLite 重开。

巨型旧脚本曾因无关全局食谱总数写死 44 而在当前 57 个配方版本失败；现改为核验巨型相关两道配方的精确输入，保留全部原巨型/镰刀/掉落/回滚断言，完整 27 组通过。未删生产功能。

原始新报告：`C:/www/online-tea-processing/output/mastery-20261109/mastery-db-report.json`。预期 rollback 日志为测试主动注入 SQLite 失败，不是未处理生产错误。

## 验证边界与待接

- 数据库测试使用独立临时 SQLite、受控时钟、明确旧号 XP/原材料/成熟作物/巨型夹具；T1 走真实寻路、在线嗅闻 tick、开始与完成挖取，未直接发松露或调用 award 代替来源。
- 已运行6组真实生产WebSocket：工坊两窗口竞争只扣一次、重放不重扣、真实进入私人田地并二进制移动蓄力25格/6水、0水地/盆与补水保原量、真实采收半点、公共树旁观时长、升级重连旧版本拒绝。报告为 `C:/www/online-tea-processing/output/mastery-20261109/mastery-ws-report.json`。使用允许的地图传送、真实入离农田和二进制步行；没有注入服务器玩家位置。
- WS明确准备旧25000XP、一次迁移行重置、金属等级/水量/原材料/清地和成熟时间夹具；未发成品或直接增加精通。宿舍0水与T1短挖在DB覆盖，未冒充本WS路径。客户端浏览器/动作、实体手机、自然经济和学生留存仍未验证。
- G08收成接收口 `ac0aae4` 已逐段摘为 `3fa2ad1`，保主动hook精通体、自动sink及Tea回调；G08完整引擎尚待合并做自动0经验/精通交叉验证。
- 祝福雕像、精采巨型及其余原作精通奖励仍属于 G09-C 待实施；五词条不能记为整个 G09 全完成。


## G09-C 第一阶段：三种日益与精采巨型

`caeb610` 冻结第7节校园合同。新增 `FarmingBlessings` 单个人日表、确定性预定结果与次数消费；真实设施装配/放置/触碰/回收；田盆主动主产、公私树完成主材、普通机器新批一次时长回调。原始三击巨型按稳定id/hit序号逐击给精采概率产物，不修改原最终XP。普通田收提示改用实际主产数量，包含真实祝福增量。公共树与宿舍动作后同步本账号FarmPersonal，旁观只取得外观。

- `npx tsx apps/server/scripts/check-farming-blessings.ts`：15组通过。真实装配成本与资格、1雕像限制/回收保状态、旧档多雕像同日共享、北京午夜/旧日请求/时钟倒退、12株耗尽、镰刀群收逐株、Qi/0主产/访客排除、盆栽、公私木6次且精采只叠一次、普通机3批与专精一次相乘、料斗逐新批且跨日旧job锁定、蘑菇木不混入、作物/机器/公树/巨型晚失败全退、五巨型稳定逐击概率与3击上限、数据库重开均覆盖。
- `npm run typecheck -w @cziu/server`、原G09 19组、原巨型镰刀27组在本生产实现通过。
- 新报告：`C:/www/online-tea-processing/output/mastery-20261109/blessings-db-report.json`；夹具有旧号XP、原料、成熟作物树、精确中奖/不中巨型id和时钟。尚未执行C真实WS及客户端；自动G08排除仍待整合引擎验证。没有自然经济结论。
- 祝福三种为校园适配，原七祝福没有全搬。原饼干明确不作用猪且校园无其他产物畜牧/鱼塘；重型炉及原其他精通奖励逐项去向见合同第7节，仍不称全G09完成。


### G09-C 真实 WS 补证

- `npx tsx apps/server/scripts/check-farming-blessings-ws.ts`：5组通过。三账号按正式日哈希选择，真实工坊装配/私人放置/触碰取得三种效果；未直接改祝福kind/uses。验证访客隐私、普通收成+1与原经验、校园树完成+1及同账号剩余数回包、普通批次×0.85与专精一次相乘、断线保持deadline、五彩精采三击实际掉落与重放只发一次。
- 显式夹具为旧号XP、装配原料、一台加工机、成熟白菜、每击确定中奖的巨型ID；不证明自然概率或自然等待。白菜总drops可能含混合种副产，验收用正式主收成计划+1，避免误将副产当祝福数量。
- 报告 `C:/www/online-tea-processing/output/mastery-20261109/blessings-ws-report.json`。C DB15再次通过、宿舍DB16与茶加工DB10通过。宿舍版本0现在也拒绝伪造非0水壶revision，同时仍允许原未调校省略版本的老客户端；已补实际宿舍拒绝断言。
- 仍待G08引擎组合验证自动0经验/精通/日益、G09客户端/美术、浏览器及实体设备。所有测试使用独立临时服务端/DB；没有保留本批活进程。


### G08/G09 组合排除验证

独立 `feat/mastery-enchantments-client` 从G09服务端最终 `aaa191f` 开出。G08协议 `e54baa3`→`0bc8702`，引擎 `0085cb2`→`d43ef95`，路线修复 `a08ebe7`→`c347328`；逐段并集共享目录/构造/回调，没有整文件覆盖。服务端类型检查通过。

`npx tsx apps/server/scripts/check-farming-harvester-mastery.ts` 2组通过：真实助手寻路/tick/收成sink不入背包、不加XP/精通、不消费或加发已激活丰收日益；仍扣1电并把正式品质产物放36格仓。助手关闭后同账号真正手采正常给主产+1/原XP/精通且日益减1；实际harvester-take取仓也不追补XP/精通/日益。旧25000XP号无需claim仍有5000点和助手资格。报告 `C:/www/online-tea-processing/output/mastery-20261109/harvester-mastery-report.json`。成熟、原料、时钟是明确夹具，未重复G08已经通过的整套原17/路线7/WS5。
