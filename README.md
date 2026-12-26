<div align="center">
  <img alt="Fxxkkit" src="src/brand.png" width="88" />
  <h1>Fxxkkit</h1>
  <p>macOS 和 Windows 上的本地开发工具箱 · JSON 对比与编辑、XML 格式化、编码转换和 Markdown 预览</p>
  <p>
    <a href="https://github.com/Aaronsound/Fxxkkit/releases/tag/v0.5.0">下载 v0.5.0</a> ·
    <a href="CHANGELOG.md">版本说明</a> ·
    <a href="preview/fxxkkit-compare.png">查看 JSON 对比</a>
  </p>
</div>

**Fxxkkit** 把调试接口时常用的操作放在一个桌面窗口里。粘贴内容，按 Enter，就能在左侧保留原文、右侧查看结果。解码后的 JSON 可以直接展开成树，修改节点时原文会同步更新。文件和文本在本机处理，离线也能用。

![在 JSON 树中用 $.orders[*].status 定位订单状态，右键复制字段或编辑节点](preview/fxxkkit-json.png)

## 下载与安装

| 平台 | 下载 v0.5.0 | 安装方式 |
| --- | --- | --- |
| macOS · Apple 芯片 | [下载 ARM64 版](https://github.com/Aaronsound/Fxxkkit/releases/download/v0.5.0/Fxxkkit-0.5.0-macOS-arm64.dmg) | 打开 DMG，把 Fxxkkit 拖到“应用程序” |
| macOS · Intel | [下载 x64 版](https://github.com/Aaronsound/Fxxkkit/releases/download/v0.5.0/Fxxkkit-0.5.0-macOS-x64.dmg) | 打开 DMG，把 Fxxkkit 拖到“应用程序” |
| Windows · x64 | [下载安装程序](https://github.com/Aaronsound/Fxxkkit/releases/download/v0.5.0/Fxxkkit-0.5.0-Windows-x64-Setup.exe) | 运行 EXE，选择安装目录 |

Mac 用户可以在“关于本机”中查看芯片类型。macOS 版使用临时签名，未经 Apple 公证。Windows 安装包未签名。升级前请保存正在编辑的文档，使用密码库的用户建议先导出加密备份，然后退出旧版。

[查看本版更新](https://github.com/Aaronsound/Fxxkkit/releases/tag/v0.5.0) · [下载 SHA-256 校验文件](https://github.com/Aaronsound/Fxxkkit/releases/download/v0.5.0/SHA256SUMS-0.5.0.txt)

## 从一条接口响应开始

启动后默认进入极简模式。在“设置”中开启“粘贴时自动识别”，将下面这段示例粘贴到输入框。

```text
eyJvcmRlcklkIjoiT1JELTAwMSIsInN0YXR1cyI6InBhaWQifQ==
```

1. 按 Enter 执行 Base64 解码，右侧会出现一条订单记录。
2. 点结果区的“JSON 格式化”，切换到“树形”，搜索 `status`，即可看到值 `paid`。
3. 点“上一步”回到编码原文，再点“前进”即可恢复修改过的内容。连续处理多步后也可以直接点“回到原文”。

## 比较两次接口响应

同一批订单换了排列顺序，时间戳也变了，怎样只看订单本身的变化？

1. 同时拖入两份 JSON 文件，选择「直接对比」。
2. 展开「对比设置」，将 `timestamp` 和 `requestId` 填入「忽略字段」。同名字段在所有层级都会被忽略。
3. 将「数组比较」设为「按字段匹配」，填写对象的唯一字段 `id`，点「开始对比」。

下图中只有订单 2 的状态从 `paid` 改成了 `shipped`。点击字段路径或值即可复制，点击「导出结果」可保存当前筛选条件下的所有页。

![按 id 匹配订单并忽略时间戳，结果中只保留实际变化的状态字段](preview/fxxkkit-compare.png)

## 常用操作

| 场景 | 操作 |
| --- | --- |
| JSON 和 XML | 格式化、压缩、校验、定位错误。树形视图可搜索键名或值，复制字段值、JSONPath 或 XPath。在 JSON 树搜索框输入 `$.orders[*].status` 可逐项定位订单状态，右键可编辑节点或在新窗口打开。 |
| JSON 整理 | 递归排序键名、展开内嵌 JSON、转义与还原字符串、提取键名、与 CSV 互转。 |
| Markdown 和文本 | [Markdown 分栏](preview/fxxkkit-markdown.png)支持双向同步滚动。查找或替换原文时保留 CRLF 换行。设置里可开启“显示不可见字符”。文本支持逐行去重、排序和大小写转换。 |
| 编码和实用工具 | Base64、URL、Unicode、HTML 实体、时间戳和进制转换，生成 UUID、密码或计算 SHA 摘要。 |
| 同时处理多份内容 | 多次打开同一工具，拖动侧栏排序，双击重命名，右键复制窗口或关闭其他窗口。拖入多个文件可分别打开。 |
| 大文件 | 支持单个文件最大 20 MiB，建议使用 UTF-8。长文本分段编辑，复制和保存使用全文。超过 2,097,152 个字符的结果仅提供代码视图。 |

可在“设置 → 启动时打开”选择[极简模式](preview/fxxkkit-home.png)或工作区。在极简模式中，首次执行后输入才会出现在左侧列表。拖动中间分割线调整左右宽度，双击恢复等宽。按 Esc 退出放大。

## 窗口与快捷键

按 `⌘P` 或 `Ctrl+P` 打开[窗口搜索](preview/fxxkkit-windows.png)，输入工具名、文件名或自定义名称，用方向键选择，按 Enter 跳转。极简模式和工作区的窗口都可以搜到。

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
| 放大 / 缩小 / 重置代码字号 | ⌘+ / ⌘− / ⌘0 | Ctrl++ / Ctrl+− / Ctrl+0 |
| 保存处理结果或 Markdown 源码 | ⌘S | Ctrl+S |
| Markdown 另存为 | ⇧⌘S | Ctrl+Shift+S |
| 清空输入后 5 秒内撤销 | ⌘Z | Ctrl+Z |

以上快捷键以桌面版为准。浏览器可能优先处理关闭、切换和恢复标签页等快捷键。极简模式可以点“新建窗口”旁的箭头，再点“切换窗口”，在弹窗底部恢复窗口。

## 文件与保存

- 打开 JSON、XML、CSV 和 Markdown 时优先按扩展名识别。开启「粘贴时自动识别」后，两种模式也会根据内容识别日志等未知类型的文件。
- 极简模式保存结果时沿用原文件主名，按输出格式选择扩展名。桌面版 Markdown 首次保存时选择位置，之后在同一窗口直接保存。若其他程序已修改目标文件，会重新确认位置。
- Markdown 确认写入后会清除对应的独立草稿。保存期间的新修改、其他处理步骤和无法确认下载是否完成的网页草稿会保留。

## 草稿和密码库

- **关闭后恢复**只在本次运行内有效，最多保留最近 8 个普通窗口，大文本会减少保留数量。恢复时不复用原文件的写入权限。密码库、临时窗口和生成结果均排除在外。
- **普通窗口**默认在本机明文保存草稿和处理步骤。重启时可选择“恢复草稿”。可以在[设置](preview/fxxkkit-settings.png)中关闭“自动保存草稿”并清除已有副本。重要文档请另存为文件。
- **临时窗口**适合处理敏感文本。在粘贴前点“新建窗口”旁的箭头，选择“新建临时窗口”。侧栏隐藏原文和文件名，关闭后无法恢复内容，其他窗口的草稿不受影响。
- **密码库**在“选择操作 → 打开密码库”中管理网站、用户名和密码。可生成随机密码、填写加密备注、检查重复账号和批量分组。主密码至少 8 位，修改前可直接导出加密备份。密码库保持单实例，离开时锁定。桌面版默认随电脑锁屏锁定，可在安全设置中调整。默认闲置 5 分钟后锁定。复制密码后可选 15、30 或 60 秒自动清除剪贴板，该功能默认关闭。清除前会检查剪贴板内容是否仍为该密码。网页版需允许读取剪贴板并保持页面在前台。
- **备份和迁移**支持导入加密备份，预览新增、相同和变更的账号。变更项默认保留本机版本，可逐条改用备份。桌面版沿用 WorkKit 的本地数据目录，支持旧版 `.workkit` 备份。网页版与桌面版的存储相互独立，跨版本迁移请先导出加密备份。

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
