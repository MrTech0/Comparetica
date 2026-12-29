# Comparetica · Verificación de la modernización

**22 de diciembre de 2026 · Paso 14.6 · Windows x64 · 0.3.0**

**Seguimiento del 27 de diciembre** — Se corrigió y comprobó la casilla de actualización de duplicados en el [paso 14.7](superpowers/plans/2026-12-12-modernizacion-comparetica.md). El [ensayo final con Windows Installer](https://github.com/MrTech0/Comparetica/actions/runs/52101143640) pasó en una máquina desechable. El usuario confirmó el funcionamiento del borrador en Outlook. En el paso 14.8 se corrigió en la rama la discrepancia de la firma de MSVC.

**Recomendación del 22 de diciembre** — La rama está lista para una revisión de código. Aplazaría la fusión hasta hacer visible la opción de actualizar duplicados y cerrar las comprobaciones de escritorio pendientes. No se ha modificado la versión, enviado correo ni registrado un producto en Windows.

Se ha evaluado [`a2bf460`](https://github.com/MrTech0/Comparetica/commit/a2bf46007d4576b35d21183d579e2191dfb71085) de `codex/modernizacion-comparetica`. A esa altura, la rama contenía 55 commits sobre `main` (`395a608`), sin commits por detrás, y 339 archivos cambiados. Esta entrada de documentación queda fuera de esa cuenta. Véanse la [revisión del 21](revision-final-modernizacion-2026-12-21.md) y la [checklist de implementación](superpowers/plans/2026-12-12-modernizacion-comparetica.md).

## Resultado de las cinco correcciones

| Paso | Qué se ha comprobado | Evidencia |
|---|---|---|
| 14.1 | Las fechas dudosas conservan el historial. Una comparativa con fecha ilegible sobrevivió al siguiente arranque y a la restauración. | [Ciclo de vida](../test/client_lifecycle.test.ts) y ensayo de escritorio |
| 14.2 | Un nombre reutilizado no basta para heredar historial. Sin identificador se exige una coincidencia única compatible por nombre, CUPS, energía y fecha de alta. Si cambia el contacto durante la generación del PDF, se detiene el borrador. | [Titularidad](../test/comparison_owner.test.ts), [correo](../test/history_email.test.ts) y [migración](../src-tauri/src/db/comparison_links.sql) |
| 14.3 | El borrado vuelve a comprobar las protecciones dentro de la transacción. Se cubren la aceptación concurrente, contratos vigentes, dudosos o dentro del margen de inactividad y los bloqueos. | [Borrado manual](../test/client_deletion.test.ts), [transacciones](../src-tauri/src/db/tests/transactions.rs) y diálogo en WebView2 |
| 14.4 | Un PNG truncado no fijó una imagen por defecto. Tras recuperar el archivo se conservaron el borrador y la imagen del historial. | [Identidad de la consultora](../test/comparison_branding.test.ts) y ensayo de escritorio |
| 14.5 | Volvieron a pasar las consultas con 250, 500, 1.000 y 2.000 fichas, con nombres únicos, homónimos y sin aceptadas. | [Medición reproducible](../test-support/client_queries.ts) |

Los tres fallos que motivaron aplazar la fusión el día 21 tienen pruebas de regresión que pasan. Queda deuda de rendimiento en la lectura completa de historiales con imágenes. El paso 14.5 documenta cuánto cuesta y el compromiso entre la primera y la última página. No se ha vuelto a medir la variante con imágenes en esta verificación.

## Controles reproducibles

Desde la carpeta de la rama y con el bloqueo de dependencias del commit comprobado se ejecutaron los siguientes controles.

```powershell
pnpm format:check
pnpm typecheck
pnpm lint
pnpm test
pnpm build:frontend
pnpm audit
node test-support/client_queries.ts
cargo +stable fmt --manifest-path src-tauri/Cargo.toml --all --check
cargo +stable clippy --locked --all-targets --manifest-path src-tauri/Cargo.toml -- -D warnings
cargo +stable test --quiet --locked --manifest-path src-tauri/Cargo.toml
pnpm tauri build --debug --no-bundle -- --locked
git diff --check origin/main HEAD
```

- [GitHub Actions](https://github.com/MrTech0/Comparetica/actions/runs/51020657484) completó correctamente los trabajos JavaScript y Rust de `a2bf460`.
- En local pasaron formato en 168 archivos, las tres configuraciones de TypeScript, Oxlint, 648 pruebas de Node y 94 de Rust, sin omisiones. Pasaron Rustfmt, Clippy, Vite y la compilación Windows de depuración.
- En una exportación limpia de Git se instalaron las dependencias con `pnpm install --offline --frozen-lockfile --ignore-scripts`. Se repitieron los controles del frontend y las 648 pruebas tanto con `TZ=Europe/Madrid` como con `TZ=UTC`. Las huellas SHA-256 de los cuatro archivos de `dist` coincidieron con las de la rama y las de la compilación de Tauri.
- `pnpm audit` no notificó avisos. Los archivos de bloqueo no cambiaron desde `0817322`. El alcance de este paso no incluye un nuevo análisis completo de RustSec ni actualizaciones de dependencias.

## Ensayo de escritorio

Se usó una exportación temporal con un identificador de prueba, el frontend compilado, WebView2 159, Tauri y la [base cifrada ficticia de rusqlite 0.32.1](../src-tauri/tests/fixtures/rusqlite-0.32.1/README.md). En esa copia se redirigieron el directorio de datos y la carpeta de inicio a rutas de prueba. Esto impidió que la migración inicial pudiera reorganizar copias personales tras restablecer la aplicación.

El código auxiliar de prueba abrió la muestra con sus propias credenciales, añadió un agente ficticio y ejercitó el DOM y los comandos nativos. Se desactivó la consulta de actualizaciones y se capturó el archivo de correo antes de abrir un programa externo. Las adaptaciones solo se aplicaron a la copia temporal. La compilación normal se verificó por separado.

| Proceso | Resultado observado |
|---|---|
| Primer arranque | Se recuperaron el cliente y la tarifa de gas con término fijo de 12,5. El diálogo de eliminación mostró una ficha nueva y su punto de suministro. Cancelar conservó ambos y confirmar eliminó solo esos datos de prueba. |
| Ajustes y copia | Con un umbral ilegible se mostró el reintento y el grupo de inactividad siguió disponible. Se conservaron los valores editados al reintentar y se guardó 21/45/100. Para copias, recuperar 17 días conservó la edición de 19 hasta confirmarla. Se eligió una carpeta por el comando nativo y se volvió a elegir tras crear una copia, sin apartarla. |
| Consultora | Se observó el aviso del PNG ilegible. Tras repararlo se comprobó la vista previa de 24 × 12 píxeles, el texto en edición y la imagen incorporada al historial. |
| Segundo arranque | Se recuperaron cliente, tarifa, comparativa con fecha dudosa, imagen, umbrales, carpeta y plazo de copias. Cancelar el restablecimiento tras la segunda pregunta conservó la ficha. Se repitió el flujo completo de confirmación sobre la muestra. |
| Reinicio tras restablecer | La base y la bóveda habían desaparecido, el estado era de primer inicio y el plazo volvió a siete días. Se restauró la copia automática mediante la rutina nativa de restauración cifrada. |
| Reinicio tras restaurar | Volvieron a leerse el cliente, la tarifa, la comparativa con su imagen y los umbrales. El ensayo terminó correctamente. |

No se detectaron excepciones de página ni infracciones de la política de contenido en los arranques con datos. Se verificaron en el EML `X-Unsent: 1`, un único destinatario `prueba@example.invalid`, la estructura MIME y el contenido del PDF de prueba de 3.184 bytes. El ensayo del EML usó un PDF sintético. Las pruebas de titularidad y generación de comparativas se ejecutaron por separado.

### Comprobación adicional del selector nativo

El primer intento no pudo activar la ventana. Se repitió la prueba con el usuario delante del equipo en otra copia del mismo código. Se limitaron la carpeta inicial y los destinos admitidos por el selector a una ruta temporal. Se ejercitaron la pantalla de Copias, el selector de Windows, la advertencia y la lógica real de cambio de directorio.

- Al cancelar el aviso, la configuración mantuvo la ruta anterior y el primer archivo de prueba quedó en su sitio.
- Al aceptar, el archivo apareció intacto en la ruta exacta anunciada por el aviso y se creó la carpeta vacía seleccionada. La pantalla y el archivo de configuración mostraron la nueva ruta.
- Tras añadir un segundo archivo, volver a elegir el mismo directorio padre conservó ambos archivos sin mostrar otro aviso. La huella SHA-256 de la configuración se mantuvo.

### Arrastre, importación y persistencia

En la misma copia aislada, el usuario arrastró desde el Explorador el [CSV de ejemplo](../test/fixtures/clientes-utf8.csv) y un SVG de 160 × 80 píxeles. La vista previa del CSV mostró la única fila y asignó las cuatro columnas. Se leyeron correctamente «Consultoría Muñoz» y «José Núñez». En Consultora se observó el archivo `ejemplo.svg` en el control de selección.

La ventana se cerró antes de guardar. Para completar el ensayo, se volvieron a cargar los mismos archivos mediante el selector de Windows en el perfil temporal. Se comprobaron por separado la recepción del arrastre y el guardado.

- Con la opción de actualizar duplicados desactivada por defecto, el importador indicó 0 creados, 0 actualizados y 1 omitido. Tras cerrar y volver a abrir, la lista contenía solo la ficha original con su nombre, CIF y correo intactos.
- WebView2 informó de la conversión del SVG a PNG. Tras guardar y reiniciar, se veían el rectángulo verde y el nombre de la consultora de ejemplo, sin volver a elegir el archivo.
- Se mantuvo la ruta de copias elegida. Al cerrar se generaron copias automáticas y se conservaron los dos archivos de control. Se retiraron los datos de prueba, las compilaciones de diagnóstico y sus perfiles de WebView2.

### Hallazgo del 22 de diciembre · Regla de duplicados sin indicador visible

En la vista previa, «Actualizar clientes existentes si coincide el CIF/DNI» aparece como texto sin casilla visible. El [formulario](../src/html/views/settings/import.html) enlaza el texto con el campo `csv-duplicate-update`, pero no incluye el elemento `m3-checkbox-control` que esperan los [estilos](../src/styles/components/checkbox.css). El diseño oculta el control nativo. El [importador](../src/js/csv_importer.ts) sí lee su estado al procesar el archivo. Pulsar el texto puede cambiar la decisión de actualizar fichas sin que se vea el cambio.

La misma combinación existe en [el formulario original](https://github.com/MrTech0/Comparetica/blob/395a6088e270989dcb3bfcb4e4f67c44e9e3ce1c/src/index.html#L1525) y [los estilos de la base](https://github.com/MrTech0/Comparetica/blob/395a6088e270989dcb3bfcb4e4f67c44e9e3ce1c/src/styles/components.css#L1718). La prueba de escritorio confirmó la omisión por defecto. No se sobrescribió la ficha de prueba. Propongo corregir esta ambigüedad antes de integrar y verificar los dos estados con ratón, teclado y foco visible.

## Empaquetado de Windows

Sobre la exportación limpia se ejecutó `pnpm exec tauri build --config <configuración de prueba> --debug --bundles msi --no-sign -- --locked --quiet`. Se cambiaron el nombre y el identificador de la copia y se desactivó la generación de artefactos de actualización. El MSI x64 de diagnóstico tenía la versión 0.3.0 y ocupaba 8.679.424 bytes.

- Windows Installer extrajo el paquete en un directorio temporal con `msiexec /a` y devolvió el código 0. La huella SHA-256 del ejecutable extraído coincidió con la obtenida al desempaquetarlo con WiX. Frente al binario de 25.425.408 bytes anterior al empaquetado, solo cambiaron los tres caracteres de la marca de Tauri de `UNK` a `MSI`.
- El descompilador de WiX avisó de que podía omitir información al reconstruir el XML (`DARK1059`). En las tablas originales del MSI, consultadas en modo de solo lectura, se comprobaron el nombre, la versión, el botón `ExitDialog/Finish` y las acciones `LaunchApplication` y `EndDialog`. El comportamiento interactivo quedó pendiente hasta el ensayo del 27.
- Se usó un MSI temporal de diagnóstico. La extracción administrativa no registra el producto ni reproduce la actualización de una instalación existente.

## Seguimiento del 27 de diciembre de 2026

Se subió [`d3ab44a`](https://github.com/MrTech0/Comparetica/commit/d3ab44a1dc0f284e4e629f1e99dca7c7f1fc2587) a la rama de modernización. La [CI de Windows](https://github.com/MrTech0/Comparetica/actions/runs/52095935231) terminó correctamente con 650 pruebas de Node y 94 de Rust. En local se repitieron 60 pruebas de titularidad, correo, marca y PDF, 13 de la publicación simulada y 28 de compatibilidad y copias. Son subconjuntos de las anteriores.

### Instaladores de Windows

El [MSI oficial de 0.3.0](https://github.com/MrTech0/Comparetica/releases/tag/v0.3.0) y el MSI de diagnóstico de `d3ab44a` declaran versión 0.3.0, identificadores de producto distintos y el mismo `UpgradeCode`, `{CF4DFEB4-72DB-5B3F-9997-81C3BD2E4B8C}`. Ambos instalan para todo el equipo. Se conservó la identidad de la aplicación al compilar localmente con `pnpm exec tauri build --debug --bundles msi --no-sign --config '{"bundle":{"createUpdaterArtifacts":false}}' -- --locked`.

Ambos paquetes contienen las acciones de detección y retirada del producto anterior y la opción de abrir la aplicación al finalizar. Las dos extracciones administrativas con `msiexec /a` devolvieron 0 y mantuvieron el estado de registro de los productos. Los ejecutables extraídos tenían 16.214.528 y 28.401.664 bytes respectivamente. El segundo coincide con el binario local salvo la marca de tres bytes del formato MSI. No se instaló ningún paquete en el equipo personal.

### Instalación registrada en GitHub Actions

El usuario autorizó una rama de ensayo temporal con permisos de lectura, datos ficticios y sin publicar artefactos. Se mantuvo el código de la aplicación de `d3ab44a`. Se usó Windows Server 2025 x64 con escritorio interactivo en una máquina desechable de GitHub. El ensayo evalúa el paso del MSI oficial al de diagnóstico con la misma versión. La actualización automática firmada a una versión superior sigue siendo una prueba distinta.

En el [primer intento](https://github.com/MrTech0/Comparetica/actions/runs/52097562545) se comprobó la instalación y retirada de la versión publicada. Playwright no se conectó a WebView2 y el auxiliar temporal también falló el lint. Se retiró ese auxiliar. La [segunda ejecución](https://github.com/MrTech0/Comparetica/actions/runs/52098318888) usó los controles de accesibilidad de Windows. Pudo abrir la aplicación anterior, pero se detuvo al intentar recorrer los diálogos MSI. Se separó la transición desatendida del ensayo interactivo.

La [tercera ejecución](https://github.com/MrTech0/Comparetica/actions/runs/52099114009) completó el bloque desatendido. Su estado global fue fallido porque la comprobación interactiva posterior no encontró los botones estándar en la ventana de bienvenida.

| Comprobación | Resultado del bloque desatendido |
|---|---|
| Instalación inicial | El MSI oficial se registró. Se abrió la aplicación y se desbloqueó la base ficticia creada en la máquina con el módulo de `v0.3.0`. |
| Sustitución | Windows Installer devolvió 0, retiró el registro anterior, registró la candidata y reemplazó el ejecutable. |
| Dos arranques de la candidata | En ambos se desbloqueó la sesión y se guardó la base. Se mantuvieron el directorio de copias elegido y el plazo de 19 días. |
| Tres copias automáticas | Cada cierre añadió una copia cuyos datos coincidían con la base cifrada de esa sesión. Se restauró y reabrió cada una por separado. Se comprobaron los dos clientes, la tarifa, las dos comparativas y la integridad de la base. |
| Desinstalación | Salida 0. No quedaron registrados los productos ni permaneció el ejecutable. La base, la bóveda y la configuración del usuario siguieron en su perfil. |

En la [cuarta ejecución](https://github.com/MrTech0/Comparetica/actions/runs/52100236369) pasó de nuevo el bloque desatendido. Se controló el asistente de Windows Installer mediante la interfaz COM y los atajos de teclado. Se llegó al botón «Finalizar» con la opción de abrir Comparetica seleccionada. El registro mostró `ExitDialog`, la acción `LaunchApplication` con retorno 1631 y la finalización correcta del asistente. No apareció la ventana de la aplicación. La desinstalación posterior devolvió 0.

En el [ensayo final con Windows Installer](https://github.com/MrTech0/Comparetica/actions/runs/52101143640) se ejecutó directamente `msiexec` en Windows Server 2025 Datacenter, compilación 26100, con WebView2 158.0.4370.61. Pasó de nuevo el bloque desatendido completo. Después se instalaron de forma interactiva el MSI publicado y el candidato, en ese orden. En ambos asistentes se activaron «Siguiente», «Instalar» y «Finalizar» con los atajos de teclado. La acción `LaunchApplication` devolvió 0 en ambos casos y se observó una ventana de Comparetica para cada ejecutable. La desinstalación posterior devolvió 0. No se reprodujo el retorno 1631 con este procedimiento. No se ha establecido la causa del fallo al automatizar mediante COM.

La [CI del ensayo](https://github.com/MrTech0/Comparetica/actions/runs/52101143655) también pasó. Se retiró la rama temporal del equipo y de GitHub. Quedan los registros de ejecución. No se publicaron instaladores, versiones ni artefactos de la prueba. Se eliminaron los dos MSI locales, las bases, los perfiles y las compilaciones de ensayo. Se guardó el EML de prueba fuera de Git para la comprobación del usuario.

### Datos de la versión publicada

Se compilaron por separado los [módulos de datos de v0.3.0](https://github.com/MrTech0/Comparetica/blob/v0.3.0/src-tauri/src/db.rs) y de [la candidata](../src-tauri/src/db.rs) en carpetas temporales. Se cotejaron las versiones y sumas de comprobación de las dependencias utilizadas con los respectivos archivos `Cargo.lock`. El programa de prueba preparó dos fichas del mismo nombre con distinto CUPS y correo, una tarifa con decimales y dos comparativas sin identificador. Se usaron exclusivamente credenciales y datos ficticios.

- Con la versión publicada se creó y reabrió la base cifrada y se preparó una copia con la estructura de esa versión. La candidata abrió la base en dos procesos sucesivos. Se conservaron clientes, tarifa, importes, historial, la carpeta de copias configurada y el plazo de 19 días.
- La candidata restauró la copia anterior y una copia nueva en dos ubicaciones vacías. Se volvieron a abrir y pasaron los controles de integridad, claves externas y contenido. Los ajustes de carpeta y plazo se verificaron en las aperturas del perfil original. Esos ajustes residen en un archivo aparte.
- Se corrigió una expectativa del ensayo. La ficha de 0.3.0 guardaba el CUPS sin identificar la energía del suministro. El valor «LUZ» que se asigna al migrar esos puntos no acredita la titularidad. Ambas comparativas quedaron sin destinatario y se conservaron los resguardos de las dos fichas incluso al reabrir. En una copia de control se añadió antes de migrar un punto con energía explícita. Solo la propuesta con nombre, CUPS, energía y fecha compatibles adquirió el identificador de su titular. Ver el [orden de migración](../src-tauri/src/db/schema.rs) y la [regla de vinculación](../src-tauri/src/db/comparison_links.sql).

### Borrador de correo

Se usaron SQLite en memoria, [las acciones del historial](../src/js/views/history/reports.ts), el [generador de PDF](../src/js/pdf.ts) y la función Rust [`compose_draft`](../src-tauri/src/commands/files.rs). El ensayo simuló el diálogo, el transporte entre procesos y la conversión del logotipo. Capturó los argumentos de apertura y compuso el EML localmente, sin abrir la cuenta personal ni enviar correo.

Con dos clientes del mismo nombre, la propuesta sin CUPS no ofreció destinatario ni intentó abrir un correo. La coincidencia única produjo un EML con `X-Unsent: 1`, un solo destinatario (`prueba@example.invalid`), sin copia ni copia oculta y con un único PDF. El adjunto `comparativa_empresa_qa.pdf` de 9.558 bytes coincidió byte a byte con el PDF generado. PDFium abrió y renderizó una página. Se comprobaron el nombre, el CUPS y los importes de 600 € actuales, 520 € propuestos y 80 € de ahorro anual.

### Firma de la versión existente

Se cotejó el [catálogo de la rama principal](https://github.com/MrTech0/Comparetica/blob/395a6088e270989dcb3bfcb4e4f67c44e9e3ce1c/updates/latest.json) con los dos archivos de la publicación. El SHA-256 del MSI coincide con el informado por GitHub (`bf7a32e991de5487667af1dbff98ea8d032397bc582306e6a32c0b417b52bfa4`). Se verificó cada firma del catálogo mediante `minisign-verify` y la clave pública configurada en la aplicación.

| Entrada | Coincide con el archivo de firma publicado | Resultado |
|---|---|---|
| `windows-x86_64` | Sí | Firma válida |
| `windows-x86_64-msvc` | No | `InvalidEncoding` |
| `win64` | Sí | Firma válida |

La discrepancia ya existía en `main`. El [cliente de actualizaciones](../src/js/views/updates.ts) llama a `check()` sin destino personalizado. En el código de `tauri-plugin-updater` 2.14.1 se comprobó que busca primero el destino con instalador y luego el de sistema y arquitectura. Al faltar `windows-x86_64-msi`, el MSI x64 usa `windows-x86_64`. Un consumidor que pidiera explícitamente la entrada dañada no podría validar esa firma.

**Seguimiento en 14.8** — Se sustituyó únicamente la firma de MSVC en el [catálogo de la rama](../updates/latest.json) por los 424 bytes del archivo `.msi.sig` oficial (SHA-256 `cecc33163a77e5df3041740c39cb0f8216370ce07e38b32cc7c1954bc7095bca`). Al repetir la verificación, las tres entradas coincidieron con el archivo y validaron el MSI con la clave pública de Comparetica. El [script de publicación](../scripts/update-latest-json.ts) ya verifica la coherencia de los tres destinos. Las [pruebas](../test/release_update.test.ts) comprueban también el catálogo incluido en el repositorio. La tabla anterior refleja el estado de `main` en `395a608`. El paso 14.16 recoge el ensayo posterior de instalación y reinicio.

## Resultado de las comprobaciones previas a la integración

La instalación se verificó en una máquina desechable de GitHub. La confirmación del usuario sobre Outlook completa los ensayos de escritorio del paso 14.6.

- [x] **Importación CSV.** El 27 de diciembre se comprobó la casilla con ratón y teclado en WebView2. Con tres archivos para el mismo CIF, solo se actualizó la ficha al marcar la opción en el segundo. El tercero volvió a omitir el duplicado por defecto.
- [x] **Instalación registrada.** El 27 de diciembre se verificaron la instalación de 0.3.0, el reemplazo por la candidata de la misma versión, los arranques, las tres copias restauradas, la configuración, el botón final y la desinstalación.
- [x] **Outlook.** El 27 de diciembre el usuario confirmó que la prueba del borrador `comparativa-qa.eml` funcionó correctamente. No especificó la versión de Outlook. El destinatario y el PDF se habían verificado también en el archivo local y se había comprobado que una coincidencia dudosa no generaba un borrador.
- [x] **Actualización firmada.** El 29 de diciembre se comprobó la actualización automática a una versión superior con un catálogo y una clave exclusivos del ensayo.

Registrar cada comprobación en la [checklist](superpowers/plans/2026-12-12-modernizacion-comparetica.md) junto con el commit probado. Si cambia el ejecutable, repetir los controles afectados. La subida del informe, la apertura de una solicitud de cambios y la integración en `main` son decisiones separadas.

## 29 de diciembre de 2026 · Paso 14.16 · Actualización firmada

En el [primer recorrido completo](https://github.com/MrTech0/Comparetica/actions/runs/52519670024) Windows sustituyó la instalación de prueba `0.3.0` por la `0.3.1` y abrió la nueva versión automáticamente. Se utilizó Windows Server 2025 Datacenter x64, compilación 26100, con WebView2 158.0.4370.61.

### Alcance y método

Los dos MSI se compilaron en modo de distribución sobre [la misma base](https://github.com/MrTech0/Comparetica/commit/99b73fb8c9b95ce68ae26c74f4f2dbada8231d22), con las dependencias bloqueadas. En la copia de prueba se cambiaron el nombre, el identificador, la versión, la clave pública y la dirección del catálogo. Los dos paquetes compartieron la identidad de prueba `com.mrtech0.comparetica.qa1416`. La instrumentación registró etapas, versiones e identificadores de proceso y accionó los controles de la interfaz. Se conservaron la lógica de actualización de [Comparetica](../src/js/views/updates.ts), el complemento de Tauri y Windows Installer.

La máquina desechable de GitHub generó las claves de firma. Un servicio HTTPS limitado a `127.0.0.1` entregó el catálogo y el MSI dentro de esa máquina. La validación del certificado se mantuvo activa. El flujo solo tenía permisos de lectura sobre el repositorio y no exportó instaladores, claves ni bases de datos.

| Comprobación | Evidencia del primer recorrido completo |
|---|---|
| Instalación inicial | Se extrajeron los dos MSI con Windows Installer. La huella SHA-256 del ejecutable instalado coincidió con la del ejecutable extraído del MSI de `0.3.0`. |
| Rechazo de una firma ajena al archivo | El actualizador descargó los 6.574.080 bytes del MSI de `0.3.1` con la firma del otro paquete y devolvió el error de verificación esperado. El proceso de `0.3.0` continuó activo. |
| Aviso y descarga válida | Tras recargar la vista y desbloquear la base ficticia apareció el aviso con la versión y las notas esperadas. Se comprobó que el botón **Actualizar Ahora** era accesible y se activó por código. El actualizador descargó el mismo MSI con su propia firma. |
| Sustitución y reinicio | El proceso 4500 terminó con código 0. El proceso 8948 se inició automáticamente y comunicó la versión `0.3.1`. Quedó un único producto registrado y la huella del ejecutable coincidió con la de la segunda imagen extraída. El ensayo solo lanzó directamente la versión inicial. |
| Datos y configuración | Al volver a desbloquear se recuperaron la consultora y el comercial ficticios, además de la marca de almacenamiento local. No apareció el asistente de configuración inicial ni el de alta del comercial. Se comprobaron los archivos de la bóveda y la base cifrada. |
| Fin de la actualización | Una nueva consulta no ofreció la misma versión. Tras cerrar la aplicación, la desinstalación devolvió 0 y se confirmó la retirada del producto y el ejecutable. |

### Repetición y cierre

En una repetición intermedia, la siguiente petición del catálogo llegó antes de que el servidor de prueba registrara el final de la transferencia anterior. Windows conservó la versión inicial. Se cambió el servidor de prueba para decidir qué firma entregar según la confirmación de rechazo registrada por la aplicación. La [última ejecución](https://github.com/MrTech0/Comparetica/actions/runs/52521692814) distinguió las dos solicitudes de 6.574.080 bytes y confirmó el recorrido completo. El proceso 3440 dio paso al 8244. Volvieron a coincidir las dos huellas, la base se desbloqueó con los datos esperados y la desinstalación terminó con código 0.

El ensayo cubre la firma del actualizador de Tauri. Quedan fuera la firma Authenticode de Windows, la clave de distribución de Comparetica y el servicio público de descargas. La versión `0.3.1` solo se utilizó dentro de la prueba. La rama temporal se retiró tras comprobar [la CI final](https://github.com/MrTech0/Comparetica/actions/runs/52521692644). Para distribuir una versión real habrá que comprobar sus propios archivos y solicitar la autorización correspondiente.

## Paso 14.19 · Reintentos y restauración en Windows

**29 de diciembre de 2026** — Se verificó el código de [`f60313a`](https://github.com/MrTech0/Comparetica/commit/f60313aadadf00e062fcfd6ce6c7a0e9d53db29d), tras la integración de la PR #3. Se utilizó un Windows desechable sin red ni portapapeles compartido. El perfil de la instalación personal quedó fuera del ensayo.

### Alcance

Se compiló el ejecutable de desarrollo sin cambios en Rust. Un servidor local en el puerto 1420 entregó a WebView2 el HTML, los estilos y los módulos de Parámetros y Copias procesados por Vite. Una entrada de prueba abrió directamente las vistas, preparó los datos ficticios y verificó los resultados. El auxiliar proporcionó la contraseña de prueba en memoria en lugar de pedirla en pantalla. El diálogo de contraseña y el reinicio de un MSI quedan fuera de esta prueba. Se utilizaron el selector nativo de archivos, los comandos de Tauri y la base cifrada de la aplicación.

### Avisos y reintentos de 11.2

Se provocó un error de lectura por grupo y se inspeccionó la ventana de Windows. En los tres casos se veían el aviso y **Reintentar lectura**. El auxiliar reparó el valor de origen antes del reintento.

| Grupo | Resultado |
|---|---|
| Renovaciones | Falló la lectura de los umbrales. Se desactivó su guardado y siguió disponible el de inactividad. Al recuperar 17/45/100 se mantuvo el borrador de 21 días. Se comprobó que seguían guardados 17 hasta confirmar 21/45/100. |
| Inactividad | El error bloqueó solo el guardado de inactividad. El borrador de 9 meses se conservó al recuperar 8 meses y 75 días. Se guardaron 9 meses y 75 días. |
| Retención de copias | El archivo de configuración contenía un plazo ilegible. Tras recuperar 17 días se mantuvieron los 19 editados. Aparecieron «Tienes un plazo sin guardar» y **Guardar plazo**. La aplicación mantuvo 17 en disco hasta la confirmación y después guardó 19. |

### Selector de archivos de 14.10

Se preparó un archivo `.bak` con la base cifrada y la bóveda de prueba cuando solo existía el agente «Copia 1419». Se añadió después «Posterior 1419». La interfaz quedó bloqueada durante la elección del archivo. Estos controles completan la prueba del selector de carpetas de 14.15.

1. Al cancelar, el foco volvió a **Restaurar Copia** sin aviso de error. Se conservaron los dos registros y las huellas de la base y la bóveda.
2. Al abrir un archivo inválido apareció el aviso de formato no reconocido. Las huellas siguieron intactas, los dos registros continuaron disponibles y se pudo reintentar desde el mismo botón.
3. Con autorización del usuario se abrió la copia válida en el selector de Windows. Tras la recarga de desarrollo y de nuevo al cerrar y abrir el ejecutable, la base se desbloqueó, solo figuraba «Copia 1419» y `PRAGMA integrity_check` devolvió `ok`. Se recuperaron los valores editados de 21 días y 9 meses y el plazo local de copias de 19 días.

La comparación binaria conjunta de la base y la bóveda tras restaurar no coincidió con los archivos originales. Se comparó además la bóveda como JSON y todos los valores coincidieron. [La importación](../src-tauri/src/commands/backups.rs) guarda el JSON compacto y [la apertura de la base](../src-tauri/src/db/storage.rs) vuelve a cifrarla al iniciar sesión. La verificación del resultado se basó en el desbloqueo, la integridad y los registros recuperados. No quedaron archivos de restauración pendientes.

### Comprobaciones locales

| Comando desde la raíz | Resultado |
|---|---|
| `cargo +stable build --offline --locked --manifest-path src-tauri/Cargo.toml` | Ejecutable de desarrollo de Windows |
| `node --test test/settings_parameters.test.ts test/backup.test.ts test/settings_flow.test.ts test/initial_setup.test.ts` | 42 pruebas superadas |
| `cargo +stable test --offline --locked --manifest-path src-tauri/Cargo.toml --lib -- backup restore profile_tests` | 37 pruebas superadas |

Se cerró la máquina temporal y se retiraron los archivos del ensayo, sin incorporar datos ni ejecutables al repositorio. Se comprobó también que la copia de trabajo temporal de 11.2 ya no contenía archivos ni enlaces y se retiraron sus directorios vacíos.
