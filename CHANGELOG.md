# 版本说明

## [v0.15.0](https://github.com/Aaronsound/Fxxkkit/releases/tag/v0.15.0) · 双模式切换、新图标与文本对比修复

2026-12-29

在极简模式粘贴一段响应，点左下角的「返回工作区」，再点同一位置的「极简模式」，就能回到刚才的输入继续编辑。

### 侧栏与模式切换

- **原位切换**　浏览「全部工具」「已打开」或编辑文档时，切换按钮都在左下角。收起侧栏后仍可原位切换，也可以按 `⇧⌘空格`（Windows 用 `Ctrl+Shift+空格`）。
- **常用功能**　两种模式都能直接打开「随手记」「草稿箱」和「设置」。切换主题、更换挂饰和查看键盘快捷键的入口收进「更多」菜单。

### 新图标与关于页面

应用图标换成象牙白底、黑色 `f` 和蓝色 `>`。点「更多 → 关于 Fxxkkit」可以查看图标寓意、版本和作者，复制联系邮箱和项目地址，或前往 GitHub 查看版本记录、反馈问题。桌面版也可以从 macOS 的「Fxxkkit」菜单或 Windows 的「帮助」菜单进入。

### 文本对比

修复了同一行里内容和空白一起变化时，勾选「忽略空白」仍会高亮空格的问题。例如，对比 `timeout = 20` 和 `timeout=30` 时，行内只高亮 `2` 和 `3`。复制差异仍会保留原文中的空格和制表符。

### 安装与升级

升级前请保存文档、导出密码库加密备份并退出旧版。macOS 版使用本地临时签名，未经 Apple 公证。Windows 安装包未签名。

| 平台 | 安装包 |
| --- | --- |
| macOS · Apple 芯片 | [Fxxkkit-0.15.0-macOS-arm64.dmg](https://github.com/Aaronsound/Fxxkkit/releases/download/v0.15.0/Fxxkkit-0.15.0-macOS-arm64.dmg) |
| macOS · Intel | [Fxxkkit-0.15.0-macOS-x64.dmg](https://github.com/Aaronsound/Fxxkkit/releases/download/v0.15.0/Fxxkkit-0.15.0-macOS-x64.dmg) |
| Windows · x64 | [Fxxkkit-0.15.0-Windows-x64-Setup.exe](https://github.com/Aaronsound/Fxxkkit/releases/download/v0.15.0/Fxxkkit-0.15.0-Windows-x64-Setup.exe) |

下载 [SHA-256 校验文件](https://github.com/Aaronsound/Fxxkkit/releases/download/v0.15.0/SHA256SUMS-0.15.0.txt)，在安装包所在目录运行对应命令，将结果与同名文件的校验值核对。

- macOS 终端运行 `shasum -a 256 Fxxkkit-0.15.0-*.dmg`。核对后打开 DMG，将 Fxxkkit 拖到「应用程序」。
- Windows PowerShell 运行 `Get-FileHash .\Fxxkkit-0.15.0-Windows-x64-Setup.exe -Algorithm SHA256`。核对后运行 EXE，按提示选择安装目录。

[查看 v0.14.0 以来的全部变更](https://github.com/Aaronsound/Fxxkkit/compare/v0.14.0...v0.15.0)

## [v0.14.0](https://github.com/Aaronsound/Fxxkkit/releases/tag/v0.14.0) · 文本对比、SQL 格式化与 JWT 解析

2026-12-27

在工作区打开[订单查询](https://github.com/Aaronsound/Fxxkkit/blob/v0.14.0/examples/orders.sql)，选择 PostgreSQL，点「格式化」，再点「对比」检查改动。也可以直接从极简模式的「选择操作」打开三个新工具。

![SQL 格式化工作区并排显示订单查询原文和排版结果](https://raw.githubusercontent.com/Aaronsound/Fxxkkit/v0.14.0/preview/fxxkkit-sql.png)

### 新增三个离线工具

- **[文本对比](https://github.com/Aaronsound/Fxxkkit/blob/v0.14.0/preview/fxxkkit-diff.png)**　左右两侧都能打开文件、粘贴或编辑文本。逐行标出增删和修改，支持忽略行内空白、逐处跳转和复制差异。工作区的文本处理和 SQL 格式化可以直接对比原文与结果。
- **SQL 格式化**　支持通用 SQL、MySQL、PostgreSQL 和 SQL Server。可以打开 `.sql` 文件，调整缩进，查看语法高亮，保存结果。切换到工作区时保留所选方言。所有排版均在本机完成，不执行 SQL。
- **[JWT 解析](https://github.com/Aaronsound/Fxxkkit/blob/v0.14.0/preview/fxxkkit-jwt.png)**　支持三段式令牌和 Bearer 请求头。可分别查看与复制 Header 和 Payload，按本地时间查看签发、生效和过期时间。解析不验证签名，不支持 JWE。识别出的独立令牌不进入自动草稿，包含令牌的整段日志仍需自行脱敏。

### 多窗口与文件

- 同名文件在窗口列表和搜索结果中用序号区分，保存时沿用原文件名。关闭还没执行的输入前会提示，误关的普通输入可以用 `⇧⌘T` 或 `Ctrl+Shift+T` 恢复。
- 清空后切换操作，在原来的 5 秒内撤销仍能恢复原文、操作和折叠状态。
- 大文件读取期间可以继续编辑随手记、重命名或打开其他文件。此时读完的文件会在后台打开，保留当前焦点和未保存的输入。
- macOS 保存已有普通文档时保留原来的读写和执行权限。

### 树形视图、转换与随手记

- 深层 JSON 的复制、编辑和对比保留原始数值精度。编辑节点时检查替换后的整份文档，超出嵌套限制时保留原文。
- JSONPath 或 XPath 没有命中时，点「按普通文本搜索」可直接查找路径本身。手动滚动后，视图不再反复跳回原来的命中项。
- 根据预计的输出大小决定是否在后台转换，减少稀疏表格、重复长列名和深层 XML 缩进带来的界面停顿。处理期间可以取消。
- 随手记可切换「原文」和「Markdown」。编号清单支持勾选和提取待办，搜索高亮时也能勾选。导出时会补齐未闭合的代码围栏，避免下一条记录被当成代码，原笔记保持不变。

### 安装与升级

升级前请保存文档、导出密码库加密备份并退出旧版。随手记及其暂存内容以明文保存在本机，账号密码请存入密码库。

| 平台 | 安装包 |
| --- | --- |
| macOS · Apple 芯片 | [Fxxkkit-0.14.0-macOS-arm64.dmg](https://github.com/Aaronsound/Fxxkkit/releases/download/v0.14.0/Fxxkkit-0.14.0-macOS-arm64.dmg) |
| macOS · Intel | [Fxxkkit-0.14.0-macOS-x64.dmg](https://github.com/Aaronsound/Fxxkkit/releases/download/v0.14.0/Fxxkkit-0.14.0-macOS-x64.dmg) |
| Windows · x64 | [Fxxkkit-0.14.0-Windows-x64-Setup.exe](https://github.com/Aaronsound/Fxxkkit/releases/download/v0.14.0/Fxxkkit-0.14.0-Windows-x64-Setup.exe) |

下载 [SHA-256 校验文件](https://github.com/Aaronsound/Fxxkkit/releases/download/v0.14.0/SHA256SUMS-0.14.0.txt)，在安装包所在目录运行对应命令，将结果与同名文件的校验值核对。

- macOS 终端运行 `shasum -a 256 Fxxkkit-0.14.0-*.dmg`。核对后打开 DMG，将 Fxxkkit 拖到「应用程序」。
- Windows PowerShell 运行 `Get-FileHash .\Fxxkkit-0.14.0-Windows-x64-Setup.exe -Algorithm SHA256`。核对后运行 EXE，按提示选择安装目录。

81 组回归测试通过。两个 macOS 版本均通过桌面测试，其中 Intel 版通过 Rosetta 运行。macOS 版使用本地临时签名，未经 Apple 公证。Windows 安装包未签名，已解包核对，尚未在 Windows 实机安装测试。

[查看 v0.13.0 以来的全部变更](https://github.com/Aaronsound/Fxxkkit/compare/v0.13.0...v0.14.0)

## [v0.13.0](https://github.com/Aaronsound/Fxxkkit/releases/tag/v0.13.0) · 极简多窗口、随手记恢复与 Markdown 待办提取

2026-12-27

在随手记里写下 `- [ ] 核对退款金额` 和 `- [x] 检查订单号`，每项一行。保存笔记后点「提取待办」，第一项会进入待办列表，第二项会归入「已完成」。原笔记保留，提取后的待办可以独立勾选和编辑。

![随手记中的 Markdown 清单、提取待办入口和接口原文摘录](https://raw.githubusercontent.com/Aaronsound/Fxxkkit/v0.13.0/preview/fxxkkit-notes.png)

### 随手记

- **提取待办**　保留子项和勾选状态，跳过同名待办、空项和代码块中的示例。重复点击不会再添加相同内容。
- **保留摘录原文**　右键摘录 `GET /orders/<id> 返回 **ERR**`，尖括号和星号都会原样显示。导出 Markdown 时，摘录自动放入代码块。手写笔记仍支持 Markdown 排版。
- **查找长笔记**　搜索结果直接显示关键词附近的内容并高亮。点「展开全文」定位到匹配处，清空搜索即可回到原来的列表位置和展开状态。
- **找回误删记录**　连续删除后，可在底部提示消失前多次点「撤销」，从最后一条开始恢复。也可以在 7 天内从右上角「… → 最近删除」恢复记录，保留原来的置顶和完成状态。已删除的记录不计入待办数量，也不会导出。
- **接着编辑**　修改已有记录时，未保存的修改会单独暂存，退出前会有提醒。下次打开随手记可继续编辑，之前没写完的新记录也会保留。若另一窗口已更新原记录，可将本次修改另存为新记录。
- **保存并导出**　有未保存的内容时，点「导出」可选择「保存并导出」或「继续编辑」。保存后会按当前搜索和筛选条件重新确定导出范围。

### 极简模式与草稿箱

- **同时保留多份输入**　点「新建窗口」或按 `⌥⌘N`（Windows 用 `Ctrl + Alt + N`）打开空白输入框。未执行的普通输入可从「继续输入」找回，有多份时可搜索选择。执行后才会出现在左侧窗口列表中。临时输入仍从「新建窗口」旁的箭头单独进入。
- **另开文件**　在已命名或已打开文件的窗口中选择或拖入另一份文件，会另开窗口，文件同名时也能分别编辑。清空输入后的 5 秒内打开新文件，仍可在原来的期限内切回撤销清空。
- **已删除的草稿不再出现**　从草稿箱删除正在编辑的副本后，重命名、切换视图、撤销清空或恢复刚关闭的窗口都不会重新生成这份副本。再次修改原文后才会重新自动保存。

### Markdown、XML 与 JSON

- **Markdown**　修复了用 Tab 缩进的子待办无法勾选的问题。极简模式和工作区打开 Markdown 文件后，保存或另存为都会保留原有的 UTF-8 BOM 和换行格式。
- **XML**　树形视图按原文读取节点，保留有效空白、`xml:space` 和 CDATA。格式化和压缩后复制的节点值一致。右键可选「复制原始值」「复制节点 XML」或「复制 XPath」。原文或结果超过 2,097,152 个字符时使用分段代码视图。
- **JSON**　两种模式下，嵌套超过 1,024 层或输出过大时会提示并保留原文。预计缩进后内容会大幅增加的任务转到后台执行，可随时取消。若格式化结果过大，可尝试改用「压缩」。

### 安装与升级

升级前请保存文档、导出密码库加密备份并退出旧版。随手记及其暂存内容以明文保存在本机，账号密码请存入密码库。

| 平台 | 安装包 |
| --- | --- |
| macOS · Apple 芯片 | [Fxxkkit-0.13.0-macOS-arm64.dmg](https://github.com/Aaronsound/Fxxkkit/releases/download/v0.13.0/Fxxkkit-0.13.0-macOS-arm64.dmg) |
| macOS · Intel | [Fxxkkit-0.13.0-macOS-x64.dmg](https://github.com/Aaronsound/Fxxkkit/releases/download/v0.13.0/Fxxkkit-0.13.0-macOS-x64.dmg) |
| Windows · x64 | [Fxxkkit-0.13.0-Windows-x64-Setup.exe](https://github.com/Aaronsound/Fxxkkit/releases/download/v0.13.0/Fxxkkit-0.13.0-Windows-x64-Setup.exe) |

下载 [SHA-256 校验文件](https://github.com/Aaronsound/Fxxkkit/releases/download/v0.13.0/SHA256SUMS-0.13.0.txt)，在安装包所在目录运行对应命令，将结果与同名文件的校验值核对。

- macOS 终端运行 `shasum -a 256 Fxxkkit-0.13.0-*.dmg`。核对后打开 DMG，将 Fxxkkit 拖到「应用程序」。
- Windows PowerShell 运行 `Get-FileHash .\Fxxkkit-0.13.0-Windows-x64-Setup.exe -Algorithm SHA256`。核对后运行 EXE，按提示选择安装目录。

72 组回归测试通过。两个 macOS 版本均通过桌面测试，其中 Intel 版通过 Rosetta 运行。macOS 版使用本地临时签名，未经 Apple 公证。Windows 安装包未签名，已解包核对，尚未在 Windows 实机安装测试。

[查看 v0.12.0 以来的全部变更](https://github.com/Aaronsound/Fxxkkit/compare/v0.12.0...v0.13.0)

## [v0.12.0](https://github.com/Aaronsound/Fxxkkit/releases/tag/v0.12.0) · 随手记、待办清单与右键摘录

2026-12-27

联调时遇到需要复查的订单，选中 JSON 片段，右键点「添加到随手记」即可存成笔记。按 `⌘/Ctrl + Shift + M` 打开随手记，选择「待办」，输入「核对订单退款回调」后按 Enter 保存。关掉面板就能回到原来的工具，输入和处理结果都还在。

![随手记中的置顶待办、接口笔记和已完成列表](https://raw.githubusercontent.com/Aaronsound/Fxxkkit/v0.12.0/preview/fxxkkit-notes.png)

### 笔记与待办

- **快速记录**　极简模式和工作区共用同一份随手记，点左下角「随手记」即可打开。按 `Shift + Enter` 换行，笔记支持 Markdown。没写完的新记录会暂存在本机，下次打开可以接着写。
- **跟进待办**　入口旁的数字只统计未完成的待办。勾选后，任务会移入默认收起的「已完成」列表。展开列表并取消勾选即可恢复。
- **整理记录**　把鼠标移到记录上即可置顶、编辑、复制或删除。笔记和待办可以在编辑时互相转换。误删后，8 秒内可在面板底部点「撤销」找回最近删除的一条记录。
- **右键摘录**　支持从 JSON、XML 编辑器、树形节点详情和 Markdown 预览等位置摘录选中的文字。临时窗口、密码库、密码和 UUID 生成器不提供此入口。

### 搜索、导出与本地保存

- **按关键词查找**　在随手记中按 `⌘/Ctrl + F`，输入「订单 回调」即可查找同时含有这两个词的记录。搜索时，匹配的已完成待办会自动展开。
- **导出 Markdown**　点「导出」保存当前筛选和搜索范围内的全部记录，包括折叠的已完成待办。导出文件保留置顶标记、创建时间和待办勾选状态。
- **独立保存**　随手记以明文保存在本机。重启应用或清空草稿后，记录仍然保留。若另一窗口已改动同一条记录，可将自己的修改另存为新记录，避免覆盖。账号密码请存入密码库。

### 安装与升级

升级前请保存文档、导出密码库加密备份并退出旧版。

| 平台 | 安装包 |
| --- | --- |
| macOS · Apple 芯片 | [Fxxkkit-0.12.0-macOS-arm64.dmg](https://github.com/Aaronsound/Fxxkkit/releases/download/v0.12.0/Fxxkkit-0.12.0-macOS-arm64.dmg) |
| macOS · Intel | [Fxxkkit-0.12.0-macOS-x64.dmg](https://github.com/Aaronsound/Fxxkkit/releases/download/v0.12.0/Fxxkkit-0.12.0-macOS-x64.dmg) |
| Windows · x64 | [Fxxkkit-0.12.0-Windows-x64-Setup.exe](https://github.com/Aaronsound/Fxxkkit/releases/download/v0.12.0/Fxxkkit-0.12.0-Windows-x64-Setup.exe) |

下载 [SHA-256 校验文件](https://github.com/Aaronsound/Fxxkkit/releases/download/v0.12.0/SHA256SUMS-0.12.0.txt)，在安装包所在目录运行对应命令，将结果与同名文件的校验值核对。

- macOS 终端运行 `shasum -a 256 Fxxkkit-0.12.0-*.dmg`。核对后打开 DMG，将 Fxxkkit 拖到「应用程序」。
- Windows PowerShell 运行 `Get-FileHash .\Fxxkkit-0.12.0-Windows-x64-Setup.exe -Algorithm SHA256`。核对后运行 EXE，按提示选择安装目录。

64 组回归测试通过。两个 macOS 版本均通过桌面测试，其中 Intel 版通过 Rosetta 运行。macOS 版使用本地临时签名，未经 Apple 公证。Windows 安装包未签名，已解包核对，尚未在 Windows 实机安装测试。

[查看 v0.11.0 以来的全部变更](https://github.com/Aaronsound/Fxxkkit/compare/v0.11.0...v0.12.0)

## [v0.11.0](https://github.com/Aaronsound/Fxxkkit/releases/tag/v0.11.0) · Markdown 待办、XML 树形与草稿箱

2026-12-27

打开[订单联调清单](https://github.com/Aaronsound/Fxxkkit/blob/v0.11.0/examples/tasks.md)，在右侧预览中勾选「验证重复通知只扣款一次」，左侧原文会同步从 `- [ ]` 变成 `- [x]`。再点一次即可取消，也能用撤销和重做。极简模式和工作区都支持这项操作。

![在 Markdown 预览中勾选待办，左侧原文同步更新](https://raw.githubusercontent.com/Aaronsound/Fxxkkit/v0.11.0/preview/fxxkkit-tasks.png)

### Markdown 与草稿箱

- **识别待办清单**　开启智能识别后，直接粘贴 `- [ ] 核对退款金额` 这样的清单即可选中「Markdown 预览」。用 Tab 移到复选框后，按空格或 Enter 也能切换状态。勾选只改对应的标记，保留原有换行和编辑位置，代码块里的示例不会变成待办。
- **逐份恢复草稿**　从左下角或启动提示打开[草稿箱](https://github.com/Aaronsound/Fxxkkit/blob/v0.11.0/preview/fxxkkit-drafts.png)。按名称、工具或预览内容搜索，选中一份即可查看原文前 4,096 个字符。点「恢复草稿」会打开完整内容，保留其他草稿和正在编辑的窗口。标有「编辑中」的草稿可直接前往对应窗口。
- **单独删除副本**　删除前需要确认。删除正在编辑的草稿只会移除本机副本，窗口内容仍然保留。再次修改原文后会重新自动保存。临时窗口、密码库和生成结果不进入草稿箱。
- **继续未执行的输入**　极简模式下，输入后切到其他窗口，点左上角「继续输入」，或按 `⌘/Ctrl + P` 搜索「草稿」，就能回到原文。未执行的内容不会提前出现在已打开列表里。

### JSON 与 XML

- **逐层查看 XML**　打开[发货清单](https://github.com/Aaronsound/Fxxkkit/blob/v0.11.0/examples/shop.xml)，切到「树形」时只展开根节点。依次展开 `orders → order[2] → shipping`，点 `city` 即可查看「广州」。从详情复制完整 XPath `/shop/orders/order[2]/shipping/city`，粘贴到树形搜索框便能直接定位。各窗口独立记住展开状态，恢复草稿时也会还原。[查看 XML 树形截图](https://github.com/Aaronsound/Fxxkkit/blob/v0.11.0/preview/fxxkkit-xml.png)
- **保留选中节点**　在本次运行中，从其他窗口或代码视图切回树形视图，仍能看到刚才选中的节点和长值详情所在的分段。搜索时切换匹配项或内嵌 JSON 范围，右侧详情、复制路径和复制值会同步更新。没有匹配时会清除旧详情。
- **定位长字段**　匹配词藏在很长的键名、日志或大数组中时，树形视图会自动滚动到高亮位置。搜索 `root` 只匹配实际键名或值。要选中 JSON 根节点，输入 `$`。
- **按原序提取键名**　「JSON 键名列表」支持带 BOM 的内容。对[商品示例](https://github.com/Aaronsound/Fxxkkit/blob/v0.11.0/examples/columns.json)执行提取，会按首次出现的顺序得到 `["商品", "10", "2", "0", "规格"]`，重复字段只列一次，嵌套的「尺寸」不会混入列表。

### 编辑与恢复

- **防止清空后误关**　极简模式清空未保存内容后，5 秒内发起关闭会先提醒。在本次运行中，确认关闭后按 `⌘/Ctrl + Shift + T` 可恢复最近关闭的普通窗口和清空前的原文。临时窗口关闭后无法恢复。
- **撤销到文件原文**　工作区文件撤销或手动改回原文后，会移除修改标记和对应草稿。极简模式中改过的文件带入工作区后也能正确比对。原文仅在本次运行中保留，重启后若只剩修改过的草稿，会保留修改标记。

### 安装与升级

升级前请保存文档、导出密码库加密备份并退出旧版。普通窗口默认在本机明文保存草稿，敏感内容建议使用临时窗口。

| 平台 | 安装包 |
| --- | --- |
| macOS · Apple 芯片 | [Fxxkkit-0.11.0-macOS-arm64.dmg](https://github.com/Aaronsound/Fxxkkit/releases/download/v0.11.0/Fxxkkit-0.11.0-macOS-arm64.dmg) |
| macOS · Intel | [Fxxkkit-0.11.0-macOS-x64.dmg](https://github.com/Aaronsound/Fxxkkit/releases/download/v0.11.0/Fxxkkit-0.11.0-macOS-x64.dmg) |
| Windows · x64 | [Fxxkkit-0.11.0-Windows-x64-Setup.exe](https://github.com/Aaronsound/Fxxkkit/releases/download/v0.11.0/Fxxkkit-0.11.0-Windows-x64-Setup.exe) |

下载 [SHA-256 校验文件](https://github.com/Aaronsound/Fxxkkit/releases/download/v0.11.0/SHA256SUMS-0.11.0.txt)，在安装包所在目录运行对应命令，将结果与同名文件的校验值核对。

- macOS 终端运行 `shasum -a 256 Fxxkkit-0.11.0-*.dmg`。核对后打开 DMG，将 Fxxkkit 拖到「应用程序」。
- Windows PowerShell 运行 `Get-FileHash .\Fxxkkit-0.11.0-Windows-x64-Setup.exe -Algorithm SHA256`。核对后运行 EXE，按提示选择安装目录。

61 组回归测试通过。两个 macOS 版本均通过桌面测试，其中 Intel 版通过 Rosetta 运行。macOS 版使用本地临时签名，未经 Apple 公证。Windows 安装包未签名，已解包核对，尚未在 Windows 实机安装测试。

[查看 v0.10.0 以来的全部变更](https://github.com/Aaronsound/Fxxkkit/compare/v0.10.0...v0.11.0)

## [v0.10.0](https://github.com/Aaronsound/Fxxkkit/releases/tag/v0.10.0) · JSON 大数组逐层查看、节点详情与搜索定位

2026-12-27

打开[含 300 笔订单的示例文件](https://github.com/Aaronsound/Fxxkkit/blob/v0.10.0/examples/orders-300.json)，执行 JSON 格式化后切到「树形」。初始只展开根节点 `JSON`。点 `orders (300)` 左边的加号，直接看到 `[0]` 到 `[299]`，省去每 100 项一组的中间层。再展开 `[0] (4)`，只显示第一笔订单的四个字段，`address (2)` 和其余订单仍然折叠。

![从根节点逐层展开到第一笔订单](https://raw.githubusercontent.com/Aaronsound/Fxxkkit/v0.10.0/preview/fxxkkit-tree-steps.png)

### JSON 树形视图

- **查看节点详情**　极简模式和工作区都用虚线连接父子节点，用图标区分对象、数组和普通值。点字段可在右侧查看键名、值和 JSONPath。长内容可分段查看，也能一次复制完整值。拖动分隔线可调整详情栏宽度，双击可还原。[查看节点详情截图](https://github.com/Aaronsound/Fxxkkit/blob/v0.10.0/preview/fxxkkit-tree.png)
- **分开搜索同名字段**　输入 `$.status` 默认查找当前文档。切到「内嵌 JSON」可单独查找字符串中包含的 JSON。两个范围分别计数，编辑只影响选中的字段。
- **接着上次的位置查看**　在同一次使用中，切换窗口或代码视图会保留搜索词、搜索范围、当前匹配项和滚动位置。按 Esc 退出搜索，回到搜索前的位置。复制窗口或点「在工作区打开」会带上当前视图，之后两个窗口可独立浏览。
- **替换原文后重新展开**　全选粘贴另一份 JSON 或清空后重新输入，树形视图从根节点开始。局部修改或增删字段时，其他分支保持原来的展开状态。撤销和重做会同步恢复展开状态。

### 文件与编辑

- **只读查看不留草稿**　极简模式打开一个或多个文件，仅查看、格式化、搜索或复制窗口都不会创建草稿。默认设置下，修改原文后才会保存草稿，在当前窗口撤销到原文会移除这份草稿。
- **减少大文件写入**　展开或折叠节点、切换代码和树形视图时，已保存的草稿只更新视图信息，无需重写全文。旧草稿可恢复原先展开的节点。搜索词和滚动位置仅在本次使用中保留。
- **JSON 对比防误替换**　打开文件覆盖手动编辑的内容前会先确认。取消可保留原文和对比结果，确认后可撤销或重做最近一次替换。交换左右两侧时，替换记录跟随对应内容。
- **大文件撤销与重做**　工作区粘贴大段内容进入分段显示后，可继续撤销到粘贴前的编辑。撤销或重做输入输出交换时，转换方向和原有换行符会一起恢复。
- **Markdown 格式**　跨代码块加粗或设置斜体时，只修改选中的正文。即使代码块跨越多个显示分段，代码和围栏标记也会保持原样。

### 转换与导出

- **导出扩展名**　两种模式按相同规则判断解码结果。以 `[INFO]` 开头的日志导出为 `.txt`，有效的 JSON 对象、数组和 XML 文档使用对应的扩展名。
- **CSV 与 JSON 互转**　按字段首次出现的顺序排列各列，数字列名也保留原位。后续记录新增的字段追加到末尾。字段名为空时，提示具体的记录和字段位置。

### 安装与升级

升级前请保存文档、导出密码库加密备份并退出旧版。普通窗口默认在本机明文保存草稿，处理敏感内容请使用临时窗口。

| 平台 | 安装包 |
| --- | --- |
| macOS · Apple 芯片 | [Fxxkkit-0.10.0-macOS-arm64.dmg](https://github.com/Aaronsound/Fxxkkit/releases/download/v0.10.0/Fxxkkit-0.10.0-macOS-arm64.dmg) |
| macOS · Intel | [Fxxkkit-0.10.0-macOS-x64.dmg](https://github.com/Aaronsound/Fxxkkit/releases/download/v0.10.0/Fxxkkit-0.10.0-macOS-x64.dmg) |
| Windows · x64 | [Fxxkkit-0.10.0-Windows-x64-Setup.exe](https://github.com/Aaronsound/Fxxkkit/releases/download/v0.10.0/Fxxkkit-0.10.0-Windows-x64-Setup.exe) |

macOS 请打开 DMG，将 Fxxkkit 拖到「应用程序」。Windows 请运行 EXE，按提示选择安装目录。

53 组回归测试及接近 20 MiB 的 JSON、XML 处理测试均已通过。两个 macOS 版本均通过桌面测试，其中 Intel 版通过 Rosetta 运行。macOS 版使用本地临时签名，未经 Apple 公证。Windows 安装包未签名，已解包核对，尚未在 Windows 实机安装测试。

[下载 SHA-256 校验文件](https://github.com/Aaronsound/Fxxkkit/releases/download/v0.10.0/SHA256SUMS-0.10.0.txt) · [查看 v0.9.1 以来的全部变更](https://github.com/Aaronsound/Fxxkkit/compare/v0.9.1...v0.10.0)

## [v0.9.1](https://github.com/Aaronsound/Fxxkkit/releases/tag/v0.9.1) · JSON 树逐层展开、窗口状态记忆与转义 JSON 对比

2026-12-27

把[示例订单](https://github.com/Aaronsound/Fxxkkit/blob/v0.9.1/examples/orders-tree.json)粘贴到极简模式，按 Enter 后切到「树形」，右键点击左侧窗口并选择「复制窗口」。在第一个窗口展开 `orders → [0] → address` 查看收货地址，在第二个窗口展开 `orders → [1] → items` 查看商品。切换窗口时，各自的展开和折叠状态都会保留。[查看双窗口截图](https://github.com/Aaronsound/Fxxkkit/blob/v0.9.1/preview/fxxkkit-tree.png)

### JSON 树形视图

- **逐层展开**　极简模式和工作区默认只展开根节点。点加减号或对象、数组的名称可展开或折叠当前层。折叠时，`orders (2)` 表示数组里有两项。大数组按范围分组，点开一组只显示该组的直接成员。XML 的展开规则保持不变。
- **记住查看状态**　收起父节点再展开，或切到「代码」再回到「树形」，之前展开的子节点仍会保留。搜索只临时展开匹配路径，按 Esc 清空搜索即可恢复。重启后选择「恢复草稿」，已保存的普通窗口也会恢复各自的树形状态。临时窗口不写入草稿。
- **节点操作**　右键点击节点，或将鼠标移到对象、数组上点击「…」，可复制 JSONPath、复制字段值或在可编辑的树中修改节点值。修改后按 Esc、点「取消」或点击弹窗外部，会先询问是否放弃修改。选「继续编辑」即可保留输入。

### 其他新功能

以下更新包含 v0.8.1 和 v0.9.0 两个预览版的改动。

- **转义 JSON 对比**　开启内容识别后，左右两侧分别识别转义 JSON。还原一层后得到有效对象或数组时，默认勾选「还原后对比」。可单独取消任一侧的勾选，按原始字符串比较。定位和导出差异时保留大整数精度，两侧原文保持不变。
- **极简模式搜索**　在「选择操作」中输入 `JSON 排序`、`b64 解码` 或 `16转10`，用方向键和回车选择操作。搜索 `diff` 可直接用原文打开 JSON 对比，关闭后继续原来的操作。
- **极简模式草稿**　恢复草稿后，各窗口保留结果收起状态、前进和后退记录，以及等待选择下一步的状态。已取消的后台任务会等到点击「重新执行」后才启动。
- **Markdown 编辑**　切换编辑、分栏和预览时保留选区与滚动位置。跨段加粗或斜体会保留标题、任务列表标记和代码块。对句中选区连续点两次「代码块」可还原原句。
- **URL 参数识别**　支持 `?orderId=123` 这样的单个参数，也能识别带 `#` 片段的参数串。转换时忽略片段，保留参数值中编码的 `&` 和 `#`，重复键合并为数组。
- **时间戳转换**　夏令时结束时，同一天可能出现两次 `01:30`。输入这样的本地时间，可在两个 UTC 偏移之间切换。复制换算结果时会带上偏移，转回时间戳时仍能区分这两个时刻，并保留微秒精度。

### 修复与改进

- **大文件分段**　极简输入框、Markdown 和工作区代码编辑器在进入或退出分段显示时保留焦点与光标位置，避免连续输入时漏字。保存或转换仍使用全文。
- **Markdown 修改提醒**　刚打开的文档原样关闭时不再误报未保存。删空正文也算修改，关闭前会提示。撤销回原文后提醒消失。
- **混合换行**　编辑、局部粘贴及撤销重做时，保留未修改部分原有的 CRLF、LF 和 CR 换行符。
- **工作区打开文件**　从工具内打开未识别出格式的文本时，沿用当前 JSON 处理步骤或进制转换方向。识别为其他操作时会使用新文件对应的设置。预览、复制和导出结果保持一致。
- **密码库账号核对**　可用完整的 `#编号` 搜索显示信息相同的账号。导入备份时，预览和替换菜单沿用账号列表里的短编号，便于核对要替换的本机账号。

### 安装与升级

升级前请保存文档、导出密码库加密备份并退出旧版。普通窗口默认在本机明文保存草稿，处理敏感内容请使用临时窗口。

| 平台 | 安装包 |
| --- | --- |
| macOS · Apple 芯片 | [Fxxkkit-0.9.1-macOS-arm64.dmg](https://github.com/Aaronsound/Fxxkkit/releases/download/v0.9.1/Fxxkkit-0.9.1-macOS-arm64.dmg) |
| macOS · Intel | [Fxxkkit-0.9.1-macOS-x64.dmg](https://github.com/Aaronsound/Fxxkkit/releases/download/v0.9.1/Fxxkkit-0.9.1-macOS-x64.dmg) |
| Windows · x64 | [Fxxkkit-0.9.1-Windows-x64-Setup.exe](https://github.com/Aaronsound/Fxxkkit/releases/download/v0.9.1/Fxxkkit-0.9.1-Windows-x64-Setup.exe) |

macOS 请打开 DMG，将 Fxxkkit 拖到「应用程序」。Windows 请运行 EXE，按提示选择安装目录。

43 组回归测试和接近 20 MiB 的 JSON、XML 处理测试均已通过。两个 macOS 版本均通过桌面测试和双窗口重启恢复测试，其中 Intel 版通过 Rosetta 运行。macOS 版使用本地临时签名，未经 Apple 公证。Windows 安装包未签名，已解包核对，尚未在 Windows 实机安装测试。

[下载 SHA-256 校验文件](https://github.com/Aaronsound/Fxxkkit/releases/download/v0.9.1/SHA256SUMS-0.9.1.txt) · [查看 v0.8.0 以来的全部变更](https://github.com/Aaronsound/Fxxkkit/compare/v0.8.0...v0.9.1)

## [v0.8.0](https://github.com/Aaronsound/Fxxkkit/releases/tag/v0.8.0) · 转义 JSON 智能识别、对比来源切换与微秒时间戳

2026-12-27

开启「智能识别」，在极简模式粘贴 `{\"id\":1,\"status\":\"paid\"}`，按回车即可看到排版好的 JSON。打开「JSON 对比」，在右侧粘贴 `{"id":1,"status":"shipped"}`，点「开始对比」，就能看到 `status` 从 `paid` 变为 `shipped`。想核对带转义符的原文，点左侧的「原始内容」即可。

### 新功能

- **转义 JSON**　极简模式和工作区的 JSON 编辑器都支持整段粘贴后自动还原并格式化。仅当还原一层后得到有效的对象或数组时才会触发。正常 JSON 中的转义字段会保留。
- **JSON 对比**　默认对比当前有效的 JSON 结果，包括提取的键名列表。转成 CSV 后，可直接对比转换前的 JSON。在「原始内容」和「当前结果」之间切换时，两份内容各自保留编辑。
- **时间戳转换**　支持秒、毫秒和微秒。把 `1767225600` 当作毫秒输入时，点「按秒解析」即可保留原数字重新换算。通过单位菜单切换则保持同一时刻，切回微秒时可恢复原有精度。
- **文件识别**　极简模式和工作区使用相同的文件识别规则。开启智能识别后，打开内容为带时区日期、转义 JSON、URL 参数或 HTML 实体的日志，会自动选择对应操作。从「全部工具」打开无法识别的文本时，默认显示文本统计。
- **Markdown 编辑**　再次点击同一格式按钮可取消格式。代码块会自动避开正文中的连续反引号。两种模式都支持加粗和斜体快捷键，预览可显示任务勾选状态和图片说明，无需联网加载图片。
- **密码库防误关**　勾选账号、填写分组信息或选择备份导入方式后，关闭弹窗前会先确认。点「继续操作」或再按一次 Esc 可返回原处并保留选择。自动锁定仍会立即生效。

### 修复与改进

本版包含 v0.7.1 本地预览中的六项修复。

- **JSON 连续处理**　修改原文后立即点「格式化」或「压缩」，即使预览还在更新，也会按最新内容执行此前的还原步骤。
- **JSON 撤销与重做**　极简模式下全选后重新输入或删除，旧的处理步骤会随原文一起清除。撤销时两者一起恢复。
- **交换输入与输出**　工作区的 Base64、URL、Unicode、进制转换和 CSV ↔ JSON 支持连同转换方向一起撤销和重做。即使交换前后文字相同，方向也能正确恢复。
- **文本换行**　整段粘贴和撤销会保留原有换行符。按行排序、去重、编号时保留文件末尾的换行，避免多出空行或行号。
- **Markdown 保存状态**　极简模式下粘贴其他格式的内容后再撤销，修改标记会以最近一次实际保存的内容为准，避免关闭时漏掉未保存提醒。
- **密码库账号区分**　修改环境后若与已有账号重复，会再次提醒。列表中显示信息完全相同的账号会带上不同的短编号，批量分组和删除确认时也能核对。

### 安装与升级

升级前请保存文档、导出密码库加密备份并退出旧版。普通窗口默认在本机明文保存草稿，处理敏感内容请使用临时窗口。

| 平台 | 安装包 |
| --- | --- |
| macOS · Apple 芯片 | [Fxxkkit-0.8.0-macOS-arm64.dmg](https://github.com/Aaronsound/Fxxkkit/releases/download/v0.8.0/Fxxkkit-0.8.0-macOS-arm64.dmg) |
| macOS · Intel | [Fxxkkit-0.8.0-macOS-x64.dmg](https://github.com/Aaronsound/Fxxkkit/releases/download/v0.8.0/Fxxkkit-0.8.0-macOS-x64.dmg) |
| Windows · x64 | [Fxxkkit-0.8.0-Windows-x64-Setup.exe](https://github.com/Aaronsound/Fxxkkit/releases/download/v0.8.0/Fxxkkit-0.8.0-Windows-x64-Setup.exe) |

macOS 请打开 DMG，将 Fxxkkit 拖到「应用程序」。Windows 请运行 EXE，按提示选择安装目录。

38 组回归测试和接近 20 MiB 的 JSON、XML 处理测试均已通过。两个 macOS 版本均通过桌面测试，其中 Intel 版通过 Rosetta 运行。macOS 版使用本地临时签名，未经 Apple 公证。Windows 安装包未签名，已解包核对，尚未在 Windows 实机安装测试。

[下载 SHA-256 校验文件](https://github.com/Aaronsound/Fxxkkit/releases/download/v0.8.0/SHA256SUMS-0.8.0.txt) · [查看 v0.7.0 以来的全部变更](https://github.com/Aaronsound/Fxxkkit/compare/v0.7.0...v0.8.0)

## [v0.7.0](https://github.com/Aaronsound/Fxxkkit/releases/tag/v0.7.0) · JSON 连续处理、粘贴识别策略与时区转换

2026-12-27

接口返回了带转义的 `{\"id\":1}`？在 JSON 工具中依次点「还原」「格式化」，就能切换到树形视图，或用还原后的结果做对比。左侧始终保留原文。

### 新功能

- **JSON 连续处理**　极简模式和工作区都能接着上一步结果处理。点步骤名可回退，点「从原文开始」可重新选择操作。经过转义、还原等改变结构的操作后，树形视图只读。
- **内容识别**　在「设置 → 内容识别」选择「智能识别」「手动优先」或「关闭识别」。手动优先时，选定 Base64 编码后再粘贴 JSON，当前窗口仍会编码。点图钉可恢复自动识别。撤销整段粘贴时，原文与操作一起恢复。
- **时间戳转换**　支持带 `Z` 或 `+08:00` 等偏移的日期。工作区可选择目标地区或自定义 UTC 偏移。毫秒切换到秒再切回来，原有毫秒值会保留。
- **密码库单实例**　从另一种模式打开密码库后，按 `⌘P` 或 `Ctrl+P` 只会搜到一个密码库窗口。离开密码库时仍会锁定。
- **账号搜索与隐私**　可搜索「订单 生产」等多个关键词，叠加分组和环境筛选。修改或清空筛选条件会隐藏已显示的密码。加密备份文件名使用本地日期和时间，精确到毫秒。
- **Markdown 保存状态**　桌面端成功保存后，继续输入再撤销到保存时的内容，修改标记会消失，关闭时也不会再提示保存。保存期间追加的修改仍会保留为草稿。

### 修复与改进

本版包含 v0.6.1 本地预览中的六项修复。

- **工作区清空撤销**　恢复全文、文件名和原有换行格式。分段文件还能回到清空前的段落和光标位置。
- **Windows 换行**　分段文件中的正则查找按实际行数匹配行首、行尾，避免在 CRLF 中间重复插入替换内容。
- **极简模式生成器**　已有原文时，选择生成 UUID 或密码，执行后才会新开窗口。关闭生成器可回到原文。
- **防止误关**　改过 JSON 对比内容、匹配规则或密码库账号后，关闭弹窗会先确认，默认选中「继续编辑」。
- **插入 Markdown**　向已有文档追加代码块时保留末尾空格和换行格式，自动定位到插入处。撤销一次即可移除这次追加的内容。
- **取消备份检查**　按 Esc 取消检查后，可以重新导入备份或修改主密码。已经开始写入时需等待写入完成。

### 安装与升级

升级前请保存文档、导出密码库加密备份并退出旧版。普通窗口默认在本机明文保存草稿，处理敏感内容请使用临时窗口。

| 平台 | 安装包 |
| --- | --- |
| macOS · Apple 芯片 | [Fxxkkit-0.7.0-macOS-arm64.dmg](https://github.com/Aaronsound/Fxxkkit/releases/download/v0.7.0/Fxxkkit-0.7.0-macOS-arm64.dmg) |
| macOS · Intel | [Fxxkkit-0.7.0-macOS-x64.dmg](https://github.com/Aaronsound/Fxxkkit/releases/download/v0.7.0/Fxxkkit-0.7.0-macOS-x64.dmg) |
| Windows · x64 | [Fxxkkit-0.7.0-Windows-x64-Setup.exe](https://github.com/Aaronsound/Fxxkkit/releases/download/v0.7.0/Fxxkkit-0.7.0-Windows-x64-Setup.exe) |

macOS 请打开 DMG，将 Fxxkkit 拖到「应用程序」。Windows 请运行 EXE，按提示选择安装目录。

34 组回归测试和大文件 JSON、XML 测试均已通过。两个 macOS 版本均通过桌面测试，其中 Intel 版通过 Rosetta 运行。macOS 版使用本地临时签名，未经 Apple 公证。Windows 安装包未签名，已解包核对，尚未在 Windows 实机安装测试。

[下载 SHA-256 校验文件](https://github.com/Aaronsound/Fxxkkit/releases/download/v0.7.0/SHA256SUMS-0.7.0.txt) · [查看 v0.6.0 以来的全部变更](https://github.com/Aaronsound/Fxxkkit/compare/v0.6.0...v0.7.0)

## [v0.6.0](https://github.com/Aaronsound/Fxxkkit/releases/tag/v0.6.0) · JSON 嵌套数组对比、全文编辑与密码库环境标签

2026-12-27

同时拖入[两份订单示例](https://github.com/Aaronsound/Fxxkkit/tree/v0.6.0/examples)，选择「直接对比」。把订单按 `id` 匹配，再给 `$.orders[*].items` 添加按 `sku` 匹配的规则。即使订单和商品都换了顺序，也能看到只有 `NOTE-01` 的数量从 `3` 变成了 `8`。点这两个值旁的定位图标，可以分别回到两份 JSON 里的实际位置。

### 新功能

- **JSON 对比**　不同层级的数组可以分别指定匹配字段。小文件会提示可选路径和字段。树形搜索也能识别对比结果中的单字段等值条件，例如 `$.orders[?(@.id==102)]`。
- **差异定位**　点「定位原文」或「定位对比」会选中源码并展开对应树节点，还能复制该侧的实际路径。按 Esc 退出定位。单侧超过 2,097,152 个字符时，仍可定位源码和复制路径，暂不显示该侧的完整树。
- **窗口搜索**　按 `⌘P` 或 `Ctrl+P`，可组合搜索窗口名、文件名和工具名，例如「订单 JSON」。Markdown 另存为后保留自定义窗口名，也能用最初打开的文件名查找。临时窗口的文件名不参与搜索。
- **长篇 Markdown**　切换段落时保留编辑、分栏或预览模式。跨段代码块里的 `#` 仍按代码显示，表格会重复显示表头，有序列表会接着编号。深层嵌套列表和引用内的跨段代码块尚未全面验证。
- **极简模式**　清空后 5 秒内点「撤销」或按 `⌘Z` / `Ctrl+Z`，可一并恢复选区、编辑历史、未保存状态和已确认的 Markdown 保存位置。
- **密码库**　账号可标记为开发、测试、预发、生产，也能自定义环境名并按名称搜索。列表展示网站路径，隐藏网址中的查询参数和片段。

### 修复与改进

本版包含此前 v0.5.1 本地预览中的全部修复。

- **全文查找替换**　工作区分段显示的代码可以跨段搜索、逐个替换或全部替换，支持区分大小写、全词和正则表达式。
- **撤销与重做**　每个窗口独立保留编辑记录。跨段替换、修改 JSON 树节点、应用 Markdown 格式后都可撤销或重做。
- **Markdown 保存**　在旧文件保存完成前打开新文档，两份文档各自保留保存位置和修改状态。桌面版发现目标文件被其他程序改动时，会重新确认保存位置。
- **XML 格式化与压缩**　大文件和小文件都保留相邻标签间用于分隔文字的空格，也保留 `&#32;` 等字符引用的原始写法。仅支持 XML 预定义实体和数字字符引用。
- **密码库备份导入**　遇到重复网址和用户名时可逐条核对，默认保留本机。可选择「单独保存」保留两份，或指定要替换的本机账号。确认前会显示新增和替换数量。

### 安装与升级

升级前请保存重要文档，使用密码库的用户建议先导出加密备份，然后完全退出旧版。桌面版沿用已有设置、草稿和密码库。普通窗口默认在本机明文保存草稿，处理敏感内容请使用临时窗口。

| 平台 | 安装包 |
| --- | --- |
| macOS · Apple 芯片 | [Fxxkkit-0.6.0-macOS-arm64.dmg](https://github.com/Aaronsound/Fxxkkit/releases/download/v0.6.0/Fxxkkit-0.6.0-macOS-arm64.dmg) |
| macOS · Intel | [Fxxkkit-0.6.0-macOS-x64.dmg](https://github.com/Aaronsound/Fxxkkit/releases/download/v0.6.0/Fxxkkit-0.6.0-macOS-x64.dmg) |
| Windows · x64 | [Fxxkkit-0.6.0-Windows-x64-Setup.exe](https://github.com/Aaronsound/Fxxkkit/releases/download/v0.6.0/Fxxkkit-0.6.0-Windows-x64-Setup.exe) |

28 组回归测试和接近 20 MiB 的 JSON、XML 测试均已通过。两个 macOS 版本均已通过桌面测试，其中 Intel 版通过 Rosetta 运行。macOS 版使用本地临时签名，未经 Apple 公证。Windows 安装包未签名，已核对打包内容，尚未在 Windows 实机运行。

[下载 SHA-256 校验文件](https://github.com/Aaronsound/Fxxkkit/releases/download/v0.6.0/SHA256SUMS-0.6.0.txt) · [查看 v0.5.0 以来的全部变更](https://github.com/Aaronsound/Fxxkkit/compare/v0.5.0...v0.6.0)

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
