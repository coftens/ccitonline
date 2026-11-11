# r53 静态发布工具验收

日期：2026-11-11。范围：本地静态包与切换工具，不含权威服务更新、词库安装或实际发布。

- `package_route_release.py` 增加可选 `--release`，默认仍为 r52；包名、清单、嵌入路由与 256 KiB 探测速率文件使用同一版本。
- `deploy_route_release.py` 增加可选 `--release` / `--previous`。上一版本必须是所选角色 releases 下的单目录；检查 current、目标目录、符号链接与残留切换链接后才暂存或切换。
- 源站和国内固定资源 alias 同时保留 r52 / r53；日本现有通配路由不需要修改。成功响应保留 immutable，404 不附带长期缓存头。
- source 暂存复制上一版运行树，仅覆盖 client/dist；静态工具只检查服务存活，不更新、重启或重新加载游戏服务。

执行与结果：

```powershell
python -m py_compile tools/deploy/package_route_release.py tools/deploy/deploy_route_release.py tools/deploy/check_route_release_versions.py
python tools/deploy/check_route_release_versions.py
python tools/deploy/check_route_release.py
git diff --check
npm run git:check
```

Python 语法与新夹具的 Windows 可执行部分通过：r52/r53 实际包、默认 r52 probe 字节、角色参数拒绝、清单/嵌入配置一致性、目标存在/current 不符/逃逸链接/残留链接拒绝、国内与日本真实暂存、旧资源保留、篡改拒绝。夹具使用临时 Git 仓库与临时 releases；健康检查和 systemctl 在激活测试中是替身，不是线上健康验收。

原夹具在 Windows 本机通过 bootstrap、清单拒绝和国内 r52 暂存后，遇到原有 `os.replace` 目录符号链接替换的 WinError 5。独立 QA 在修改前确认同一基线失败。没有用非原子删除替换规避该限制，也不将完整原夹具标记通过。

Windows 新夹具明确跳过 source 的 POSIX `cp -a` 和三个角色的原子切换/故障回退。发布前需要在 Linux 隔离目录运行上述两个 check 脚本；source 新夹具检查运行源码与共享数据链接不变。Nginx 实际语法与 HTTP 缓存头检查由主发布任务执行。

r53 用法（archive/manifest 为同一已验构建）：

```text
python tools/deploy/package_route_release.py output/<新目录> --release r53
python tools/deploy/deploy_route_release.py source stage --release r53 --previous routes-r52 --archive <client-r53.tar.gz> --manifest <client-r53.manifest.json>
python tools/deploy/deploy_route_release.py source activate --release r53 --previous routes-r52
python tools/deploy/deploy_route_release.py domestic stage --release r53 --previous r52 --archive <client-r53.tar.gz> --manifest <client-r53.manifest.json>
python tools/deploy/deploy_route_release.py domestic activate --release r53 --previous r52
python tools/deploy/deploy_route_release.py japan stage --release r53 --previous r52 --archive <client-r53.tar.gz> --manifest <client-r53.manifest.json>
python tools/deploy/deploy_route_release.py japan activate --release r53 --previous r52
```

旧 r52 CLI 和缺少新参数的历史函数夹具保持兼容。运行时更新与词库备份/安装是独立步骤，静态工具不会完成它们。
