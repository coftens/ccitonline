# Claude 项目入口

请先阅读并遵循根目录 [AGENTS.md](AGENTS.md)；修改子目录前再阅读其 `AGENTS.md`。

- 长期版本管理规范：[Git协作规范](docs/Git协作规范-20261109.md)。首次克隆运行 `npm run git:setup`，开工运行 `npm run git:doctor`。
- 当前任务是**全剧情打磨**：先读[剧情背景与全量交接](docs/Claude全剧情打磨交接-20261110.md)，再读已更新的[Claude对接任务单](docs/Claude校园玩法对接任务单-20261108.md)。原 C1–C11 校园玩法已整合，不按历史清单重复开发。
- 以包含上述文件的最新 `codex/farming-g05` 为基线，在独立剧情 worktree/分支工作，建议 `C:\www\online-claude-story` / `claude/story-polish`。创建前检查是否存在；保留旧 `C:\www\online-claude` 的分支和未跟踪草稿，不修改 Codex 工作区。
- 已认可底部剧情框、16ms/字快速打字机、空格/点击补全再推进；本轮打磨人物、因果、线索和台词，不重做 UI/经济/农耕功能，不把后续谜底移到客户端。
- 按任务提交，回报基线 SHA、交付 SHA、已执行检查与未完成项。实际分支/目录与文档不符时先只读核对；不要覆盖已有改动以匹配文档。
