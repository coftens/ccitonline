# 果树品质苗客户端与真实场景验收

日期：2026-11-09。独立分支`feat/quality-saplings-client`，工作区`C:/www/online-g05-input`。基于已交付蘑菇木客户端`c3bde27`；未修改共享、服务端规则或总账。

## 实现内容

- 八种果树的32个精确苗ID均由`farmSaplingIdentity`识别。普通原图保持，24个高品苗复用原苗图和已有银/金/铱星标，不额外新画替代素材、不把苗当食材。
- 桌面/手机选快捷栏的精确品质苗后点原目标格；按下固定账号、空间、所选ID及该栈数量。拖动、触摸取消、错触点、换品质、断线和超距不种，角色移动仍可放开种植。生产`tree-plant`带精确`item`，不能悄悄扣同种其他品质。
- 幼树地面阶段和倒计时按1/2/3/5成长倍率投影；只有服务端stage4才显示成熟，不用客户端时钟发果。管理浮层分别显示种入苗品质、实际倍率、当前果实品质、下一品质期限、实际回收苗品质。初熟普通果明确显示，长时间以天/小时呈现。
- 树苗回收发`id + expectedRevision + confirm + 原坐标`。确认保留期望返苗品质快照；有果先收，升级/移动/离线/账号变化不能释放旧意图。说明只返实际品质苗1株、不返木材、成长和有效果龄清零。
- 整树移植按钮保留。现有跨温室过程继续传服务器原树，品质苗不会把保龄移植改成强制回苗。沿原木纸像素浮层与遮挡规则，没有增加底部主操作按钮。

## 依赖

服务端原提交`a8cccd9 / 574aa7f / ff4cf66`在本分支分别为`6952b58 / b301522 / d2411d8`。本客户端提交只包含5个客户端生产文件、QA脚本和本文；整合方应先具备共享/服务端合同。

## 验证结果

| 检查 | 实际结果 |
| --- | --- |
| Client typecheck、client build | 通过，Vite 282模块 |
| `quality-saplings-components.html` | 94项通过：32苗原图/24星标、四倍率与阻挡、金苗/普通初果区分、实际返苗消息、按住后版本/坐标/挂果/返苗变化、离线/访客/骑乘拒绝、移动固定格与取消输入 |
| `quality-saplings-plant-live.js` | 3项：实际商店75币买普通樱桃苗、背包鼠标长按拖槽、拖动不种、移动中点地种植并扣普通苗 |
| `quality-saplings-recover-live.js` | 7项：有金果拒回苗、实际采1金果、回收说明精确金苗、真实返1金苗无木材、390背包两次点击交换、名称短暂显示、取消不扣、重种只扣金苗且果龄归零/3倍率/初熟普通 |
| `quality-saplings-layout-live.js` | 6项：1440/390/320幼树浮层不盖树与快捷栏、无横溢出、手机按钮44px、品质身份守恒 |
| `quality-saplings-roundtrip-live.js` | 9项：金苗培育树挂1普通果，经实际温室入门、种到98,8、出门、回到68,47；同ID/成熟时刻/挂果/金苗/3倍率保持，有效果龄持续累计；背包/币不变、版本只增2、意图清除 |
| `quality-saplings-mature-live.js` | 4项：390/320实际成熟树同时显示金苗、1普通果、下阶期限和禁用金苗回收；树冠与果实可见 |
| `quality-saplings-verify.cjs` | 13项最终SQLite持久化检查通过：一个金苗来源树、版本3、68,47、1普通果、有效果龄、1金果库存、无遗留苗/木材、425币、无搬移意图 |

截图已实际查看：`sapling-contact.png`（32苗）、`gold-inventory-390.png`、`gold-growing-320.png`、`gold-mature-320.png`及整树温室/返回图。原始截图与结果在`C:/www/online-g05-input/output/playwright/quality-saplings-client-20261109/`；大证据不提交Git。

## 复现与边界

独立服务端8823、Vite5223；启动`node tools/qa/quality-saplings-server.cjs`，Vite设`VITE_PORT=5223 GAME_PORT=8823`。Playwright CLI会话`quality-saplings`，通过`run-code --filename tools/qa/<脚本>`运行。组件入口`/@fs/C:/www/online-g05-input/tools/qa/quality-saplings-components.html`。

新独立DB依次：register → fixture supplies → plant-live → fixture aged → recover-live → layout-live → fixture grown → roundtrip-live → mature-live → verify。原有账号/已执行流程不要盲目重跑。夹具脚本严格限定唯一`saplingqa_`账号。

等级、购买币、清空测试区域、温室资格、普通树56有效日与1金果，以及金苗树成熟/1普通果是明确夹具；没有直接注入高品质苗。金苗通过UI实际采果/回收取得，实际选择、背包换槽、种植、门和搬运均真实请求。不是自然等待56天、实体手机、学生留存或线上验证。八种×四品质服务端矩阵见`quality-saplings-server-20261109.md`，本浏览器实链以金星樱桃代表。未推送、未部署。
