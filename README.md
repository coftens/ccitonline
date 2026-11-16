# 像素常信 · CCIT Online

以常州信息职业技术大学校园为背景的多人在线像素游戏。包含校园探索、聊天与互动、自行车、农耕与加工、订单和《第八节课》剧情。

## 版本与代码

当前已上线版本为 **r59**，发布标签 `release/r59-story-props-mobile-perf`。发布内容与实际验证见 [r59 发布记录](docs/validation/r59剧情道具与移动端性能发布-20261114.md)。`main` 保存整合代码，`release/*` 标签保存各次发布位置；工作分支保留开发过程及尚未整合的内容。

仓库包含客户端、服务端、共享协议、正式运行素材、地图数据、工具、测试和项目文档。各工作分支也会同步，未合入分支不代表已经上线。数据库、账号及学生名单、运行上传、密钥、构建物、本机原始素材和验证截图留在本机或服务器，不属于源码仓库。

本机核对时发现的两份未提交源码变体，另存于 `codex/local-code-snapshot-20261114` 分支；该分支用于留存和比较，不作为部署入口。

## 本地运行

准备 Node.js 24、npm 和 Git。服务端使用 Node 内置 SQLite，依赖安装统一在仓库根目录执行：

```sh
git clone https://github.com/coftens/ccitonline.git
cd ccitonline
npm ci
npm run git:setup
```

在两个终端分别启动：

```sh
# 终端一：游戏服务，默认 8787 端口
npm run dev -w @cziu/server
```

```sh
# 终端二：前端，默认 5180 端口
npm run dev
```

打开 `http://localhost:5180/`。前端开发服务器代理 `/campus/ws`、`/campus/api` 和 `/campus/admin` 到本地游戏服务。首次启动会在 `apps/server/data/` 创建本地数据库和管理口令文件；这些文件已经忽略，不要提交。

如需自定义端口，服务端使用 `PORT`，前端使用 `VITE_PORT`，前端代理目标使用 `GAME_PORT`。这些变量需在对应终端的环境中设置。

## 目录

| 路径 | 内容 |
| --- | --- |
| `apps/client/src/` | Phaser 客户端、场景、交互界面与网络 |
| `apps/client/public/` | 正式地图、图像、字体、音乐及素材说明 |
| `apps/server/src/` | 权威游戏规则、WebSocket、HTTP API 与 SQLite 存储 |
| `apps/server/scripts/` | 服务端规则和事务验证 |
| `packages/shared/src/` | 两端共享类型、协议、物品和规则 |
| `data/` | 地图源数据及维护配置 |
| `tools/qa/` | 浏览器流程与针对性验证 |
| `tools/deploy/` | 打包、发布、备份及公网校验工具 |
| `tools/git/` | Git 协作检查、历史检查及备份 |
| `docs/validation/` | 可追踪验收与发布摘要 |

地图运行文件已纳入 `apps/client/public/campus/`，常规开发无需重新生成地图。地图生成器的额外依赖和输入见 [地图工具说明](tools/mapgen/README.md)。

## 常用验证

```sh
npm run typecheck -w @cziu/client
npm run typecheck -w @cziu/server
npm run build
npm run git:test
npm run git:audit
```

前端产物位于 `apps/client/dist/`。生产发布还需要服务端、共享源码、版本资源路由和数据备份；完整流程见 [部署文档](docs/部署-czcit.online.md) 与对应发布记录。

## 参与共创

欢迎通过 Issue 反馈问题、提出玩法建议，并通过 Pull Request 参与开发。加入共创前，请先阅读 [共创者合作及知识产权归属协议](CO_CREATION_AGREEMENT.md)。**在负责人已提供协议全文及重点提示后，主动接受仓库协作者邀请并加入共创，即表示同意相应版本协议；不同意请勿接受邀请。**负责人应在邀请前通过可访问渠道提供全文；已有成员应另行明确确认。请同时阅读 [贡献指南](CONTRIBUTING.md)、[项目规范](AGENTS.md) 和 [Git 协作规范](docs/Git协作规范-20261109.md)。Issue 中提供复现步骤、实际现象、设备与浏览器信息；请勿上传账号、学生名单或管理凭据。

项目包含第三方素材，权利和使用说明按各素材记录分别保留。音乐来源见 [CREDITS](apps/client/public/music/CREDITS.txt)，校园同人素材的说明见 [素材使用回函记录](docs/星露谷素材使用回函与立牌-20261110.md)。仓库没有统一授予第三方素材的再许可。

共创协议 1.2（2026-11-16）约定：PR 中贡献者实际原创且合法享有权利的部分，由负责人和对应贡献者共同享有著作财产权；法院确认泄露侵权或相应违约责任、赔偿实际到账并扣除有凭证的必要固定支出后，净额一半归负责人，另一半由事件发生时已加入的合格共创者平分，排除法院认定的侵权者。具体共有范围、项目使用授权、分配名单及结算依协议第三、十条执行；已有成员须重新确认本版本。
