<div align="center">
  <img alt="Fxxkkit" src="src/brand.png" width="96" />
  <h1>Fxxkkit</h1>
  <p>在本机格式化 JSON 和 XML、编辑 Markdown、转换文本与管理账号。</p>
  <p>macOS · Windows · 简体中文</p>
</div>

把接口响应粘贴到 Fxxkkit，按 Enter 就能在左侧编辑原文、右侧查看结果。修改原文时结果自动更新。打开多个窗口，可以同时对照不同环境的响应，或把格式化后的数据插入 Markdown 文档。

![极简模式中的 JSON 树形视图](preview/fxxkkit-json.png)

## 下载与安装

在 [GitHub Releases](https://github.com/Aaronsound/fxxkkit/releases/latest) 下载对应平台的安装包。macOS 用户可在“关于本机”中查看芯片类型。

| 平台 | 文件 | 安装方式 |
| --- | --- | --- |
| macOS Apple 芯片 | `Fxxkkit-0.3.8-macOS-arm64.dmg` | 打开磁盘映像，将 Fxxkkit 拖到“应用程序” |
| macOS Intel | `Fxxkkit-0.3.8-macOS-x64.dmg` | 打开磁盘映像，将 Fxxkkit 拖到“应用程序” |
| Windows 64 位 | `Fxxkkit-0.3.8-Windows-x64-Setup.exe` | 运行安装程序，选择安装目录 |

也可以运行 `npm run build`，用浏览器直接打开 `dist/index.html`。

## 功能

- **JSON 与 XML**　格式化、压缩、校验和树形浏览。JSON 支持复制字段值和 JSONPath、对比两份文档、字符串转义与还原、提取键名和转换 CSV。
- **Markdown 与文本**　实时分栏预览、编辑和保存 Markdown，按行去重、排序或转换大小写。
- **编码与转换**　Base64、URL、Unicode、HTML 实体、时间戳和进制转换。
- **常用工具**　UUID、随机密码、SHA 摘要和本地加密密码库。账号可分组、搜索、备份和导入。
- **多窗口与大文件**　单个文本文件最大 20 MiB。长文本可分段编辑，转换在后台运行，复制和保存包含全文。

## 试用

默认启动极简模式。可在“设置 → 启动时打开”选择工作区。点“新建窗口”或按 ⌥⌘N（Windows 为 Ctrl+Alt+N）创建独立输入。首次按 Enter 或点击执行后才会在左侧出现标签，Shift+Enter 可换行。已执行的窗口中可直接修改原文，结果自动更新。双击窗口标题或点铅笔图标重命名，按 Enter 保存，按 Esc 取消。清空标题可恢复自动命名。执行后原文和结果左右分栏。拖动分割线调整宽度，双击恢复等宽。右上角可收起结果或放大面板，按 Esc 退出放大。窄屏可切换原文和结果。关闭挂饰后，点击设置旁的星光图标可重新开启。通过“选择操作 → 打开密码库”在极简模式内管理账号，切换窗口时自动锁定。[查看极简模式](preview/fxxkkit-home.png)

极简模式执行 JSON 格式化后，在结果区切换“代码 / 树形”。点击节点可复制 JSONPath 或字段值。顶部提供格式化、压缩、转义、还原，更多菜单包含键名列表、JSON 转 CSV、JSON 对比。窄窗口下从“操作”菜单切换。超过 2 Mi 字符的结果采用分段代码视图。[查看树形视图](preview/fxxkkit-json.png)

1. 将 JSON 文件拖入工作区，切换输入和结果的分段。格式化、复制全文和保存结果都作用于整份文本。
2. 同时打开两个 JSON 工具，分别编辑不同内容，停顿一秒后退出并重新打开。选择“恢复草稿”可继续编辑。按 Esc 可将恢复推迟到下次启动。
3. 在极简模式中打开同一个文件，执行转换。大文本在后台处理，任务进行时可取消。单个导入文件上限为 20 MiB，建议使用 UTF-8。

**本地数据**　自动保存草稿默认开启。普通工具输入和极简模式输入的草稿以明文保存在本机，密码库和生成结果不写入草稿。处理敏感文本前可在[设置](preview/fxxkkit-settings.png)中关闭“自动保存草稿”并清除已有副本。重要文档请另存为文件。

桌面版从 WorkKit 升级时沿用原有数据目录，支持旧版 `.workkit` 备份。网页版和桌面版的存储相互独立。迁移已有密码库时，请先在原版导出加密备份，再在桌面版首次进入密码库时选择“从加密备份恢复”。

## 开发与验证

本项目使用 Node.js 22.22.0 验证。浏览器测试默认使用本机 Chrome，也可以通过 `CHROME_PATH` 指定 Chromium 可执行文件。

| 命令 | 用途 |
| --- | --- |
| `npm ci` | 根据锁文件安装依赖 |
| `npm run dev` | 启动前端开发服务器 |
| `npm run desktop` | 构建并启动 Electron |
| `npm test` | 检查类型、构建单文件应用、执行功能测试 |
| `node tests/large-transforms.mjs --full` | 测试接近 20 MiB 的 JSON 和 XML |
| `npm run test:desktop` | 用临时用户目录测试已构建的桌面应用 |

## 打包

构建输出位于 `release/fxxkkit/`。本地预览包不自动发布。macOS 包使用临时签名，未经 Apple 公证。Windows 安装包未签名。

| 目标 | 构建命令 | 在目标平台验证打包后的程序 |
| --- | --- | --- |
| macOS Apple 芯片 | `npm run pack:mac` | `npm run test:desktop -- release/fxxkkit/mac-arm64/Fxxkkit.app` |
| macOS Intel | `npm run pack:mac-intel` | `npm run test:desktop -- release/fxxkkit/mac/Fxxkkit.app` |
| Windows x64 | `npm run pack:win` | `npm run test:desktop -- release/fxxkkit/win-unpacked/Fxxkkit.exe` |
