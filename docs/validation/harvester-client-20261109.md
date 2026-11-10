# G08 连续收获小站客户端

日期：2026-11-09（Pacific/Honolulu）。分支 `feat/continuous-harvest-client`。

## 当前边界

本记录先保存独立美术、管理/精确领取组件和助手表现层。**尚未接主场景和生产服务端，不是 G08 完成交付。** 公共接层等待 M2 温育菌床正式提交，避免覆盖其 FarmFacilitiesLayer/Farming/WorldScene 改动。

协议来源 `e54baa3`，本分支映射 `b376e68`；protocol union 冲突逐段保留现有 Garden/T1，仅加入 FarmHarvesterMessage，未引入本分支没有的食堂消息文件。

## 原素材

来源由用户提供：`C:/www/online/使用或参考星露谷素材/Stardew valley`。

| 来源 | SHA-256 | 正式运行图 |
| --- | --- | --- |
| `Buildings/Junimo Hut..png`，256×64 | `5d9eaaac3ce7c4b6483f8a3157c1677c7d6a549955e8488f454f33ef7d988481` | 裁 x=0..223，保留四季48×64屋、门光、收成袋；harvesterHut.png |
| `Characters/Junimo..png`，128×128 | `b591ee33f7fba474ebac3b754067eed2643d8991a888892e9b8dab3658e98f66` | 裁 y=0..95，保留角色帧，排除无用星形；harvesterHelper.png |

逐格检查后固定：南行0列0–3，东行2列0–3，北行4列0–3，西由东镜像；行3列4–7是抬手动作，用于800ms收获表现。三助手只对原灰色身体换色，保留深轮廓、眼睛、腮红与源像素；携带袋取源屋图 x208/y48/16×16。树屋2倍整数，助手2倍整数，未重画机器人。

复现：`python tools/qa/harvester-art-extract.py 'C:/www/online/使用或参考星露谷素材/Stardew valley'`。动态图页 `tools/qa/harvester-art.html`。预览截图 `C:/www/online-g05-input/output/g08-client/harvester-art.png` 已目视检查。

## 独立组件规则与验证

- 小站管理沿用木纸像素小浮层；电池、葡萄干留给场景直投。私仓主动点袋打开，36格只能取出。
- 领取固定 slot/item/expectedCount/quantity/expectedRevision；按下到抬起发生变更、拖动、取消、失去权限均不发送。格子换物后清选择，不跳到新物品。
- 助手只沿服务器折线路线插值，到 accepted route 端点停止。只接服务端 effect，不发“完成采收”。采收产物进入站仓，演出飞入门旁袋，不飞入主人背包。最后一电后返程仍展示。
- `tools/qa/harvester-client-components.html` 浏览器16项通过：精确金品质第二格领取、版本/数量/物品变化、pointercancel、拖动、离线/超距、访客隔离、非法数量、配置版本、无本地乐观状态改写、折线路由和停止边界。
- `npm run typecheck -w @cziu/client` 通过（独立组件阶段）。

上述受控组件不是真实库存、自然养成、实体手机或线上留存证据。下一步：接服务端和公共场景，验证3×2全占地、南门距离、覆盖短显、真实补电/葡萄干/采收/裸地茶/私仓/旁观/离线/校园异地在线，以及390/320模拟触摸与桌面。
