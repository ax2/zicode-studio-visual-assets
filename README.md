# Zicode Studio 视觉创作中心

Studio SDK 1.0 应用，独立开发素材库和创作界面。桌面端从 [GitHub Releases](https://github.com/ax2/zicode-studio-visual-assets/releases) 集成版本化源码。

## 本地调试

使用 Node 22 和 Bun 1.4.3，在仓库根目录运行以下命令并打开 Vite 打印的本机地址。

```sh
bun install --frozen-lockfile
bun run dev
```

内存模式可热更新，刷新页面后重置。用示例或本地 PNG、JPEG、WebP 测试导入、标签、检索、合集及创作方案。调试模式只处理缩略预览，重复判断基于预览内容。相同预览不代表原文件相同。请使用测试素材。

`bun run dev:native` 使用 Rust stable 和 SQLite，需要本机 C++ 构建工具。可将 `STUDIO_VISUAL_ASSETS_DEV_DIR` 指向专用测试目录，数据保存在其 visual-assets-sandbox 子目录内。重启可复查数据。若系统限制临时目录写入，设置 `STUDIO_VISUAL_TEST_DIR` 到可写的测试目录。

开发服务仅绑定回环地址。调试不需要 Studio、云账号或 API 密钥。创作方案仅供离线预览，不会上传素材或调用收费模型。真实文件夹接入、备份、模型服务、生成和导出需要在桌面端验收。

## 验证与发布

```sh
bun run verify
bun run test:native
bun run smoke:native
```

verify 执行类型检查、前端测试、构建和源码打包，需要 Git 提交。原生冒烟测试启动隔离服务并检查持久化、检索、标签和访问边界。

在 package.json 递增版本并将变更提交到 main，推送对应的 vX.Y.Z 标签。Windows CI 通过后发布 `studio-visual-assets.json`。快照包含 src 下的应用代码和测试、明确列出的 Rust 业务模块、两份样式和中文翻译。SDK、调试宿主、本地数据库和构建产物不进入快照。添加模块时同步检查 scripts/pack.mjs 和桌面端的路径规则。

[Studio 主仓库](https://github.com/ax2/zicode-studio-desktop) 每六小时检查稳定版，也可手动触发 studio-visual-assets.yml。工作流校验快照、运行回归并提出升级 PR，合并后生效。

桌面仓库按锁文件在构建时恢复应用。定时任务会合并同批发布的升级，所有检查通过后自动合并 PR。标签发布要求工作树干净，包小于 8 MiB 且最多 500 个文件。详见[交付流程](https://github.com/ax2/zicode-studio-desktop/blob/main/docs/studio-apps.md)。
