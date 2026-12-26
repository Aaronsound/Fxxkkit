# 版本说明

## [v0.4.0](https://github.com/Aaronsound/Fxxkkit/releases/tag/v0.4.0) · 连续处理、树形搜索与临时窗口

把 Base64 编码的接口响应粘贴进极简模式，按 Enter 解码，再点「JSON 格式化」就能切到树形视图。点「上一步」可以返回解码前的输入，多步处理后也能一键回到原文。

### 新功能

- **连续处理**　开启粘贴自动识别后，结果区会按内容推荐下一步。URL 解码后可以直接提取查询参数，再转到 JSON 工具。
- **JSON 和 XML**　树形视图可搜索键名或值、全部展开或折叠。JSON 支持按键名递归排序、展开字符串里的 JSON。XML 可复制 XPath、节点值或整段节点。格式错误可直接定位到对应行。
- **保存文件**　极简模式按 `⌘S` 或 `Ctrl+S` 保存完整结果，沿用原文件主名并匹配扩展名。Markdown 支持保存、另存为。桌面版再次保存前会检查目标文件是否已被外部修改。
- **管理窗口**　拖动侧栏调整顺序，右键复制窗口或关闭其他窗口。一次拖入多个文件可分别打开，拖入两份 JSON 可直接对比。
- **临时窗口**　点「新建窗口」旁的箭头即可创建。侧栏不展示原文或文件名，临时内容不写入草稿，关闭后无法恢复。
- **密码库**　导入前预览新增、相同和变更的账号，默认保留本机版本，可逐条改用备份。闲置锁定默认 5 分钟。复制密码后自动清除默认关闭，可选 15、30 或 60 秒。

### 修复与改进

- 重新计算和取消任务时，防止复制、保存或回填过期结果。重复选择当前操作也能正常执行。
- 大段内容粘贴后切换窗口，返回时会继续识别。手动选定 JSON 压缩等操作后，粘贴同类内容会保留选择。
- 清空输入后 5 秒内可点「撤销」或按 `⌘Z` / `Ctrl+Z` 恢复全文，包括分段显示的内容。
- 「将结果用作输入」遵循自动识别设置。开启识别但未匹配到操作时，会等待手动选择。

### 安装与升级

升级前请保存重要文档并完全退出旧版。桌面版沿用已有的设置、草稿和密码库。普通窗口默认会在本机明文保存草稿和处理步骤，处理敏感内容时请先新建临时窗口。

| 平台 | 安装包 |
| --- | --- |
| macOS · Apple 芯片 | [Fxxkkit-0.4.0-macOS-arm64.dmg](https://github.com/Aaronsound/Fxxkkit/releases/download/v0.4.0/Fxxkkit-0.4.0-macOS-arm64.dmg) |
| macOS · Intel | [Fxxkkit-0.4.0-macOS-x64.dmg](https://github.com/Aaronsound/Fxxkkit/releases/download/v0.4.0/Fxxkkit-0.4.0-macOS-x64.dmg) |
| Windows · x64 | [Fxxkkit-0.4.0-Windows-x64-Setup.exe](https://github.com/Aaronsound/Fxxkkit/releases/download/v0.4.0/Fxxkkit-0.4.0-Windows-x64-Setup.exe) |

两个 macOS 版本均已通过桌面测试，使用本地临时签名，未经 Apple 公证。Windows 安装包未签名，已解包核对，尚未在 Windows 实机运行。

[下载 SHA-256 校验文件](https://github.com/Aaronsound/Fxxkkit/releases/download/v0.4.0/SHA256SUMS-0.4.0.txt) · [查看 v0.3.8 以来的全部变更](https://github.com/Aaronsound/Fxxkkit/compare/v0.3.8...v0.4.0)

## [v0.3.8](https://github.com/Aaronsound/Fxxkkit/releases/tag/v0.3.8) · 新图标与名称更新

应用、菜单和安装包统一使用 Fxxkkit 名称。图标换用手绘笔触，保留已有的本地设置、草稿和密码库。
