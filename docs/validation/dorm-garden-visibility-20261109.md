# 宿舍外部前景修复验收

日期：2026-11-09。分支：`fix/dorm-garden-visibility`；基于 `f6bff12`，保留 `66e5c18` 固定锚目录与后续美术提交。范围为宿舍画面被室外建筑遮住的显示缺陷，以及因此暂时禁用的 181 房开放。没有修改 WorldScene、地图坐标或公共碰撞。

## 真实原因与修复

在**无盆栽叠图**的真实游戏中读取桌面上方渲染对象：4 号楼自己的 `b_dorm_4` 外观 alpha 已经是 0，实际覆盖来自 `b22` 的屋顶和 `fence68`；8 号楼自己的 `b_dorm_8` 同样已隐藏，覆盖来自 `south_shops` 与 `fence78`。原 BuildingLayer 只收起所在楼的 host，并按人物位置淡化其他建筑；玩家站房间中央时，南边桌沿仍可能被另一栋建筑遮住。

`apps/client/src/world/BuildingLayer.ts` 现在复用既有 lifted host 状态：

- 仅在所在 host 属于 `cat:'dorm'` 时，从该宿舍实体外轮廓算地面占地边界。仅重新计算进楼/切楼后的边界。
- 保存每张建筑精灵裁切 piece 的真实绘图范围。与当前宿舍占地相交的室外 piece 临时淡到 0，其余沿原人物遮挡规则处理；不把整张纹理的空白范围当成相交。
- 离楼时保护区清空，原 piece 回到既有室外透明度逻辑。实体、材质、窗户、地图位置、碰撞和寻路都保留。已收起的建筑不再触发额外人物剪影。
- 异步昼夜贴图替换从当前可见性创建初始 alpha，避免旧图已隐藏、新夜图却先以 alpha 1 闪现。没有给盆栽叠图提高层级来掩盖问题。

此实现使用宿舍占地的包围盒与原建筑的裁切 piece 粒度。相交的一个 piece 可能延伸到房间以外，因此进楼时邻近室外屋顶的可见范围会一并收起；出楼恢复。它不处理非宿舍室内或两座预烘焙教学楼的遮挡，未宣称整个校园的室内遮挡已经全面重做。

## 目录变化

只改原禁用 181 行的 `enabled` 并移除遮挡原因，保留原 `{b,f,room,anchor,deskKey}`、世界坐标、桌子几何、操作点、版本号。2334 房现在全部启用，共 4668 个锚。对应编写工具与检查期望同步更新，运行时仍然精确校验地图，失配仍返回 null，不迁移到其他桌。

## 已执行验证

1. `tools/qa/dorm-foreground-visibility.mts` 用全新游客浏览器，在当前 worktree 的独立 5245 预览验实际渲染，不使用覆盖层。4/8 两楼代表南房的昼/夜、1440/390/320 宽画面均检查；地板、窗沿、床、电脑和桌子露出。
2. 4 号楼 97 房、8 号楼 84 房，跨七层逐房检查两桌落脚点与其上方 8/18 像素的真实 `bld:` 对象 alpha，无剩余外部建筑覆盖。上/下楼使用现有 stairs / climbWalk 流程，房间间用调试 hop 定位，不能称为玩家沿每条走廊实走验收。
3. 每楼从七楼逐层回一楼，再真实退出。场景中的 b22 / south_shops / 对应栅栏 alpha 恢复 1；切到另一栋楼后复验。回南门道路，角色 input 实际向南移动约 1.98 米，室外道路与建筑恢复截图已目视。
4. `node --import tsx tools/qa/build-dorm-garden-anchors.ts`、`node --import tsx tools/qa/check-dorm-garden-anchors.ts`：2334 房 / 4668 锚 / 0 不可用，8 组 resolver 边界检查通过。
5. 对 4/8 两房额外运行 `dorm-garden-visual.mts`，核对原生产盆栽贴图落在已露出的桌沿上；此项仍只是美术叠图，不替代私人库存和搬运验证。
6. 客户端类型检查、服务端类型检查与 `npm run build` 通过；构建仍有既有大 chunk 提示。Git 暂存检查另行执行。

本机证据：`C:\www\online-mastery-research\output\dorm-foreground-visibility\report-before.json` 记录实际遮挡对象；`report-after.json` 记录 181 房、恢复与道路移动结果；`dorm_4-after-day.png`、`dorm_8-after-night.png`、`dorm_4-after-day-320.png`、`dorm_8-exterior-restored.png`、`south-gate-road-restored.png` 是代表画面。盆栽位置叠图在 `output\dorm-garden-anchors` 的 `dorm_4-f0-r2-*`、`dorm_8-f0-r2-*`。

复现时设置本机 `PW_CORE`、`BROWSER`，以及当前预览 `GAME_BASE`，运行：

```powershell
$env:GAME_BASE='http://127.0.0.1:5245/campus/'
$env:QA_PHASE='after'
node --import tsx tools/qa/dorm-foreground-visibility.mts
```

未验实体手机、账号绑定、真实盆库存及跨空间搬运；这些仍属于 C03 后续整合验收。本修复不部署或推送。
