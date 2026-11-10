# 宿舍私人盆栽客户端验收

任务日期 2026-11-09；浏览器证据以 UTC 记时，为 2026-11-10。分支 `feat/dorm-garden-client`，工作区 `C:/www/online-g05-input`。独立 Vite 5228、server 8828、专用 preview.db，不使用根或 Claude 服务。

## 本包行为

- 单独 `GardenUI` 管理本人状态、RID/账号/分线代次、选物、原盆搬运和按下/抬起身份。收到旧账号/断线请求回复不重建预览；取消尚未收到确认的 begin 后，迟到的成功也发 cancel、保原盆。
- 农园长按花盆的“移动花盆”接 `garden move-begin`；盆中茶连原盆搬。裸地茶仍走原农格意图。跨本人农田、校园、宿舍门/楼梯与温室保已确认的五分钟意图；跨门只清未抬起操作，断线、换号、换线、骑乘、Esc与主动选工具取消。
- 宿舍按服务器下发的两个真实桌沿 anchor 绘制本人盆体、原作物阶段/茶叶、湿土及肥料。宿舍不建农格、不改公共碰撞、不把桌位填成假 c/r。
- 直接点干盆自动用水壶，点成熟株/茶直接采收；种子/肥料/茶苗通过现有背包的明确点选设置，关闭背包再点盆使用。没有新增背包移动按钮；手机两次点选换位、电脑拖动保持原语义，取消选择清园艺选择。校园 hotbar 保持隐藏。
- 绑定、带株移动、清株/拔茶、回收空盆沿木纸像素小浮层；破坏性操作保明确确认及当前盆/植株指纹。临时不可用桌位在实践园入口现有面板提供“搬回…”恢复入口。
- 真实成功事件驱动人物动作、工具、落盆/土粒、浇水粒子、收获飞入本人。离层/离场/断线清演出。
- 农事概览补独立宿舍摘要与待采来源，宿舍产物不重复计进背包。
- `farmStage` 类型参数放宽为无坐标内容，不改变算法；视觉不伪造农格。客户端本地可达提示用当前房间与 `floorRoute`，完整几何目录只由服务器解析。最终主JS约1.74MB、paintWorker147.61KB。

## 实际浏览器结果

| 检查 | 结果 |
| --- | --- |
| 原盆入宿舍 | 真农田放盆、播草莓、施生长肥、浇水、长按移动、离园、允许的校园地图旅行、真实宿舍门/楼梯至 dorm_12 的2F room2、绑定、点desk-a提交；potId/plantId/cycle/湿度/肥保留，revision3→4 |
| 自动水壶 | 明确干盆时间夹具后，普通点盆；水39→38，revision4→5，湿度真实更新、water动作存在 |
| 采收/返园 | 成熟进度夹具后真点击采6草莓；原plantId保留，进入正常再生新cycle；长按整盆、实际下楼/出门/地图旅行/入农园/点地，原potId/plantId/再生cycle/肥湿/harvestCount1保留，宿舍0盆、农园1盆 |
| 第二空盆 | 从农园真放下第二盆并整盆搬入；无复制背包盆 |
| 宿舍选物 | 背包点草莓种子后关包、点盆扣1种；同法堆肥扣1；确认清株保盆肥，再选茶苗点同盆扣1苗，真实茶potId挂接原宿主 |
| 采茶 | 茶成熟及3叶明确夹具；真点盆采3叶，同teaId留存、leafCount3→0、revision+1 |
| 移动中搬盆 | 390模拟触摸按desk-b同时移动人物再抬起，盆从desk-a→desk-b，potId/teaId/产叶游标/盆肥保留 |
| 390/320 | 每宽9项，共18项通过：touchCancel无变化，浮层不溢屏，种子详情与园艺选中，第二次点物仍交换，关闭背包保选中、Esc清选中，hotbar隐藏，取消目的触点留源，Esc撤销整盆意图不丢活株 |
| 私人视图 | 独立注册账号实际上同一楼同房，state.binding=null/pots=[]；两桌只有本人空候选虚影，occupied均false，不见主人茶盆 |
| 断线 | 真长按开始盆茶搬运→about:blank断线→重连；intent=null，原desk-b盆/茶ID/肥/产叶游标保留，室外无宿舍sprite残留 |
| 组件 | 10项通过：源身份、begin确认前取消、跨校园保intent、拖走再拖回不提交、换号/分线/离线/骑乘拒绝旧target、范围内移动只提交1次 |
| 最后回看 | 最新客户端重新走到房内，茶管理浮层可用；day/night的390/320真实桌沿图已保存 |

源原盆：`360b0a80-9be9-4d99-85d8-082571126605`；第二盆茶宿主：`ace43e38-2b68-4685-b5fb-1460043a72e9`。这些为隔离QA实体，不是真学生资产。

## 复现脚本与证据

脚本 `tools/qa/dorm-garden-client-*` 使用 Playwright CLI `-s=<独立会话> run-code --filename <脚本>`。固定本人工作区 import路径和5228/8828端口，搬到新工作区先对应调整。一次性注册/原料 fixture 不能在已使用的 DB 盲目重跑。顺序：

1. server；register；fixture supplies；source（初始流程）。
2. resume-move（恢复已有原盆）；inbound（原盆进房）；mobile。
3. fixture dry→点盆水壶；fixture mature→点盆采收；return（真实再生株回农园）。
4. second-source→inbound；seed-tea；fixture tea→点盆采叶；tea-move。
5. peer 独立浏览器；disconnect；final-room；components页。

所有数据与大图在 `C:/www/online-g05-input/output/playwright/dorm-garden-client-20261109/`，不入Git：

- `resume-move.txt`、`inbound.txt`、`water.txt`、`harvest.txt`、`return.txt`、`second-source.txt`、`second-inbound.txt`、`seed-tea.txt`、`tea-harvest.txt`、`tea-move.txt`。
- `mobile.txt`、`peer.txt`、`disconnect.txt`、`final-room.txt`。
- `manage-390.png` / `manage-320.png`、`tea-390-day.png` / `tea-390-night.png` / `tea-320-day.png` / `tea-320-night.png`、`returned-living-pot.png`、`peer-private-room.png`、`final-tea-management.png`。
- `final-state.json`：2个原盆、1个茶，绑定保留，无搬运意图；一个再生草莓盆在farm，一个茶盆在dorm。已消耗种子、肥料、茶苗与水量。
- 最终 `npm run typecheck -w @cziu/client`、`npm run build -w @cziu/client`、`git diff --check`，输出 `typecheck-final.log` / `build-final.log`。

## 已修复与验收限制

- 一次早期source断言太早读到移动后的poll空隙报lost intent；DB与后续状态显示原intent一直保留，恢复脚本等同ID后通过。不把该早期失败输出当通过。
- 楼梯路径算法返回点距自动切层阈值尚差约0.08m，验收在实际楼梯端按游戏E上/下楼；未改楼梯实现，也未注入服务端玩家位置。校园旅行使用现有允许的地图旅行；室内按真实floorRoute行走。
- 开发热重载会重连并按既有机制撤销移动，已保源后重新选取。临时未提交代码重载阶段不算成功链。
- 原料/花盆/等级/币、测试区清障、干燥时间、成熟进度、茶成熟/3叶用隔离夹具；所有摆放、种肥、水、采收、绑定与搬运是实际UI/服务器确认。未声称自然完整养成、实体手机、真实住宿认证或线上并发验证。
- 生命周期换号/换线/拒绝旧消息有组件覆盖及服务端对应WS测试；本包未在浏览器逐一重新演练所有伪造请求。目录失效恢复入口已实现，服务端失效测试已覆盖；本包未修改真实目录制造客户端恢复场景。
- 宿舍↔温室适配入口已接同一真实location规则，本次浏览器主要跑农田↔宿舍及宿舍两桌移动；温室往返与128容量、并发最后一位等由服务端验收覆盖，整合体验仍可扩测。
- 当前不支持背包空盆一键放桌：依冻结合同先在农园放成实体再搬入。后续可考虑服务端原子 `pot-place` 直接消耗一个普通空盆、生成一个真实盆ID，不应客户端临时造盆；本包不扩协议。

## 依赖映射

T1客户端 `85e39d2` 为起点。桌位 `2bcd50b→1d1b1a7`、美术 `e943d58→96b95ef`、屋顶遮挡 `325684a→c8c25d9`、garden共享 `d14306e→1fe7c03`、服务端 `7ebccb0→05fa46d`、拒绝非法/迁移修复 `f6a9880→fd014be`、空闲控制权 `95a3b14→39ac232`、目录惰性加载 `1c06f82→9fdd3a8`。共享protocol摘取时只增加GardenMsg/Message，保留本分支已有所有union成员；根含食堂协议的对应成员不应覆盖。
