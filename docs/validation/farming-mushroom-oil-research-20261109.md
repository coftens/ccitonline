# P01/P02 蘑菇与松露油调研证据

日期：2026-11-09（Pacific/Honolulu）。对应 [方案草案](../蘑菇木与松露油完整链校园适配-20261109.md)。只读研究与文档，不是玩法实现验收。

## 基线与边界

独立worktree `C:\www\online-mastery-research`，分支 `docs/farming-mastery-research`。从当前根分支 `166052f`普通merge到研究分支，生成`d23b9e7`；未改根工作区、Claude工作区或总账。

已阅读P01/P02、农耕交互规范、现普通菌/紫菌干燥腌制、G05八树/苔藓/特殊批次、原品质识别、三类食用油、机器/料斗、果园订单资格与共用日上限。认定已有普通四品质/紫普通品质完整加工，不能重复当新增。

## Web核验

`web.run`四条搜索、两次Mushroom Log直开、Pig正文查找均返回空；未当证据。随后用独立Playwright会话`mushroom-oil-research`正常导航到蘑菇木页，再从真实浏览器同源fetch读取专项正文，HTTP均200。

资料是社区维护Stardew Valley Wiki，不是开发者发行公告；本次不判断最新版本。原文只存18词短摘录、标题/URL/HTTP/时间/修订号和正文SHA-256，没有存整页正文。

| 正文页面 | oldid | 读取支持的规则 |
| --- | --- | --- |
| [Mushroom Log](https://stardewvalleywiki.com/Mushroom_Log) | 191559 | 10硬木10苔、采集4级、4日与雨、7×7幼树数量、成熟树种候选、苔藓品质、1–5份 |
| [Pig](https://stardewvalleywiki.com/Pig) | 195340 | 豪华棚/喂食/10夜成年、非雨非冬外出空格、逐帧首份、好感额外份、地面和季末清除 |
| [Truffle](https://stardewvalleywiki.com/Truffle) | 192621 | 猪/松露蟹、地面采集XP与职业特例、非普通动物产物、不可干燥、原无料理 |
| [Oil Maker](https://stardewvalleywiki.com/Oil_Maker) | 190486 | 1松露→1油360游戏分钟，三种普通油保持 |
| [Truffle Oil](https://stardewvalleywiki.com/Truffle_Oil) | 192751 | 原无料理配方、雨图腾用途、普通成品 |
| [Dehydrator](https://stardewvalleywiki.com/Dehydrator) | 193436 | 5同种同品质、成品普通、红菇/松露不能放 |
| [Preserves Jar](https://stardewvalleywiki.com/Preserves_Jar) | 195389 | 五种可食菌可腌、红菇/松露拒绝、输入品质不影响成品 |
| [Common Mushroom](https://stardewvalleywiki.com/Common_Mushroom) | 191745 | 野生/洞/树/木源、秋种、双菇料理 |
| [Morel](https://stardewvalleywiki.com/Morel) | 191746 | 春森林/洞/木源、双菇/生命药水、可腌 |
| [Chanterelle](https://stardewvalleywiki.com/Chanterelle) | 191744 | 秋森林/洞/木源、生命药水、可腌 |
| [Red Mushroom](https://stardewvalleywiki.com/Red_Mushroom) | 193241 | 负食用效果、树木来源、材料用途 |
| [Purple Mushroom](https://stardewvalleywiki.com/Purple_Mushroom) | 193142 | 矿/洞/树/木源、可食/腌/干 |
| [Magma Cap](https://stardewvalleywiki.com/Magma_Cap) | 181848 | 火山/伪熔岩菇/黄貂鱼塘，非蘑菇木五菌，可腌 |
| [The Cave](https://stardewvalleywiki.com/The_Cave) | 193773 | 六箱、隔日、普通品质、五菌表、送干燥机 |
| [Fried Mushroom](https://stardewvalleywiki.com/Fried_Mushroom) | 190294 | 普通菌1羊肚1油1；原攻击buff不带入校园 |
| [Life Elixir](https://stardewvalleywiki.com/Life_Elixir) | 190204 | 红紫羊肚鸡油各1、战斗回血；不伪装校园食品 |
| [Rain Totem](https://stardewvalleywiki.com/Rain_Totem) | 193739 | 油1硬木1松焦油5、地区次日降雨；不修改全校天气 |

精简原始JSON：`C:\www\online-mastery-research\output\playwright\mushroom-oil-research-20261109\wiki-evidence.json`，最后核验2026-11-09 16:10 UTC（本地同日06:10）。浏览器原导航快照在该worktree `.playwright-cli/`。Mushroom_Cave入口仅为消歧，已继续读取The_Cave真实正文，不把消歧页当六箱规则来源。

## 本地素材证据

只读用户原素材，使用Pillow生成接触表后实际查看，未改生产：

- `mushroom-oil-items.png`：普通404、红420、紫422、羊肚257、鸡油281、松露430、松露油432、普通油247、香煎菇205，均目视确认；生命药水773只作原用途参考。
- `pig-source.png`：128×160原Pig表最近邻放大，确认原猪姿态，未声称已有独立完整嗅探动作条。
- `craftables-source-index.png`：128×736原Craftables全部184格，确认榨油机19与旧木/器皿部件；未发现新版蘑菇木整帧。

以上均在`C:\www\online-mastery-research\output\playwright\mushroom-oil-research-20261109\`，不纳入Git。原对象图384×544只有816格；未发现新版熔岩菇整帧，因此列实施前素材补完，不能编造已映射索引。

## 检查与未覆盖

提交前检查两份新增Markdown为UTF-8无BOM、差异无新增空白错误，运行暂存检查。没有改生产代码，没有跑游戏构建或规则测试，避免将文档提交包装成玩法完成。

240/120分钟、每次三处嗅探、每日两趟/120分钟间隔、物价/配方/饱腹和XP均为明确推荐初值，未做自然游玩/经济/学生留存验证。原菌木概率公式来自正文，代码实现前仍需纯函数测试；概率预览不保证每批结果。全部来源、材料守恒、真实交互和外部设备验证仍待实施。
