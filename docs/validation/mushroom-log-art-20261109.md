# M1 蘑菇木美术验证

日期：2026-11-09。独立worktree `C:\www\online-mastery-research`，分支`feat/mushroom-log-art`；基于根`a93d743`普通merge后实施。合并时仅原G05验收文档add/add冲突，保留双方相同正文及根新增真实广播证据，不覆盖任一生产实现。

## 实现与接入

- 新`farmMushroomLogArt.ts`输出32×32，`FARM_MUSHROOM_LOG_ART={width:32,height:32,footY:31,top:6,scale:1}`。场景`origin(.5,1)`、scale1，一格放置；`top`用于保守边界而非固定每张图可见顶点。
- `farmMushroomLogArt({status:'working'|'ready',growthStage?:0|1|2,output?:string,count?:number},season?)`。工作期只显示浅色菌丝/未定种菌芽；成熟owner传精确物品ID和1–5份，画同种对应簇。访客不给output则画固定中性成熟簇，无数量、品质或未来菌种泄漏。
- 客户端收获接线补充`farmMushroomLogCropArt(output?,count?,season?)`：同32×32原位透明画布，仅成熟菌簇，便于服务端确认后缩去菌簇而保留木体。与主图共用同一绘制函数，未知访客固定中性簇；不发料、不改状态。
- 主体从现`objects`图(32,400,32,32)原倒木裁切，保留前端年轮、叉枝和树皮；现树苔组合，原五菌图404/420/422/257/281按真实轮廓缩放长在木上。不是原作新版蘑菇木整帧，不复制源图片集合。
- `farmMachineArt('mushroom_log')`提供默认工作图，独立kind兼容等待共享合并；`farmItemAtlas`接设备、羊肚/鸡油腌干、香煎双菇205，五菌20个品质图走原星标绘制，不额外保存20张图片。
- 原红/紫普通图绕开特殊木早返回，统一到五菌原对象图＋已有星标路径；原紫干/腌紫、普通菌干/腌、成熟育林树和原榨油机不变。未增加熔岩、松露或猪资产。
- 未改`FarmFacilitiesLayer`、`Farming`、`WorldScene`或总账；状态纹理选择、UI和真实事务交给M1客户端/后端任务。

## 实际验证

`tools/qa/mushroom-log-art.html`在独立Vite5197中加载生产美术/素材/物品工厂，`tools/qa/mushroom-log-art-check.js`取得162项通过、pageerror0。覆盖四季×五菌×五数量的100张成熟组合、每种数量可区分、三工作阶段、访客/未知菌中性、五菌四品质、全部新成品/原紫成品/榨油机、成熟橡树及输入对象不被改变。图像检查使用真实Canvas工厂；不是服务端产物或场景碰撞验收。

`npm run typecheck -w @cziu/client`通过；`git diff --check`与暂存检查在提交前执行。未运行无关全量构建。浏览器保留20条既有Canvas2D读回性能建议（物品图测试读取像素），没有将其说成零警告。

收获overlay小补充后新增25张同种同数量透明层逐像素对齐和1项访客一致性，总188项通过；无生产交易声称。162项是前一正式美术提交的历史检查，追加后不再把两次数量相加。

素材源部件、原木原图、初版/第二版/最终联系图与JSON在：`C:\www\online-mastery-research\output\playwright\mushroom-log-art-20261109\`。正式图`contact-final.png`，报告`art-report.json`。root已目视`contact-v2.png`确认原木/五菌/人物比例方向，并要求增强工作阶段与移开英文标签；正式版已补浅菌芽并将脚下标签下移，成品标签改短中文。

联系图人物由生产`buildAvatarSheet(0)`绘制，16×28人与32×32木使用相同比例。夜色列是明确标记的冬季原图加色罩模拟，不能冒称真实游戏夜景/灯光。真实320/390触控、户外雨雪/阴影、收获演出和完整玩法由整合任务验证。

早期接触图阶段0/1/2误叠绘、夜色参数漏传、标签压脚已在夹具修正。一次截图脚本截图成功后错误地在Node侧取window导致ReferenceError，随后正式脚本在page.evaluate读取；最终报告没有pageerror。原始探索图保留，不把它们当正式验收图。
