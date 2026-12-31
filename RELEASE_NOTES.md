## iloader-native 0.1.0

- 首个 macOS 原生版本，支持 macOS 14 或更高版本。Apple Silicon 请下载 arm64 DMG，Intel 请下载 amd64 DMG。基于 [iloader 2.4.8](https://github.com/nab138/iloader) 的非官方移植。
- 通过 AppKit 管理账户、设备、开发证书和配对文件，沿用原版的设置与已保存账户。
- 安装 SideStore、LiveContainer + SideStore 或本地 IPA。下载时可查看进度、取消和重试，已校验且与云端一致的安装包可以复用。
- 内置 NSH 签名更新。首次安装时打开 DMG，将应用拖到 Applications，后续版本可以使用增量补丁。

退出原版后再启动 iloader-native。两个应用共享本地账户和配对数据。本版本使用 ad hoc 签名，未经 Apple 公证。
