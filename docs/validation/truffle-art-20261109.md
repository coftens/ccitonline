# T1 采菌伙伴素材与动画验证

日期：2026-11-09。分支 `feat/truffle-foraging-art`，独立工作区 `C:\www\online-mastery-research`。

## 范围与接口

本包只提供生产素材、绘图函数、背包/工厂默认映射和素材 QA。不修改 `WorldScene`、`FarmingUI`、设施图层或服务端库存规则。根 `0bb6db7`、冻结协议 `9f38e69` 已正常合并；旧研究线和根的蘑菇木测试/目录 add-add 冲突逐段核对，保留根的新增测试、原料预留和四种菇饭名称，18 组 M1 DB 检查通过。

`apps/client/src/art/farmTruffleArt.ts` 导出：

| 函数/常量 | 约定 |
| --- | --- |
| `farmTrufflePigArt({dir,pose,frame},season?,wet?)` | 固定 32×32。dir 为 0 下、1 左、2 右、3 上；pose 为 idle/walk/sniff/look/dig；frame 循环 0–3。无输入状态修改 |
| `FARM_TRUFFLE_PIG_ART` | `{width:32,height:32,scale:1,footX:16,footY:31}` |
| `farmTruffleShelterArt(season?,wet?)` | 固定 64×80，两格宽。原瓦、木纹、稻草、槽和桶组合，冬季屋沿积雪，雨天湿脚垫/水纹 |
| `FARM_TRUFFLE_SHELTER_ART` | `{width:64,height:80,top:2,scale:1,footX:32,footY:79}`；图层将底脚对齐逻辑 2×2 区域南中，不将它当 1 格机器 |
| `farmTruffleSpotArt(status,frame?)` | 32×32，status 为 sniffing/ready/dig。嗅探翻土、已发现裂痕、四帧上抛落下土粒；不包含松露品质信息 |
| `farmTruffleItemArt(id)` | 粮包、三道校园料理和小棚缩略图。普通/四品质松露走原对象与既有星标流程 |
| `FARM_TRUFFLE_OBJECTS` | 松露 430、松露油 432；原食用油仍 247，原榨油机仍 craftables 19 |

`farmMachineArt('truffle_shelter')` 返回默认精细小棚。`farmItemCanvas()` 已接全套物品；无需客户端再另画图标。猪/土痕中的局部动作只是外观，人物锄头动作、地面弹出/吸附及旁观者归属由客户端集成负责。

## 原素材与派生范围

输入来自用户提供的 `C:\www\online\使用或参考星露谷素材\Stardew valley`，只读取必要文件。生产目录添加的两张运行图约 8.4 KB，不复制原始集合。

| 生产文件 | 原素材与裁切 |
| --- | --- |
| `assets/farming/stardew/trufflePig.png` | `Animals/Pig..png`，128×160 原图裁 `(0,0,128,128)`。前三行是下/右/上各 4 帧行走；第四行包含下视、闭眼、右视、背面待机。左向由右向镜像 |
| `assets/farming/stardew/truffleShelterParts.png` | `Buildings/Stable..png` 64×96 必需材质页，完整用于瓦顶、短墙、槽、饮水桶、稻草与地板；组合输出 64×80，未整张非等比压扁 |

原文件 SHA-256：

- Pig：`5d0a8bcab3b2af556ce1fc6ed412f114e6ffd9a2d37ee999bd7bc0057a84eb4d`
- Stable：`11f3c478d95ea0ddd584652943b0ddf574714b60e423463d341d63aafa6ba001`

走路/待机保持原帧。嗅探为原头部逐像素列下压、脚和肩固定；回望切换原方向帧；刨土增加下压节奏与少量鼻端泥粒。这三种是本项目组合动作，不声称原图有完整寻菌动作条。初次头部位移的接缝经接触表目视发现并修正。

土痕用现耕土材质裁出浅层不规则轮廓与裂痕。松露菌菇饭用原 649，烤薯用原 200 盘子与 192 土豆，脆面包用 216；各组合 432 松露油小标。粮包用 246 袋子与 262 麦穗。原 194 已目视确认为煎蛋，没有错拿它当烤薯图。三道菜是校园新增料理，不假称原版菜谱。

## 实际验证

1. 原 Pig 20 格接触表、Stable 6 倍像素图、430/432/食物对象接触表实际打开并目视。
2. 用 Chrome 打开真实 Vite 页面，直接调用生产绘图函数；701 项逐帧/图标检查通过，0 页面异常。包括固定边界/落脚、原方向行走逐像素相等、派生动作不同、雨雪细节、4 品质星标、无状态修改与默认工厂映射。
3. 生产函数的动态 Canvas 循环已在浏览器实际渲染；接触表目视四向、四帧、人物与棚同尺度。修正了 QA 初版猪与参考人物重叠的问题，现在参考对象相互分开且脚线一致。
4. 本包及图标依赖独立类型检查通过：

```powershell
# apps/client 目录
npx tsc --noEmit --module esnext --target es2022 --moduleResolution bundler --skipLibCheck --lib es2022,dom --types vite/client src/art/farmTruffleArt.ts src/art/farmItemAtlas.ts src/art/farmMachineArt.ts
```

5. `npx vite build --outDir ../../output/truffle-art/vite-build` 通过，286 模块。这是 Vite 打包，不等于完整 `npm run build` 已通过。
6. 完整客户端类型检查仍有 3 个协议先行缺口，已通知根和客户端：树种植缺 `item`、树回收缺 `id/expectedRevision/confirm`、设施记录缺 `truffle_shelter`。均在客户端代理负责区域，本包未越界删除或弱化类型。

## 复现与证据

受版本管理的工具：

- `tools/qa/truffle-art-extract.py <用户素材目录>`：校验原图尺寸、裁出运行页并打印素材 SHA-256；需要 Pillow。
- `tools/qa/truffle-art.html`：生产函数接触表与动态预览。
- `tools/qa/truffle-art-check.mts`：真实浏览器加载、断言、PNG/JSON 证据。

本轮独立 Vite 为 `127.0.0.1:5245`，不使用校园整合区 5231/5232。

```powershell
$env:PW_CORE='<playwright-core 目录>'
$env:BROWSER='<Chrome 可执行文件>'
$env:ART_URL='http://127.0.0.1:5245/@fs/C:/www/online-mastery-research/tools/qa/truffle-art.html'
node --import tsx tools/qa/truffle-art-check.mts
```

本机证据根：`C:\www\online-mastery-research\output\truffle-art`。

- `pig-source-contact.png`、`stable-source-6x.png`、`object-contact.png`：原图核对。
- `contact.png`、`poses-detail.png`、`animation.png`：当前生产绘图截图。
- `result.json`：701 项结果与限制。
- `vite-build/`：独立打包输出，不提交。

## 未验证项

当前是生产 Canvas 美术函数与合成状态/位置验证，不是完整游戏流程。尚需客户端整合后核对：猪沿真实 route 走到目标、雨雪时实际遮挡、棚与温室/玩家的深度排序、玩家锄头和猪/土粒同步、松露掉落吸附归属、移动和断线取消。未做实体手机或学生留存测试。没有推送、部署或改动校园整合区。
