# M2 父任务客户端依赖快照

本分支在 G08 接层前，以只读方式保存父任务 `C:/www/online-campus-integration` 的 M2 客户端源码差异。源分支 `feat/magma-bed-client`，HEAD `bc159fd`，源工作区当时有尚未提交的6个修改文件与3个新生产文件。

父任务运行状态报告并发限制中断，没有正式客户端提交可摘入。为继续已授权 G08 工作，本分支用 `git diff --output` 获取上述6文件补丁，再在**本工作区**执行 `git apply --3way`，全部干净合入；3个新文件按原字节复制。未编辑、暂存、提交、清理或停止父工作区的文件/服务。

范围仅 `WorldScene.ts`、`farmItemAtlas.ts`、`farmMachineArt.ts`、`FarmMachine.ts`、`Farming.ts`、`FarmFacilitiesLayer.ts`、`farmMagmaBedArt.ts`、`FarmMagmaBed.ts`、`FarmMagmaBed.css`。原修复保留：M2素材与高度映射、输入快照、多触点取消、浮层dispose、成熟采收与料理/采购入口。

此提交是依赖快照，**不替代父任务的 M2 完整验收与最终交付**。父任务恢复后应对照其正式提交正常三方整合，不能用整文件 ours/theirs 覆盖后续 G08 改动。G08 客户端仍待接层时，类型检查会报告其新 kind/库存位置未映射；后续正式 G08 修改补齐，不填假图。
