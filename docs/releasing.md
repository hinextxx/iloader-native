# 更新与发布指南

本仓库的更新源是 [hinextxx/iloader-native](https://github.com/hinextxx/iloader-native)。客户端只使用 `nsh.json` 里指定的公钥。macOS 首次安装使用对应架构的 DMG，Windows x64 使用每用户 EXE、全机 MSI 或便携 ZIP。所有平台共用一份签名清单，各自维护完整包及从上一稳定版升级的补丁。首次加入 Windows 时只为两个 macOS 平台生成补丁，Windows 从下一次升级开始生成补丁。跨版本升级或差分校验失败时可以使用完整包。

推送到 `windows-preview` 只触发[Windows 测试工作流](../.github/workflows/windows.yml)。构建产物保留 7 天，供登录 GitHub 的测试者下载。分支构建不使用发布密钥，不会写入正式版更新源。同版本的预览包和正式包可能不同，请手动将正式包解压到新目录。

## 提交前

- 检查当前仓库的 Git 作者、提交者、签名设置和所有远端。GitHub 的 noreply 地址能隐藏个人邮箱，账号名仍公开。公开提交前也要核对头像、个人资料、仓库链接、提交时间和历史活动。
- 确认工作目录、开发日志、账号数据、配对文件、IPA 和签名私钥均在源码树外。截图仅使用测试服务的虚构数据，逐张检查画面。不要在议题里直接粘贴原始日志。
- 运行下面的检查。历史检查需要仓库已经存在提交。如果维护自己的分支，可传入 `--author-name` 和 `--author-email` 指定预期身份。自动扫描无法判断截图内容或排除所有可关联信息。

```sh
python3 -B scripts/test-privacy.py
python3 -B scripts/check-privacy.py
git diff --cached --check
python3 -B scripts/check-privacy.py --staged --history
```

## 本地验证

在 Mac 上按[开发指南](development.md)准备好环境。先把 `work` 设为开发脚本使用的工作目录。下列步骤不创建远端仓库、标签或 Release。

```sh
./scripts/dev.sh check
./scripts/dev.sh test
./scripts/dev.sh smoke
./scripts/dev.sh update-smoke
./scripts/dev.sh app
TMPDIR="$work/tmp/" python3 -I -B scripts/test-manifest.py
```

`update-smoke` 在隔离的工作目录里为两个相邻版本构建真实的 Debug 包。它使用一次性密钥和本地文件，调用 [NSH](https://nsh.dev/docs/app-updates/) 生成并验证签名和差分包，检查截断的下载、缺失或被改动的签名清单、完整包暂存和降级保护，再把补丁安装到临时副本并与目标应用比较。这个过程不接触真实 Apple 账户或正在使用的应用，也无法验证线上 GitHub 的可用性。

`test-manifest.py` 使用模拟的 Mach-O 和 PE 文件头，覆盖双 Mac 架构、初次加入 Windows 以及三个平台同时发布补丁的迁移过程。脚本检查架构、路径、归档元数据、清单签名、多语言更新说明、补丁以及被篡改或缺失的旧包。每台 Mac 只编译自己的架构。

发布前同步英文 `RELEASE_NOTES.md` 以及西语、德语、法语、简中和日语的 `RELEASE_NOTES.<语言>.md`。英文内容用于 GitHub 草稿和 NSH 默认说明。生成清单时会校验每份译文的内容与摘要，手动上传时请把 `notes.*.md` 和 `latest.json` 放在同一个 Release。指定 `--notes 文件` 会仅使用该文件，适合单独测试。

## 签名材料

- 私钥用独立加密备份保存。丢失私钥会导致已经安装的客户端无法信任新签名。只在首次为独立发行渠道配置密钥时运行 `nsh keygen`，将生成的公钥填入 `nsh.json`，私钥保存在代码和打包目录之外。不要为每个版本重新生成密钥。
- 派生项目应替换应用标识、更新仓库、公钥、发布脚本与工作流中的仓库约束。保持同一渠道的标识和公钥稳定。
- macOS 的 ad hoc 签名仅用于本地代码签名。NSH 单独验证更新清单及附件。当前产物没有使用 Apple Developer ID，也未经 Apple 公证。

## 拖放式 DMG

在工作目录中创建专用 Python 环境，使用 Python 3.11 或更高版本。先把 `work` 设为[开发脚本](development.md)使用的工作目录。应用构建和 DMG 打包使用同一台 Mac，不必额外编译 Release。

```sh
export TMPDIR="$work/tmp/"
python3 -m venv "$work/tools/dmg"
export ILOADER_DMG_PYTHON="$work/tools/dmg/bin/python"
"$ILOADER_DMG_PYTHON" -m pip install --require-hashes --only-binary=:all: -r scripts/dmg-requirements.txt
version="$(plutil -extract version raw nsh.json)"
case "$(uname -m)" in
  arm64) arch=arm64 ;;
  x86_64) arch=amd64 ;;
  *) exit 1 ;;
esac
bash scripts/package-dmg.sh "$work/build/iloader-native.app" "$work/build/iloader-native-$version-macos-$arch.dmg"
```

脚本生成带有拖放指引和 Applications 快捷方式的只读压缩镜像。重新挂载并校验应用签名、架构、图标位置、目标链接和隐私，最后卸载测试卷。Finder 安装和 NSH 更新使用同一份应用内容。

| 平台 | 手动安装 | NSH 平台 |
| --- | --- | --- |
| Apple Silicon | `-macos-arm64.dmg` | `macos-aarch64` |
| Intel | `-macos-amd64.dmg` | `macos-x86_64` |
| Windows x64 | `-windows-x86_64.zip` | `windows-x86_64` |

## Windows 安装包和便携包

在 Windows 上按[开发指南](development.md)构建。打包脚本把程序、NSH 资源和许可文件放入唯一的 `iloader-native/` 目录，写入图标、版本和更新公钥，校验 x64 PE 文件头并扫描 ZIP。Windows 可执行文件与安装包未使用 Authenticode 签名。

[原版 2.4.8](https://github.com/nab138/iloader/releases/tag/v2.4.8) 提供 x64 EXE 和 MSI。运行 `./scripts/windows/package.ps1` 从已验证的同一个 ZIP 生成两种安装包。每用户 EXE 用 Inno Setup 安装到 `%LOCALAPPDATA%\Programs\iloader-native`，NSH 更新保留其卸载器。MSI 使用 WiX 安装到 `%ProgramFiles%\iloader-native`，由 Windows Installer 管理升级、修复和卸载。仅 MSI 携带 `.msi-owner`，应用检测到此文件即转为手动 MSI 更新。请勿混用两种安装方式。

运行 `python -B scripts/test-windows-update.py` 可用同一份 ZIP 的两个临时副本演练升级。脚本使用临时签名密钥和相邻版本号，验证签名、差分还原结果、完整包和补丁包的暂存。它保留原始 EXE，不会执行最终替换或重启。正式发布前请在测试电脑上另行检查实际重启和真机连接。

Windows EXE 安装版和便携版更新时，NSH 会替换程序目录的内容。请保留独立可写的 `iloader-native` 文件夹，避免放入个人文件。下载前和立即安装前应用会检查目录，遇到额外文件或链接则提示手动解压到空目录。请勿在升级期间向应用目录写入文件。Windows 只提供立即安装并重启，macOS 还可以选择退出时安装。

## 生成本地候选包

将 `work` 设为开发脚本使用的工作目录，`key` 设为与公钥配对的私钥文件路径。输出目录必须为空或尚不存在。以下示例只验证首版的本机架构。正式发布使用下文的三平台工作流。

```sh
version="$(plutil -extract version raw nsh.json)"
app="$work/build/iloader-native.app"
out="$work/releases/v$version"
codesign --verify --deep --strict "$app"
TMPDIR="$work/tmp/" python3 -B scripts/release-manifest.py \
  --app "$app" --out "$out" --key "$key" --tag "v$version"
python3 -B scripts/check-privacy.py "$app" "$out"/*.tar.gz
```

下一版还要提供 `--previous "$work/releases/v0.1.0"`，替换为上个**实际公开**的稳定版目录。目录中须含原始的完整压缩包、清单和签名。脚本检查旧版签名、附件的下载地址、长度及 SHA-256。不要用本地重编的应用替代用户下载的基线。每次发布只选一套产物，避免同版本出现不同基线。

## GitHub 上的草稿流程

1. 在准备发布时确认仓库名称、访问权限和 Actions 设置。默认在本地签名，私钥保存在本机。要启用托管签名及自动创建草稿，可配置仓库 Actions Secret `NSH_UPDATE_SECRET`。限制发布标签的创建权限，核对将要运行的工作流和脚本。
2. 更新 `nsh.json` 中的 `version` 与递增的 `build`，同步 [RELEASE_NOTES.md](../RELEASE_NOTES.md)。完成测试和隐私检查后，再为已审核的提交创建并推送同版本的 `vX.Y.Z` 标签。普通分支推送不会触发[发布工作流](../.github/workflows/release.yml)。
3. 工作流在 Apple Silicon、Intel 和 Windows x64 上分别测试并构建。本地签名时，在一天内下载同一次运行的三份构建产物并解开 GitHub 外层压缩包。给清单脚本传入三次 `--app`，分别指向两份原始 `.tar.gz` 和 Windows 的原始 `.zip`，按需添加 `--previous`。把两份 DMG、Windows EXE 和 MSI 以及签名输出目录内的文件一起添加到对应标签的发布草稿。启用托管签名时，独立作业会完成这些步骤并创建草稿。
4. 在草稿中检查版本、说明、两份 DMG、两份 macOS 归档、Windows EXE、MSI、ZIP、清单、签名和适用的补丁。确认后由维护者手动发布为最新正式版。草稿不会成为公开更新源。
5. 在各平台的测试安装上打开“设置 → 软件更新”，确认版本、下载、安装重启和旧版数据读取。更新清单和附件需可匿名访问。
