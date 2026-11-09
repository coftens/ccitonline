# G08/G09 调研证据摘要

日期：2026-11-09（Pacific/Honolulu）。对应 [研究草案](../农耕精通附魔与有限自动收获-20261109.md)。仅研究，不是实现验收。

## 读取范围

基点 `8aadbf1`；独立 `C:\www\online-mastery-research` / `docs/farming-mastery-research`，未编辑根工作区与 Claude 工作区。已阅读根/客户端 AGENTS、Git协作规范、42项全量账本的G08/G09与已完成基线，以及当前工具、专精、种收、公共树、特殊育林、资源电池实现。

## 网络证据

先调用 `web.run` 三条搜索（精通洞/Forge/祝尼魔小屋）和一次直接打开Mastery Cave，均返回空，不作为引用。之后以Playwright技能在`mastery-research`独立会话正常打开Wiki正文，后续以真实页面同源fetch和DOM读取复核状态；没有使用搜索摘要确定数值。

下表标题、HTTP状态和修订号来自实际页面。资料为Stardew Valley Wiki社区维护内容，不称开发者第一方公告，不用于推断最新游戏发行版。

| ID | 标题与来源 | HTTP / oldid | 读取正文支持的结论 |
| --- | --- | --- | --- |
| R01 | [Mastery Cave - Stardew Valley Wiki](https://stardewvalleywiki.com/Mastery_Cave) | 200 / 191046 | 五技能10级后的额外经验；农耕50%；五档递增成本和各技能奖励 |
| R02 | [Forge - Stardew Valley Wiki](https://stardewvalleywiki.com/Forge) | 200 / 193900 | 单工具单附魔、随机更换、升级继承、三镰刀不可附魔；12种工具词条及表格适用列 |
| R03 | [Junimo Hut - Stardew Valley Wiki](https://stardewvalleywiki.com/Junimo_Hut) | 200 / 194144 | 17×17/3×2、逐株采、无经验但主人品质、雨冬停止、野生盆树巨型排除、36格及满仓掉物、葡萄干 |
| R04 | [Statue Of Blessings - Stardew Valley Wiki](https://stardewvalleywiki.com/Statue_Of_Blessings) | 200 / 193843 | 农耕精通配方、联机个人资格、每日结果预定、七祝福 |
| R05 | [Hoes - Stardew Valley Wiki](https://stardewvalleywiki.com/Hoes) | 200 / 194245 | 原五金属档、长按蓄力、18格最高普通档 |
| R06 | [Auto-Grabber - Stardew Valley Wiki](https://stardewvalleywiki.com/Auto-Grabber) | 200 / 171097 | 仅鸡舍/畜棚自动收动物产物、36格、无XP或精通XP |
| R07 | [Axes - Stardew Valley Wiki](https://stardewvalleywiki.com/Axes) | 200 / 194232 | 斧升级和强力原能越级处理大木障碍，校园保留最低档属于改编 |
| R08 | [Pickaxes - Stardew Valley Wiki](https://stardewvalleywiki.com/Pickaxes) | 200 / 194244 | 镐破石、还原耕地、升级能力；未因此引入全矿洞 |
| R09 | [Pans - Stardew Valley Wiki](https://stardewvalleywiki.com/Pans) | 200 / 194243 | 淘盘独立水域用途，Generous额外奖励上限+2，不能解释成收菜双倍 |
| R10 | [Watering Cans - Stardew Valley Wiki](https://stardewvalleywiki.com/Watering_Cans) | 200 / 194235 | 40–100容量、3/5/9/18范围、原最高5水耗与多格操作 |

精简原始证据：`C:\www\online-mastery-research\output\playwright\mastery-research-20261109\wiki-evidence.json`。每页保留标题、实际URL、HTTP、读取UTC时间、oldid、规范化正文SHA-256与18词短摘录；不保存整页版权正文。读取时间为2026-11-09 15:41:33–15:41:39 UTC（本地同日05:41）。网页导航快照在同worktree的`.playwright-cli/`，这些本机证据不纳入Git。

Forge表格先看纯文本，再检查每一行的td/图片标记确定工具列：Swift仅斧/锄/镐；Efficient有斧/竿/锄/镐/壶；Reaching表格包含淘盘，但此页通用5×5说明不足以单独断言淘盘实际效果，所以草案明确留专项复核。网页有第三方资源控制台错误，正文HTTP200和内容实际可读；没有将其宣称为本项目游戏控制台问题。

## 检查与限制

- 本次未改生产代码，未运行游戏构建/玩法或设备测试；不需要用游戏测试数量装饰研究稿。
- Git提交前核对仅两份文档差异、UTF-8无BOM、无冲突标记和新增空白错误，运行仓库暂存检查。
- 144次电池、最高288次、两座站、精通1000/2500/5000及调校费用均为候选，未做自然等待、经济模拟或学生留存验证。
- 持续收获的规则按主任务反馈更新：新成熟与再生会继续收，有限电量/仓储，离线仅当前一茬；不能将旧36株一次派单建议当最终方案。
- 原作不适用项目只是有理由的建议，原账本仍在。主任务须定稿并取得实现证据后逐项更新，不能凭草案关闭G08/G09。
