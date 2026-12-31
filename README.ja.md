<p align="center"><a href="README.md">English</a> &nbsp;·&nbsp; <a href="README.es.md">Español</a> &nbsp;·&nbsp; <a href="README.de.md">Deutsch</a> &nbsp;·&nbsp; <a href="README.fr.md">Français</a> &nbsp;·&nbsp; <a href="README.zh-CN.md">简体中文</a> &nbsp;·&nbsp; <strong>日本語</strong></p>
<p align="center"><a href="https://github.com/nab138/iloader"><img src="docs/images/mark.svg" width="80" alt="iloader"></a></p>
<h1 align="center">iloader-native</h1>
<p align="center"><strong>Mac から iPhone と iPad にアプリを署名してインストール</strong><br>Rust と NSH を使った <a href="https://github.com/nab138/iloader">iloader</a> の非公式ネイティブ移植版です。保存したアカウント、ペアリング情報、従来の操作手順を引き継げます。</p>

<p align="center">
  <a href="https://github.com/hinextxx/iloader-native/releases/latest"><img src="https://img.shields.io/github/v/release/hinextxx/iloader-native?color=1674ce" alt="最新リリース"></a>
  <a href="https://github.com/hinextxx/iloader-native/releases"><img src="https://img.shields.io/github/downloads/hinextxx/iloader-native/total?color=087e8b" alt="累計ダウンロード数"></a>
  <a href="https://github.com/hinextxx/iloader-native/actions/workflows/release.yml"><img src="https://github.com/hinextxx/iloader-native/actions/workflows/release.yml/badge.svg" alt="リリースのビルド"></a>
  <a href="#installation"><img src="https://img.shields.io/badge/macOS-14%2B%20%C2%B7%20arm64%20%7C%20amd64-445774" alt="macOS 14+ · arm64 | amd64"></a>
  <a href="https://github.com/longbridge/nsh"><img src="https://img.shields.io/badge/Rust-NSH-087e8b?logo=rust" alt="Rust + NSH"></a>
  <a href="LICENSE"><img src="https://img.shields.io/badge/license-MIT-525b70" alt="MIT"></a>
</p>

<p align="center">
  <strong><a href="https://github.com/hinextxx/iloader-native/releases/latest">ダウンロード ↓</a></strong>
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
| **ネイティブ UI** | AppKit のウインドウ、システムのファイル選択画面、キーボードショートカット、ダークモード、多言語表示に対応します。WebView は不要です。 |
| **アップデート** | NSH が署名を検証し、Mac のチップに対応した差分があれば優先してダウンロードします。インストールのタイミングも選べます。 |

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

Apple メニューの「この Mac について」でチップまたはプロセッサを確認し、[最新リリース](https://github.com/hinextxx/iloader-native/releases/latest)から対応する **DMG** を選んでください。

| Mac | 対応 OS | ファイル名の末尾 |
| --- | --- | --- |
| Apple シリコン（M シリーズ） | macOS 14 以降 | `-macos-arm64.dmg` |
| Intel | macOS 14 以降 | `-macos-amd64.dmg` |

1. DMG を開き、**iloader-native** を右側の **Applications（アプリケーション）** フォルダにドラッグします。
2. ディスクイメージを取り出し、元の iloader を終了してから「アプリケーション」で起動します。
3. このビルドはアドホック署名を使用し、Apple の公証を受けていません。起動がブロックされた場合は配布元を確認したうえで「プライバシーとセキュリティ」の案内に従ってください。

`.tar.gz`、マニフェスト、署名、`.patch` は自動更新用です。

## 使い方

初期表示は英語です。**Settings → Language（設定 → 言語）** で変更できます。すでに iloader をお使いの場合は、保存済みの言語を引き継ぎます。

1. iPhone または iPad のロックを解除します。初回は USB で接続し、画面の指示に従って Mac を信頼してから、選択中のデバイスを確認します。
2. 保存済みの Apple ID を選ぶか、アカウントを追加して認証を完了します。
3. バージョンを選ぶか、IPA を読み込みます。用意されたアプリを選んだ場合は、ペアリングファイルの配置が完了してから接続を解除します。

⌘R でデバイスの更新、⌘P でペアリング、⇧⌘C で証明書、⇧⌘A で App ID、⌘L でログを開けます。

### 自動アップデート

起動時にバックグラウンドで更新を確認します。「設定 → ソフトウェアアップデート → アップデートを確認」からも確認できます。変更点を読んでダウンロードしたら、すぐに再起動してインストールするか、終了時にインストールするかを選べます。適切な差分がない場合は完全版を取得します。対象は iloader-native 本体です。

## よくある質問

**元のアプリからデータを移行する必要はありますか？**

設定、保存済みアカウント、ペアリング情報は共有されます。同時起動は避けてください。アカウントやペアリングの削除は両方に反映されます。キーチェーンへのアクセス許可を求められる場合があり、再起動後は再ログインが必要です。

**キャッシュがあっても通信するのはなぜですか？**

Nightly は同じタグでも内容が変わります。配布ファイルとローカルのハッシュ値を確認し、一致した IPA を選択中のアカウントとデバイス向けに再署名します。「設定 → ダウンロードキャッシュ」で内容の確認と削除ができます。

**不具合の報告には何が必要ですか？**

macOS とアプリのバージョン、チップ、再現手順をお知らせください。画像とログからメールアドレス、デバイス識別子、パス、認証情報を除き、ペアリングファイルは添付しないでください。

## 技術構成とデータの保存先

[NSH](https://nsh.dev/) と [shadcn-nsh](https://github.com/aningdev/shadcn-nsh) を使用し、TSX を QuickJS バイトコードに変換しています。アカウント、デバイス、署名処理は元の Rust モジュールを利用しています。

| データ | 保存先 |
| --- | --- |
| アカウント、設定、ペアリング | `~/Library/Application Support/me.nabdev.iloader/` |
| 認証情報 | 標準では macOS キーチェーンの `iloader` サービス |
| 検証済み IPA | `~/Library/Caches/app.iloader.native.community/downloads/` |

## ソースからビルド

Mac に NSH 0.12.0、Rust、Python 3、Xcode コマンドラインツールをインストールします。

```sh
git clone https://github.com/hinextxx/iloader-native.git
cd iloader-native
./scripts/dev.sh app
./scripts/dev.sh launch
```

テストは[開発ガイド](docs/development.md)、DMG の作成と署名付き更新は[リリースガイド](docs/releasing.md)をご覧ください。

## Star History

[![Star History](https://api.star-history.com/chart?repos=hinextxx/iloader-native&type=date)](https://star-history.com/#hinextxx/iloader-native&type=date)

## 謝辞とライセンス

[nab138/iloader 2.4.8](https://github.com/nab138/iloader/tree/78dc66b5fdc5dcc18b67712b0802e718c61c610f) と[翻訳の貢献者](https://github.com/nab138/iloader#credits)に感謝します。本プロジェクトは独立してメンテナンスされています。元のアイコンは [Transistor](https://github.com/transistor-exe) によるものです。

ソースコードは [MIT ライセンス](LICENSE) で提供されます。コンポーネントの翻訳には [shadcn-nsh のライセンス](LICENSE-SHADCN)、名称とアイコンには[ブランド利用規定](LICENSE-BRANDING)が適用されます。
