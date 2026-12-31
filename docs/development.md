# iloader-native 开发指南

本项目是 [nab138/iloader 2.4.8](https://github.com/nab138/iloader/tree/78dc66b5fdc5dcc18b67712b0802e718c61c610f) 的非官方移植。macOS 和 Windows x64 共用 Rust 后端与 [shadcn-nsh](https://github.com/aningdev/shadcn-nsh/tree/23228df30548d5f4091907dc483360e3c13400c4) 组件，由 [NSH](https://nsh.dev/) 的 AppKit 和 Windows 宿主分别渲染。TSX 编译为本地 QuickJS 字节码，运行独立应用无需浏览器、WebView 或开发服务器。

## 运行

下文用 `$work` 表示独立的工作目录。macOS 应用位于 `$work/build/iloader-native.app`，Windows 的 EXE、MSI 和 ZIP 位于 `$work/artifacts`。先退出原版，再打开此应用。按原版流程连接设备、登录 Apple ID，选择设备后安装 SideStore、LiveContainer + SideStore 或导入 IPA。管理区提供配对文件、开发证书及 App ID 操作，设置区提供语言、Anisette、钥匙串和日志选项。

| 操作 | macOS | Windows |
| --- | --- | --- |
| 管理配对文件 | ⌘P | Ctrl+P |
| 刷新设备 | ⌘R | Ctrl+R |
| 证书 | ⇧⌘C | Ctrl+Shift+C |
| App ID | ⇧⌘A | Ctrl+Shift+A |
| 查看日志 | ⌘L | Ctrl+L |

Windows 的实现对照[原版 2.4.8 的 Windows 安装包](https://github.com/nab138/iloader/releases/tag/v2.4.8)和 [Rust 后端](https://github.com/nab138/iloader/tree/78dc66b5fdc5dcc18b67712b0802e718c61c610f/src-tauri/src)。沿用 `idevice` 的 USB 和网络设备发现、`isideload` 签名及配对存储，默认连接本机 27015 端口。配置 `USBMUXD_SOCKET_ADDRESS` 后，枚举、配对与设备通信共用该地址。保持 `me.nabdev.iloader` 下的 `data.json`、`preferences.json` 和 `logs`，凭据服务名为 `iloader`。

Windows 下按 Alt 或 F10 可打开菜单。设备连接依赖 Apple 移动设备服务，建议先在 Apple 设备或 iTunes 中确认 USB 连接和信任状态。

### 下载与安装

选择预置版本后，窗口会显示检查版本、连接、下载和校验状态。下载时显示收到的字节数、速度，以及总大小已知时的百分比和预计剩余时间。签名、传输到设备和设备安装各自显示上游回调的进度。签名回调只在若干阶段触发，设备也可能直接返回完成，界面不会按计时器虚构百分比。

连接超时为 12 秒，连续 30 秒未收到数据会触发读取超时。只要持续收到数据，大文件可以继续下载。遇到超时、断流、临时服务错误或包校验失败时最多尝试三次。下载阶段可以取消，取消或失败后可以重试原版本。更换 Apple ID 或设备后需要重新选择安装项。签名及安装不会自动重试。

macOS 下载缓存位于 `~/Library/Caches/app.iloader.native.community/downloads/`，Windows 使用 `%LOCALAPPDATA%\app.iloader.native.community\downloads`。开发脚本隔离测试时使用 `$work/cache/downloads/`。SideStore 和 LiveContainer + SideStore 的稳定版、Nightly 分别保留最近一份完整的原始 IPA。

- 每次都先查询 GitHub Release。优先比较 SHA-256，没有发布摘要时比较版本、附件 ID、更新时间和大小。复用前再次核对本地文件的大小、SHA-256 和 IPA 结构。Nightly 的标签相同也可能有新包。
- 查询限流或超时后使用原版下载地址。如果服务器提供强 ETag，会发起条件请求。不能确认云端版本时不会默认安装旧包。关闭网络不能用缓存绕过在线检查。
- 下载写入临时文件，通过校验后再替换。下载被取消、数据不完整或校验失败时保留原缓存。缓存不可写时尝试使用临时文件。缓存命中后仍按所选账户和设备重新签名、安装和放置配对文件。导入的本地 IPA 不进入下载缓存。
- 在设置的下载缓存窗口可以查看文件大小、版本或 Nightly 更新时间，并在确认后清理。清理只处理本程序的缓存，不影响已安装的应用、导入的原件、登录或配对信息。

### 现有数据

macOS 沿用 `~/Library/Application Support/me.nabdev.iloader/`，Windows 沿用 `%APPDATA%\me.nabdev.iloader` 和 Windows 凭据管理器。同一系统用户下无需导入或转换。两个版本会读写同一份数据，避免同时运行。删除登录、重置状态或删除配对也会影响原版。两台电脑间不会自动同步。

- `data.json` 的 `ids` 保存登录名列表。原版账户密码仍由系统钥匙串的 `iloader` 服务管理。新签名的可执行文件可能触发 macOS 的访问确认。原版只在内存中持有在线会话，重新启动后需要再次登录，Apple 也可能要求双重验证。
- `preferences.json` 保留原有键名和未知字段。解析失败时拒绝覆盖文件。切换语言、服务器等偏好会写回同一文件。
- Anisette、签名及配对继续使用上游存储实现，包括 `ani_state_3`、`rppairing1.1_file_<udid>`、`host_label_<udid>`。原版已关闭钥匙串时，沿用其本地文件模式。文件模式下的敏感数据缺少钥匙串保护。
- 应用本身使用独立标识符 `app.iloader.native.community`。应用仅接受本项目的 NSH 签名更新。上游的 Tauri 包和所下载的 IPA 都不属于应用更新。

### 与原版 2.4.8 的功能核对

上游注册的 22 个业务命令在 `ext/iloader-native/src/core.rs` 中都有对应入口。以下核对来自源码、Rust 测试和模拟界面流程。登录 Apple、撤销证书、签名和手机端安装仍需真机验收。

| 原版流程 | 原生版行为与回归检查 |
| --- | --- |
| 账户与验证 | 新账户和已保存账户登录、双重验证、退出、删除、证书上限处理。登录成功后保存凭据失败会清空密码框并保留会话。见 `tests/account`。 |
| 设备与配对 | 枚举 USB 和网络设备、自动选择、信任配对、取消、批量放置、导出及删除。取消后同步原生端的实际选择，执行操作前核对设备标识。见 `tests/account` 和 `tests/pages`。 |
| 安装 | 两个产品各自的稳定版及 Nightly、导入 IPA、签名、设备安装、放置配对文件。每次独立解压，保留原始文件。见 `tests/install` 和 Rust 的 `download`、`install` 测试。 |
| 开发者管理 | 证书列表与撤销、App ID 列表与配额，删除入口仍由原版隐藏偏好 `allowAppIdDeletion` 控制。见 `tests/pages`。 |
| 设置与日志 | 预置和自定义 Anisette、重置、语言、钥匙串、日志分级和复制。偏好读取失败可以重试，读取成功前不会自动配对。见 `tests/pages`、`tests/native` 和 `tests/visual`。 |

## 构建和测试

### Windows x64

使用 64 位 Windows、PowerShell 7、Python 3.12 或更高版本、Rust 1.100.0 的 MSVC x64 工具链、Visual Studio C++ 生成工具及 Windows SDK、LLVM、NASM、curl 和 NSH 0.12.0。将 `nsh.exe` 和相关工具加入 PATH。首次构建需要联网。以下命令在项目根目录执行。

```powershell
$env:ILOADER_WORK_DIR = Join-Path $env:LOCALAPPDATA 'iloader-native-dev'
python -B scripts/windows.py ci
./scripts/test-windows.ps1
```

可单独运行 `check`、`test` 或 `package`。缓存齐全后可加 `--offline`。使用源码树外的专用目录，脚本会同步覆盖其中的 `build/app`。同一台电脑上的本地构建复用 `build/target` 下的 Debug 产物。Windows 宿主启用 js、svg、updater 和 net，网络后端为更新器提供下载能力。

运行 `./scripts/windows/package.ps1` 可从生成的 ZIP 再制作两种安装包。需要 Inno Setup 6.7.4 和 WiX Toolset 3.14.1，非默认路径可用 `ISCC` 指定 ISCC.exe、`WIX` 指定 WiX 安装目录。

启动测试解压到含中文和空格的临时目录，在临时 `APPDATA` 中写入虚构的原版账户与偏好，验证原版日志路径、主窗口响应、正常退出和文件校验和。Windows CI 在一次性虚拟机中安装两种安装包，核对安装内容并在卸载后检查用户文件。真机验收需检查已保存账户、USB 信任和配对、本地只读 IPA、下载缓存复用及签名安装。测试用 IPA 请放在应用目录外。

### macOS

本机使用 NSH 0.12.0、Rust/Cargo、Xcode 命令行工具及 Python 3。部署目标固定为 macOS 14.0，与 NSH 宿主保持一致。使用与 Mac 芯片匹配的原生工具链，每台 Mac 只构建本机架构。打包清单和测试更新还需要 OpenSSL 3。可从 [NSH 的 v0.12.0 发布页](https://github.com/longbridge/nsh/releases/tag/v0.12.0) 获取对应 CLI。

脚本默认使用 `$HOME/Library/Caches/iloader-native-dev`。也可以把专用目录的绝对路径单独写进仓库根目录的 `.iloader-work-dir`，或设置优先级更高的 `ILOADER_WORK_DIR`。请勿选用源码目录或包含其他工程的目录，脚本会同步覆盖其中的 `build/app`。以下命令假设在仓库根目录执行，第一次构建需联网并去掉 `--offline`。

```sh
./scripts/dev.sh check --offline
./scripts/dev.sh test --offline
./scripts/dev.sh smoke --offline
./scripts/dev.sh app --offline
./scripts/dev.sh update-smoke --offline
```

- `app` 生成本地临时签名的 Debug 应用。脚本使用 NSH 生成的 macOS 入口，仅链接所需的 js、svg 和 updater 功能。只对打包的副本移除本地符号，保留 `target/debug` 原始产物。新应用经签名校验后在同一卷原子替换，正在运行的旧进程需要退出再打开才会使用新版。
- `gallery` 在 AppKit 无头宿主内使用测试数据生成英语、西班牙语、德语、法语、简体中文及日语界面截图，输出到 `$work/logs/gallery`。仅在验收后将图片复制到 `docs/images`。
- `update-smoke` 在临时目录生成测试密钥和两个相邻版本的真实应用包，验证清单、差分应用、完整包暂存和版本回退保护。详见[更新与发布指南](releasing.md)。
- `./scripts/dev.sh launch` 启动已打包的应用，使用真实账户目录与开发缓存。
- `run` 用 NSH 开发宿主启动，连接真实服务。它运行的是工作卷上的源码镜像，修改本地源码后需再次运行脚本同步。
- `smoke` 用临时的原版格式数据启动真正的 AppKit 主窗口。它检查已保存账户、中文偏好、空设备状态及下载缓存窗口，通过文件校验和确认启动前后数据不变，并将浅色和深色截图放到工作卷的 `logs`。
- `test` 使用隔离数据和测试服务。Rust 测试覆盖原版存储格式、故障回滚、配对与交互回调。界面测试模拟账号、硬件和安装，另有直接调用 Rust 模块的集成测试。真机登录、配对、签名和安装需要单独验证。
- `./scripts/dev.sh cargo test --offline` 单独运行 Rust 测试。`./scripts/dev.sh test --offline --target macos --headless tests/visual/Preview.tsx` 可通过标准输入指定 AppKit 的检查步骤。此预览使用模拟数据。
- 常规下载测试只访问回环地址。可选命令 `./scripts/dev.sh cargo test --offline live_release_cache -- --ignored --nocapture` 会联网请求两次 LiveContainer + SideStore 稳定版，验证第二次命中缓存。这里的 `--offline` 只约束 Cargo 依赖解析。测试不会登录、签名或连接手机。
- 开发脚本将源码镜像及 `.nsh` 放在 `$work/build/app`，固定 `CARGO_TARGET_DIR=$work/build/target` 和增量 Debug。NSH 的模块描述工具会在此目录下维护 `describe` 缓存。依赖、临时文件、测试数据和调试日志分别位于工作卷的 `cargo`、`cache`、`tmp`、`home` 和 `logs`。请勿在镜像目录中手工维护文件。
- 组件库源码固定为 `nsh.json` 指定的提交。脚本仅在镜像中将依赖指向外置缓存，原始清单保持可移植。
- `isideload` 的 `srp 0.7.0-rc.3` 与 NSH 一起编译时会遇到 Rust 方法解析冲突。`scripts/prepare-srp.sh` 校验 Cargo 锁定的归档哈希，在工作卷单独解包，显式以字节切片调用原有的 `ct_eq`。Cargo 的路径覆盖仅在构建镜像内生效，保留原始库缓存。

## 代码来源

原版 Rust 账户、设备、配对、签名安装、错误处理和日志模块位于 `ext/iloader-native/src/`。NSH 入口在 `lib.rs`，命令分派在 `core.rs`。界面通过 `src/bridge.ts` 收发命令、事件与交互回复。翻译沿用 [上游贡献者](https://github.com/nab138/iloader#credits) 的成果。内置组件翻译沿用 [shadcn-nsh 的 MIT 许可](../LICENSE-SHADCN)。原版图标由 [Transistor](https://github.com/transistor-exe) 制作。源代码遵循 [MIT 许可](../LICENSE)，名称和图标另受 [品牌使用说明](../LICENSE-BRANDING) 约束。
