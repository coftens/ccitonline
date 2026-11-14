# czcit.online 部署与维护

## 当前部署

2026-11-14（Pacific/Honolulu）当前线上版本为 **r59**。源站 `/srv/czcit/current` 指向 `/srv/czcit/releases/routes-r59`；国内和日本分别指向 `r59`。包括剧情道具、结局保留、七首剧情音频和移动端绘制优化；精确源码、数据库备份、回退位置及线上验证见 [r59 发布记录](validation/r59剧情道具与移动端性能发布-20261114.md)。源码入口与本地开发步骤见根目录 [README](../README.md)。

下方为历次部署记录，保留当时的版本、命令和验证范围；其中旧版本号及旧归档哈希不代表当前部署。

2026-11-10（Pacific/Honolulu）已完成 r49 全量发布，包含农耕、校园玩法、剧情、邀请奖励和注册欢迎礼包。源站与国内静态入口均为 r49；详细迁移、文件校验与线上检查见 [r49 发布收口](validation/r49全量发布收口-20261110.md)。下方历次版本段落保留历史。

后续 r50 已同步到两个入口：金币牌明确标注“币”，增加与背包实时饱腹值一致的独立计量条；JS `index-BaMryqG8.js`。本次只更新客户端，游戏服务未重启。见 [HUD 修复记录](validation/HUD饱腹值同步修复-20261110.md)。

2026-11-11 已发布 r51：新增简洁作物成熟度/土地悬停，入口井南移 5 米并同步客户端与权威补水位置，补齐工坊/分享/首次礼包 UI。当前源站 `campus-20261111-r51`、国内 `static-r51`，JS `index-DOsu47dY.js`、CSS `index-Bbvauw7S.css`。源站切换前完成一致 SQLite 备份并重启，双入口 HTTPS/API 健康接口/游客 WebSocket 和完整资源哈希通过；旧页面需要刷新。详细记录见 [任务12组合验收与发布](validation/12任务组合验收与r51发布-20261111.md)。国内 IP 证书续期权限已修复并真实续签至 2026-11-18 04:11:17 UTC；本次没有上线自动选路或日本容灾。

网站：https://czcit.online/ 。源站 `188.239.23.34`，Ubuntu 24.04，Node.js 24.22.2，Nginx + systemd。

用户确认使用全新线上数据库，不迁移本机账号和存档。首次上线后的真实玩家数据持续保留。

| 内容 | 位置 |
| --- | --- |
| 当前发布链接 | `/srv/czcit/current` |
| 当前版本 | `/srv/czcit/releases/campus-20261111-r51` |
| SQLite 数据库 | `/srv/czcit/shared/data/cziu.db` |
| 玩家照片 | `/srv/czcit/shared/photos` |
| 服务日志 | `/srv/czcit/shared/logs` |
| 数据库备份 | `/srv/czcit/backups` |
| 运行配置 | `/etc/czcit/runtime.env` |
| 主服务 | `/etc/systemd/system/czcit.service` |
| Nginx 配置 | `/etc/nginx/sites-available/czcit.conf` |
| Node 路径 | `/opt/czcit-node/bin/node` |

Node 服务由 `cziu` 用户运行，仅监听 `127.0.0.1:8787`；Nginx 提供静态页面并代理 `/campus/api/`、`/campus/ws`、`/campus/admin`。共享数据目录保持独立于发布目录，发布时不得覆盖。

管理口令保存在共享数据目录的 `admin-token.txt`，不放入发布包或文档，不需要为普通发布读取该文件。

## CDN 与 HTTPS

管理平台：https://user.lucdn.cn/ ，站点 ID `42460`，域名 `czcit.online`，CNAME `yur7xbz2.luvipcdn.cn`，源站地址 `188.239.23.34`。

- CDN 终止 HTTPS，当前回源使用 HTTP 80。
- 已启用 HTTPS 443、HTTP 强制跳转 HTTPS、HTTP/2、WebSocket、数据实时发送和实时返回。
- Let's Encrypt 证书 ID `38026` 已绑定，平台显示自动续签；本次证书有效期至 2027-02-04。
- CDN 中 `/campus/` 目录缓存时间为 0，API 返回 `no-store`；静态脚本使用文件名哈希缓存。
- 每次发布后，在“刷新预热”分别刷新 HTTPS 的 `czcit.online/` 和 `czcit.online/index.html`，验证页面引用新脚本文件。

## 检查服务

在源站执行：

```sh
systemctl status czcit --no-pager
journalctl -u czcit -n 60 --no-pager
nginx -t
curl --fail http://127.0.0.1:8787/campus/api/health
curl --fail https://czcit.online/campus/api/health
```

公开健康接口不得包含口令等配置内容。正常 WSS 地址为 `wss://czcit.online/campus/ws`。

## 再次发布

本机先执行：

```powershell
npm run typecheck
npm run typecheck -w @cziu/server
npm run build
python -X utf8 tools/deploy/package_release.py output/new-release.tar.gz
```

打包脚本要求使用一个尚不存在的文件名，同时生成 `.tar.manifest.json`。发布包包含前端构建、地图、服务端及 shared 源码、依赖锁文件和 `classes.json`；不包含本地数据库、玩家照片、测试内容或管理口令。

本轮完整发布脚本（服务端含双人自行车规则）保存在 `output/two-seat-bikes-20261105/deploy-r12.sh`。再次发布需使用新的版本目录、归档路径和 SHA256，依次完成以下步骤：

1. 上传归档和清单，校验归档与全部文件；解包到全新的 `/srv/czcit/releases/<版本>`。
2. 将目录权限设为 755、代码文件设为 644。确认发布包的屏蔽词文件与共享文件一致，然后把 `apps/server/data` 接到 `/srv/czcit/shared/data`。
3. 使用 `/opt/czcit-node/bin` 的 Node/npm 执行 `npm ci --no-audit --no-fund`。运行依赖包含 `tsx`，不能省略本项目所需开发依赖。
4. 运行数据库备份，记录旧的 `current` 指向。
5. 使用临时符号链接和 `mv -Tf` 原子切换 `current`，重启 `czcit`，确认本机健康检查通过。
6. 刷新 CDN 首页，检查浏览器脚本哈希、HTTPS、WebSocket、地图与本次变更。

本次最终归档 SHA256：`514b50f412ce1c5e675ec3e30b8f8204ce3b7449d4c0d2dabb2d7a9d9551f72e`，清单共 71 个文件。

## 数据库备份

已安装 `/usr/local/lib/czcit/backup_database.py`，使用 SQLite 在线备份接口并检查快照完整性；备份目录权限 700、快照权限 600。已实际运行通过。

`czcit-backup.timer` 每日 **04:00 UTC** 执行，附加最多五分钟随机延迟，停机错过的备份在恢复后补执行。备份不自动删除；后续按容量和留存需求整理。

```sh
systemctl start czcit-backup.service
systemctl show czcit-backup.service -p Result -p ExecMainStatus
systemctl list-timers czcit-backup.timer --no-pager
```

日常自动备份只覆盖 SQLite。照片目录应另外保存到受控备份介质；将数据库和照片一起复制时，先短暂停止服务，使两者对应。不能直接复制运行中的数据库文件来代替 SQLite 备份。

恢复数据前停止主服务并再创建一份当前数据库快照；选择经过完整性检查的备份恢复，妥善处理原 WAL/SHM 文件及 `cziu` 所有权，再启动主服务并验证账号、照片与健康接口。恢复会把存档退回所选快照时间，因此不纳入普通代码发布流程。

## 回滚

保留旧发布目录，用相同的临时链接方式切回兼容版本并重启服务；代码回滚保留共享数据库和照片。回滚前先备份并检查数据库结构兼容性。

**本次清理预置动物后，不能直接使用 r1 的旧服务端：它会在空库重新补种 8 只动物。** 今后的可回滚基线应选择 r3 或之后保留“不自动补种”行为的版本。r1 仅作首次部署归档。

## 本次验收

HTTP → HTTPS 301、HTTPS 页面/API、WSS 连接均通过。线上完成注册、刷新恢复登录、退出再登录、地图、室内进出、音乐与昵称/缩放检查。正式数据库清理后为 1 个真实账号、0 只动物，所有本次验收账号已移除；数据库完整性检查为 `ok`。

具体变更及验证见《图鉴与视野缩放调整-20261105.md》和《全流程测试报告-20261105.md》。

## 国内资源入口

新增 https://47.100.217.181:443/ ，仅提供静态资源和 HTTPS API 中转。实时连接继续使用原域名，游戏服务和数据库保留在原服务器。国内入口配置、短期 IP 证书续期和本轮加载/位置同步修复见《网络与国内加速-20261105.md》。

## 个人资料与导航更新

账号支持自行修改昵称和性别，旧账号默认不愿透露。导航会随行走进度移除身后引导点。当前 r11 发布已包含这些变更，详见《个人资料与导航沿路消退-20261105.md》。

## 双人自行车更新

校园原160辆车全部更换双人车型，南门另增10辆，共170辆。支持E上后座、80%碰撞载人、无人占用10分钟后归位。当前r12已包含个人资料与导航修改，双人车规则与验证详见《双人自行车-20261105.md》。

## 自行车外观重绘

当前 r13 为城市自行车的新外观，国内静态入口同步至 static-r13。此次仅更新绘图，服务端、地图与依赖校验相同，未重启在线游戏服务。发布脚本位于 `output/bicycle-redesign-20261105/deploy-r13.sh`，设计和验证见《自行车外观重绘-20261105.md》。

## 骑行抖动与延迟提醒

当前r14修复乘客坐标交替覆盖、后座转向和延迟纠正引起的抖动，增加应用层延迟测量与按来源提示。国内静态入口同步至static-r14，具体阈值、验证和发布校验见《双人骑行抖动与延迟提醒-20261105.md》，发布脚本为 output/bike-latency-20261105/deploy-r14.sh。

## 二食堂楼梯位置更新

当前r15将原东側楼梯移到用户标注的北側，并同步三层位置、落点和连接通道。国内静态入口同步至static-r15，更新需重启游戏服务读取新室内数据；位置和验证见《二食堂北侧楼梯位置校正-20261105.md》。

## 稀有鱼广播更新（当前版本）

当前源站为 `campus-20261105-r16`，国内静态入口为 `static-r16`，新增星河龙鱼与翡翠鳜王成功上鱼后的全服顶部公告。服务端、shared 协议与前端同步发布，保留前述骑行与楼梯更新。

发布脚本在 `output/rare-fish-banner-20261105/deploy-r16.sh` 和 `deploy-static-r16.sh`，均校验归档 SHA256，源站另校验 71 个发布文件。源站归档 SHA256 为 `5ea633d0eeced7eb8160cd468b9a717afee87be0c10b9345251adc63dcac501e`，国内纯静态归档为 `c2542bc92b3dceefc9031b37c7bee19d36809aa2db4eb0d8a17d3f1ba40f4a20`。前端脚本为 `index-jt7cZzmR.js`，样式为 `index-C6nX_Uhe.css`。

激活前创建在线数据库快照 `cziu-20261106T081328143010Z.db`（名称使用 UTC）。部署后只读检查 131 个已有账号，数据库 quick_check 为 `ok`，两个正式入口 HTTPS、API 与 WebSocket 均正常，国内实时连接仍指向原域名。正式验收只以游客访问，没有登记测试账号或发送测试公告。已打开的旧页面需刷新。具体功能、修改文件和测试见《稀有鱼全服广播-20261105.md》。

## 客户端错误与渲染兼容（当前 r17）

当前源站 `campus-20261106-r17`、国内 `static-r17`。修复部分设备 WebGL 初始化失败后卡住的问题，增加帧缓冲预检、缓冲像素限制和 Canvas 恢复；减少静态纹理像素回读。自动错误上报与后台增加页面版本、渲染模式、来源分类，旧记录仍保留。

新前端为 `index-aP9KvDR_.js`。发布脚本及校验在 `output/client-errors-20261106/`。在线数据库备份 `cziu-20261106T121439669801Z.db` 完成；两个入口游客检查、API/WSS 与数据库完整性正常，部署后 139 个账号保留。具体错误统计、验证范围和限制见《客户端错误复核与渲染兼容-20261106.md》。

## 苹果 Safari 行走重载（当前 r18）

当前静态代码为源站 `campus-20261106-r18`、国内 `static-r18`，脚本 `index-Ssl4vb71.js`。iOS 默认使用内存较低的 Canvas 配置，减少静态像素副本与移出视野缓存，教学楼 A 和实训 A 改为预绘制图片分片加载，运行时图形故障不再自动整页重载。

本次服务端和共享协议与 r17 相同，主服务未重启，在线连接保留。备份 `cziu-20261106T131008803357Z.db` 完成，143 个账号、数据库 quick_check 正常。素材在 `campus/baked-buildings/`；修改这些建筑的地图后需执行 `node --import tsx tools/mapgen/bake_buildings.mts` 并重新构建，打包器会检查素材是否过期。部署及验收见《苹果Safari行走重载修复-20261106.md》。

## 浏览器缩放手势（当前 r19）

当前源站 `campus-20261106-r19`、国内静态 `static-r19`，脚本 `index-B5fgUp5u.js`、样式 `index-CnUOJgKX.css`。限制页面双击和原生捏合缩放，保留游戏视野及地图缩放，手机表单字号调整为 16px。只更新前端，未重启主服务。发布差量、完整归档、回退基线 r18 和验证见《浏览器手势缩放限制-20261106.md》。

## 果子乐队（当前 r20）

源站 `campus-20261106-r20`、国内 `static-r20`，新脚本 `index-kmJR2w3p.js`。下沉式音乐广场东侧舞台新增五人朝西的果子乐队、招牌与设备，侧脸按反馈重新绘制。当前仅更新前端入口和 JS，服务端继续运行，地图沿用经核对的 r19 基线。可发布完整包为 `output/guozi-band-20261106/release-r20-final.tar.gz`，实现与验证见《果子乐队舞台-20261106.md》。

当前已继续更新至 `campus-20261106-r21`／`static-r21`，脚本 `index-wFHSij2C.js`：键盘移近、手臂弯曲，白键前端朝人物，黑键根部和控制面板在远侧。最终完整包 `output/guozi-band-20261106/release-r21.tar.gz`，主服务未重启，具体校验与验收限制见同一功能文档的 r21 记录。

## 果子乐队音乐管理（当前 r22）

源站 `campus-20261106-r22`、国内 `static-r22`，脚本 `index-DXLqjHQY.js`、样式 `index-D1kKhasy.css`。增加管理员审核队长、队长审核成员、MP3 歌单与昼间同步播放、距离衰减和背景音乐避让。服务端已重启读取新逻辑，自动建立 band 表，上传文件保存在共享 `/srv/czcit/shared/data/band-music`。源站安装 ffprobe，两入口上传路由单独放行 20m。

最终完整归档 `output/band-music-20261106/release-r22-final2.tar.gz`，SHA256 `71c8c190ad6982b9d27e7f1ea06b0eb4ebd657010040eb2d35145e0f6fe6dee9`。源站部署使用此前上传的 final 基包加 `ui-fix-r22.tar.gz`，按 final2 的 920 文件清单验证；国内使用 3 文件差量 `static-delta-r22.tar.gz`，SHA256 `2551be9ee59fb52e63560d0887b7833ea925f98ac6361295231f9d1f64a12fa4`，原地图和背景音乐保留。

激活前数据库备份 `cziu-20261106T165920553891Z.db` 完成；149 个账号、数据库 quick_check 为 ok，正式队长／成员／歌单为空。新音频文件应单独备份，原 SQLite 备份不包含歌曲。操作与验收见《果子乐队演出与歌单-20261106.md》。

## 管理员歌单与乐评（当前 r23）

当前源站 `campus-20261106-r23`、国内 `static-r23`，脚本 `index-8cLVowBk.js`。管理员可直接上传和控制曲目；玩家可赞／踩／评价，后台能隐藏／恢复评价。新增 band_votes 和 band_comments 表；两入口管理员 MP3 上传路由放行 20m。920 文件清单验证，发布前数据库备份并重启主服务，健康失败自动回退。

完整可发布包为 `output/band-music-20261106/release-r23.tar.gz`，SHA256 `c644651f8cacad8ba52e5aa08fa2dc9c7762d90ecc880f425efef0c6e6379fe9`，隔离发布工作区继续保留 r21 地图和原背景音乐，未包含本机独立农场工作。详见《果子乐队演出与歌单-20261106.md》r23 说明。

## 乐队悬浮条移除（当前 r24）

源站 `campus-20261106-r24`、国内 `static-r24`，脚本 `index-CqX4kdXd.js`、样式 `index-CZZ8pn_S.css`。删除用户指出的多余乐队悬浮提示，舞台 E 键和校园菜单继续可用。仅三项前端构建文件变化，主服务未重启；完整包与发布记录在 `output/band-notice-removal-20261106/`，功能记录见《果子乐队演出与歌单-20261106.md》r24。

## 管理员演出时间段（当前 r25）

源站 `campus-20261106-r25`、国内 `static-r25`，脚本 `index-BjiTSsL8.js`。后台果子乐队可设置每日开始／结束时间，按北京时间支持跨午夜，默认 08:00–18:00。新增数据库字段自动迁移；保存立即同步到服务端播放时钟、玩家面板和播放器。发布时间前备份 `cziu-20261106T182858796934Z.db`，服务重启正常，149 个账号和 1 首已有音乐保留，数据库 quick_check 为 ok。

仅发布已验证的乐队改动，基线仍为 r24，原工作区并行农场代码未包含。归档与脚本位于 `output/band-schedule-20261106/`，详见《果子乐队演出与歌单-20261106.md》r25。两入口 HTTPS 页面及 API 正常，国内实时连接仍指向 `wss://czcit.online/campus/ws`。已打开的游戏和管理后台刷新后使用新功能。

## 宿舍室内（当前 r26）

源站 `campus-20261106-r26`、国内 `static-r26`，脚本 `index-LQLqz7k7.js`。新增 1–6、8–12 号共 11 栋七层室内、上下铺及联机躺卧动作，留学生公寓与青教公寓未新增室内。严格从 r25 基线隔离移植，农场代码和入口未发布，室外 `campus.json`／`campus.bin` 与 r25 一致。

发布目录 `output/dorm-release-20261106/release-workspace`；完整包、差量、SHA256、脚本和验证见《宿舍室内.md》上线记录。部署前在线备份 `cziu-20261107T064318952271Z.db`，重启后健康检查正常，154 个账号及 1 首歌曲保留、quick_check 为 ok，正式库无农场表。两入口浏览器检查新脚本、宿舍进出、API 与 WebSocket 通过。当前主发布基线为 r26，后续发布需保留本次宿舍改动。

## 学生宿舍房号共建（当前 r27）

源站 `campus-20261106-r27`、国内 `static-r27`，脚本 `index-KfLUcEFw.js`、样式 `index-DzyAkYEE.css`。校园认证玩家可在学生宿舍内填写／修改三位数字房号，功能房间保持原名；加入 `dorm_room_numbers`、`dorm_room_number_history` 两张表，原地图与宿舍几何不变。发布前备份 `cziu-20261107T071942164903Z.db`，154 个账号及已有歌曲保留，quick_check 为 ok，农场仍未发布。

当前发布基线目录为 `output/dorm-numbering-20261106/release-workspace`，完整包为其父目录的 `release-r27-final2.tar.gz`。后续发布必须保留本轮房号功能。细节、哈希、测试、界面截图见《宿舍房号共建-20261106.md》。

## 室内移动遮罩白缝（当前 r28）

源站 `campus-20261106-r28`、国内 `static-r28`，脚本 `index-DEUjpyeB.js`，样式沿用 r27。室内外明暗遮罩从图片与四块矩形拼接改为连续遮罩，修复 Canvas 非整数缩放下移动时的亮缝和重叠暗边。

仅前端首页与 JS 两文件差量，服务、共享规则和地图均与 r27 一致，主服务未重启，农场未上线。当前隔离发布目录 `output/interior-seam-20261106/release-workspace`，完整归档为其父目录 `release-r28.tar.gz`。主站浏览器验收通过，国内服务器静态清单／HTTPS 校验成功；本机直连国内 IP 暂时连接关闭，未完成该入口浏览器复测。实现、对照测试、限制和哈希见《室内移动白缝修复-20261106.md》。

## 乐队演出音符气泡（当前 r29）

源站 `campus-20261106-r29`、国内 `static-r29`，脚本 `index--HWTk6eC.js`，样式沿用 r28。实际演出时主唱头顶出现像素音符气泡，暂停、休息时段、室内、离开视野或断线时隐藏。

仅首页和 JS 两文件差量，主服务未重启，农场未发布。当前隔离发布目录 `output/band-note-20261106/release-workspace`，完整包在其父目录 `release-r29.tar.gz`。实现、检查与哈希见《果子乐队舞台-20261106.md》r29 记录。

## 宿舍公共卫生间（当前 r30）

源站 `campus-20261106-r30`、国内 `static-r30`，脚本 `index-Db__EsLb.js`。154 间宿舍厕所统一配置隔间蹲坑和洗手池、不分男女，原地图、房间 ID 和玩家编号不变。此次 shared 家具碰撞规则更新，备份数据库 `cziu-20261107T103802526499Z.db` 后重启游戏服务；154 个账号、已有音乐和房号数据保留，quick_check 为 ok，农场未上线。

当前发布基线 `output/dorm-washrooms-20261106/release-workspace`，完整包为其父目录 `release-r30.tar.gz`。主站与国内入口新脚本、联机、厕所设施及室内移动均通过浏览器验收。实现、统计、检查与哈希见《宿舍公共卫生间完善-20261106.md》。已打开旧页面需要刷新。

## 室内外鼠标悬浮标签（当前 r31）

源站 `campus-20261106-r31`、国内 `static-r31`，脚本 `index-CVffVnM9.js`。修复合并建筑使用主 ID 导致 12 号误显示 10 号等问题；室外按实际分栋识别，室内限定当前楼层、展示房间名称或玩家填写房号，点击信息一致。

仅首页和 JS 两文件差量，服务未重启，地图和玩家房号不变，农场未发布。主站、国内入口浏览器已验证室外 12 号、室内走廊与点击卡片。当前隔离发布基线 `output/hover-labels-20261107/release-workspace`，完整包在父目录 `release-r31.tar.gz`。原因、源码文件、检查与哈希见《室内外鼠标悬浮标签修复-20261107.md》。

## 乐队音频加载与同步（r32／当前 r33）

源站 `campus-20261106-r33`、国内 `static-r33`，脚本 `index-BBU0-Zv3.js`。保留原全服唯一歌单时钟，修复 CDN 不返回 Range 片段、缓冲期间重复 seek、首次加载过晚和 stalled 错误静音；加上临近舞台静默准备、网络时钟校准和手势解锁。仅前端两文件差量，游戏服务未重启，农场未发布。

CDN 站点 42460 置顶音频目录 `/campus/api/band/audio/` 分片回源规则；两台 Nginx 对该目录专门转发 Range／If-Range，并保留可缓存音频头，其余动态 API 仍 no-store。Nginx 备份文件名后缀为 `.before-band-range-20261107`。实际 206／Content-Range／1024 bytes 验证通过。

当前隔离基线 `output/band-audio-20261107/release-workspace`，最终完整包 `release-r33.tar.gz`。原因、性能实测、验证限制、配置和哈希详见《乐队入场延迟与全服同步-20261107.md》。所有已打开页面应刷新到新播放器。

## 寻路绕障（当前 r34）

源站 `campus-20261107-r34`、国内 `static-r34`，脚本 `index-BrkqcYVH.js`。修复室外路径简化擦过障碍、起终点穿墙连接、点击行走提前切角和低帧率越过拐点；碰撞改变后更新活动路线。源站仅寻路源码、首页、JS 三文件差量；国内仅首页和 JS。游戏服务未重启，农场未发布。

当前隔离基线 `output/navigation-obstacles-20261107/release-workspace`，完整包 `release-r34.tar.gz`。验证结果、源码文件、差量哈希及发布过程见《寻路绕障修复-20261107.md》。已打开页面需刷新。

## 本校学生自动认证（当前 r35）

源站 `campus-20261107-r35`、国内 `static-r35`；JS `index-DIxyu-kN.js`、CSS `index-DdGFwhYy.css`。姓名和学号匹配名单直接认证；不匹配时由玩家选择是否转人工。注册引导和账号页补认证共用表单。

私有名单含 7473 名学生，排除原表 338 名教职工；位于源站 `/srv/czcit/shared/data/student-roster.json`，权限 600、所有者 cziu。客户端与国内静态文件不包含名单。服务已备份数据库并重启，启动日志确认载入数量。农场未发布。

当前隔离基线 `output/student-verification-20261107/release-workspace`，完整归档 `release-r35.tar.gz`。详见《本校学生自动认证-20261107.md》。玩家刷新页面即可使用。

## 足球与篮球（r36 / 当前 r37）

源站 `campus-20261107-r36`、国内 `static-r36`；JS `index-CjNvxDpP.js`、CSS `index-CZcTOG9x.css`、Worker `paintWorker-BRRHGg9_.js`。新增足球/篮球练习、个人挑战、1v1 / 2v2 比赛、动作音效、成绩记录和周榜。球架已标在地图上。

新基线 `output/sports-20261107/release-workspace`，完整包 `release-r36.tar.gz`。数据库备份后重启，新增 sports_records / sports_weekly / sports_results 表，已有玩家数据与私有学生名单保留。源站九文件、国内四文件白名单差量，未包含农场。完整规则与测试、发布哈希见《足球篮球首版实现与验收-20261107.md》。已打开页面需刷新。

最终为 `campus-20261107-r37` / `static-r37`，JS `index-B6oNpSrx.js`。修正快速切换球场时接收旧房间状态的问题；仅首页、JS 两文件差量，未再次重启服务。最终完整归档 `release-r37.tar.gz`，隔离工作区沿用 sports-20261107。

## 足球靶心与运动 UI（当前 r38）

当前 `campus-20261107-r38` / `static-r38`，JS `index-BSiGovOm.js`、CSS `index-0dNV6L7w.css`。修复自由练习误用隐藏靶心判定；自由进球 +1，挑战使用可见且与判定一致的高亮靶区。重新整理比分、时间、按钮、蓄力提示与窄屏布局。

基线 `output/sports-target-ui-20261107/release-workspace`，完整包 `release-r38.tar.gz`。备份后重启，源站五文件、国内三文件差量，未发布农场。验证及哈希见《足球靶心判定与运动界面优化-20261107.md》。玩家需要刷新页面。

## 小场球门重绘（当前 r39）

当前 `campus-20261107-r39` / `static-r39`，JS `index-CAOnsFDp.js`、Worker `paintWorker-C2LAtiZG.js`。小场改为南北 44×28 米，重画完整门框、侧网和后网兜；门口 `(204,533)` / `(204,577)`，球架移到 `(221,555)`。进球规则与新门线共用坐标。

当前隔离基线 `output/football-goals-20261107/release-workspace`，完整包 `release-r39.tar.gz`。备份后重启，农场未发布。两入口渲染、健康与联机验证通过，双人进球本地验收通过。详见《小场足球球门重绘-20261107.md》。页面需刷新。

## 篮球距离难度（当前 r40）

当前 `campus-20261107-r40` / `static-r40`，JS `index-DbzO8kYU.js`。篮球投篮距离 2–12 米连续调整：进度走满 1500–800ms，站稳无干扰命中区宽度 36%–10%；共享规则同步前端与服务器，显示距离提示。足球规则保持原值。

当前隔离基线 `output/basketball-distance-20261107/release-workspace`，完整包 `release-r40.tar.gz`。备份后重启，源站四文件、国内两文件白名单差量，农场未发布。规则与测试、哈希见《篮球投篮距离难度-20261107.md》。页面需刷新。

## 钓鱼输入响应与材料倒计时（当前 r41）

JS `index-cVb_uM2S.js`、CSS `index-g4ywIIWG.css`。收放线立即显示并与权威状态校正，修正输入切换积分和多输入来源释放；四个材料点名称下增加个人 60 秒冷却倒计时、可领取和登录提示。

基线 `output/fishing-response-20261107/release-workspace`，完整包 `release-r41.tar.gz`。源站五文件、国内三文件白名单差量，农场未发布。详见《钓鱼操作响应与材料冷却-20261107.md》。页面需刷新。

源站 `campus-20261107-r41`、国内 `static-r41` 已激活；数据库备份后重启，健康和学生名单加载检查通过。两入口浏览器核对新版本、材料点提示和无 CSS 延迟通过。

## 食堂评价与钓鱼画面（当前 r44）

r42 / r43 已上线食堂按店铺评分、楼层筛选、店铺补充审核、满意度榜、评价 IP 属地。见《食堂店铺评价与满意度榜-20261107.md》。

2026-11-08，r44 仅前端三文件差量：鱼竿/线轮/鱼线/浮漂重绘，四向握竿动作，桌面与手机钓鱼控件打磨。源站 `/srv/czcit/releases/campus-20261108-r44`，国内 `/srv/czcit-accel/releases/static-r44`；JS `index-BMXLK4hq.js`、CSS `index-BYd9Doac.css`，Worker 保留。

当前隔离基线 `output/fishing-art-20261108/release-workspace`，完整归档 `release-r44.tar.gz`。没有重启游戏服务，没有改玩法/数据库，未发布农场。详见《钓鱼鱼具与操作界面打磨-20261108.md》。

## 工互大楼办公室与座位（当前 r45）

2026-11-08：1010 补齐 12 张桌、长桌避让两处门口；全楼办公桌和电脑桌改为人坐西侧朝东，配套可坐椅子与侧坐帧，触屏房间卡片增加落座按钮。几何只更新 gyhlw 的家具，其它楼宇保持原值。

源站 `/srv/czcit/releases/campus-20261108-r45`，国内 `/srv/czcit-accel/releases/static-r45`；JS `index-9KWmDwBG.js`，CSS 保留。因家具占地变化，备份数据库后重启源站同步碰撞；私有学生名单正常，农场未上线。

当前隔离源码 `output/gyhlw-office-20261108/release-workspace`，完整包 `release-r45.tar.gz`。验收见《工互大楼1010办公桌与座位-20261108.md》。

## 非公寓公共厕所（当前 r46）

2026-11-08：159 间已开放非公寓厕所重绘，男女／独立 WC 分类、独立隔间、洗手台、挡板小便池与设施卡片；门牌最终为纯文字「男」「女」「WC」。公寓 77 层全部家具与 r45 一致，其余房间、地图 JSON、剧情引用保持原值。七不思议 20 组回归和寻路通过。

源站 `campus-20261108-r46`、国内 `static-r46`。JS `index-DBgIv2J0.js`，CSS 保留 `index-BYd9Doac.css`。洁具碰撞更新需源站重启；发布前完成数据库备份，7473 条私有名单加载正常，农场未上线。

当前隔离基线 `output/campus-washrooms-20261108/release-workspace`，完整包 `release-r46.tar.gz`。详见《非公寓公共厕所重绘-20261108.md》。
