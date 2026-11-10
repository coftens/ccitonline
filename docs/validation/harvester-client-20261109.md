# G08 连续收获小站客户端

日期：2026-11-09（Pacific/Honolulu）。分支 `feat/continuous-harvest-client`。

## 已实现

连续收获小站已接生产场景、背包图标、装配商店、精确私仓、农事总览与三助手演出。使用用户提供的原 Junimo 素材，不造机器人。本人点站投电池/葡萄干，空手点站打开木纸小浮层；点门旁收成袋主动打开36格仓。没有新增底部常驻按钮。

- 小站3×2完整占地，原四季树屋；南门距离用于现场操作、浮层及附近目标。摆放/查看覆盖短显4.5秒，非永久网格。
- 商店显示实际XP/25000门槛；装配材料走服务端。最多2站、只露天、入口可达和整占地规则复用共享判定。
- 管理开关与摘花设置按下锁站版本；私仓固定slot/item/expectedCount/quantity/revision，按下后版本/数量/品质改变、拖动、cancel、失去本人权限均不领取。
- 未确认前不改库存。自动收成先原子入小站仓；演出从作物落出、跟随助手返程、最后进站袋，不飞向主人或访客背包。
- 三助手只沿服务器折线路线插值，最多外推1秒，过期快照不会推完旧路线。到门口才隐藏；田间等待保持实体。最后一电后的返程照常表现。blocked站中的其他合法路线仍可插值。
- 私态只接本人owner/field/online上下文；离园、换主人、温室、断线清演出。断线同时清私state和小站仓界面。普通Farm快照、独立Harvester快照按服务器时间过滤。
- 农事总览加入小站数量、开启数量、电量、收成数量及“物品在哪里→小站收成”，不把站仓重复加到背包。

## 依赖与审查修复

共享协议来源 `e54baa3` → 本分支 `b376e68`。M2服务端 `7bf8e4f/5b3ba21` → `76347be/5862707`；主动收获接收方拆分 `ac0aae4` → `a313bd8`；G08引擎 `0085cb2` → `515c04a`。

根代理当时因并发额度中断，M2客户端未提交。本工作区以原字节/三方补丁保存确切依赖快照 `36eba28`，未编辑/暂存/提交父工作区。详见 `magma-parent-client-snapshot-20261109.md`。这不替代父任务的M2最终验收。

独立子代理在 `C:/www/online-harvester-route-fix` 审查并修复服务端路线边界，源提交 `a08ebe7` → 本分支 `b355cc3`：

- 每次换路线同步remaining，首次返程不再原地停半秒。
- 途中新围栏阻路、无替代路线时清非法路线并显示blocked；恢复后再按真实位置返程。
- 作物被手收、仓满或最后电量耗尽导致目标失效时真实返门，不在田间瞬隐；空路线不视为已到门。
- 新7组真实DB/路径检查、原17组DB检查及server typecheck由该独立代理完成。最终组合额外跑5组真实生产WS检查通过。

## 原素材与图形检查

来源：`C:/www/online/使用或参考星露谷素材/Stardew valley`。

| 来源 | SHA-256 | 正式运行图 |
| --- | --- | --- |
| Buildings/Junimo Hut..png，256×64 | 5d9eaaac3ce7c4b6483f8a3157c1677c7d6a549955e8488f454f33ef7d988481 | 裁x=0..223，保留四季48×64屋、门光、收成袋；harvesterHut.png |
| Characters/Junimo..png，128×128 | b591ee33f7fba474ebac3b754067eed2643d8991a888892e9b8dab3658e98f66 | 裁y=0..95，保留角色帧，排除星形；harvesterHelper.png |

逐帧检查：南行0列0–3、东行2列0–3、北行4列0–3，西由东镜像；行3列4–7是抬手动作，供800ms采收。三助手只换原灰色身体颜色，保留眼睛、腮红和轮廓。袋为源屋图x208/y48/16×16。树屋2倍整数；助手最终1倍整数，实际与角色对比后由最初2倍调小，避免比学生还大。

复现：`python tools/qa/harvester-art-extract.py 'C:/www/online/使用或参考星露谷素材/Stardew valley'`。动态图页 `tools/qa/harvester-art.html`。

## 真实浏览器与库存验证

隔离环境：Vite 5241、server 8841，数据库和原始证据在 `C:/www/online-g05-input/output/playwright/harvester-client-20261109/`。辅助组件页曾用5231，仅监听127.0.0.1；发现父任务另地址同端口后改5241，只停止本任务进程。

正式游戏账号3、旁观账号4：

1. 等级/原料/清地为明确隔离夹具；真实商店装配扣180币、20硬木、4铁锭、4精炼石英、1电池。背包PC220ms拖到第4格，再真实场景摆到(50,45)，消耗1站。
2. 选电池、葡萄干点屋，真实扣一份补144电、激活7收获日；点现场小浮层开启。
3. 3株成熟夹具（纤维2株、卷心菜1株）经真实在线tick、真实路径、800ms动作采完，电144→141。产物按精确品质入私仓，包未自动增、XP仍25000、手收计数0。葡萄干同一天仅7→6。
4. 点真实收成袋打开36仓，选择卷心菜所在格领2，实际该格-2、背包+2。
5. 390/320宽各8项，共16项通过：触摸取消不操作、木纸浮层不出界、不挡快捷栏/摇杆、移动关闭浮层、36格、无横溢出、取消领取不增包、真实触摸各领1份纤维。是CDP触摸模拟，非实体手机。
6. 成熟裸地茶3叶夹具由助手采收；源leafCount=0、revision+1，电141→140，站仓+3叶，包无叶、XP不变、葡萄干仍6。
7. 主人真实“返回校园”，本地助手/袋/收成演出全清、hotbar隐藏。另一轮3株仍由站处理；真实访客记录167帧返程入袋演出，privateState=null、appearance无energy/slots，空背包始终不变。访客点袋只见主人管理说明，不打开私仓。
8. 主人助手刚在walking时导航离页关闭本人WS，访客仍在线；所有助手恢复门口idle隐藏，等待后电137/sequence7不变，无新产出。重连不补离线历史。
9. 实际停止本任务server进程后，页面privateState=null、helpers/bags/carrying全空、私仓关闭；用相同DB重启后电137/sequence7、库存和XP保全。最初Chromium setOffline检查因WS未及时断开失败，已改成真实服务器断开，不当作HTTP模拟已证明WS关闭。
10. 拖过屋子不消耗电池；角色持续移动时点屋补电成功，x231→231.61、电137→281、1电池→0，移动没有被点击强停。
11. 路线修复后真游戏返程第一包已有routeRemainingMs≈1335，截图显示小助手、收成弧线、原树屋/袋，返程后归门隐藏。

主要图：`game-placement-preview.png`、`game-placed.png`、`game-enabled.png`、`game-storage.png`、`game-manage-390.png`、`game-manage-320.png`、`game-storage-390.png`、`game-storage-320.png`、`game-peer-popup.png`。最终助手比例以 `game-final-helpers.png`、`game-final-carry.png` 为准，早期game-harvested.png保留旧比例过程证据。

DB摘要：`after-harvest.json`、`game-campus-harvest.json`、`before-server-stop.json`、`after-server-restart.json`、`owner-offline-stop.json`。组件真实WS与正式游戏用同隔离DB中的不同测试账号，不涉及学生数据。

## 检查与边界

- `tools/qa/harvester-client-components.html`：16项。
- `tools/qa/harvester-layer-components.html`：12项真实Phaser层生命周期/事件去重检查（状态为受控夹具）。
- `node --import tsx apps/server/scripts/check-farming-harvester-ws.ts`：5组真实socket、binary movement和在线调度通过，最终组合在本worktree重新跑。
- 子代理 `check-farming-harvester-routes.ts` 7组、原 `check-farming-harvester.ts` 17组；证据在其worktree的output/continuous-harvester，源提交已保留。
- server typecheck、client typecheck/build通过；正式QA中无应用脚本错误，主动停止网络造成的WebSocket重连错误属断线测试证据。
- 满仓原子性、双站竞争、保护花/野生排除、7作业日和重启/回拨等以服务端数据库/WS检查为证据，没有声称每项都在手机界面再跑。
- 原料、经验、关系、成熟时间是测试夹具；未声称自然养成、实体手机、线上经济平衡或学生留存验证。小站仍仅空电/空仓/无葡萄干时回收，不宣称带电搬移。
- M2父任务最终验收与整个总策划的后续内容不由本G08提交代为宣称完成。
