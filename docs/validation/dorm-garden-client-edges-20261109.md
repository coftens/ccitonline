# C03 温室、失效盆位恢复与背包手势补验

承接 `69e631d`，分支 `feat/dorm-garden-client`。日期 2026-11-09，UTC证据为11月10日。本记录补齐前包明确未执行的客户端温室往返、目录失效恢复；不把服务端测试替代UI验收。

## 真实完成

1. 新隔离边界账号（acct3）拥有测试修复温室和原料。实际入农田、走到外观门、进入温室，在105,8真放盆、草莓种植、施肥、浇水。potId `c4fa3c4f-05e4-4190-b13b-2a65937097a3`。
2. 原盆从温室长按移动，走南出口到农田，再到校园，经真实宿舍门与楼梯进入dorm_12 2F room2，绑定后点desk-a落盆。然后从桌上长按整盆、走楼梯和门回校园、回农田进入温室，点105,8原位落盆。两向potId/plantId/cycle/湿度/生长肥完全保留，revision3→4→5，成长随在线时间推进；温室不存在残留副本。
3. 同盆再次从温室走到宿舍后，用测试DB单事务模拟“旧存档房间已从地图移除”：先同ID临时移到合法农格，修改绑定为不存在的正整数room99999，再将同ID全部内容回到dorm地址；绑定/位置/茶宿主trigger全程保持开启。前后完整字段对照显示除了位置字段外无改动，不改任何生产目录或家具。
4. 客户端收到真实 `anchor-unavailable`，走到实践园入口，原管理面板出现“搬回草莓盆栽”。点击取得服务器recovery intent、进入自己的农田、点51,47落盆，保留同ID/plantId/cycle/肥/湿度，旧dorm地址不再有盆，背包无额外花盆或收成。最终真实revision8。
5. 重跑390/320每宽9项（共18项）背包点选详情、第二次点交换、关包选物、Esc取消、取消目的不搬、不扣材料；另外PC长按220ms拖动种子到肥料格真实交换，数量不变、主动选物钩子仍正确。

## 补验发现及修复

个人农田用 `FARM_PRIVATE_LINE+owner` 运输线路。原客户端把本人出入农田当普通换线清状态，需要等下一次3秒poll才重建已确认搬运意图；实际恢复流程进入农田后第一次点地没有提交。这是界面时序问题，服务器源盆未丢。

现仅在同账号本人农田出入的内部线路切换保留已确认garden状态；公开线路变化、他人农园、换号、断线依旧清理。场景按下和选择仍在空间切换时清除，旧线路回复仍拒绝。组件增加2项“入/出本人农田立即保留intent”，总12项通过。真实补验在进入农田后立即读到同intent，首次点击就落盆通过。

`edge-recovery.txt` 是修复前失败记录；`edge-recovery-trace.txt` 是重新打开入口后成功；最终以 `edge-recovery-fixed.txt` 的首次点击通过为准。前包source“lost intent”早期读空亦与此运输线路清理有关，不能仅解释为测试等待不足。

## 文件及证据

原始目录：`C:/www/online-g05-input/output/playwright/dorm-garden-client-20261109/`。

- `edge-greenhouse-leave.txt`、`edge-dorm-inbound.txt`、`edge-greenhouse-return.txt`、`edge-second-dorm-inbound.txt`。
- `edge-mobile.txt`、`edge-pc-drag.txt`。
- `edge-unavailable-fixture.json`（前后全字段）、`edge-unavailable-state.txt`、`edge-recovery-fixed.txt`、`edge-final-state.json`。
- `edge-greenhouse-source.png`、`edge-returned-greenhouse.png`、`edge-recovery-entry-fixed.png`、`edge-recovery-placed-fixed.png`。
- `edge-typecheck.log` / `edge-build.log`：client typecheck/build通过；最终主JS1,740.80kB、worker147.61kB；git diff --check通过。

复现脚本：`tools/qa/dorm-garden-edge-*`。register/supplies只用于新隔离账号；greenhouse-source完成原盆创建，greenhouse-leave也可接原已有盆，复用前包inbound；greenhouse-return实际返温室。再次inbound后fixture unavailable构造旧地址；recovery实际下楼出门，recovery-gate可从入口重新发起。PC拖动用pc-drag，移动端复用client-mobile。脚本失败后应核对DB/当前空间，不能重复注入原料或重建已存在盆。原先“一帧鼠标点击水壶”没被动作循环接到，已在脚本保90ms按下；真实水壶扣料重新通过，未改生产水壶行为。

## 边界

温室修复资格/原料为显式夹具，缺失桌位为隔离存档地址夹具；本包没有注入服务端玩家Pos。实际校园旅行沿游戏已有地图传送，农园和室内走真实碰撞路径。不是实体手机、自然经济或线上多人负载验收。前包关于温室往返、失效恢复“浏览器未执行”的两项限制由本补验取代；其他外部验证限制不变。
