<p align="center"><a href="README.md">English</a> &nbsp;·&nbsp; <strong>Español</strong> &nbsp;·&nbsp; <a href="README.de.md">Deutsch</a> &nbsp;·&nbsp; <a href="README.fr.md">Français</a> &nbsp;·&nbsp; <a href="README.zh-CN.md">简体中文</a> &nbsp;·&nbsp; <a href="README.ja.md">日本語</a></p>
<p align="center"><a href="https://github.com/nab138/iloader"><img src="docs/images/mark.svg" width="80" alt="iloader"></a></p>
<h1 align="center">iloader-native</h1>
<p align="center"><strong>Firma e instala aplicaciones en el iPhone y el iPad desde macOS o Windows x64</strong><br>Versión nativa no oficial de <a href="https://github.com/nab138/iloader">iloader</a> creada con Rust y NSH. Conserva las cuentas, los datos de emparejamiento y el proceso de instalación de la aplicación original.</p>

<p align="center">
  <a href="https://github.com/hinextxx/iloader-native/releases/latest"><img src="https://img.shields.io/github/v/release/hinextxx/iloader-native?color=1674ce" alt="Última versión"></a>
  <a href="https://github.com/hinextxx/iloader-native/releases"><img src="https://img.shields.io/github/downloads/hinextxx/iloader-native/total?color=087e8b" alt="Descargas"></a>
  <a href="https://github.com/hinextxx/iloader-native/actions/workflows/release.yml"><img src="https://github.com/hinextxx/iloader-native/actions/workflows/release.yml/badge.svg" alt="Compilación"></a>
  <a href="#installation"><img src="https://img.shields.io/badge/macOS-14%2B%20%C2%B7%20arm64%20%7C%20amd64-445774" alt="macOS 14+ · arm64 | amd64"></a>
  <a href="#windows"><img src="https://img.shields.io/badge/Windows-x64-0078D4" alt="Windows x64"></a>
  <a href="https://github.com/longbridge/nsh"><img src="https://img.shields.io/badge/Rust-NSH-087e8b?logo=rust" alt="Rust + NSH"></a>
  <a href="LICENSE"><img src="https://img.shields.io/badge/license-MIT-525b70" alt="MIT"></a>
</p>

<p align="center">
  <strong><a href="https://github.com/hinextxx/iloader-native/releases/latest">Descargar para macOS y Windows x64 ↓</a></strong>
  &nbsp;·&nbsp; <a href="#windows">Instalación en Windows</a>
  &nbsp;·&nbsp; <a href="#gallery">Capturas</a>
  &nbsp;·&nbsp; <a href="#installation">Instalación</a>
  &nbsp;·&nbsp; <a href="https://github.com/hinextxx/iloader-native/releases">Novedades</a>
  &nbsp;·&nbsp; <a href="docs/development.md">Desarrollo</a>
  &nbsp;·&nbsp; <a href="https://github.com/hinextxx/iloader-native/issues">Informar de un problema</a>
</p>

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/images/es/home-dark.png">
  <img src="docs/images/es/home-light.png" width="100%" alt="Selección de un iPhone conectado por USB para instalar una aplicación">
</picture>

## Funciones

| Función | Descripción |
| --- | --- |
| **Instalación** | Instala una versión estable o nocturna de SideStore o LiveContainer + SideStore, o firma e instala un archivo IPA local. |
| **Progreso** | Consulta la velocidad y el tiempo restante, cancela o reintenta una descarga y sigue las fases de firma e instalación. |
| **Caché** | Reutiliza el IPA verificado si coincide con la versión publicada. Cada aplicación y cada canal tienen su propia caché. |
| **Cuentas y dispositivos** | Inicia sesión con un Apple ID guardado, completa la verificación en dos pasos y gestiona dispositivos USB o de red, certificados, archivos de emparejamiento y App IDs. |
| **Interfaz nativa** | Ventanas y selectores de archivos del sistema, atajos, modo oscuro y varios idiomas. Sin WebView. |
| **Actualizaciones** | NSH verifica la firma y descarga un parche incremental cuando está disponible. Las instalaciones MSI se actualizan manualmente. |

<a name="gallery"></a>

## Capturas

Capturas de macOS con cuentas, dispositivos y descargas simulados. Haz clic en una imagen para ampliarla.

<table>
  <tr>
    <td width="50%" align="center"><strong>Instalación · Velocidad y tiempo restante</strong><br>
      <a href="docs/images/es/progress-dark.png"><img src="docs/images/es/progress-dark.png" width="100%" alt="Instalación · Velocidad y tiempo restante"></a>
    </td>
    <td width="50%" align="center"><strong>Caché · Versiones y espacio ocupado</strong><br>
      <a href="docs/images/es/cache-light.png"><img src="docs/images/es/cache-light.png" width="100%" alt="Caché · Versiones y espacio ocupado"></a>
    </td>
  </tr>
  <tr>
    <td width="50%" align="center"><strong>Emparejamiento · Selección de aplicaciones</strong><br>
      <a href="docs/images/es/pairing-light.png"><img src="docs/images/es/pairing-light.png" width="100%" alt="Emparejamiento · Selección de aplicaciones"></a>
    </td>
    <td width="50%" align="center"><strong>App IDs · Identificadores disponibles</strong><br>
      <a href="docs/images/es/app_ids-dark.png"><img src="docs/images/es/app_ids-dark.png" width="100%" alt="App IDs · Identificadores disponibles"></a>
    </td>
  </tr>
</table>

<a name="installation"></a>

## Descarga e instalación

### macOS

Descarga el **DMG** de la [última versión para macOS](https://github.com/hinextxx/iloader-native/releases/latest). Consulta el procesador en el menú Apple → Acerca de este Mac.

| Mac | Sistema mínimo | Sufijo |
| --- | --- | --- |
| Apple Silicon (serie M) | macOS 14 | `-macos-arm64.dmg` |
| Intel | macOS 14 | `-macos-amd64.dmg` |

1. Abre el DMG y arrastra **iloader-native** a **Aplicaciones**.
2. Expulsa la imagen, cierra el iloader original e inicia la aplicación desde Aplicaciones.
3. La firma es ad hoc y Apple no ha notarizado el programa. Si macOS lo bloquea, comprueba el origen antes de consultar Privacidad y seguridad.

Los archivos `.tar.gz`, el manifiesto firmado y los parches se utilizan para actualizar la aplicación.

<a name="windows"></a>

### Windows x64

Elige un solo formato en la [última versión estable](https://github.com/hinextxx/iloader-native/releases/latest) y usa el mismo para las actualizaciones.

| Archivo | Uso |
| --- | --- |
| `-windows-x64.exe` | **Recomendado.** Instala la aplicación para tu cuenta y ábrela desde el menú Inicio. Admite actualizaciones desde la aplicación mediante NSH. |
| `-windows-x64.msi` | Instalación para todos los usuarios con permisos de administrador. Para actualizar, cierra la aplicación y ejecuta el nuevo MSI. |
| `-windows-x86_64.zip` | Versión portátil con actualizaciones mediante NSH. Extrae todo el ZIP en una carpeta nueva con permisos de escritura. Conserva `iloader-native/nsh/` y ejecuta `iloader-native.exe`. |

La versión para Windows ha superado las pruebas automatizadas. Aún no se ha verificado la instalación de aplicaciones en un iPhone físico desde Windows. Los archivos para Windows no tienen firma Authenticode.

Guarda tus IPA y demás archivos personales fuera de la carpeta de instalación. NSH puede reemplazar su contenido. Si falta VCRUNTIME140, instala el [redistribuible de Visual C++ x64](https://learn.microsoft.com/es-es/cpp/windows/latest-supported-vc-redist?view=msvc-170).

Comprueba la conexión USB en [iTunes](https://apple.co/ms) o [Dispositivos Apple](https://apps.microsoft.com/detail/9np83lwlpz9k). Si no se detecta el dispositivo, revisa el cable y el [servicio de Apple](https://support.apple.com/es-es/102347).

## Primeros pasos

1. Desbloquea el dispositivo, conéctalo por USB y pulsa **Confiar** cuando se te solicite.
2. Selecciona una cuenta guardada o añade un Apple ID y completa la verificación.
3. Elige una versión o importa un IPA. Antes de desconectar el dispositivo, espera a que termine la instalación del archivo de emparejamiento.

El idioma predeterminado es el inglés. Puedes cambiarlo en **Settings → Language** (Configuración → Idioma). Se conserva el idioma guardado en iloader. En macOS, usa ⌘R para actualizar la lista, ⌘P para el emparejamiento, ⇧⌘C para los certificados, ⇧⌘A para los App IDs y ⌘L para los registros.

En Windows, usa Ctrl en lugar de ⌘ y Alt o F10 para abrir el menú. La instalación al salir solo está disponible en macOS.

### Actualizaciones automáticas

La aplicación busca versiones estables al iniciarse. También puedes consultarlas en **Configuración → Actualización de software**. Revisa las novedades antes de descargar. En macOS y en las versiones EXE y ZIP de Windows, NSH descarga el paquete completo si no hay un parche compatible.

## Preguntas frecuentes

**¿Tengo que migrar mis datos?** Ambas aplicaciones comparten las cuentas, las preferencias y los datos de emparejamiento. Usa solo una a la vez. Si eliminas una cuenta o un emparejamiento, el cambio afecta a ambas.

**¿Por qué hace falta conexión si ya tengo el IPA?** El contenido de una versión nocturna puede cambiar. La aplicación compara el archivo con la versión remota antes de firmarlo para el dispositivo seleccionado. Puedes vaciar la caché desde Configuración.

**¿Cómo informo de un fallo?** Indica el sistema, la arquitectura, la versión y los pasos para reproducirlo. Oculta direcciones, identificadores, rutas y credenciales. No compartas archivos de emparejamiento.

## Tecnología y almacenamiento

[NSH](https://nsh.dev/) y [shadcn-nsh](https://github.com/aningdev/shadcn-nsh) presentan la interfaz compilada a bytecode de QuickJS. El backend de Rust procede del proyecto original. En macOS los datos se guardan en `~/Library/Application Support/me.nabdev.iloader/`, las credenciales en el llavero y los IPA en `~/Library/Caches/app.iloader.native.community/downloads/`.

En Windows se usan `%APPDATA%\me.nabdev.iloader`, el Administrador de credenciales y `%LOCALAPPDATA%\app.iloader.native.community\downloads`.

## Compilar desde el código fuente

En macOS, instala NSH 0.12.0, Rust, Python 3 y las herramientas de línea de comandos de Xcode.

```sh
git clone https://github.com/hinextxx/iloader-native.git
cd iloader-native
./scripts/dev.sh app
./scripts/dev.sh launch
```

Consulta las guías de [desarrollo](docs/development.md) y [publicación](docs/releasing.md) para las pruebas y la distribución.

## Historial de estrellas

[![Star History](https://api.star-history.com/chart?repos=hinextxx/iloader-native&type=date)](https://star-history.com/#hinextxx/iloader-native&type=date)

## Créditos y licencia

Gracias a [nab138/iloader 2.4.8](https://github.com/nab138/iloader/tree/78dc66b5fdc5dcc18b67712b0802e718c61c610f), a sus [traductores](https://github.com/nab138/iloader#credits) y a [Transistor](https://github.com/transistor-exe) por el icono. Este proyecto se mantiene de forma independiente.

Consulta la [licencia MIT](LICENSE), la [licencia de shadcn-nsh](LICENSE-SHADCN) y las [condiciones de uso de la marca](LICENSE-BRANDING).
