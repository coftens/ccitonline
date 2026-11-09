# G05 三项收口缺证的生产事务补验

日期：2026-11-09。分支 `codex/g05-input-audit`，根 `166052f` 已普通合并。审计发现记录见 `g05-completion-review-20261109.md`；本批仅新增/改动服务端验证脚本和本说明，不修改生产源码，不修改全量账本。

## 结果

`node --import tsx apps/server/scripts/check-farming-g05-completion.ts`：**23 组通过**。每组调用生产 `Farming.handle` 的 SQLite 事务，不是只验证配方目录或直接改最终坐标。

| 补证范围 | 实际检查 |
| --- | --- |
| 4条新机器链，4组 | 实际种植蘑菇/蕨树，推进测试时钟，用生产镰采领取原料。紫菇干路线实际收25批菇获得5紫菇；腌紫菇实际收5批获得1紫菇；两条蕨菜路线各采1批得到2蕨菜。真实摆机器、投料、拒绝重复rid与忙碌投料、到期前1ms拒领、到期精确产量领取、重复领取拒绝、全背包与币/经验等守恒；最终食用恢复对应饱腹。每台机器尝试红菇均拒绝且不扣料 |
| 苔增速拓扑事件，3组 | 满苔绿雨树从半径外移入：橡树已有70有效分钟保持70，之后10分钟变85；半径内移出：70实际分钟已积75，5分钟后移出保82.5，随后5分钟变87.5，再2.5分钟满90；删除留苔绿雨树同样按删除时刻分段。源树成熟年龄/苔不因移动重置，删除不返额外材料 |
| 八树品质断点，8组 | 每种果树分别测试成熟年龄0、28日−1ms、28日、56日−1ms、56日、84日−1ms、84日、84日+1ms。共64年龄案例、128次实际迁移，普通/银/金/铱品质、树ID、成熟时刻、满3果、成长、库存与收益不变，只按每次成功移动增加revision |
| 八树99%与季界，8组 | 每种5场景，共40案例：非当季露天→温室，不补之前室外1小时；温室→非当季室外冻结2小时→温室继续剩余1%；露天持意图跨结果季末，只计旧空间仍当季10秒；温室持意图跨季末再返室外，提交前20秒均按旧室内计算，之后冻结；露天持意图跨结果季初，只计季初后的10秒 |

64年龄案例、128次迁移和40季界案例是23组内部覆盖，不与组数重复相加。全部一次首跑通过，没有为通过修改生产逻辑。

`node --import tsx apps/server/scripts/check-farming-special-woodland.ts`：**原36组完整通过**。首组由脆弱的全局 `ITEMS.length===686` 改为：

- G05独有4种源＋5原料＋4机器成品的13个准确ID与实现目录一致，每项注册一次；
- 全局物品ID唯一、必需基础字段存在、`ITEM_BY_ID` 与目录一致；
- 原8木树数、红菇非食用及7用途输入输出合法继续核对。

这允许C02或后续独立功能扩充目录。当前全局总数另由根任务实算，未把断言简单改为687。

新增和修改脚本单独严格 TypeScript 检查、`git diff --check` 及暂存区检查通过。本批无生产改动，不重复客户端构建或无关套件。

首次严格类型检查发现测试借用了旧茶叶脚本中访问私有 `setHunger` 的写法，以及旧G05脚本未使用的导入。前者改为显式SQL准备饱腹值、继续通过公开 `Game.use` 验证食用，后者移除未用导入；未放宽类型检查或修改生产访问级别。

## 证据与复现

```powershell
node --import tsx apps/server/scripts/check-farming-g05-completion.ts
node --import tsx apps/server/scripts/check-farming-special-woodland.ts
node node_modules/typescript/bin/tsc --noEmit --strict --noUnusedLocals --noUnusedParameters --target ES2022 --module ESNext --moduleResolution Bundler --esModuleInterop --skipLibCheck apps/server/scripts/check-farming-g05-completion.ts apps/server/scripts/check-farming-special-woodland.ts
```

本机原始报告：

- `C:\www\online-g05-input\output\g05-completion-20261109\completion-report.json`，含23组、4机器采收批数及每种树的年龄/进度案例数。
- `C:\www\online-g05-input\output\farming-special-woodland-20261108\special-woodland-db-report.json`，本轮原36组结果。

临时SQLite为每次脚本创建的独立目录；真实输入/机器、资格和时间采用明确夹具。特别是机器原料没有直接赠送，来自生产收获事务；树苗/机器设备和资格是准备条件，果树年龄/部分进度也是测试夹具。不能据此声称自然25小时产出、24小时散种、浏览器整链、实体手机、自然经济或学生留存已验证。

## 收口状态更新

审计列出的三项生产事务缺证已由本批补齐，原686硬编码也已修正。审计初稿保留为补证前快照，不删除发现历史。根的真实UI产物消费链、远端双浏览器显示与自然散种表现等继续按各自记录处理；P01其他蘑菇设备/来源、品质果苗、G09和其他独立需求仍不关闭。
