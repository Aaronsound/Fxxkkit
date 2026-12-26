<div align="center">
  <img alt="Fxxkkit" src="src/brand.png" width="88" />
  <h1>Fxxkkit</h1>
  <p>macOS 和 Windows 离线开发工具箱 · 接口调试、文档编辑与账号管理</p>
  <p>
    <a href="https://github.com/Aaronsound/Fxxkkit/releases/tag/v0.8.0">下载 v0.8.0</a> ·
    <a href="CHANGELOG.md">版本说明</a> ·
    <a href="examples">示例文件</a>
  </p>
</div>

**Fxxkkit** 把 JSON、XML、Base64、时间戳转换、Markdown 编辑和本地加密密码库放在同一个桌面应用里。日常处理一段内容时，在极简模式粘贴并按 Enter，左侧保留原文，右侧显示结果。需要同时处理多份文件时，切到工作区，各个窗口可独立编辑、撤销和保存。

**v0.8.0** 能直接识别日志里的转义 JSON，自动还原并格式化。对比接口响应时可以切换原文和当前结果。时间戳支持微秒精度，单位选错时可以保留原数字重新解析。[查看全部更新](https://github.com/Aaronsound/Fxxkkit/releases/tag/v0.8.0)

## 下载与安装

| 平台 | 下载 v0.8.0 | 安装方式 |
| --- | --- | --- |
| macOS · Apple 芯片 | [下载 ARM64 版](https://github.com/Aaronsound/Fxxkkit/releases/download/v0.8.0/Fxxkkit-0.8.0-macOS-arm64.dmg) | 打开 DMG，把 Fxxkkit 拖到“应用程序” |
| macOS · Intel | [下载 x64 版](https://github.com/Aaronsound/Fxxkkit/releases/download/v0.8.0/Fxxkkit-0.8.0-macOS-x64.dmg) | 打开 DMG，把 Fxxkkit 拖到“应用程序” |
| Windows · x64 | [下载安装程序](https://github.com/Aaronsound/Fxxkkit/releases/download/v0.8.0/Fxxkkit-0.8.0-Windows-x64-Setup.exe) | 运行 EXE，选择安装目录 |

Mac 用户可以在“关于本机”中查看芯片类型。macOS 版使用临时签名，未经 Apple 公证。Windows 安装包未签名。升级前请保存正在编辑的文档，使用密码库的用户建议先导出加密备份，然后退出旧版。

[下载 SHA-256 校验文件](https://github.com/Aaronsound/Fxxkkit/releases/download/v0.8.0/SHA256SUMS-0.8.0.txt) 后，在安装包所在目录运行以下命令之一，将结果与校验文件中对应文件名那一行比对。

- 在 macOS 终端运行 `shasum -a 256 Fxxkkit-0.8.0-*.dmg`
- 在 Windows PowerShell 运行 `Get-FileHash .\Fxxkkit-0.8.0-Windows-x64-Setup.exe -Algorithm SHA256`

## 从日志里还原 JSON

复制下面一行，粘贴到极简模式。默认开启的「智能识别」会选中「JSON 还原并格式化」，按 Enter 即可查看订单。

```text
{\"orderId\":\"ORD-2026-001\",\"status\":\"paid\",\"items\":[{\"sku\":\"KEY-01\",\"name\":\"机械键盘\",\"qty\":2},{\"sku\":\"MOUSE-02\",\"name\":\"无线鼠标\",\"qty\":1}],\"delivery\":{\"city\":\"杭州\",\"method\":\"快递\"}}
```

![极简模式保留转义原文，右侧显示还原并格式化后的订单](preview/fxxkkit-json.png)

1. 点「更多 → JSON 对比」。左侧默认选中「当前结果」，将它复制到右侧。
2. 在右侧将 `status` 从 `paid` 改为 `shipped`，再将第一件商品的 `qty` 从 `2` 改为 `4`。点「开始对比」，结果中会列出两处修改。
3. 想核对日志原文时，点「原始内容」。切回「当前结果」时，刚才在右侧编辑的订单仍会保留。

![用还原后的 JSON 对比订单状态和商品数量](preview/fxxkkit-json-source.png)

仅当还原一层后得到有效的 JSON 对象或数组时，才会自动执行还原。正常 JSON 里的转义字段会保留。右侧切换到「树形」即可展开商品明细。经过转义或还原后，树形视图只读，修改左侧原文仍会更新结果。点步骤名可回退，点「从原文开始」可重新选择操作。

## 比较两次接口响应

订单和商品都换了顺序，怎样找出数量变化的商品？可以用这两份示例试一遍。

1. 分别下载[原始订单](examples/orders-before.json)和[更新后的订单](examples/orders-after.json)，同时拖入极简模式，选择「直接对比」。
2. 展开「对比设置」，将「数组比较」设为「按字段匹配」，默认匹配字段填 `id`。
3. 点「添加路径规则」，数组路径填 `$.orders[*].items`，匹配字段填 `sku`，再点「开始对比」。
4. 结果只剩一处修改。订单 `102` 中，商品 `NOTE-01` 的数量从 `3` 变为 `8`。点两个数字旁的定位图标，可以分别查看它们在两份文件中的实际位置。按 Esc 退出定位。

![定位对比文件中的新数量 8，左侧自动展开对应的 JSON 树节点](preview/fxxkkit-compare.png)

若响应中还包含时间戳或请求编号，可在「忽略字段」填入 `timestamp, requestId`，排除各层级的同名字段。点击「导出结果」可以保存当前筛选条件下的全部差异。

## 选择粘贴后的操作

在[设置](preview/fxxkkit-settings.png)里找到「内容识别」，可以选择以下三种方式。

| 方式 | 粘贴整段内容时 |
| --- | --- |
| 智能识别（默认） | 根据内容选择操作。撤销粘贴时，原文和操作一起恢复。 |
| 手动优先 | 例如先选「Base64 编码」，再粘贴 JSON，当前窗口会继续编码。点图钉可解除固定，新窗口仍会自动识别。 |
| 关闭识别 | 保留当前操作，按需手动切换。升级前已关闭识别的用户会保留原设置。 |

在智能识别下，新建一个极简窗口，粘贴下面的 Base64 文本。

```text
eyJvcmRlcklkIjoiT1JELTAwMSIsInN0YXR1cyI6InBhaWQifQ==
```

1. 按 Enter 执行 Base64 解码，右侧会出现一条订单记录。
2. 点结果区的“JSON 格式化”，切换到“树形”，搜索 `status`，即可看到值 `paid`。
3. 点“上一步”回到编码原文，再点“前进”即可恢复修改过的内容。连续处理多步后也可以直接点“回到原文”。

## 换算接口日志的时间

把 `2026-01-01T08:00:00.123456+08:00` 粘贴到极简模式并按 Enter，会得到微秒时间戳 `1767225600123456`。也可以把这一行存为 `orders.log`，在工作区打开，选择纽约作为目标时区。当地时间是 `2025-12-31 19:00:00.123456`。

![工作区识别日志中的时区和微秒，将时间换算为纽约当地时间](preview/fxxkkit-time.png)

如果把 `1767225600` 按毫秒解析，日期会落在 1970 年。点「按秒解析」可保留原数字，得到北京时间 2026 年 1 月 1 日 08:00。若想把同一时刻换成不同单位，请用下拉菜单切换秒、毫秒和微秒。

## 常用操作

| 场景 | 操作 |
| --- | --- |
| JSON 和 XML | 格式化、压缩、校验、定位错误。树形视图可搜索键名或值，复制字段值、JSONPath 或 XPath。在 JSON 树搜索框输入 `$.orders[*].status` 可逐项定位订单状态，右键可编辑节点或在新窗口打开。 |
| JSON 整理 | 递归排序键名、展开内嵌 JSON、转义与还原字符串、提取键名、与 CSV 互转。 |
| Markdown 和文本 | [Markdown 分栏](preview/fxxkkit-markdown.png)支持双向同步滚动。再次点击格式按钮可取消格式。预览显示任务勾选状态和图片说明，不加载外部图片。长文档翻段时保留预览模式，跨段显示代码块、重复表头并延续有序列表编号。文本支持逐行去重、排序和大小写转换。 |
| 全文编辑 | 工作区可以跨段查找和替换，保留 CRLF 换行。每个窗口单独撤销和重做，包括批量替换、修改树节点和应用 Markdown 格式。 |
| 编码和实用工具 | Base64、URL、Unicode、HTML 实体、时间戳和进制转换，生成 UUID、密码或计算 SHA 摘要。 |
| 同时处理多份内容 | 多次打开同一工具，拖动侧栏排序，双击重命名，右键复制窗口或关闭其他窗口。拖入多个文件可分别打开。 |
| 大文件 | 支持单个文件最大 20 MiB，建议使用 UTF-8。长文本分段编辑，复制和保存使用全文。JSON 对比中，单侧超过 2,097,152 个字符时可以定位源码和复制路径，暂不显示该侧完整树。 |

可在“设置 → 启动时打开”选择[极简模式](preview/fxxkkit-home.png)或工作区。在极简模式中，首次执行后输入才会出现在左侧列表。拖动中间分割线调整左右宽度，双击恢复等宽。按 Esc 退出放大。

## 窗口与快捷键

按 `⌘P` 或 `Ctrl+P` 打开[窗口搜索](preview/fxxkkit-windows.png)，用方向键选择，按 Enter 跳转。输入「订单 JSON」，可以同时匹配窗口名和工具名。Markdown 另存为后，仍可用最初的文件名找到窗口。临时窗口的文件名不参与搜索。

| 快捷键 | macOS | Windows |
| --- | --- | --- |
| 首次执行 / 换行 | Enter / Shift+Enter | Enter / Shift+Enter |
| 重新执行 | ⌘Enter | Ctrl+Enter |
| 新建窗口 | ⌥⌘N | Ctrl+Alt+N |
| 搜索已打开窗口 | ⌘P | Ctrl+P |
| 关闭当前工具窗口 | ⌘W | Ctrl+W |
| 恢复最近关闭的普通窗口 | ⇧⌘T | Ctrl+Shift+T |
| 下一个 / 上一个窗口 | Ctrl+Tab / Ctrl+Shift+Tab | Ctrl+Tab / Ctrl+Shift+Tab |
| 查找原文或搜索树形视图 | ⌘F | Ctrl+F |
| 查找替换 | ⇧⌘H | Ctrl+H |
| 撤销 / 重做 | ⌘Z / ⇧⌘Z | Ctrl+Z / Ctrl+Y |
| 放大 / 缩小 / 重置代码字号 | ⌘+ / ⌘− / ⌘0 | Ctrl++ / Ctrl+− / Ctrl+0 |
| 保存处理结果或 Markdown 源码 | ⌘S | Ctrl+S |
| Markdown 加粗 / 斜体 | ⌘B / ⌘I | Ctrl+B / Ctrl+I |
| Markdown 另存为 | ⇧⌘S | Ctrl+Shift+S |
| 极简模式清空输入后 5 秒内撤销 | ⌘Z | Ctrl+Z |

以上快捷键以桌面版为准。浏览器可能优先处理关闭、切换和恢复标签页等快捷键。极简模式可以点“新建窗口”旁的箭头，再点“切换窗口”，在弹窗底部恢复窗口。

## 文件与保存

- 默认按扩展名打开 JSON、XML、CSV 和 Markdown。开启智能识别后，两种模式也会根据内容识别日志中的日期、转义 JSON、URL 参数和 HTML 实体。从「全部工具」打开无法识别的文本时，默认显示文本统计。
- 极简模式保存结果时沿用原文件主名，按输出格式选择扩展名。桌面版 Markdown 首次保存时选择位置，之后在同一窗口直接保存。若其他程序已修改目标文件，会重新确认位置。
- 在极简模式误点清空后，5 秒内撤销可恢复原文、选区、编辑记录和已确认的 Markdown 保存位置。
- 在工作区撤销清空时，文件名和换行格式也会恢复。大文件会回到之前编辑的段落。把结果插入已有 Markdown 时，原文末尾的空格和换行会保留，撤销一次即可移除追加的代码块。
- Markdown 确认写入后会清除对应的独立草稿。保存期间的新修改、其他处理步骤和无法确认下载是否完成的网页草稿会保留。

## 草稿与临时窗口

- **关闭后恢复**只在本次运行内有效，最多保留最近 8 个普通窗口，大文本会减少保留数量。恢复时不复用原文件的写入权限。密码库、临时窗口和生成结果均排除在外。
- **普通窗口**默认在本机明文保存草稿和处理步骤。重启时可选择“恢复草稿”。可以在[设置](preview/fxxkkit-settings.png)中关闭“自动保存草稿”并清除已有副本。重要文档请另存为文件。
- **临时窗口**适合处理敏感文本。在粘贴前点“新建窗口”旁的箭头，选择“新建临时窗口”。侧栏隐藏原文和文件名，关闭后无法恢复内容，其他窗口的草稿不受影响。

## 密码库

在极简模式中点「选择操作 → 打开密码库」，首次使用设置至少 8 个字符的主密码。在工作区打开同一个密码库时需要重新解锁，窗口搜索中只保留一条记录。

用空格分隔关键词，例如输入「订单 生产」，再按分组或环境筛选。搜索范围包括名称、网址、用户名、分组、环境和备注。修改或清空筛选条件后，已显示的密码会重新隐藏。

![使用虚构账号演示组合搜索「订单 生产」](preview/fxxkkit-vault.png)

- **账号管理**　可生成随机密码、填写加密备注、检查重复账号和批量分组。导入加密备份时可逐条预览冲突，默认保留本机记录，也可单独保存或指定要替换的账号。
- **防止误关**　批量分组或处理导入冲突时，如果已有选择，关闭弹窗会先确认。按 Esc 可回到原处继续操作。密码库仍按原设置自动锁定。
- **自动锁定**　密码库保持单实例，离开时锁定，默认闲置 5 分钟后锁定。桌面版默认随电脑锁屏锁定，可在安全设置中调整。
- **剪贴板**　可选复制密码 15、30 或 60 秒后自动清除，默认关闭。清除前会检查剪贴板内容是否仍为该密码。网页版需允许读取剪贴板并保持页面在前台。
- **备份和迁移**　加密备份文件名包含本地日期和时间，精确到毫秒。检查备份时可按 Esc 取消。桌面版沿用 WorkKit 的本地数据目录，支持旧版 `.workkit` 备份。网页版与桌面版的存储相互独立，迁移前请先导出加密备份。

## 开发与验证

本项目使用 Node.js 22.22.0 验证。运行 `npm ci` 和 `npm run build` 后，可用浏览器直接打开 `dist/index.html`。浏览器测试默认使用本机 Chrome，也可以通过 `CHROME_PATH` 指定 Chromium 可执行文件。

| 命令 | 用途 |
| --- | --- |
| `npm ci` | 根据锁文件安装依赖 |
| `npm run dev` | 启动前端开发服务器 |
| `npm run desktop` | 构建并启动 Electron |
| `npm test` | 检查类型、构建单文件应用、执行功能测试 |
| `node tests/large-transforms.mjs --full` | 测试接近 20 MiB 的 JSON 和 XML |
| `npm run test:desktop` | 用临时用户目录测试已构建的桌面应用 |

## 打包

构建输出位于 `release/fxxkkit/`。本地构建不会自动发布到 GitHub。

| 目标 | 构建命令 | 在目标平台验证打包后的程序 |
| --- | --- | --- |
| macOS Apple 芯片 | `npm run pack:mac` | `npm run test:desktop -- release/fxxkkit/mac-arm64/Fxxkkit.app` |
| macOS Intel | `npm run pack:mac-intel` | `npm run test:desktop -- release/fxxkkit/mac/Fxxkkit.app` |
| Windows x64 | `npm run pack:win` | `npm run test:desktop -- release/fxxkkit/win-unpacked/Fxxkkit.exe` |
