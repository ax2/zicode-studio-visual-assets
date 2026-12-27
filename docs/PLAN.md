# 视觉中心开发计划

[实时 Issue](https://github.com/ax2/zicode-studio-visual-assets/issues) · [开放 PR](https://github.com/ax2/zicode-studio-visual-assets/pulls) · [仓库里程碑](https://github.com/ax2/zicode-studio-visual-assets/milestones) · [Project #4](https://github.com/users/ax2/projects/4) · [跨机交接](HANDOFF.md)

本仓负责图库、导入预检、标签、集合、创作选图、角色与配方的界面和独立调试。桌面提供系统选取、多文件授权、生成任务、模型连接和导出能力。

## 开发顺序

1. **图库操作连续性**　优先复核 [#41](https://github.com/ax2/zicode-studio-visual-assets/issues/41) 不同图片的标签草稿和 [#42](https://github.com/ax2/zicode-studio-visual-assets/issues/42) 未提交的筛选条件。继续检查导入结果、重定位、重复图片、联系表顺序、缩略图和集合。
2. **创作与配方**　区分同名参考图，保留不同风格的描述。核对并发保存、切换审阅版本、迟到回执、重复确认与窄窗布局。
3. **专项验证**　多图检索与 OCR 需要有使用许可的样本。模型生成、人物来源、费用和引擎交付分别保留真实验收条件。十万与百万真实图库仍在暂缓池。

## 工作清单

以下为 2026-12-27 的交接快照。接手时先查看[按最近更新排序的开放事项](https://github.com/ax2/zicode-studio-visual-assets/issues?q=is%3Aissue+is%3Aopen+sort%3Aupdated-desc)。保留每项的验收要求、原始评论和 GitHub 依赖。

| Issue | 工作内容 | 交接时状态 |
| --- | --- | --- |
| [#1](https://github.com/ax2/zicode-studio-visual-assets/issues/1) | 视觉资产中心：核心业务与长期能力路线图 | 开发中 |
| [#2](https://github.com/ax2/zicode-studio-visual-assets/issues/2) | 游戏资产生成：模板、质量审核与引擎交付 | 受阻 |
| [#3](https://github.com/ax2/zicode-studio-visual-assets/issues/3) | 图库支撑：十万真实文件、离线盘与保留策略 | 暂缓 |
| [#4](https://github.com/ax2/zicode-studio-visual-assets/issues/4) | 角色与生成配方：真实后端、参考版本和成本核对 | 受阻 |
| [#5](https://github.com/ax2/zicode-studio-visual-assets/issues/5) | 小说人物草案：模型审核UI、增量与来源 | 受阻 |
| [#6](https://github.com/ax2/zicode-studio-visual-assets/issues/6) | 百万真实资产与高级格式生产验证 | 暂缓 |
| [#7](https://github.com/ax2/zicode-studio-visual-assets/issues/7) | 图库检索专项：界面端到端延迟、多图质量与 OCR 覆盖 | 受阻 |
| [#21](https://github.com/ax2/zicode-studio-visual-assets/issues/21) | 调整联系表的图片顺序并在导出前核对编号 | 待验证 |
| [#22](https://github.com/ax2/zicode-studio-visual-assets/issues/22) | 在重复图片报告中按文件和来源筛选整组结果 | 待验证 |
| [#23](https://github.com/ax2/zicode-studio-visual-assets/issues/23) | 批量重新定位原件时单独核对缺失、同名冲突和多候选项 | 待验证 |
| [#25](https://github.com/ax2/zicode-studio-visual-assets/issues/25) | 创作选图修改检索条件后从首屏重新查找，并能返回上一页 | 待验证 |
| [#26](https://github.com/ax2/zicode-studio-visual-assets/issues/26) | 风格转换切换预设后保留各自编辑的描述 | 待验证 |
| [#27](https://github.com/ax2/zicode-studio-visual-assets/issues/27) | 创作方案核对时按用途区分同名参考图 | 待验证 |
| [#29](https://github.com/ax2/zicode-studio-visual-assets/issues/29) | 保存图片标签前核对增删和输入限制 | 待验证 |
| [#30](https://github.com/ax2/zicode-studio-visual-assets/issues/30) | 图库按名称查找集合并核对单张图片已加入的集合 | 待验证 |
| [#31](https://github.com/ax2/zicode-studio-visual-assets/issues/31) | 批量导入后按结果核对失败、待确认、未处理和重复项 | 待验证 |
| [#32](https://github.com/ax2/zicode-studio-visual-assets/issues/32) | 在图库逐张放大核对当前页已加载的缩略图 | 待验证 |
| [#34](https://github.com/ax2/zicode-studio-visual-assets/issues/34) | 双会话配方测试应等待已批准参考集及身份版本可选 | 待验证 |
| [#35](https://github.com/ax2/zicode-studio-visual-assets/issues/35) | 角色面板遇到图库忙碌会再次发送配方写入和本机生成确认 | 待验证 |
| [#36](https://github.com/ax2/zicode-studio-visual-assets/issues/36) | 切换配方审阅版本时立即撤下旧生成确认，拒绝不符版本 | 待验证 |
| [#37](https://github.com/ax2/zicode-studio-visual-assets/issues/37) | 创建配方的迟到回执会覆盖用户随后切换的配方 | 待验证 |
| [#38](https://github.com/ax2/zicode-studio-visual-assets/issues/38) | 配方编辑器在窄窗中会把提示词标签拆散到相邻输入框旁 | 待验证 |
| [#40](https://github.com/ax2/zicode-studio-visual-assets/issues/40) | 在独立内存模式重现两位编辑者保存同一配方时的版本冲突 | 待验证 |
| [#41](https://github.com/ax2/zicode-studio-visual-assets/issues/41) | 保存一张图的标签后，另一张图未保存的标签草稿消失 | 开发中 |
| [#42](https://github.com/ax2/zicode-studio-visual-assets/issues/42) | 图库文件名或标签尚未重新搜索时仍能按旧条件翻页 | 开发中 |

## 与桌面的边界

按本仓的编号里程碑和实际验收排期。旧里程碑即使与桌面同名也仅用于追溯本仓计划。独立应用和 SDK 自行发布，桌面只集成 GitHub 最新稳定源包。草稿、工作分支和未发布的主线提交留在各自仓库。

- [桌面 #45 · 后台生成与浏览器并行](https://github.com/ax2/zicode-studio-desktop/issues/45)
- [桌面 #49 · Unity 及其他引擎交付](https://github.com/ax2/zicode-studio-desktop/issues/49)
- [桌面 #59 · 供应商拒绝与费用核对](https://github.com/ax2/zicode-studio-desktop/issues/59)
