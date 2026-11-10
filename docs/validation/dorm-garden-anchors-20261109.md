# 宿舍两桌锚位与整数盆栽美术验收

日期：2026-11-09。工作分支：`feat/dorm-garden-anchors`，起点 `9089c7c`。本记录只交付 C03 固定桌沿几何、美术接口与可复现视觉检查；不代表私人盆栽服务端和客户端交互已经完成。

后续修复：原 181 房的前景遮挡已在 `fix/dorm-garden-visibility` 解决，目录现全部启用；见 [宿舍外部前景修复验收](dorm-garden-visibility-20261109.md)。下文保留初次交付时的禁用原因，不能当作当前开放数量。

## 固定目录

- `packages/shared/src/dormGardenAnchorCatalog.json` 明确列出 2334 个数字学生宿舍，每房选择同 y 的末端左右两桌，共 4668 个几何锚；中间第三桌不参与。地址由 `{b,f,room,anchor}` 标识，`anchor` 仅 `desk-a` / `desk-b`，`deskKey` 为 `room-end-west-desk` / `room-end-east-desk`，不依赖家具数组索引。
- 2153 房、4306 锚启用。`dorm_4` 与 `dorm_8` 的 south-end 房型共 181 房，现有建筑前景会盖住桌面，明确标记 `enabled:false` 与 `south-foreground-occlusion`。保留其几何条目不等于开放摆放。
- 目录冻结桌子坐标、尺寸、variant、房间中心、操作点和 `dorm-end-desks-v1`。`resolveDormGardenAnchor` 精确复核后返回副本；缺桌、重复桌、移动、宽度或 variant 改变均返回 `null`，不寻找另一张桌代替。
- 操作点在编写目录时验证本房间碰撞与路线并写死。运行时只复核该点和路径；`nearestFree` 仅用于得到同房间的路线起点，不改变持久地址或盆位。
- `dormGardenActorProblem` 要求当前同楼、同层、同房，角色无碰撞，距离固定操作点不超过 3 米，并可到达操作点。这一 helper 仅检查几何，账号所有权、绑定与控制会话必须由服务端验证。

## 美术接口和接入要求

`apps/client/src/art/dormGardenArt.ts` 复用既有花盆、作物与茶丛素材，提供 `dormGardenPotArt(state)` 与 `DORM_GARDEN_ART`。空盆、湿土、幼苗、成熟、棚架、仙人掌、茶丛与枯株均使用相同落根点。

- 原盆 32 像素按 `.3125` 缩至 10 像素；植株原根点 59，在组合源图中抬 15 像素，植株与盆体保持同缩放。
- 在 64×80 源画布组合盆、植株和前盆沿后，一次烘成 20×26 整数画布。元数据 `footX=10`、`footY=25`、`scale=1`。画面先投影锚点 x/y，再减去 `surfaceLift=8` 与整数脚点的缩放量；**输出画布不得再缩 `.3125`**。
- 为保留窄桌电脑的可辨性，根与盆固定，植株上部逐行向屋内轻微倾斜：`desk-a` 传 `lean:'right'`，`desk-b` 传 `lean:'left'`。最大叶冠偏移约 4.7 个输出像素；成熟叶冠仍有局部遮挡，电脑与书本没有被移走或涂掉。
- 枯株仅由当前素材转为棕色，不修改输入状态。左右倾冠不会挪动盆底。没有新增库存、碰撞或按钮。
- 后续客户端应缓存状态对应贴图，纳入原有深度和灯光；点击区域单独保证最小 44 CSS 像素，不能把 10 像素盆体强行放大成触摸按钮。校园快捷栏继续隐藏。

## 已执行验证

1. `node --import tsx tools/qa/check-dorm-garden-anchors.ts`：2334 房、4306 启用锚、181 不可用房，以及 8 组错位、缺失、重复、顺序变化、非法地址和角色边界检查通过。
2. `tools/qa/dorm-garden-art.html`：8 种状态各验左右冠，整数非空画布、输入不变、干湿可区分、左右盆底不动与比例元数据，共 35 项检查通过。4 种原桌 variant 的组合图已目视。
3. `tools/qa/dorm-garden-visual.mts`：11 栋宿舍的代表房，加 `dorm_4/f0/r30` 与 `dorm_6/f1/r16` 两个窄房，共 13 房昼夜截图，无页面异常；`dorm_1` 与 `dorm_12` 另验 390/320 宽。`dorm_4/f0/r2`、`dorm_8/f0/r2` 的截图保留遮挡问题证据，对应目录仍禁用。
4. `npm run typecheck -w @cziu/client`、`npm run typecheck -w @cziu/server`、`npm run build` 通过；构建仍报告既有超过 2000 kB 的 chunk 提示。

本机证据根目录：`C:\www\online-mastery-research\output\dorm-garden-anchors`。其中 `geometry-compile.json`、`resolver-report.json`、`visual-report.json` 为结果，`art-contact.png`、`dorm_1-f0-r2-day.png`、`dorm_12-f0-r2-day.png`、`dorm_6-f1-r16-night.png`、`dorm_1-320.png`、`dorm_12-390.png` 为代表图。其他同名旧实验报告、`representative-contact.png` 不作为本次最终证据。

## 复现和限制

先在本 worktree 启动独立客户端 Vite，设置 `ART_BASE`；`GAME_BASE` 指向经任务所有者允许的只读本地预览。脚本从当前 worktree 的美术页面烘图，用全新游客浏览器进入真实房间，再叠加预览，不复用账号状态、不读凭据、不改背包。`PW_CORE` 指向本机 `playwright-core`，`BROWSER` 指向本机 Chrome 可执行文件：

```powershell
$env:ART_BASE='http://127.0.0.1:5245'
$env:GAME_BASE='http://127.0.0.1:5208/campus/'
node --import tsx tools/qa/dorm-garden-visual.mts
```

`DORM_SAMPLE='dorm_6:1:16'` 可只验一个已列代表房，报告按 sample 单独命名。`build-dorm-garden-anchors.ts` 是编写目录工具，运行会更新受版本管理目录，应审阅差异；日常只读校验运行 `check-dorm-garden-anchors.ts`。

截图是**真实宿舍底图上的生产美术叠图夹具**，由调试接口定位房间；夜间对盆图施加明确的预览色罩。它不能证明私人盆状态、绑定迁移、真实角色跨楼路径、灯光与深度集成、44 像素点击区或背包扣料通过。未进行实体手机验证。181 房的前景修复和开放必须另验，不能把叠图画到遮挡层上当作已经修复。
