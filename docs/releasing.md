# 更新与发布指南

本仓库的更新源是 [hinextxx/iloader-native](https://github.com/hinextxx/iloader-native)。客户端只使用 `nsh.json` 里指定的公钥。首次安装使用对应架构的 DMG。首个稳定版还提供两份完整更新归档、`latest.json` 和 `latest.json.sig`。从第二个稳定版起，发布脚本分别为两种架构生成从上一稳定版升级的 `.patch`。全量包一直保留，供首次安装、跨版本升级和补丁无法使用时下载。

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

`test-manifest.py` 用模拟的 Mach-O 文件头检查两个架构的归档命名、清单合并、补丁生成和篡改检测。每台 Mac 只编译自己的架构。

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

| Mac | 手动安装 | NSH 平台 |
| --- | --- | --- |
| Apple Silicon | `-macos-arm64.dmg` | `macos-aarch64` |
| Intel | `-macos-amd64.dmg` | `macos-x86_64` |

## 生成本地候选包

将 `work` 设为开发脚本使用的工作目录，`key` 设为与公钥配对的私钥文件路径。输出目录必须为空或尚不存在。以下示例只验证首版的本机架构。正式发布使用下文的双架构工作流。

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
3. 工作流在 Apple Silicon 和 Intel 两台独立的 macOS 运行器上分别测试、构建并扫描 DMG 和归档。本地签名时，在一天内下载同一次运行的两份构建产物并解压。给上文的清单脚本分别传入两次 `--app`，指向两个原始 `.tar.gz`，按需添加 `--previous`。将两份 DMG 和签名输出目录内的全部文件一起添加到对应标签的发布草稿。若已启用托管签名，独立作业会完成这些步骤并创建草稿。
4. 在草稿里检查版本、更新说明、两份 DMG、两份完整压缩包、清单、签名和适用的补丁。确认后由维护者手动发布为最新正式版。草稿不会成为公开更新源。
5. 在测试安装上打开“设置 → 软件更新”，确认已发布版本、下载、安装重启和旧版数据读取。当前客户端未内置 GitHub 凭据。仓库私有时请登录 GitHub 手动下载 DMG。只有更新清单和附件可匿名访问后，客户端才能直接获取更新。
