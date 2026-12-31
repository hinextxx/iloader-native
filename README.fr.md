<p align="center"><a href="README.md">English</a> &nbsp;·&nbsp; <a href="README.es.md">Español</a> &nbsp;·&nbsp; <a href="README.de.md">Deutsch</a> &nbsp;·&nbsp; <strong>Français</strong> &nbsp;·&nbsp; <a href="README.zh-CN.md">简体中文</a> &nbsp;·&nbsp; <a href="README.ja.md">日本語</a></p>
<p align="center"><a href="https://github.com/nab138/iloader"><img src="docs/images/mark.svg" width="80" alt="iloader"></a></p>
<h1 align="center">iloader-native</h1>
<p align="center"><strong>Signez et installez des applications sur iPhone et iPad</strong><br>Portage natif non officiel d’<a href="https://github.com/nab138/iloader">iloader</a> avec Rust et NSH. Retrouvez vos comptes, vos données de jumelage et les étapes d’installation de l’application d’origine.</p>

<p align="center">
  <a href="https://github.com/hinextxx/iloader-native/releases/latest"><img src="https://img.shields.io/github/v/release/hinextxx/iloader-native?color=1674ce" alt="Dernière version"></a>
  <a href="https://github.com/hinextxx/iloader-native/releases"><img src="https://img.shields.io/github/downloads/hinextxx/iloader-native/total?color=087e8b" alt="Téléchargements"></a>
  <a href="https://github.com/hinextxx/iloader-native/actions/workflows/release.yml"><img src="https://github.com/hinextxx/iloader-native/actions/workflows/release.yml/badge.svg" alt="Compilation"></a>
  <a href="#installation"><img src="https://img.shields.io/badge/macOS-14%2B%20%C2%B7%20arm64%20%7C%20amd64-445774" alt="macOS 14+ · arm64 | amd64"></a>
  <a href="https://github.com/longbridge/nsh"><img src="https://img.shields.io/badge/Rust-NSH-087e8b?logo=rust" alt="Rust + NSH"></a>
  <a href="LICENSE"><img src="https://img.shields.io/badge/license-MIT-525b70" alt="MIT"></a>
</p>

<p align="center">
  <strong><a href="https://github.com/hinextxx/iloader-native/releases/latest">Télécharger pour macOS ↓</a></strong>
  &nbsp;·&nbsp; <a href="#windows-preview">Aperçu pour Windows x64</a>
  &nbsp;·&nbsp; <a href="#gallery">Captures d’écran</a>
  &nbsp;·&nbsp; <a href="#installation">Installation</a>
  &nbsp;·&nbsp; <a href="https://github.com/hinextxx/iloader-native/releases">Notes de version</a>
  &nbsp;·&nbsp; <a href="docs/development.md">Développement</a>
  &nbsp;·&nbsp; <a href="https://github.com/hinextxx/iloader-native/issues">Signaler un problème</a>
</p>

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/images/fr/home-dark.png">
  <img src="docs/images/fr/home-light.png" width="100%" alt="Sélection d’un iPhone connecté en USB pour installer une application">
</picture>

## Fonctionnalités

| Fonction | Description |
| --- | --- |
| **Installation** | Installez une version stable ou nocturne de SideStore ou de LiveContainer + SideStore, ou signez et installez un fichier IPA local. |
| **Progression** | Consultez le débit et le temps restant. Annulez ou relancez le téléchargement, puis suivez les étapes de signature et d’installation. |
| **Cache** | Réutilisez un IPA vérifié s’il correspond à la dernière version publiée. Les versions stables et nocturnes sont conservées séparément pour chaque application. |
| **Comptes et appareils** | Utilisez un identifiant Apple enregistré, validez l’authentification à deux facteurs et gérez les appareils USB ou réseau, les fichiers de jumelage, les certificats et les identifiants d’app. |
| **Interface native** | Fenêtres et sélecteurs de fichiers du système, raccourcis clavier, mode sombre et choix de langue, sans WebView. |
| **Mises à jour** | NSH vérifie la signature et télécharge un correctif différentiel si une version compatible est disponible. |

<a name="gallery"></a>

## Captures d’écran

Ces captures sous macOS utilisent des comptes, des appareils et des téléchargements simulés. Cliquez sur une image pour l’agrandir.

<table>
  <tr>
    <td width="50%" align="center"><strong>Installation · Débit et temps restant</strong><br>
      <a href="docs/images/fr/progress-dark.png"><img src="docs/images/fr/progress-dark.png" width="100%" alt="Installation · Débit et temps restant"></a>
    </td>
    <td width="50%" align="center"><strong>Cache · Versions et espace disque</strong><br>
      <a href="docs/images/fr/cache-light.png"><img src="docs/images/fr/cache-light.png" width="100%" alt="Cache · Versions et espace disque"></a>
    </td>
  </tr>
  <tr>
    <td width="50%" align="center"><strong>Jumelage · Choix des applications</strong><br>
      <a href="docs/images/fr/pairing-light.png"><img src="docs/images/fr/pairing-light.png" width="100%" alt="Jumelage · Choix des applications"></a>
    </td>
    <td width="50%" align="center"><strong>App IDs · Identifiants disponibles</strong><br>
      <a href="docs/images/fr/app_ids-dark.png"><img src="docs/images/fr/app_ids-dark.png" width="100%" alt="App IDs · Identifiants disponibles"></a>
    </td>
  </tr>
</table>

<a name="installation"></a>

## Téléchargement et installation

Choisissez le **DMG** de la [dernière version pour macOS](https://github.com/hinextxx/iloader-native/releases/latest). Pour connaître le processeur, ouvrez le menu Pomme → À propos de ce Mac.

| Mac | Version minimale | Suffixe |
| --- | --- | --- |
| Apple Silicon (série M) | macOS 14 | `-macos-arm64.dmg` |
| Intel | macOS 14 | `-macos-amd64.dmg` |

1. Ouvrez le DMG et faites glisser **iloader-native** dans **Applications**.
2. Éjectez l’image disque, quittez la version d’origine et lancez l’application depuis Applications.
3. La signature est ad hoc et Apple n’a pas notarié l’application. Si macOS bloque son ouverture, vérifiez sa provenance avant de consulter Confidentialité et sécurité.

Les archives `.tar.gz`, le manifeste signé et les correctifs servent aux mises à jour automatiques.

<a name="windows-preview"></a>

### Aperçu pour Windows x64

Connectez-vous à GitHub et ouvrez la [dernière compilation réussie](https://github.com/hinextxx/iloader-native/actions/workflows/windows.yml?query=branch%3Awindows-preview). Téléchargez puis décompressez `windows-x86_64` dans **Artifacts**. Les fichiers sont disponibles pendant sept jours. Choisissez un seul format et conservez-le pour les mises à jour.

| Fichier | Utilisation |
| --- | --- |
| `-windows-x64.exe` | **Recommandé.** Installation pour votre compte avec un raccourci dans le menu Démarrer. |
| `-windows-x64.msi` | Installation pour tous les utilisateurs avec les droits d’administration. Utilisez le nouveau MSI pour les mises à jour. |
| `-windows-x86_64.zip` | Extrayez entièrement le ZIP intérieur dans un emplacement accessible en écriture. Conservez le dossier dédié `iloader-native` et son sous-dossier `nsh/`. Lancez `iloader-native.exe`. |

Stockez vos IPA et vos fichiers personnels ailleurs. NSH peut remplacer le contenu du dossier de l’application. Cette version ne comporte pas de signature Authenticode. Si VCRUNTIME140 manque, installez le [redistribuable Visual C++ x64](https://learn.microsoft.com/fr-fr/cpp/windows/latest-supported-vc-redist?view=msvc-170).

Vérifiez la connexion USB dans [iTunes](https://apple.co/ms) ou [Appareils Apple](https://apps.microsoft.com/detail/9np83lwlpz9k). En cas de problème, vérifiez le câble et le [service Apple Mobile Device](https://support.apple.com/fr-fr/102347).

## Prise en main

1. Déverrouillez l’appareil, connectez-le en USB et confirmez que vous faites confiance à l’ordinateur.
2. Sélectionnez un compte enregistré ou ajoutez un identifiant Apple et terminez la vérification.
3. Choisissez une version ou importez un IPA. Pour les versions proposées, attendez la copie du fichier de jumelage avant de débrancher l’appareil.

L’anglais est la langue par défaut. Choisissez **Settings → Language** (Paramètres → Langue) pour en changer. La langue enregistrée dans iloader est conservée. Sur Mac, ⌘R actualise les appareils. ⌘P ouvre le jumelage, ⇧⌘C les certificats, ⇧⌘A les identifiants d’app et ⌘L les journaux.

Sous Windows, remplacez ⌘ par Ctrl et utilisez Alt ou F10 pour le menu. Téléchargez les versions d’essai depuis Actions. Seul macOS permet d’installer une mise à jour en quittant l’application.

### Mises à jour automatiques

L’application recherche les versions stables au démarrage. Vous pouvez aussi ouvrir **Paramètres → Mise à jour logicielle**. Consultez les notes avant le téléchargement. En l’absence de correctif compatible, NSH récupère l’archive complète.

## Questions fréquentes

**Faut-il transférer mes données ?** Les deux applications partagent les comptes, les préférences et les données de jumelage. Ouvrez une seule application à la fois. Les suppressions affectent les deux.

**Pourquoi le cache nécessite-t-il une connexion ?** Une version nocturne peut changer sans être renommée. L’application vérifie le fichier local et la version publiée avant de signer l’IPA pour votre appareil. Vous pouvez vider le cache dans les réglages.

**Comment signaler un problème ?** Indiquez le système, l’architecture, la version et les étapes pour reproduire le problème. Masquez les adresses, identifiants, chemins et données de connexion. Ne partagez aucun fichier de jumelage.

## Technologies et stockage local

[NSH](https://nsh.dev/) et [shadcn-nsh](https://github.com/aningdev/shadcn-nsh) utilisent du TSX compilé en bytecode QuickJS. Les modules Rust proviennent du projet d’origine. Sur Mac, les données sont dans `~/Library/Application Support/me.nabdev.iloader/`, les mots de passe dans le trousseau et les IPA dans `~/Library/Caches/app.iloader.native.community/downloads/`.

Windows utilise `%APPDATA%\me.nabdev.iloader`, le Gestionnaire d’identification et `%LOCALAPPDATA%\app.iloader.native.community\downloads`.

## Compiler à partir des sources

Sur macOS, installez NSH 0.12.0, Rust, Python 3 et les outils en ligne de commande de Xcode.

```sh
git clone https://github.com/hinextxx/iloader-native.git
cd iloader-native
./scripts/dev.sh app
./scripts/dev.sh launch
```

Pour les tests et la distribution, consultez les guides de [développement](docs/development.md) et de [publication](docs/releasing.md).

## Historique des étoiles

[![Star History](https://api.star-history.com/chart?repos=hinextxx/iloader-native&type=date)](https://star-history.com/#hinextxx/iloader-native&type=date)

## Remerciements et licence

Merci à [nab138/iloader 2.4.8](https://github.com/nab138/iloader/tree/78dc66b5fdc5dcc18b67712b0802e718c61c610f), à son [équipe de traduction](https://github.com/nab138/iloader#credits) et à [Transistor](https://github.com/transistor-exe) pour l’icône. Ce portage est maintenu indépendamment.

Consultez la [licence MIT](LICENSE), la [licence de shadcn-nsh](LICENSE-SHADCN) et les [règles d’utilisation de la marque](LICENSE-BRANDING).
