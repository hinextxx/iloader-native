<p align="center"><a href="README.md">English</a> &nbsp;·&nbsp; <a href="README.es.md">Español</a> &nbsp;·&nbsp; <strong>Deutsch</strong> &nbsp;·&nbsp; <a href="README.fr.md">Français</a> &nbsp;·&nbsp; <a href="README.zh-CN.md">简体中文</a> &nbsp;·&nbsp; <a href="README.ja.md">日本語</a></p>
<p align="center"><a href="https://github.com/nab138/iloader"><img src="docs/images/mark.svg" width="80" alt="iloader"></a></p>
<h1 align="center">iloader-native</h1>
<p align="center"><strong>Apps für iPhone und iPad signieren und installieren</strong><br>Inoffizielle native Portierung von <a href="https://github.com/nab138/iloader">iloader</a> mit Rust und NSH. Gespeicherte Konten, Kopplungsdaten und der gewohnte Installationsablauf bleiben erhalten.</p>

<p align="center">
  <a href="https://github.com/hinextxx/iloader-native/releases/latest"><img src="https://img.shields.io/github/v/release/hinextxx/iloader-native?color=1674ce" alt="Aktuelle Version"></a>
  <a href="https://github.com/hinextxx/iloader-native/releases"><img src="https://img.shields.io/github/downloads/hinextxx/iloader-native/total?color=087e8b" alt="Downloads"></a>
  <a href="https://github.com/hinextxx/iloader-native/actions/workflows/release.yml"><img src="https://github.com/hinextxx/iloader-native/actions/workflows/release.yml/badge.svg" alt="Build"></a>
  <a href="#installation"><img src="https://img.shields.io/badge/macOS-14%2B%20%C2%B7%20arm64%20%7C%20amd64-445774" alt="macOS 14+ · arm64 | amd64"></a>
  <a href="https://github.com/longbridge/nsh"><img src="https://img.shields.io/badge/Rust-NSH-087e8b?logo=rust" alt="Rust + NSH"></a>
  <a href="LICENSE"><img src="https://img.shields.io/badge/license-MIT-525b70" alt="MIT"></a>
</p>

<p align="center">
  <strong><a href="https://github.com/hinextxx/iloader-native/releases/latest">Herunterladen ↓</a></strong>
  &nbsp;·&nbsp; <a href="#gallery">Bildschirmfotos</a>
  &nbsp;·&nbsp; <a href="#installation">Installation</a>
  &nbsp;·&nbsp; <a href="https://github.com/hinextxx/iloader-native/releases">Versionshinweise</a>
  &nbsp;·&nbsp; <a href="docs/development.md">Entwicklung</a>
  &nbsp;·&nbsp; <a href="https://github.com/hinextxx/iloader-native/issues">Fehler melden</a>
</p>

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/images/en/home-dark.png">
  <img src="docs/images/en/home-light.png" width="100%" alt="Über USB verbundenes iPhone als Installationsziel">
</picture>

## Funktionen

| Funktion | Beschreibung |
| --- | --- |
| **Installation** | Installiere eine stabile Version oder einen Nightly-Build von SideStore oder LiveContainer + SideStore. Auch lokale IPA-Dateien kannst du signieren und installieren. |
| **Fortschritt** | Verfolge Übertragungsrate und Restzeit. Brich Downloads ab oder wiederhole sie und verfolge anschließend Signatur und Installation. |
| **Download-Cache** | Eine geprüfte IPA-Datei wird wiederverwendet, wenn sie der aktuellen Veröffentlichung entspricht. Stabile Versionen und Nightly-Builds werden getrennt gespeichert. |
| **Konten und Geräte** | Melde dich mit einer gespeicherten Apple-ID an, bestätige den zweiten Faktor und verwalte USB- und Netzwerkgeräte, Kopplungsdateien, Zertifikate und App-IDs. |
| **Native Oberfläche** | Systemfenster, Dateiauswahl, Tastaturkürzel, Dunkelmodus und mehrere Sprachen ohne WebView. |
| **Updates** | NSH prüft die Signatur und lädt bei Verfügbarkeit ein passendes inkrementelles Update. |

<a name="gallery"></a>

## Bildschirmfotos

Die macOS-Aufnahmen zeigen simulierte Konten, Geräte und Downloads. Ein Klick öffnet das Bild in voller Größe.

<table>
  <tr>
    <td width="50%" align="center"><strong>Installation · Geschwindigkeit und Restzeit</strong><br>
      <a href="docs/images/en/progress-dark.png"><img src="docs/images/en/progress-dark.png" width="100%" alt="Installation · Geschwindigkeit und Restzeit"></a>
    </td>
    <td width="50%" align="center"><strong>Cache · Versionen und Speicherplatz</strong><br>
      <a href="docs/images/en/cache-light.png"><img src="docs/images/en/cache-light.png" width="100%" alt="Cache · Versionen und Speicherplatz"></a>
    </td>
  </tr>
  <tr>
    <td width="50%" align="center"><strong>Kopplung · Ziel-Apps auswählen</strong><br>
      <a href="docs/images/en/pairing-light.png"><img src="docs/images/en/pairing-light.png" width="100%" alt="Kopplung · Ziel-Apps auswählen"></a>
    </td>
    <td width="50%" align="center"><strong>App-IDs · Verfügbare Kennungen</strong><br>
      <a href="docs/images/en/app_ids-dark.png"><img src="docs/images/en/app_ids-dark.png" width="100%" alt="App-IDs · Verfügbare Kennungen"></a>
    </td>
  </tr>
</table>

<a name="installation"></a>

## Download und Installation

Lade das passende **DMG** aus der [aktuellen macOS-Version](https://github.com/hinextxx/iloader-native/releases/latest) herunter. Den Prozessor findest du im Apple-Menü unter „Über diesen Mac“.

| Mac | Mindestversion | Dateiendung |
| --- | --- | --- |
| Apple Silicon (M-Serie) | macOS 14 | `-macos-arm64.dmg` |
| Intel | macOS 14 | `-macos-amd64.dmg` |

1. Öffne das DMG und ziehe **iloader-native** in den Ordner **Programme**.
2. Wirf das Image aus, beende das ursprüngliche iloader und öffne die App aus „Programme“.
3. Die App hat eine Ad-hoc-Signatur und wurde von Apple nicht notarisiert. Falls macOS den Start blockiert, prüfe zuerst die Quelle und dann die Hinweise unter „Datenschutz & Sicherheit“.

Die `.tar.gz`-Archive, das signierte Manifest und die Patches dienen den automatischen Updates.

## Erste Schritte

1. Entsperre dein Gerät, verbinde es über USB und bestätige bei Nachfrage „Vertrauen“.
2. Wähle ein gespeichertes Konto oder füge eine Apple-ID hinzu. Schließe die Anmeldung ab.
3. Wähle eine Version oder importiere eine IPA-Datei. Warte bei vorgegebenen Paketen mit dem Trennen der Verbindung, bis die Kopplungsdatei übertragen wurde.

Die Standardsprache ist Englisch. Unter **Settings → Language** (Einstellungen → Sprache) kannst du sie ändern. Die in iloader gespeicherte Sprache bleibt erhalten. Unter macOS aktualisiert ⌘R die Geräteliste. ⌘P öffnet die Kopplung, ⇧⌘C die Zertifikate, ⇧⌘A die App-IDs und ⌘L die Protokolle.

### Automatische Updates

Die App sucht beim Start nach stabilen Versionen. Du kannst die Suche auch unter **Einstellungen → Software update** starten. Lies vor dem Download die Versionshinweise. Gibt es keinen passenden Patch, lädt NSH das vollständige Paket.

## Häufige Fragen

**Muss ich Daten übertragen?** Beide Programme verwenden dieselben Einstellungen, Konten und Kopplungsdaten. Starte immer nur eines. Löschungen wirken sich auf beide aus.

**Wozu braucht der Cache eine Internetverbindung?** Ein Nightly-Build kann sich unter demselben Namen ändern. Vor dem Signieren prüft die App die lokale Datei und den aktuellen Stand auf dem Server. Unter Einstellungen kannst du den Cache leeren.

**Was gehört in einen Fehlerbericht?** Nenne Betriebssystem, Architektur, Version und die Schritte zum Reproduzieren. Entferne E-Mail-Adressen, Gerätekennungen, Pfade und Zugangsdaten. Gib keine Kopplungsdateien weiter.

## Technik und lokale Daten

[NSH](https://nsh.dev/) und [shadcn-nsh](https://github.com/aningdev/shadcn-nsh) verwenden zu QuickJS-Bytecode kompiliertes TSX. Die Rust-Module stammen aus dem Originalprojekt. macOS speichert die Daten unter `~/Library/Application Support/me.nabdev.iloader/`, Zugangsdaten im Schlüsselbund und IPAs unter `~/Library/Caches/app.iloader.native.community/downloads/`.

## Aus dem Quellcode bauen

Installiere unter macOS NSH 0.12.0, Rust, Python 3 und die Xcode Command Line Tools.

```sh
git clone https://github.com/hinextxx/iloader-native.git
cd iloader-native
./scripts/dev.sh app
./scripts/dev.sh launch
```

Mehr zu Tests und Paketen findest du in den Anleitungen zur [Entwicklung](docs/development.md) und [Veröffentlichung](docs/releasing.md).

## Entwicklung der GitHub-Sterne

[![Star History](https://api.star-history.com/chart?repos=hinextxx/iloader-native&type=date)](https://star-history.com/#hinextxx/iloader-native&type=date)

## Mitwirkende und Lizenz

Danke an [nab138/iloader 2.4.8](https://github.com/nab138/iloader/tree/78dc66b5fdc5dcc18b67712b0802e718c61c610f), das [Übersetzungsteam](https://github.com/nab138/iloader#credits) und [Transistor](https://github.com/transistor-exe) für das Symbol. Diese Portierung wird unabhängig gepflegt.

Es gelten die [MIT-Lizenz](LICENSE), die [Lizenz für shadcn-nsh](LICENSE-SHADCN) und die [Hinweise zur Markennutzung](LICENSE-BRANDING).
