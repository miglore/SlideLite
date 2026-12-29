# 轻映 · SlideLite

单文件 Windows 演示文稿编辑器。可以在本机打开 PPT 和 PPTX、修改文字、插入图片、调整页面顺序并全屏放映。无需安装 WPS 或 Microsoft Office。

[查看发布版本](../../releases) · [MIT 许可证](LICENSE)

![轻映编辑示例文稿的界面](docs/editor.png)

## 快速使用

1. 在 Windows 10 或 11 的 64 位电脑上运行 `SlideLite.exe`。需要 .NET Framework 4.8 和 [Microsoft Edge WebView2 运行时](https://developer.microsoft.com/zh-cn/microsoft-edge/webview2/)。
2. 拖入文稿或点击「选择文件」。也可以打开内置示例，先试用编辑功能。
3. 双击文本框改字，拖动对象调整位置。按 F5 放映，用方向键翻页，按 Esc 退出。
4. 按 Ctrl + S 另存为 PPTX。旧版 PPT 会先在本地转换，请保留原件，检查转换结果。

当前为预览版，EXE 未签名，尚未完成真实 Windows 桌面验证。请使用可信文稿进行测试。

## 从源代码构建

使用 Python 3.12 和 PowerShell 7.4（pwsh，含 Roslyn）在项目根目录依次运行以下命令。第一步从 Python 官方站与 NuGet 下载嵌入版解释器、.NET 参考程序集和 WebView2 SDK，并核对 SHA-256。其余步骤可离线运行。

```
python -X utf8 prepare.py
python -X utf8 page.py
python -X utf8 pack.py
pwsh -NoProfile -File compile.ps1
pwsh -NoProfile -File inspect.ps1
```

生成 SlideLite.exe，构建时会写入新程序集标识，因此不同构建的散列会变化。使用空目录构建，不要覆盖正在运行的程序。

## 实现与限制

- Shell.cs 负责 WebView2、文件另存和旧格式导入。WebView2 在本地用户目录创建运行数据。启动时解压驱动到临时目录，导入旧文件时解压内置 Python 和转换代码。正常结束时尝试清理临时目录，异常退出可能遗留文件。
- ui.html、app.js 和 page.py 负责中文界面、缩略图、部分文本样式继承、编辑与放映。未使用远程网站。保存副本时应保留原件，另存不是数据脱敏或清理工具。
- 80 MiB 上限。导入 PowerPoint 97–2003 文稿后仅导出 PPTX。复杂母版、表格、图表、动画和混合文字样式可能无法还原。不能编辑所有类型的对象。不要使用加密文稿。
- 用 Chromium 自动化验证了编辑、放映和保存数据流程，旧版转换使用相同版本的 Python 包在 Linux 上单独验证。Windows 文件对话框、WebView2 与内置 Python 的完整运行仍待验证。

## 依赖

- PPTXjs 2.0.0，MIT，[项目主页](https://github.com/meshesha/PPTXjs)。随附 npm 发布的浏览器构建和源映射。page.py 在构建时本地化默认文字。fflate 使用 MIT 许可。
- ppt2pptx 0.4.2，MIT，[项目主页](https://github.com/HuiTurn/ppt2pptx)。附 Python 包源码。
- 微软 WebView2 SDK 1.0.2903.40 与 CPython 3.13.12 嵌入版的授权文本包含在下载包和生成程序的帮助中。
- 本项目适配代码按 LICENSE 中的 MIT 许可提供。各第三方组件保留各自许可。
