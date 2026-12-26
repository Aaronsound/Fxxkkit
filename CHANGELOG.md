# 版本说明

## [v0.5.0](https://github.com/Aaronsound/Fxxkkit/releases/tag/v0.5.0) · JSON 按字段对比、树形编辑与窗口恢复

两次接口响应中的订单顺序变了，也能按 `id` 找出真正变动的字段。在树形视图中输入 `$.orders[*].status`，就能逐个查看和修改订单状态。

### 新功能

- **JSON 对比**　可按唯一字段匹配对象、忽略数组顺序、排除指定字段。默认只显示差异，支持导出当前筛选结果的所有页。
- **JSON 树形**　支持用字段名、下标和通配符组成的 JSONPath 定位节点。按 Enter 或 Shift+Enter 在结果间跳转，右键可复制完整字段、在新窗口打开子节点，或编辑节点值并同步原文。
- **窗口管理**　用 `⌘P` 或 `Ctrl+P` 跨模式搜索窗口，用 `Ctrl+Tab` 和 `Ctrl+Shift+Tab` 前后切换。用 `⌘W` 或 `Ctrl+W` 关闭当前工具，用 `⇧⌘T` 或 `Ctrl+Shift+T` 恢复最近关闭的普通窗口。恢复记录仅保存在本次运行的内存中，临时窗口、密码库和生成结果不参与恢复。
- **编辑器**　Markdown 源码和预览双向滚动。支持查找替换、显示不可见字符和快捷调整字号，编辑 Windows 文本时保留 CRLF 换行。
- **文件与保存**　单个和批量打开文件时使用相同的识别规则，支持按内容识别日志中的 JSON 和 XML。两种模式都能用 `⌘S` 或 `Ctrl+S` 保存结果。Markdown 确认写入后清除对应的独立草稿，保留保存期间的新修改和其他处理步骤。
- **密码库**　新增随机密码、重复账号提醒、加密备注和批量分组。修改主密码前可以导出加密备份。桌面版默认随电脑锁屏锁定，可在安全设置中调整。

### 修复与改进

本版包含此前 v0.4.1 本地预览中的全部修复。

- **定位错误**　极简模式只把光标移到出错位置。浅红色背景标出所在行，下划线标出列，输入时不会覆盖整行。
- **连续处理**　“上一步”和“回到原文”会保留中间修改，可点“前进”恢复。从之前的步骤重新处理时，如果会丢弃手动修改，会先提示确认。
- **URL 参数**　按原始分隔符拆分参数，再分别解码键和值。连续处理可正确保留值中的 &、+、# 和 %。
- **Markdown**　连续保存时会按文档排队，保留最新一次保存的内容。另存为操作单独处理，取消后不会误写原文件。
- **XML 文件**　导出 UTF-8 文件时同步修正不匹配的编码声明，保留编辑区原文。
- **CSV 转换**　保留单列末尾的空记录。JSON 转 CSV 遇到同一条记录中的重复列名时，提示记录号和字段名。

### 安装与升级

升级前请保存重要文档，使用密码库的用户建议先导出加密备份，然后完全退出旧版。桌面版沿用已有设置、草稿和密码库。普通窗口默认在本机明文保存草稿，处理敏感内容时请使用临时窗口。

| 平台 | 安装包 |
| --- | --- |
| macOS · Apple 芯片 | [Fxxkkit-0.5.0-macOS-arm64.dmg](https://github.com/Aaronsound/Fxxkkit/releases/download/v0.5.0/Fxxkkit-0.5.0-macOS-arm64.dmg) |
| macOS · Intel | [Fxxkkit-0.5.0-macOS-x64.dmg](https://github.com/Aaronsound/Fxxkkit/releases/download/v0.5.0/Fxxkkit-0.5.0-macOS-x64.dmg) |
| Windows · x64 | [Fxxkkit-0.5.0-Windows-x64-Setup.exe](https://github.com/Aaronsound/Fxxkkit/releases/download/v0.5.0/Fxxkkit-0.5.0-Windows-x64-Setup.exe) |

两个 macOS 版本均已通过桌面测试，使用本地临时签名，未经 Apple 公证。Windows 安装包未签名，已解包核对，尚未在 Windows 实机运行。

[下载 SHA-256 校验文件](https://github.com/Aaronsound/Fxxkkit/releases/download/v0.5.0/SHA256SUMS-0.5.0.txt) · [查看 v0.4.0 以来的全部变更](https://github.com/Aaronsound/Fxxkkit/compare/v0.4.0...v0.5.0)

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
