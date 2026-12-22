# Comparetica · Verificación de la modernización

**22 de diciembre de 2026 · Paso 14.6 · Windows x64 · 0.3.0**

**Recomendación** — La rama está lista para una revisión de código. Mantendría pendiente la fusión hasta cerrar las comprobaciones de escritorio indicadas al final. No se ha modificado la versión, enviado correo ni registrado un producto en Windows.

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

## Empaquetado de Windows

Sobre la exportación limpia se ejecutó `pnpm exec tauri build --config <configuración de prueba> --debug --bundles msi --no-sign -- --locked --quiet`. Se cambiaron el nombre y el identificador de la copia y se desactivó la generación de artefactos de actualización. El MSI x64 de diagnóstico tenía la versión 0.3.0 y ocupaba 8.679.424 bytes.

- Windows Installer extrajo el paquete en un directorio temporal con `msiexec /a` y devolvió el código 0. La huella SHA-256 del ejecutable extraído coincidió con la obtenida al desempaquetarlo con WiX. Frente al binario de 25.425.408 bytes anterior al empaquetado, solo cambiaron los tres caracteres de la marca de Tauri de `UNK` a `MSI`.
- El descompilador de WiX avisó de que podía omitir información al reconstruir el XML (`DARK1059`). En las tablas originales del MSI, consultadas en modo de solo lectura, se comprobaron el nombre, la versión, el botón `ExitDialog/Finish` y las acciones `LaunchApplication` y `EndDialog`. Queda verificar el comportamiento interactivo del instalador.
- Se usó un MSI temporal de diagnóstico. La extracción administrativa no registra el producto ni reproduce la actualización de una instalación existente.

## Qué falta para decidir la integración

Usar una máquina Windows desechable o una instantánea recuperable sin bases ni carpetas personales, con la misma identidad de producto entre la instalación anterior y la candidata. Guardar la copia ficticia fuera del perfil que se restablecerá. En este equipo no estaba disponible el ejecutable de Windows Sandbox.

- [ ] **Instalación registrada.** Instalar la versión anterior en el entorno de prueba, cargar datos ficticios y comprobar que la copia se puede restaurar. Ensayar el cambio a la candidata con una ruta de actualización compatible con la versión instalada. Comprobar dos arranques, cliente, tarifa, historial y opciones de copia, el botón final del instalador y la desinstalación. Anotar la versión y el resultado. No ejecutar el instalador sobre una instalación personal de 0.3.0.
- [ ] **Selector nativo.** En Copias, elegir otra carpeta que contenga una subcarpeta `Comparetica_backups` con un archivo ficticio. Cancelar el aviso y comprobar que la ruta y el archivo originales permanecen. Repetir y aceptar. Verificar que se conserva el archivo en la ruta anunciada, se selecciona una carpeta vacía y volver a elegirla no provoca otro cambio de nombre. Se observó el directorio en la vista, pero Computer Use devolvió `failed to activate captured window` al activar la ventana. El ensayo por comando nativo no cubre el diálogo de Windows.
- [ ] **Arrastre desde el Explorador.** Probar un [CSV de ejemplo](../test/fixtures/clientes-utf8.csv) y un SVG de prueba en sus zonas. Comprobar la vista previa, la importación sin duplicados y la conservación del logotipo tras reiniciar. La prueba de eventos del paso 9.2 no cubre el gesto desde otra ventana.
- [ ] **Outlook.** Usar un perfil de correo de prueba. Abrir la comparativa de un cliente ficticio, comprobar que el borrador es editable, verificar el único destinatario y abrir el adjunto. Cerrar sin enviar. Repetir con titular dudoso y comprobar que no se ofrece el correo de un homónimo. No se usó la cuenta personal.

Antes de distribuir, verificar además una actualización firmada con una versión de prueba posterior, incluida la descarga, la verificación de la firma, la instalación y el reinicio. Este ensayo requiere una autorización de publicación independiente si se va a distribuir el paquete.

Registrar cada comprobación en la [checklist](superpowers/plans/2026-12-12-modernizacion-comparetica.md) junto con el commit probado. Si cambia el ejecutable, repetir los controles afectados. La subida del informe, la apertura de una solicitud de cambios y la integración en `main` son decisiones separadas.
