# G05 场景管理浮层避让验收

日期：2026-11-09。根工作区 `C:/www/online`，分支 `codex/farming-g05`，本次修改基于 `8aadbf1`。本记录修复先前手机 UI 验收中六项 `targetClear:false`，不替代全部农耕 UI 审计。

## 实际修改

- `FarmPopupPlacement.ts` 依次比较树冠上方、两侧、下方的可用位置。完整面板放不下时，在不遮目标的区域内部滚动；没有至少 96px 可用区时关闭并短暂提示缩小画面，不强行覆盖树木。
- `WorldScene.ts` 将真实场景对象的边界投影到浏览器坐标，包含镜头缩放和 canvas 比例。七个农耕图层提供可见物体边界，木树含挂桶/产物，果树含挂果；文字标签不计为树冠。幼树按实际成长高度裁掉贴图透明上边。
- `Farming.ts` 统一避让顶部按钮、底部快捷栏和可见摇杆。保留场景操作和移动关闭语义，不新增常驻按钮。
- 滚动条使用现有木色/纸色和细直边，修正真实窄屏截图里突兀的浏览器白色滚动条。
- 原 UI 夹具增加真实目标边界，并把目标遮挡从只记录变成必须通过的断言。

## 已执行验证

| 检查 | 本次结果 |
| --- | --- |
| `node --import tsx tools/check-farm-popup-placement.ts` | 16/16：三视口×三树高、桌面侧边、窄屏滚动、顶部/左边缘、极端缩放、NaN、摇杆避让 |
| `tools/qa/g05-woodland-ui-check.js` | 45/45原行为，15布局（1440/390/320×五面板），6/6树木/果树目标避让，3条实际鼠标/CDP输入，pageerror为0 |
| `tools/qa/g05-popup-live.js` | 真实隔离游戏21/21：温室满果苹果、露天满桶蘑菇树、神秘树各三尺寸，目标/快捷栏/摇杆/边界检查，苹果3金星果及背包守恒 |
| `tools/qa/g05-popup-scroll-night.js` | 4/4：320滚动操作可达，真实CDP点击移植，Esc后源树/库存不变；320/1440夜景截图实际打开目视 |
| 客户端/服务端类型检查 | 均通过 |
| 整合构建 | 滚动条CSS整合后275模块通过，`index-BZKTD8yx.js` / `index-DA0msiX1.css`；`output/farming-special-woodland-20261109/final-integrated-build.txt`。之后散种及带株搬运另有新增代码，整批最终构建仍由整合记录承接 |
| Git | `git diff --check`通过；只按本次明确路径暂存 |

真实游戏使用既有根任务测试账号及其真实已种树木。原成长/材料资格夹具的边界继续适用，本次没有发新树或果实，没有实际采收满桶。UI测试中启动并取消一次服务端移植意图，不更改源树位置、库存或果实。

`g05-popup-live.js` 是复现本次已布置场景的脚本：需测试账号已有温室苹果 `(98,8)`、蘑菇树 `(54,44)`、神秘树 `(60,47)`，人物在已解锁私田内；不应在真实玩家存档直接运行。门与管理使用真实点击，行走使用现有QA方向输入。没有用直接移植接口代替界面操作。

## 证据与失败记录

原始结果：`output/farming-special-woodland-20261109/live-popup-clearance.json`（21项）、`live-popup-scroll-night.txt`（4项）；组件结果 `output/playwright/g05-mobile-ui-20261109/root-final.txt`。截图 `output/playwright/g05-{apple,mushroom,mystic}-{1440,390,320}-popup-clearance.png` 与 `g05-mystic-320-night-scroll.png`、`g05-mystic-1440-night-popup.png`。实际打开检查了桌面/320苹果、390蘑菇、320神秘树和两张夜景，目标和移动控件均可见。

第一轮只检查快捷栏，截图发现320苹果浮层压住摇杆，随后加入可见摇杆避让并复验。第二次完整脚本在距蘑菇树9米的位置长按，产品正确拒绝，脚本等待超时；将实际站位走近至3米后通过，失败保留在 `live-popup-clearance-distance-failure.txt`，没有放宽工具距离绕过。

本次三尺寸是桌面Chromium/CDP触摸模拟，没有实体手机。其他机器、巨型、盆栽、装饰图层已经接统一边界接口并经类型/构建检查，但本次没有逐个在真实场景验所有设备组合，保留在全量 UI 审计。极端放大时没有可用区域的分支只有几何测试，未冒称真实手机验收。总目标 active、全量 UI `allPassed=false`。
