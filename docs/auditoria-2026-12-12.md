# Auditoría de Comparetica para Windows x64

Revisión del 12 de diciembre de 2026 sobre la versión 0.3.0. El paquete de prueba conserva el número de versión. Las comprobaciones se hicieron con datos ficticios y los archivos de compatibilidad del repositorio. No se instaló el MSI, no se publicó una versión y no se modificaron los metadatos de actualizaciones publicadas.

## Resultados

| Comprobación | Antes | Después |
|---|---:|---:|
| Pruebas JavaScript de la aplicación | 309 | 314 |
| Pruebas nativas | 50 | 53 |
| Paquetes examinados por cargo-audit | 542 | 505 |
| Avisos de vulnerabilidad en Cargo.lock | 19 | 0 |
| Otros avisos de RustSec, incluidas versiones retiradas | 13 | 1 |

Las pruebas pasaron en ambos puntos de control. Los avisos iniciales afectaban a las versiones resueltas de cookie, ctutils, libsqlite3-sys, rustls, rustls-webpki, serde_json, url, webpki-root-certs y zip. Un aviso en el archivo de bloqueo no demuestra que la aplicación ejecutase el código afectado. El análisis final de npm tampoco encontró vulnerabilidades conocidas.

### Por qué sigue apareciendo Chrono en Cargo.lock

La aplicación usa Jiff para las fechas. Queda un [aviso de mantenimiento de RustSec sobre Chrono](https://rustsec.org/advisories/RUSTSEC-2026-0543.html) porque `serde_with 3.25.0` declara Chrono como dependencia opcional. [Cargo incluye estas dependencias en el archivo de bloqueo](https://doc.rust-lang.org/cargo/reference/resolver.html#features). Al consultar el árbol de dependencias para todas las plataformas y con todas las funciones del proyecto activadas, no apareció ningún componente que usara Chrono.

En una copia de prueba, borrar la entrada de Chrono impidió que `cargo tree --locked` aceptase el archivo. Al regenerarlo con `cargo generate-lockfile --offline`, Cargo volvió a incluir Chrono 0.4.46. Se conserva la entrada generada por Cargo y el aviso sigue visible.

## Versiones comprobadas

Las versiones se contrastaron con npm, el índice de crates.io y las publicaciones de GitHub. Los dos archivos de bloqueo contienen el detalle de las dependencias transitivas.

| Componente | Inicial | Resultado |
|---|---|---|
| Node.js | 26.15.0 LTS | 26.15.0 LTS |
| pnpm del proyecto | 12.8.1 | 12.29.0 |
| jsPDF, paquete y copia local | 4.2.1 | 4.2.1 |
| Tauri y CLI | 2.12.1 | 2.13.0 |
| tauri-build | 2.7.1 | 2.8.0 |
| tauri-plugin-updater | 2.13.1 | 2.14.1 |
| Apertura de borradores | tauri-plugin-opener 2.7.0 | open 5.4.5 |
| WebView y ventanas | wry 0.57.0 y tao 0.37.1 | wry 0.58.2 y tao 0.38.0 |
| Diálogos de archivos | rfd 0.17.2 | rfd 0.18.0 |
| Fechas | chrono 0.4.45 | jiff 1.1.1 |
| Acceso a SQLite | rusqlite 0.40.2 | rusqlite 0.44.0 |
| SQLite integrado | 3.53.2 | 3.55.0 |
| libsqlite3-sys | 0.38.2 | 0.41.0 |
| serde y serde_json | 1.0.229 y 1.0.151 | 1.0.230 y 1.0.157 |
| rand | 0.10.3 | 0.10.5 |
| base64, argon2 y aes-gcm | 0.23.1, 0.6.0 y 0.11.1 | Sin cambios |
| Rust mínimo declarado | 1.90 | 1.92 |
| pnpm/setup | 3.0.0 | 3.2.0 |
| actions/checkout y tauri-apps/tauri-action | 7.0.1 y action-v1.0.0 | Sin cambios |

Se validó el entorno con Node.js 26.15.0, Rust 1.99.1 local, Visual Studio Build Tools 2026 y WebView2 158.0.4370.61. Para compilar el MSI se usó Rust 1.100.1 en un directorio temporal independiente. El mínimo de Rust procede de los manifiestos de [Tauri](https://v2.tauri.app/release/tauri/) y [RFD](https://github.com/PolyMeilex/rfd/releases/tag/0.18.0). No se probó el compilador mínimo. CI sigue usando los canales estable de Rust y LTS de Node.

## Qué cambió y qué se probó

- **Inicio y navegación.** La consulta a REE tiene un tiempo límite y ya no bloquea la inicialización de las vistas locales. En un DOM de prueba se recorrieron las nueve vistas y las nueve pestañas de Ajustes, con IPC simulado, primero sin respuesta de red y después con datos públicos del 12 de diciembre. Se comprobaron los 24 precios horarios, las medias del PVPC y de los 96 precios mayoristas, los selectores y el cambio de tema.
- **Tarifas, cálculo e historial.** Se corrigieron la referencia a la función de borrado de gas y el botón que relanza el cálculo tras un rechazo. Se probaron cancelación, borrado y recarga, suministros, cálculo, filtros, bloqueos de estados y generación de informes. Se retiró el diálogo antiguo de renovación que ya no se usaba. El flujo activo de contrato firmado conserva sus pruebas.
- **Clientes, agentes, renovaciones y CSV.** Se revisaron las consultas, validaciones de identificadores, filtros, calendario, selección de suministros, asignación de agentes, codificación e importación. Los registros omitidos se muestran en el resumen. Una importación que falla al persistir informa del error. Los cambios pueden seguir en memoria hasta que se guarden correctamente.
- **Acceso, SQLite y copias.** La deserialización usa la API segura de rusqlite. Las pruebas cubren apertura de bases anteriores, vectores de derivación de claves, cambio de contraseña, recuperación, integridad, cierre y restauración. Se reprodujeron dos fallos de escritura. La migración conserva el original hasta que se guarda la base cifrada y una importación fallida conserva la sesión anterior. Se evita repetir el alta sobre una bóveda existente. La retención automática solo se ejecuta tras escribir una nueva copia.
- **Ajustes, asistente y PDF.** Los datos de texto nuevos de la consultora se guardan en la base cifrada. Se mantienen los lectores de datos anteriores y la compatibilidad con logotipos y comparativas antiguas. No se ha borrado información histórica de los equipos. El logo sigue teniendo copias locales. La prueba del paquete de jsPDF compara el contenido distribuido y el instalado, normalizando los saltos de línea.
- **Interfaz y comandos.** Se retiraron el puente de Tauri 1, funciones globales, comandos y recursos de plantilla sin uso. Se eliminaron los manejadores HTML en línea y el permiso genérico de apertura. Los borradores usan desde Rust la misma función de apertura del sistema. El correo se probó con el comando simulado. Las versiones de Rust y Node se registran al compilar y se eliminaron los números simulados de Ajustes.
- **Distribución.** Se eliminó el enlace manual del manifiesto de Windows en los tests porque [tauri-build 2.8 lo incorpora](https://v2.tauri.app/release/tauri-build/). Se añadieron las pruebas a la publicación antes del empaquetado. Se generó un MSI x64 sin firma para la validación local y se leyó su tabla de propiedades y archivos con Windows Installer. La configuración de publicación sigue creando los artefactos de actualización firmados.

## Límites y compatibilidad

El proyecto conserva los rangos soportados por jsPDF y sus dependencias, entre ellas fast-png, pako, canvg y @babel/runtime. No se forzaron versiones mayores fuera de esos rangos. En Cargo, cfg-expr 0.20.11 exige exactamente target-lexicon 0.13.5. [El empaquetador MSI de Tauri](https://v2.tauri.app/distribute/windows-installer/) selecciona WiX 3.14.1. Sustituirlo por otra generación exige cambiar la cadena de empaquetado. Se mantienen los formatos de migración de SQLite y las copias anteriores.

El contraste de precios y las pruebas de cálculo no certifican la vigencia normativa de las tarifas. Los análisis de dependencias no cubren todos los defectos posibles. El cliente de correo puede conservar el borrador temporal con su adjunto. La fuente web usa Google Fonts y las consultas de mercado requieren red. No se probaron el flujo de firma de GitHub, una actualización real, el arrastre en una ventana nativa, una instalación limpia del sistema ni la apertura de un cliente de correo real.

## Repetir las comprobaciones

Desde la raíz del proyecto, en Windows con MSVC y las herramientas indicadas en el README. Para el análisis RustSec se utilizó cargo-audit 0.23.0. El análisis adicional de JavaScript utilizó ESLint 10.17.0 en un entorno temporal.

```powershell
pnpm install --frozen-lockfile
pnpm test
pnpm outdated
pnpm audit
cargo test --locked --manifest-path src-tauri/Cargo.toml
cargo clippy --locked --release --all-targets --manifest-path src-tauri/Cargo.toml -- -D warnings
cargo audit -f src-tauri/Cargo.lock
cargo tree --locked --manifest-path src-tauri/Cargo.toml --target all --all-features -i chrono
pnpm exec tauri build --no-bundle -- --locked
```

Antes de publicar, probar en un perfil de Windows separado la instalación, la restauración de una copia de prueba, el arrastre de CSV y SVG, el visor PDF y la apertura del borrador con el adjunto. Para validar el actualizador hace falta una versión firmada con un número superior al de la instalación de prueba.
