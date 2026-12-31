<p align="center"><a href="README.md">English</a> &nbsp;·&nbsp; <a href="README.es.md">Español</a> &nbsp;·&nbsp; <a href="README.de.md">Deutsch</a> &nbsp;·&nbsp; <a href="README.fr.md">Français</a> &nbsp;·&nbsp; <a href="README.zh-CN.md">简体中文</a> &nbsp;·&nbsp; <strong>日本語</strong></p>
<p align="center"><a href="https://github.com/nab138/iloader"><img src="docs/images/mark.svg" width="80" alt="iloader"></a></p>
<h1 align="center">iloader-native</h1>
<p align="center"><strong>Mac または Windows PC でアプリに署名し、iPhone や iPad にインストール</strong><br>Rust と NSH を使った <a href="https://github.com/nab138/iloader">iloader</a> の非公式ネイティブ移植版です。保存したアカウント、ペアリング情報、従来の操作手順を引き継げます。</p>

<p align="center">
  <a href="https://github.com/hinextxx/iloader-native/releases/latest"><img src="https://img.shields.io/github/v/release/hinextxx/iloader-native?color=1674ce" alt="最新リリース"></a>
  <a href="https://github.com/hinextxx/iloader-native/releases"><img src="https://img.shields.io/github/downloads/hinextxx/iloader-native/total?color=087e8b" alt="累計ダウンロード数"></a>
  <a href="https://github.com/hinextxx/iloader-native/actions/workflows/release.yml"><img src="https://github.com/hinextxx/iloader-native/actions/workflows/release.yml/badge.svg" alt="リリースのビルド"></a>
  <a href="#installation"><img src="https://img.shields.io/badge/macOS-14%2B%20%C2%B7%20arm64%20%7C%20amd64-445774" alt="macOS 14+ · arm64 | amd64"></a>
  <a href="https://github.com/longbridge/nsh"><img src="https://img.shields.io/badge/Rust-NSH-087e8b?logo=rust" alt="Rust + NSH"></a>
  <a href="LICENSE"><img src="https://img.shields.io/badge/license-MIT-525b70" alt="MIT"></a>
</p>

<p align="center">
  <strong><a href="https://github.com/hinextxx/iloader-native/releases/latest">macOS 正式版をダウンロード ↓</a></strong>
  &nbsp;·&nbsp; <a href="#windows-preview">Windows x64 プレビュー版</a>
  &nbsp;·&nbsp; <a href="#gallery">画面例</a>
  &nbsp;·&nbsp; <a href="#installation">インストール</a>
  &nbsp;·&nbsp; <a href="https://github.com/hinextxx/iloader-native/releases">更新履歴</a>
  &nbsp;·&nbsp; <a href="docs/development.md">開発ガイド</a>
  &nbsp;·&nbsp; <a href="https://github.com/hinextxx/iloader-native/issues">問題を報告</a>
</p>

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/images/ja/home-dark.png">
  <img src="docs/images/ja/home-light.png" width="100%" alt="USB 接続の iPhone と、安定版、Nightly、ローカル IPA の選択肢を表示するメイン画面">
</picture>

## 主な機能

| 機能 | 内容 |
| --- | --- |
| **インストール** | SideStore または LiveContainer + SideStore の安定版や Nightly を選択できます。手元の IPA も選択中のデバイス向けに署名してインストールできます。 |
| **進捗表示** | ダウンロード量、速度、残り時間を確認できます。ダウンロードのキャンセルと再試行に対応し、署名とインストールの進捗も個別に表示します。 |
| **ダウンロードキャッシュ** | 最新の配布ファイルと一致する検証済みの IPA を再利用します。アプリごとに安定版と Nightly を区別して保存します。 |
| **アカウントとデバイス** | 保存した Apple ID、2 ファクタ認証、USB とネットワーク接続、ペアリングファイル、証明書、App ID の管理に対応します。 |
| **ネイティブ UI** | OS 標準のウインドウとファイル選択画面、キーボードショートカット、ダークモード、多言語表示に対応します。WebView は不要です。 |
| **アップデート** | NSH が OS とプロセッサに合う正式版の署名を検証し、差分があれば優先してダウンロードします。Windows プレビュー版は GitHub Actions から入手できます。 |

<a name="gallery"></a>

## 画面例

macOS で実際に動作している画面です。アカウント、デバイス、進捗にはサンプルデータを使用しています。画像をクリックすると拡大できます。

<table>
  <tr>
    <td width="50%" align="center"><strong>ダウンロード速度と残り時間</strong><br>
      <a href="docs/images/ja/progress-dark.png"><img src="docs/images/ja/progress-dark.png" width="100%" alt="ダウンロード速度と残り時間"></a>
    </td>
    <td width="50%" align="center"><strong>キャッシュのバージョンと使用容量</strong><br>
      <a href="docs/images/ja/cache-light.png"><img src="docs/images/ja/cache-light.png" width="100%" alt="キャッシュのバージョンと使用容量"></a>
    </td>
  </tr>
  <tr>
    <td width="50%" align="center"><strong>ペアリング先のアプリを選択</strong><br>
      <a href="docs/images/ja/pairing-light.png"><img src="docs/images/ja/pairing-light.png" width="100%" alt="ペアリング先のアプリを選択"></a>
    </td>
    <td width="50%" align="center"><strong>App ID と残りの登録可能数</strong><br>
      <a href="docs/images/ja/app_ids-dark.png"><img src="docs/images/ja/app_ids-dark.png" width="100%" alt="App ID と残りの登録可能数"></a>
    </td>
  </tr>
</table>

<a name="installation"></a>

## ダウンロードとインストール

### macOS 正式版

Apple メニューの「この Mac について」でチップまたはプロセッサを確認し、[最新リリース](https://github.com/hinextxx/iloader-native/releases/latest)から対応する **DMG** を選んでください。

| Mac | 対応 OS | ファイル名の末尾 |
| --- | --- | --- |
| Apple シリコン（M シリーズ） | macOS 14 以降 | `-macos-arm64.dmg` |
| Intel | macOS 14 以降 | `-macos-amd64.dmg` |

1. DMG を開き、**iloader-native** を右側の **Applications（アプリケーション）** フォルダにドラッグします。
2. ディスクイメージを取り出し、元の iloader を終了してから「アプリケーション」で起動します。
3. このビルドはアドホック署名を使用し、Apple の公証を受けていません。起動がブロックされた場合は配布元を確認したうえで「プライバシーとセキュリティ」の案内に従ってください。

`.tar.gz`、マニフェスト、署名、`.patch` は自動更新用です。

<a name="windows-preview"></a>

### Windows x64 プレビュー版

**Windows x64 はプレビュー版です。** GitHub にサインインし、[Windows のビルド履歴](https://github.com/hinextxx/iloader-native/actions/workflows/windows.yml?query=branch%3Awindows-preview)から直近の成功した実行を開きます。**Artifacts** の `windows-x86_64` をダウンロードして展開してください。保存期間は 7 日間です。

[オリジナル版 2.4.8](https://github.com/nab138/iloader/releases/tag/v2.4.8) と同様に EXE と MSI を用意しています。以下のうち **1 つ**を選び、更新時にも同じ形式を使用してください。

| ファイル名の末尾 | 用途 | インストール方法 |
| --- | --- | --- |
| `-windows-x64.exe` | **個人利用に推奨** | 現在のユーザー用にインストールし、スタートメニューから起動します。 |
| `-windows-x64.msi` | 共有 PC、一括導入 | 管理者が Windows Installer で Program Files にインストールします。 |
| `-windows-x86_64.zip` | ポータブル版、NSH 更新用 | 内側の ZIP 全体を書き込み可能な場所に展開し、専用の `iloader-native` フォルダとその中の `nsh/` を残して `iloader-native.exe` を起動します。 |

> 更新時にアプリのフォルダ内のファイルが置き換わります。IPA、ペアリングファイル、個人データは別の場所に保存してください。

元の iloader を終了します。[オリジナル版の手順](https://github.com/nab138/iloader#how-to-use)に従い、[iTunes](https://apple.co/ms) で USB 接続を確認してください。すでに [Apple デバイス](https://apps.microsoft.com/detail/9np83lwlpz9k) をお使いの場合はそちらで確認できます。端末のロックを解除して「信頼」を選び、`Ctrl+R` で一覧を更新します。検出されない場合はケーブル、USB ポート、[Apple Mobile Device Service](https://support.apple.com/ja-jp/102347) を確認してください。

`VCRUNTIME140.dll` または `VCRUNTIME140_1.dll` が見つからない場合は [Microsoft Visual C++ v14 x64 再頒布可能パッケージ](https://learn.microsoft.com/ja-jp/cpp/windows/latest-supported-vc-redist?view=msvc-170)をインストールまたは修復してください。プレビュー版の実行ファイルとインストーラーには Authenticode 署名がありません。

## 使い方

初期表示は英語です。**Settings → Language（設定 → 言語）** で変更できます。すでに iloader をお使いの場合は、保存済みの言語を引き継ぎます。

1. iPhone または iPad のロックを解除します。初回は USB で接続し、画面の指示に従ってコンピュータを信頼してから、選択中のデバイスを確認します。
2. 保存済みの Apple ID を選ぶか、アカウントを追加して認証を完了します。
3. バージョンを選ぶか、IPA を読み込みます。用意されたアプリを選んだ場合は、ペアリングファイルの配置が完了してから接続を解除します。

| 操作 | macOS | Windows |
| --- | --- | --- |
| デバイスを更新 | ⌘R | `Ctrl+R` |
| ペアリングファイルを管理 | ⌘P | `Ctrl+P` |
| 証明書を管理 | ⇧⌘C | `Ctrl+Shift+C` |
| App ID を表示 | ⇧⌘A | `Ctrl+Shift+A` |
| ログを表示 | ⌘L | `Ctrl+L` |

Windows では `Alt` または `F10` でメニューバーを開けます。「ヘルプ」からデバイスのサポート情報とソフトウェアアップデートにアクセスできます。

### 自動アップデート

起動時または「設定 → ソフトウェアアップデート」で正式版の更新を確認できます。macOS、Windows の EXE 版とポータブル版は、NSH の署名付き差分更新を優先し、対応する差分がなければ完全版を取得します。Windows ではダウンロード前と再起動前にフォルダを確認し、他のファイルがある場合は手動更新を案内します。終了時の更新は macOS のみです。MSI 版の更新には新しい MSI を使用してください。

アプリ内から Actions のビルドは取得できません。[プレビュー版](#windows-preview)を更新するときはアプリを終了し、同じ形式でインストールしてください。ポータブル版は新しいフォルダに展開します。

## よくある質問

**元のアプリからデータを移行する必要はありますか？**

設定、保存済みアカウント、ペアリング情報は共有されます。同時起動は避けてください。アカウントやペアリングの削除は両方に反映されます。macOS ではキーチェーンへのアクセス許可を求められることがあります。再起動後は再ログインが必要です。

**キャッシュがあっても通信するのはなぜですか？**

Nightly は同じタグでも内容が変わります。配布ファイルとローカルのハッシュ値を確認し、一致した IPA を選択中のアカウントとデバイス向けに再署名します。「設定 → ダウンロードキャッシュ」で内容の確認と削除ができます。

**不具合の報告には何が必要ですか？**

OS とアプリのバージョン、プロセッサの種類、再現手順をお知らせください。Windows プレビュー版の場合は、ダウンロード元の Actions 実行ページのリンクを添えてください。画像とログからメールアドレス、デバイス識別子、パス、認証情報を除き、ペアリングファイルは添付しないでください。

## 技術構成とデータの保存先

[NSH](https://nsh.dev/) と [shadcn-nsh](https://github.com/aningdev/shadcn-nsh) を使用し、TSX を QuickJS バイトコードに変換しています。アカウント、デバイス、署名処理は元の Rust モジュールを利用しています。

| データ | macOS | Windows |
| --- | --- | --- |
| アカウント、設定、ペアリング | `~/Library/Application Support/me.nabdev.iloader/` | `%APPDATA%\me.nabdev.iloader` |
| 認証情報（既定） | macOS キーチェーンの `iloader` サービス | Windows 資格情報マネージャー |
| 検証済み IPA | `~/Library/Caches/app.iloader.native.community/downloads/` | `%LOCALAPPDATA%\app.iloader.native.community\downloads` |

## ソースからビルド

Mac に NSH 0.12.0、Rust、Python 3、Xcode コマンドラインツールをインストールします。

```sh
git clone https://github.com/hinextxx/iloader-native.git
cd iloader-native
./scripts/dev.sh app
./scripts/dev.sh launch
```

Windows x64 のツールとビルド手順は[プレビュー版のワークフロー](.github/workflows/windows.yml)と[ビルドスクリプト](scripts/windows.py)をご覧ください。テストは[開発ガイド](docs/development.md)、DMG の作成と署名付き更新は[リリースガイド](docs/releasing.md)をご覧ください。

## Star History

[![Star History](https://api.star-history.com/chart?repos=hinextxx/iloader-native&type=date)](https://star-history.com/#hinextxx/iloader-native&type=date)

## 謝辞とライセンス

[nab138/iloader 2.4.8](https://github.com/nab138/iloader/tree/78dc66b5fdc5dcc18b67712b0802e718c61c610f) と[翻訳の貢献者](https://github.com/nab138/iloader#credits)に感謝します。本プロジェクトは独立してメンテナンスされています。元のアイコンは [Transistor](https://github.com/transistor-exe) によるものです。

ソースコードは [MIT ライセンス](LICENSE) で提供されます。コンポーネントの翻訳には [shadcn-nsh のライセンス](LICENSE-SHADCN)、名称とアイコンには[ブランド利用規定](LICENSE-BRANDING)が適用されます。
