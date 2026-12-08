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

## 参与贡献

欢迎通过 Issue 反馈问题、提出玩法建议，并通过 Pull Request 贡献代码。请阅读 [贡献指南](CONTRIBUTING.md) 和 [项目规范](AGENTS.md)。提交反馈时，请隐去账号、真实姓名和其他个人信息。

## 开源许可

本项目有权再许可的原创源代码与配套文档采用 [MIT License](LICENSE)。

第三方代码、游戏素材、音乐、字体、地图数据和标识适用各自的授权。使用或再分发前，请查阅相应来源与授权说明。音乐的来源与授权见 [CREDITS](apps/client/public/music/CREDITS.txt)，词库和地理数据的署名及条款见 [词库授权](docs/licenses/Sensitive-lexicon-MIT.txt) 和 [地理数据授权](apps/server/src/geo-data/LICENSE.md)。
