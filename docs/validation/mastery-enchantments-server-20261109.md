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
- 本阶段尚未执行 G09 真实 WebSocket 验证、客户端浏览器/动作验证、实体手机、自然经济或学生留存验证。
- G08 收成接收口将合入同名主动 XP hook；自动收成不能入背包、不能加原 XP/精通，需合并后验证。
- 祝福雕像、精采巨型及其余原作精通奖励仍属于 G09-C 待实施；五词条不能记为整个 G09 全完成。
