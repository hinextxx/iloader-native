## iloader-native 0.1.1

- 新增原生 Windows x64 便携版，沿用同一用户下原版 iloader 的账户、设置与配对数据。启动前请先退出原版。
- Windows 支持 Ctrl 快捷键、设备服务排查、中文路径和只读 IPA。首次连接请先在 Apple 设备或 iTunes 中确认电脑已识别设备。
- Windows 请将 `-windows-x86_64.zip` 完整解压到可写位置，保留独立的 `iloader-native` 文件夹和其中的 `nsh` 子目录，运行 `iloader-native.exe`。更新会替换程序目录，请将 IPA 等个人文件保存在目录外。程序未使用 Authenticode 签名。
- macOS 14 及以上继续提供 Apple Silicon 和 Intel 两份 DMG。已有 0.1.0 的用户可在“设置 → 软件更新”中检查增量更新。macOS 应用使用 ad hoc 签名，未经 Apple 公证。
