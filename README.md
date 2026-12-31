<p align="center"><strong>English</strong> &nbsp;·&nbsp; <a href="README.es.md">Español</a> &nbsp;·&nbsp; <a href="README.de.md">Deutsch</a> &nbsp;·&nbsp; <a href="README.fr.md">Français</a> &nbsp;·&nbsp; <a href="README.zh-CN.md">简体中文</a> &nbsp;·&nbsp; <a href="README.ja.md">日本語</a></p>
<p align="center"><a href="https://github.com/nab138/iloader"><img src="docs/images/mark.svg" width="80" alt="iloader"></a></p>
<h1 align="center">iloader-native</h1>
<p align="center"><strong>Sign and install apps on iPhone and iPad from your Mac</strong><br>An unofficial native port of <a href="https://github.com/nab138/iloader">iloader</a> built with Rust and NSH. Keep your saved accounts, pairing data and familiar installation steps.</p>

<p align="center">
  <a href="https://github.com/hinextxx/iloader-native/releases/latest"><img src="https://img.shields.io/github/v/release/hinextxx/iloader-native?color=1674ce" alt="Latest release"></a>
  <a href="https://github.com/hinextxx/iloader-native/releases"><img src="https://img.shields.io/github/downloads/hinextxx/iloader-native/total?color=087e8b" alt="Release downloads"></a>
  <a href="https://github.com/hinextxx/iloader-native/actions/workflows/release.yml"><img src="https://github.com/hinextxx/iloader-native/actions/workflows/release.yml/badge.svg" alt="Draft macOS update"></a>
  <a href="#installation"><img src="https://img.shields.io/badge/macOS-14%2B%20%C2%B7%20arm64%20%7C%20amd64-445774" alt="macOS 14+ · arm64 | amd64"></a>
  <a href="https://github.com/longbridge/nsh"><img src="https://img.shields.io/badge/Rust-NSH-087e8b?logo=rust" alt="Rust + NSH"></a>
  <a href="LICENSE"><img src="https://img.shields.io/badge/license-MIT-525b70" alt="MIT"></a>
</p>

<p align="center">
  <strong><a href="https://github.com/hinextxx/iloader-native/releases/latest">Download ↓</a></strong>
  &nbsp;·&nbsp; <a href="#gallery">Screenshots</a>
  &nbsp;·&nbsp; <a href="#installation">Installation</a>
  &nbsp;·&nbsp; <a href="https://github.com/hinextxx/iloader-native/releases">Release notes</a>
  &nbsp;·&nbsp; <a href="docs/development.md">Development</a>
  &nbsp;·&nbsp; <a href="https://github.com/hinextxx/iloader-native/issues">Report an issue</a>
</p>

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/images/en/home-dark.png">
  <img src="docs/images/en/home-light.png" width="100%" alt="A USB-connected iPhone is selected for a stable build, a nightly build or a local IPA">
</picture>

## Highlights

| Feature | What you can do |
| --- | --- |
| **Installation** | Install a stable or nightly build of SideStore or LiveContainer + SideStore, or sign and install a local IPA for the selected device. |
| **Live progress** | See bytes transferred, speed and estimated time remaining. Cancel or retry a download, then follow signing and installation separately. |
| **Download cache** | Reuse a verified local IPA when it matches the current remote release. Stable and nightly builds are cached separately for each product. |
| **Accounts and devices** | Sign in with a saved Apple ID, handle two-factor authentication, refresh USB and network devices, and manage pairing files, certificates and App IDs. |
| **Native interface** | AppKit windows, system file pickers, keyboard shortcuts, dark mode and multiple languages. No WebView required. |
| **Software updates** | NSH verifies signed updates for your Mac’s architecture and downloads a delta when available. Choose when to install. |

<a name="gallery"></a>

## Screenshots

These macOS windows use simulated accounts, devices and progress. Select an image to view it at full size.

<table>
  <tr>
    <td width="50%" align="center"><strong>Installation · Speed and time remaining</strong><br>
      <a href="docs/images/en/progress-dark.png"><img src="docs/images/en/progress-dark.png" width="100%" alt="Installation · Speed and time remaining"></a>
    </td>
    <td width="50%" align="center"><strong>Cache · Versions and disk usage</strong><br>
      <a href="docs/images/en/cache-light.png"><img src="docs/images/en/cache-light.png" width="100%" alt="Cache · Versions and disk usage"></a>
    </td>
  </tr>
  <tr>
    <td width="50%" align="center"><strong>Pairing · Select target apps</strong><br>
      <a href="docs/images/en/pairing-light.png"><img src="docs/images/en/pairing-light.png" width="100%" alt="Pairing · Select target apps"></a>
    </td>
    <td width="50%" align="center"><strong>App IDs · Identifiers and available quota</strong><br>
      <a href="docs/images/en/app_ids-dark.png"><img src="docs/images/en/app_ids-dark.png" width="100%" alt="App IDs · Identifiers and available quota"></a>
    </td>
  </tr>
</table>

<a name="installation"></a>

## Download and install

Choose the **DMG** for your Mac from the [latest release](https://github.com/hinextxx/iloader-native/releases/latest). Check the chip or processor under Apple menu → About This Mac.

| Mac | Minimum OS | Filename suffix |
| --- | --- | --- |
| Apple Silicon (M series) | macOS 14 | `-macos-arm64.dmg` |
| Intel | macOS 14 | `-macos-amd64.dmg` |

1. Open the DMG and drag **iloader-native** to the **Applications** folder on the right.
2. Eject the disk image, quit the original iloader and launch the app from Applications.
3. This build is ad hoc signed and has not been notarized by Apple. If macOS blocks it, verify the source before following the instructions under Privacy & Security.

The updater uses the `.tar.gz` archives, manifest, signature and `.patch` files.

## Quick start

English is the default. Choose **Settings → Language** to switch. If you used iloader before, your saved language is kept.

1. Unlock your iPhone or iPad. For the first connection, use USB, trust the Mac when prompted and check the selected device.
2. Select a saved Apple ID or add an account. Complete verification if prompted.
3. Choose a build or import an IPA. For a bundled installation option, wait for pairing file placement to finish before disconnecting.

Use ⌘R to refresh devices, ⌘P for pairing, ⇧⌘C for certificates, ⇧⌘A for App IDs and ⌘L for logs.

### Automatic updates

The app checks in the background at startup. You can also use **Settings → Software update → Check for updates**. Review the version and release notes before downloading. Install and restart immediately, or install when you quit. NSH can download the complete archive when a matching patch is unavailable. This updates iloader-native itself.

## FAQ

**Do I need to migrate my data?**

Both apps share preferences, saved accounts and pairing data. Run one at a time. Deleting a login or pairing affects both. macOS may request Keychain access and you still need to sign in after restarting.

**Why does a cached build need a network connection?**

The file behind a nightly tag can change. The app checks the release and local digest before reusing an IPA, then signs it for the current account and device. Review or clear files under Settings → Download Cache.

**What should I include in a bug report?**

Include the macOS version, chip, app version and steps to reproduce. Redact emails, device IDs, paths and credentials in screenshots and logs. Keep pairing files private.

## Technology and local storage

[NSH](https://nsh.dev/) and [shadcn-nsh](https://github.com/aningdev/shadcn-nsh) render the interface from TSX compiled to QuickJS bytecode. The Rust modules for accounts, devices and signing come from upstream.

| Data | Location |
| --- | --- |
| Accounts, preferences and pairing | `~/Library/Application Support/me.nabdev.iloader/` |
| Credentials | macOS Keychain service `iloader` by default |
| Verified IPAs | `~/Library/Caches/app.iloader.native.community/downloads/` |

## Build from source

Install NSH 0.12.0, Rust, Python 3 and Xcode Command Line Tools on macOS.

```sh
git clone https://github.com/hinextxx/iloader-native.git
cd iloader-native
./scripts/dev.sh app
./scripts/dev.sh launch
```

See the [development guide](docs/development.md) and [release guide](docs/releasing.md) for tests, DMG packaging and signed updates.

## Star History

[![Star History](https://api.star-history.com/chart?repos=hinextxx/iloader-native&type=date)](https://star-history.com/#hinextxx/iloader-native&type=date)

## Credits and license

Thanks to [nab138/iloader 2.4.8](https://github.com/nab138/iloader/tree/78dc66b5fdc5dcc18b67712b0802e718c61c610f) and its [translators](https://github.com/nab138/iloader#credits). This port is maintained independently. [Transistor](https://github.com/transistor-exe) designed the original icon.

Source code is available under the [MIT license](LICENSE). See the [shadcn-nsh license](LICENSE-SHADCN) for component translations and the [branding notice](LICENSE-BRANDING) for the name and artwork.
