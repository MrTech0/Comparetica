# Comparetica · Verificación de la modernización

**22 de diciembre de 2026 · Paso 14.6 · Windows x64 · 0.3.0**

**Seguimiento del 27 de diciembre** — Se corrigió y comprobó la casilla de actualización de duplicados en el [paso 14.7](superpowers/plans/2026-12-12-modernizacion-comparetica.md). Siguen pendientes los ensayos de instalación y Outlook.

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
- El descompilador de WiX avisó de que podía omitir información al reconstruir el XML (`DARK1059`). En las tablas originales del MSI, consultadas en modo de solo lectura, se comprobaron el nombre, la versión, el botón `ExitDialog/Finish` y las acciones `LaunchApplication` y `EndDialog`. Queda verificar el comportamiento interactivo del instalador.
- Se usó un MSI temporal de diagnóstico. La extracción administrativa no registra el producto ni reproduce la actualización de una instalación existente.

## Qué falta para decidir la integración

Usar una máquina Windows desechable o una instantánea recuperable sin bases ni carpetas personales, con la misma identidad de producto entre la instalación anterior y la candidata. Guardar la copia ficticia fuera del perfil que se restablecerá. En este equipo no estaba disponible el ejecutable de Windows Sandbox.

- [x] **Importación CSV.** El 27 de diciembre se comprobó la casilla con ratón y teclado en WebView2. Con tres archivos para el mismo CIF, solo se actualizó la ficha al marcar la opción en el segundo. El tercero volvió a omitir el duplicado por defecto.
- [ ] **Instalación registrada.** Instalar la versión anterior en el entorno de prueba, cargar datos ficticios y comprobar que la copia se puede restaurar. Ensayar el cambio a la candidata con una ruta de actualización compatible con la versión instalada. Comprobar dos arranques, cliente, tarifa, historial y opciones de copia, el botón final del instalador y la desinstalación. Anotar la versión y el resultado. No ejecutar el instalador sobre una instalación personal de 0.3.0.
- [ ] **Outlook.** Usar un perfil de correo de prueba. Abrir la comparativa de un cliente ficticio, comprobar que el borrador es editable, verificar el único destinatario y abrir el adjunto. Cerrar sin enviar. Repetir con titular dudoso y comprobar que no se ofrece el correo de un homónimo. No se usó la cuenta personal.

Antes de distribuir, verificar además una actualización firmada con una versión de prueba posterior, incluida la descarga, la verificación de la firma, la instalación y el reinicio. Este ensayo requiere una autorización de publicación independiente si se va a distribuir el paquete.

Registrar cada comprobación en la [checklist](superpowers/plans/2026-12-12-modernizacion-comparetica.md) junto con el commit probado. Si cambia el ejecutable, repetir los controles afectados. La subida del informe, la apertura de una solicitud de cambios y la integración en `main` son decisiones separadas.
