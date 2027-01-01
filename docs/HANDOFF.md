# 视觉中心跨机交接

[开发计划](PLAN.md) · [调试与架构说明](../README.md) · [稳定版本](https://github.com/ax2/zicode-studio-visual-assets/releases/latest) · [构建记录](https://github.com/ax2/zicode-studio-visual-assets/actions/workflows/release.yml)

## 从哪里开始

v0.1.6 的整合与正式源包核验见 [#91](https://github.com/ax2/zicode-studio-visual-assets/issues/91)。交付给桌面 v0.8.28 时，使用 GitHub 上已发布的稳定版本和对应的 `studio-visual-assets.json`，核对版本、提交与 SHA-256。SDK 为 1.1.1，源包契约仍为 1.0.0。重点在桌面复核应用切换、图库刷新、同名素材预览与联系表另存、设置往返和模型确认。独立入口和模拟嵌入只使用隔离样例，不能代替真实宿主验收。

2026-12-27 核对的正式版本为 [v0.1.5](https://github.com/ax2/zicode-studio-visual-assets/releases/tag/v0.1.5)，发布提交 [d7c158f72f](https://github.com/ax2/zicode-studio-visual-assets/commit/d7c158f72fcb987bd0625cae4584675f4701303d)。新开发先获取远端 main，再确认对应 Issue 和 PR 的最新提交。复现已发布版本时使用标签。

建议单独开一个视觉中心独立会话。只改本仓，先读 [AGENTS.md](../AGENTS.md) 和 [计划](PLAN.md)。从 [Project #4](https://github.com/users/ax2/projects/4) 按 Repository 筛选 ax2/zicode-studio-visual-assets，核对模块、负责会话、优先级与依赖。无需复制另一台机器的会话、开发缓存或整套桌面仓库。

## Windows 独立启动

准备 Git、GitHub CLI、Node.js 22.13 或更高的 22.x 版本及 Bun 1.4.3。原生调试还需要 Rust stable 与 Visual Studio C++ 构建工具。首次安装需要联网。以下命令适用于空目录。

~~~powershell
git clone --config core.longpaths=true https://github.com/ax2/zicode-studio-visual-assets.git
Set-Location -LiteralPath .\zicode-studio-visual-assets
git status --short --branch
gh issue list -R ax2/zicode-studio-visual-assets --state open --limit 100
gh pr list -R ax2/zicode-studio-visual-assets --state open --limit 100
bun install --frozen-lockfile
bun run dev --port 5194 --strictPort
~~~

若已有检出，先查看本地差异、当前分支和上游，执行 `git fetch origin` 后再选择工作分支。不要覆盖未推送提交。开发入口为 `src/`、`native/` 与 `dev/`。默认访问 [127.0.0.1:5194](http://127.0.0.1:5194/)，以终端实际地址为准。

## 最小验证

使用合成图库，依次检查单图标签草稿、修改搜索后分页、缩略图焦点和两个编辑器写同一配方。原生模式核对 SQLite 重开。

[联合验证回执](https://github.com/ax2/zicode-studio-visual-assets/pull/39#issuecomment-8117745413)覆盖 #24、#28、#33、#39。可用[冻结的联合验收提交](https://github.com/ax2/zicode-studio-visual-assets/commit/d509a6a0d0a4d2db5f504333e2ac1ea4f25fb36c)复现当时的 268 项独立验证。后续工作按各自 PR 和当前主线接续。保留原件、系统多选、真实模型和付费操作边界。

结束调试后按改动范围运行以下检查，记录实际使用的提交、测试数据类型和仍未覆盖的场景。单独运行原生调试可用 `bun run dev:native`。

~~~powershell
bun run verify
bun run test:native
bun run smoke:native
~~~

## 在途分支

下表仅供 2026-12-27 定位分支。先[刷新 PR 列表](https://github.com/ax2/zicode-studio-visual-assets/pulls)，再查看头提交、目标分支、检查与评审结果。目标是其他 PR 时先核对其上游，保留原有分支关系。未合并的改动不随普通 main 检出自动出现。

| PR | 状态 | 开发分支 | 目标 | 头提交 |
| --- | --- | --- | --- | --- |
| [#24](https://github.com/ax2/zicode-studio-visual-assets/pull/24) | 草稿 | codex/visual-827-review | main | da107f7ce |
| [#28](https://github.com/ax2/zicode-studio-visual-assets/pull/28) | 草稿 | codex/visual-827-creation | main | 0ad6a2680 |
| [#33](https://github.com/ax2/zicode-studio-visual-assets/pull/33) | 草稿 | codex/visual-827-library | main | b54d30558 |
| [#39](https://github.com/ax2/zicode-studio-visual-assets/pull/39) | 草稿 | codex/visual-827-recipes | main | daac21a3a |

## 完成交接

将改动、验证和限制记录到本仓对应 Issue，提交到自己的分支。日常开发保持当前版本。正式发布时按 [README](../README.md) 和发布工作流生成带版本与摘要的源包。桌面使用已发布版本，仓库间只交换稳定源包与公开协议。
