# Zicode Studio 视觉创作中心

[开发计划](docs/PLAN.md) · [跨机交接](docs/HANDOFF.md) · [开放事项](https://github.com/ax2/zicode-studio-visual-assets/issues) · [待评审改动](https://github.com/ax2/zicode-studio-visual-assets/pulls)

Studio SDK 1.0 应用，独立开发素材库和创作界面。桌面端从 [GitHub Releases](https://github.com/ax2/zicode-studio-visual-assets/releases) 集成版本化源码。

## 本地调试

视觉中心可以在本仓库独立开发和验证，无需启动桌面端或其他子应用。使用 Node 22 和 Bun 1.4.3，在仓库根目录运行以下命令并打开 Vite 打印的本机地址。建议内存模式用 5194，原生模式用 5184。端口已占用时请另选空闲端口，保留现有服务。

```sh
bun install --frozen-lockfile
bun run dev --port 5194 --strictPort
```

内存模式可热更新，刷新页面后重置。用示例或本地 PNG、JPEG、WebP 测试导入、标签、检索、合集及创作方案。调试模式只处理缩略预览，重复判断基于预览内容。相同预览不代表原文件相同。请使用测试素材。

原生模式使用 Rust stable 和 SQLite，需要本机 C++ 构建工具。将 `STUDIO_VISUAL_ASSETS_DEV_DIR` 指向专用测试目录，数据保存在其 visual-assets-sandbox 子目录内。重启可复查数据。若系统限制临时目录写入，设置 `STUDIO_VISUAL_TEST_DIR` 到可写的测试目录。

```powershell
$env:STUDIO_VISUAL_ASSETS_DEV_DIR = Join-Path $PWD '.cache/gallery-demo'
cargo build --locked --manifest-path native/Cargo.toml
bun run dev --mode native --port 5184 --strictPort
```

开发服务仅绑定回环地址。调试不需要 Studio、云账号或 API 密钥。创作方案仅供离线预览，不会上传素材或调用收费模型。真实文件夹接入、备份、模型服务、生成和原件导出需要在桌面端验收。

## 验证与发布

```sh
bun run verify
bun run test:native
bun run smoke:native
```

verify 执行类型检查、前端测试、构建和源码打包，需要 Git 提交。原生冒烟测试启动隔离服务并检查持久化、检索、标签和访问边界。

### 在独立应用核对联系表

在内存或 SQLite 模式打开「素材与图库 → 制作联系表」。按顺序勾选山影、海湾、晨光，先预览，再把山影后移一位。也可聚焦列表里的按钮并按 Alt + ↓。旧预览应立即消失。重新预览，核对 1 海湾、2 山影、3 晨光，取消下载后可继续使用同一份预览。确认下载会生成仅带编号的 PNG。独立模式用缩略图生成并核对 PNG，桌面端沿用原件预览与另存为协议。

### 筛选完整的重复报告

在内存模式打开 [重复报告示例](http://127.0.0.1:5194/?demo=duplicates)，进入「素材与图库 → 核对重复图片 → 核对缩略图」。示例包含 21 组、92 项，来源和离线状态为模拟数据。扫描完成后输入 Coast、离线盘或蓝调，可以直接找到第 21 组的最后一项。展开后该项排在最前，可继续查看同组其余 51 项。改选「可用副本」检查空结果，清空筛选可恢复整份报告。

### 离线复查图库检索

- 运行 `bun run dev:native`，进入「素材与图库 → 语义检索」。输入「海湾」并按回车，在本机检索整个图库。可给「山影」添加标签「海湾」，再查一次应能同时看到两张图。内存模式没有 SQLite 排序能力，不显示这个入口。
- 在具备模型检索能力的宿主中，默认仍在本机检索。载入列表并选择模型后，按钮才变为「确认模型检索」。切回「仅在本机检索」即可直接用原词查找。
- 展开「结果显示耗时」查看本机排序往返。总耗时从本次提交到结果列表或空状态写入页面，包含宿主往返，不包括后续选图和缩略图解码。模型请求往返包含等待确认的时间，无法据此推算模型服务耗时。本机重试只计本次操作。
- 运行 `bun run test src/visualAssets.test.tsx src/duplicateFilter.test.tsx src/semanticSearch.test.tsx`。用合成数据检查修改文件名后点击标签、切换集合与重复筛选、清空搜索，以及语义检索取消、排序失败和本地重试。语义扩词使用固定响应。
- 运行 `bun run smoke:native`。先用两条记录检查「设备巡检记录」这段模拟提取文字。添加人工标签前、添加后、移除后，标签筛选和本地排序分别命中 0、1、0 条，文件名搜索始终为 0。再扩至 8 条合成记录，用「云海、日出、海湾、账单、天空」和一个负例核对多条命中、同名、文件名与标签混合排序。所有记录共用一张微型 PNG。脚本输出结果 ID 和本机请求往返毫秒数，包含开发服务和响应解析，不包含界面渲染。

图库按文件名片段和完整人工标签筛选。本地语义排序还会匹配已保存的预览标签和已采纳的模型标签。OCR 提取结果不会自动进入图库全文索引。上述测试不运行 OCR，也不验证真实图库的标注质量。

### 用模拟目录复核批量引用

在内存模式打开 [模拟目录](http://127.0.0.1:5194/?demo=relink)，进入「素材与图库 → 批量重新连接原件 → 选择新位置的图片」。山影有一个候选，海湾有两个，晨光存在同名冲突，晨光副本没有匹配项。选好前两张，切至同名冲突，核对确认按钮包含隐藏的两项。取消再预览，路径应保持原样。确认更新后再次预览，只应变更选中的路径。候选按示例图片内容匹配，故意保留一份名称不符的备份。目录与授权仅为内存模拟，刷新页面重置。

### 与桌面端集成

在 package.json 递增版本并将变更提交到 main，推送对应的 vX.Y.Z 标签。Windows CI 通过后发布 `studio-visual-assets.json`。快照包含 src 下的应用代码和测试、明确列出的 Rust 业务模块、两份样式和中文翻译。SDK、调试宿主、本地数据库和构建产物不进入快照。添加模块时同步检查 scripts/pack.mjs 和桌面端的路径规则。

标签发布要求工作树干净，包小于 8 MiB 且最多 500 个文件。[Studio 主仓库](https://github.com/ax2/zicode-studio-desktop) 按子应用分别提出升级 PR，校验快照并运行回归。桌面构建只恢复已合入锁文件的版本。本仓开发分支和本地调试数据不参与桌面发版。详见[交付流程](https://github.com/ax2/zicode-studio-desktop/blob/main/docs/studio-apps.md)。

## 离线复核双会话配方

启动内存模式后，打开[双会话配方](http://127.0.0.1:5194/?demo=recipes)。如果使用其他端口，请保留地址末尾的 `?demo=recipes`。两个编辑器只在本页共享合成版本记录。刷新或切换语言会重置记录和草稿。此入口不读取图库，不连接模型。原生模式忽略该参数。

1. 在 A、B 中分别展开「生成配方」，都选择「河岸」。在 A 修改提示词，先不保存。
2. 在 B 改为身份版本 2、参考集「傍晚 · 10」，修改提示词，将参数改为 `{"seed":9223372036854775807}` 并保存。
3. 在 A 保存，应提示版本已变化。旧草稿仍在，保存按钮禁用。分别查看第 1、2 版，核对身份、参考集和完整种子文本。
4. 确认不再需要旧草稿后，在 A 载入最新版。再次编辑并保存应得到第 3 版。刷新后只有初始的第 1 版。

## 单独运行和升级 SDK

在本仓库使用 Node 22、Bun 1.4.3、Git 和 curl。运行 `bun install --frozen-lockfile` 时从 [Studio SDK](https://github.com/ax2/zicode-studio-sdk) 的正式发布包按锁恢复，无需桌面源码或相邻工作目录。

- `bun run dev` 启动[内存模式](http://127.0.0.1:5194/)。在 `src/` 设置断点，开发宿主位于 `dev/`。
- `bun run dev:native` 启动[独立 Rust 服务](http://127.0.0.1:5184/)。服务只监听本机。按 Ctrl+C 停止。操作系统的窗口和授权仍需在桌面验收。
- 切换分支后可运行 `bun run sdk:restore`。通过 `bun run sdk:verify` 检查文件，通过 `bun run verify` 验证应用。首次离线恢复可用环境变量 `STUDIO_SDK_ARCHIVE` 指定对应版本的 `studio-sdk.json`。摘要和版本检查仍会执行。

[使用清单](studio-sdk.files.json)中的路径都由[版本锁](studio-sdk.lock.json)管理。请在 SDK 仓库修改共享模块，本地编辑会阻止覆盖。[自动升级](.github/workflows/studio-sdk.yml)每六小时检查正式版，兼容升级只修改 SDK 锁，检查通过后合并。应用包声明接口版本 `1.0.0`，不包含 SDK 源码。更新 SDK 不会发布应用或桌面安装包。

## Studio 共享设置

独立调试与本地运行默认使用本机 Studio 的 programming 场景，可用 ZICODE_STUDIO_SCENE 指定场景，ZICODE_STUDIO_SETTINGS_ROOT 指向隔离配置的 system 目录。刷新页面读取主题和语言，显式语言参数优先。“Studio 设置”按需读取可用模型、默认模型和本应用选择。只读，不传递密钥，不改变离线样例或真实发送权限。旧版只能显示已保存的模型引用。
