<div align="center">
  <img alt="Fxxkkit" src="src/brand.png" width="88" />
  <h1>Fxxkkit</h1>
  <p>macOS 和 Windows 上的本地开发工具箱</p>
  <p>
    <a href="https://github.com/Aaronsound/Fxxkkit/releases/latest">下载最新版</a> ·
    <a href="CHANGELOG.md">版本说明</a> ·
    <a href="preview/fxxkkit-compare.png">查看 JSON 对比</a>
  </p>
</div>

调试接口时，把响应粘贴进 Fxxkkit，按 Enter 就能看到处理结果。遇到 Base64 编码的 JSON，可以在同一个窗口里完成解码、格式化和字段搜索，随时退回上一步。左侧保留输入，右侧随编辑实时更新。

![Fxxkkit 极简模式中的订单响应，左侧为解码后的原文，右侧展开了嵌套 JSON](preview/fxxkkit-json.png)

## 下载与安装

| 平台 | 下载 v0.4.0 | 安装方式 |
| --- | --- | --- |
| macOS · Apple 芯片 | [下载 ARM64 版](https://github.com/Aaronsound/Fxxkkit/releases/download/v0.4.0/Fxxkkit-0.4.0-macOS-arm64.dmg) | 打开 DMG，把 Fxxkkit 拖到“应用程序” |
| macOS · Intel | [下载 x64 版](https://github.com/Aaronsound/Fxxkkit/releases/download/v0.4.0/Fxxkkit-0.4.0-macOS-x64.dmg) | 打开 DMG，把 Fxxkkit 拖到“应用程序” |
| Windows · x64 | [下载安装程序](https://github.com/Aaronsound/Fxxkkit/releases/download/v0.4.0/Fxxkkit-0.4.0-Windows-x64-Setup.exe) | 运行 EXE，选择安装目录 |

Mac 用户可以在“关于本机”中查看芯片类型。macOS 版使用临时签名，未经 Apple 公证。Windows 安装包未签名。升级前请先保存重要文档并退出旧版。

[查看本版更新](https://github.com/Aaronsound/Fxxkkit/releases/tag/v0.4.0) · [下载 SHA-256 校验文件](https://github.com/Aaronsound/Fxxkkit/releases/download/v0.4.0/SHA256SUMS-0.4.0.txt)

## 从一条接口响应开始

启动后默认进入极简模式。在“设置”中开启“粘贴时自动识别”，将下面这段示例粘贴到输入框。

```text
eyJvcmRlcklkIjoiT1JELTAwMSIsInN0YXR1cyI6InBhaWQifQ==
```

1. 按 Enter 执行 Base64 解码，右侧会出现一条订单记录。
2. 点结果区的“JSON 格式化”，切换到“树形”，搜索 `status`，即可看到值 `paid`。
3. 点“上一步”回到编码原文。连续处理多步后也可以直接点“回到原文”。

想比较两次响应时，把两份 JSON 一起拖进窗口，选择“直接对比”。对比结果按字段路径列出新增、删除和修改，忽略对象键顺序和缩进，数组按下标比较。

<details>
<summary>查看两份订单 JSON 的差异</summary>

![订单状态从 paid 改为 shipped，并新增了 carrier 字段](preview/fxxkkit-compare.png)

</details>

## 常用操作

| 场景 | 操作 |
| --- | --- |
| JSON 和 XML | 格式化、压缩、校验、定位错误。树形视图可搜索键名或值，复制字段值、JSONPath 或 XPath。 |
| JSON 整理 | 递归排序键名、展开内嵌 JSON、转义与还原字符串、提取键名、与 CSV 互转。 |
| Markdown 和文本 | 分栏编辑与预览 Markdown，将工作区的结果插入文档。文本支持逐行去重、排序和大小写转换。 |
| 编码和实用工具 | Base64、URL、Unicode、HTML 实体、时间戳和进制转换，生成 UUID、密码或计算 SHA 摘要。 |
| 同时处理多份内容 | 多次打开同一工具，拖动侧栏排序，双击重命名，右键复制窗口或关闭其他窗口。拖入多个文件可分别打开。 |
| 大文件 | 支持单个文件最大 20 MiB，建议使用 UTF-8。长文本分段编辑，复制和保存使用全文。超过 2,097,152 个字符的结果仅提供代码视图。 |

可在“设置 → 启动时打开”选择[极简模式](preview/fxxkkit-home.png)或工作区。在极简模式中，首次执行后输入才会出现在左侧列表。拖动中间分割线调整左右宽度，双击恢复等宽。按 Esc 退出放大。

| 快捷键 | macOS | Windows |
| --- | --- | --- |
| 首次执行 / 换行 | Enter / Shift+Enter | Enter / Shift+Enter |
| 重新执行 | ⌘Enter | Ctrl+Enter |
| 新建窗口 | ⌥⌘N | Ctrl+Alt+N |
| 搜索树形视图 | ⌘F | Ctrl+F |
| 保存极简模式结果或 Markdown 源码 | ⌘S | Ctrl+S |
| Markdown 另存为 | ⇧⌘S | Ctrl+Shift+S |
| 清空输入后 5 秒内撤销 | ⌘Z | Ctrl+Z |

极简模式会按结果格式选择扩展名，打开文件后会沿用原文件主名。桌面版 Markdown 首次保存时选择位置，之后在同一窗口直接保存。若外部程序已修改目标文件，会重新确认位置。网页版普通保存默认下载文件。

## 草稿和密码库

- **普通窗口**默认在本机明文保存草稿和处理步骤。重启时可选择“恢复草稿”。可以在[设置](preview/fxxkkit-settings.png)中关闭“自动保存草稿”并清除已有副本。重要文档请另存为文件。
- **临时窗口**适合处理敏感文本。在粘贴前点“新建窗口”旁的箭头，选择“新建临时窗口”。侧栏隐藏原文和文件名，关闭后无法恢复内容，其他窗口的草稿不受影响。
- **密码库**在“选择操作 → 打开密码库”中管理网站、用户名和密码。主密码至少 8 位。密码库保持单实例，离开时锁定。默认闲置 5 分钟锁定，复制密码后自动清除默认关闭，可选 15、30 或 60 秒。清除前会检查剪贴板内容是否仍为该密码。网页版需允许读取剪贴板并保持页面在前台。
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
