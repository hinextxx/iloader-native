## iloader-native 0.1.1

- 新增原生 Windows x64 版，沿用同一用户下原版 iloader 的账户、设置与配对数据。启动前请先退出原版。
- Windows 支持 Ctrl 快捷键、设备服务排查、中文路径和只读 IPA。首次连接请先在 Apple 设备或 iTunes 中确认电脑已识别设备。
- Windows 个人用户推荐使用 `-windows-x64.exe`，支持 NSH 增量更新。多用户部署可使用 `-windows-x64.msi`，后续使用新版 MSI 升级。
- 如需便携版，请将 `-windows-x86_64.zip` 完整解压到可写位置，保留独立的 `iloader-native` 文件夹和其中的 `nsh` 子目录，运行 `iloader-native.exe`。更新会替换程序目录，请将 IPA 等个人文件保存在目录外。Windows 程序和安装包未使用 Authenticode 签名。
- macOS 14 及以上继续提供 Apple Silicon 和 Intel 两份 DMG。已有 0.1.0 的用户可在“设置 → 软件更新”中检查增量更新。macOS 应用使用 ad hoc 签名，未经 Apple 公证。
