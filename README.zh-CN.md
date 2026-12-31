<p align="center"><a href="README.md">English</a> &nbsp;·&nbsp; <a href="README.es.md">Español</a> &nbsp;·&nbsp; <a href="README.de.md">Deutsch</a> &nbsp;·&nbsp; <a href="README.fr.md">Français</a> &nbsp;·&nbsp; <strong>简体中文</strong> &nbsp;·&nbsp; <a href="README.ja.md">日本語</a></p>
<p align="center"><a href="https://github.com/nab138/iloader"><img src="docs/images/mark.svg" width="80" alt="iloader"></a></p>
<h1 align="center">iloader-native</h1>
<p align="center"><strong>在 Mac 或 Windows 电脑上为 iPhone 和 iPad 签名、安装应用</strong><br><a href="https://github.com/nab138/iloader">iloader</a> 的非官方原生移植版。使用 Rust 与 NSH 构建，保留原版的账户、配对数据和安装流程。</p>

<p align="center">
  <a href="https://github.com/hinextxx/iloader-native/releases/latest"><img src="https://img.shields.io/github/v/release/hinextxx/iloader-native?color=1674ce" alt="最新正式版"></a>
  <a href="https://github.com/hinextxx/iloader-native/releases"><img src="https://img.shields.io/github/downloads/hinextxx/iloader-native/total?color=087e8b" alt="发布附件累计下载次数"></a>
  <a href="https://github.com/hinextxx/iloader-native/actions/workflows/release.yml"><img src="https://github.com/hinextxx/iloader-native/actions/workflows/release.yml/badge.svg" alt="构建发布草稿"></a>
  <a href="#installation"><img src="https://img.shields.io/badge/macOS-14%2B%20%C2%B7%20arm64%20%7C%20amd64-445774" alt="macOS 14+ · arm64 | amd64"></a>
  <a href="https://github.com/longbridge/nsh"><img src="https://img.shields.io/badge/Rust-NSH-087e8b?logo=rust" alt="Rust + NSH"></a>
  <a href="LICENSE"><img src="https://img.shields.io/badge/license-MIT-525b70" alt="MIT"></a>
</p>

<p align="center">
  <strong><a href="https://github.com/hinextxx/iloader-native/releases/latest">下载 macOS 正式版 ↓</a></strong>
  &nbsp;·&nbsp; <a href="#windows-preview">Windows x64 预览版</a>
  &nbsp;·&nbsp; <a href="#gallery">界面预览</a>
  &nbsp;·&nbsp; <a href="#installation">安装指南</a>
  &nbsp;·&nbsp; <a href="https://github.com/hinextxx/iloader-native/releases">版本记录</a>
  &nbsp;·&nbsp; <a href="docs/development.md">开发指南</a>
  &nbsp;·&nbsp; <a href="https://github.com/hinextxx/iloader-native/issues">反馈问题</a>
</p>

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/images/zh/home-dark.png">
  <img src="docs/images/zh/home-light.png" width="100%" alt="主窗口中已选中通过 USB 连接的 iPhone，可直接选择稳定版、Nightly 或本地 IPA">
</picture>

## 功能亮点

| 功能 | 使用方式 |
| --- | --- |
| **一键安装** | 选择 SideStore 或 LiveContainer + SideStore 的稳定版、Nightly，也可以导入本地 IPA。应用会使用当前账户签名并安装到选中的设备。 |
| **下载进度** | 查看已下载大小、速度和预计剩余时间。遇到断流可重试，下载期间可以取消。签名和设备安装分别显示实际进度。 |
| **本地缓存** | 每次先核对云端版本，再校验本地 IPA。版本一致便跳过重复下载，各产品的稳定版和 Nightly 独立缓存。 |
| **账户与设备** | 使用已有的 Apple ID 登录，支持双重验证。刷新 USB 和网络设备，管理配对文件、证书与 App ID。 |
| **原生界面** | 使用原生窗口与系统文件选择器，支持深浅色、键盘快捷键和多语言。运行时无需 WebView。 |
| **软件更新** | NSH 按系统和处理器架构查找正式版更新并验证签名，优先下载可用的增量补丁。Windows 预览版通过 GitHub Actions 获取。 |

<a name="gallery"></a>

## 界面预览

以下是 macOS 实际运行界面，账户、设备和进度均为模拟数据。点击图片查看原图。

<table>
  <tr>
    <td width="50%" align="center"><strong>安装进度 · 下载速度与剩余时间</strong><br>
      <a href="docs/images/zh/progress-dark.png"><img src="docs/images/zh/progress-dark.png" width="100%" alt="安装进度 · 下载速度与剩余时间"></a>
    </td>
    <td width="50%" align="center"><strong>下载缓存 · 版本与占用空间</strong><br>
      <a href="docs/images/zh/cache-light.png"><img src="docs/images/zh/cache-light.png" width="100%" alt="下载缓存 · 版本与占用空间"></a>
    </td>
  </tr>
  <tr>
    <td width="50%" align="center"><strong>配对文件 · 选择目标应用</strong><br>
      <a href="docs/images/zh/pairing-light.png"><img src="docs/images/zh/pairing-light.png" width="100%" alt="配对文件 · 选择目标应用"></a>
    </td>
    <td width="50%" align="center"><strong>App ID · 查看标识符与剩余配额</strong><br>
      <a href="docs/images/zh/app_ids-dark.png"><img src="docs/images/zh/app_ids-dark.png" width="100%" alt="App ID · 查看标识符与剩余配额"></a>
    </td>
  </tr>
</table>

<a name="installation"></a>

## 下载与安装

### macOS 正式版

从[最新正式版](https://github.com/hinextxx/iloader-native/releases/latest)选择与你的 Mac 匹配的 **DMG**。在苹果菜单的“关于本机”中查看芯片或处理器。

| Mac | 最低系统 | 安装包文件名结尾 |
| --- | --- | --- |
| Apple Silicon（M 系列） | macOS 14 | `-macos-arm64.dmg` |
| Intel | macOS 14 | `-macos-amd64.dmg` |

1. 双击打开 DMG，把 **iloader-native** 拖到右侧的 **Applications（应用程序）** 文件夹。
2. 推出磁盘映像，退出原版 iloader，然后从“应用程序”启动。
3. 当前版本使用 ad hoc 签名，未经 Apple 公证。若系统拦截，请先确认下载来源，再按 macOS 的“隐私与安全性”提示操作。

同一版本中的 `.tar.gz`、清单、签名和 `.patch` 供自动更新使用。

<a name="windows-preview"></a>

### Windows x64 预览版

**Windows x64 正在预览。** 登录 GitHub，打开 [Windows 测试分支的构建记录](https://github.com/hinextxx/iloader-native/actions/workflows/windows.yml?query=branch%3Awindows-preview)，选择最近一次成功运行，下载并解压 **Artifacts** 下的 `windows-x86_64`。构建产物保留 7 天。

参照[原版 2.4.8](https://github.com/nab138/iloader/releases/tag/v2.4.8)，提供 EXE 和 MSI 两种安装包。以下三种方式**任选一种**，升级时沿用同一种方式。

| 文件名结尾 | 适用场景 | 安装方法 |
| --- | --- | --- |
| `-windows-x64.exe` | **推荐，个人使用** | 安装到当前用户的应用目录，从开始菜单启动。 |
| `-windows-x64.msi` | 多用户、集中部署 | 由管理员通过 Windows Installer 安装到 Program Files。 |
| `-windows-x86_64.zip` | 便携版、NSH 更新 | 将内层 ZIP 完整解压到可写位置，保留独立的 `iloader-native` 文件夹及其 `nsh/` 子目录，运行 `iloader-native.exe`。 |

> 更新会替换应用目录内的文件。请把 IPA、配对文件及其他个人资料放在目录之外。

退出原版 iloader。按[原版说明](https://github.com/nab138/iloader#how-to-use)先用 [iTunes](https://apple.co/ms) 确认 USB 连接。已使用 [Apple 设备](https://apps.microsoft.com/detail/9np83lwlpz9k) 的用户可在其中确认。解锁 iPhone 或 iPad，按提示信任电脑，再按 `Ctrl+R` 刷新。若设备仍未出现，检查线缆、接口和 [Apple 移动设备服务](https://support.apple.com/zh-cn/102347)。

如果启动时提示缺少 `VCRUNTIME140.dll` 或 `VCRUNTIME140_1.dll`，请安装或修复 [Microsoft Visual C++ v14 x64 运行库](https://learn.microsoft.com/zh-cn/cpp/windows/latest-supported-vc-redist?view=msvc-170)。预览程序和安装包均未使用 Authenticode 签名。

## 快速上手

首次使用默认显示英语。可在 **Settings → Language（设置 → 语言）** 中切换，已有用户会沿用原版保存的语言。

1. 解锁 iPhone 或 iPad，首次连接建议使用 USB。按设备提示信任这台电脑，确认窗口右上角的设备名称。
2. 选择已保存的 Apple ID 或添加账户，按提示完成验证。
3. 选择要安装的版本或导入 IPA。安装预置应用时等待配对文件放置完成，再断开设备。

| 操作 | macOS | Windows |
| --- | --- | --- |
| 刷新设备 | ⌘R | `Ctrl+R` |
| 管理配对文件 | ⌘P | `Ctrl+P` |
| 管理证书 | ⇧⌘C | `Ctrl+Shift+C` |
| 查看 App ID | ⇧⌘A | `Ctrl+Shift+A` |
| 查看日志 | ⌘L | `Ctrl+L` |

在 Windows 上，单按 `Alt` 或 `F10` 可打开菜单栏。“帮助”菜单提供设备支持链接和软件更新入口。

### 自动更新

应用在启动时检查正式版，也可从“设置 → 软件更新”手动检查。macOS、Windows EXE 安装版和便携版优先使用 NSH 签名增量更新，无匹配补丁时下载完整包。Windows 会在下载前和重启安装前检查目录，遇到混放文件时提示手动更新。仅 macOS 可选择退出时安装。MSI 版请使用新版 MSI 升级。

应用内更新不拉取 Actions 构建。更新[预览版](#windows-preview)时，先退出应用，再按原方式安装，便携版请解压到新目录。

## 常见问题

**需要迁移原版的数据吗？**

两个应用读写同一份设置、已保存账户和配对数据。请勿同时运行。删除账户或配对信息也会影响原版。首次访问钥匙串时 macOS 可能要求确认，重启后仍需登录。

**已经缓存，为什么还要联网？**

同一个 Nightly 标签的文件可能变化。程序会核对云端附件和本地摘要，确认一致后复用原始 IPA，再按当前账户和设备签名。可在“设置 → 下载缓存”中查看和清理。

**反馈问题时要附上什么？**

请注明系统版本、处理器架构、应用版本和复现步骤。Windows 预览版请附上对应的 Actions 运行链接。分享日志或截图前遮盖邮箱、设备标识、路径和凭据。请勿上传配对文件。

## 技术栈与本地存储

界面使用 [NSH](https://nsh.dev/) 与 [shadcn-nsh](https://github.com/aningdev/shadcn-nsh)，TSX 编译为 QuickJS 字节码。账户、设备和签名功能沿用上游 Rust 模块。

| 数据 | macOS | Windows |
| --- | --- | --- |
| 原版账户、偏好及配对 | `~/Library/Application Support/me.nabdev.iloader/` | `%APPDATA%\me.nabdev.iloader` |
| 登录凭据（默认） | macOS 钥匙串的 `iloader` 服务 | Windows 凭据管理器 |
| 已校验的 IPA | `~/Library/Caches/app.iloader.native.community/downloads/` | `%LOCALAPPDATA%\app.iloader.native.community\downloads` |

## 从源码运行

在 Mac 上安装 NSH 0.12.0、Rust、Python 3 和 Xcode 命令行工具。

```sh
git clone https://github.com/hinextxx/iloader-native.git
cd iloader-native
./scripts/dev.sh app
./scripts/dev.sh launch
```

Windows x64 的工具链和构建步骤见[预览版工作流](.github/workflows/windows.yml)及[构建脚本](scripts/windows.py)。构建和测试见[开发指南](docs/development.md)，DMG 打包和签名更新见[发布指南](docs/releasing.md)。

## Star History

[![Star History](https://api.star-history.com/chart?repos=hinextxx/iloader-native&type=date)](https://star-history.com/#hinextxx/iloader-native&type=date)

## 致谢与许可

感谢 [nab138/iloader 2.4.8](https://github.com/nab138/iloader/tree/78dc66b5fdc5dcc18b67712b0802e718c61c610f) 及[翻译贡献者](https://github.com/nab138/iloader#credits)。本项目独立维护，原版图标由 [Transistor](https://github.com/transistor-exe) 设计。

源代码采用 [MIT 许可](LICENSE)。组件翻译见 [shadcn-nsh 许可](LICENSE-SHADCN)，名称与图标另受[品牌使用说明](LICENSE-BRANDING)约束。
