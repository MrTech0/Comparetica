# Revisión de integración de Comparetica

**27 de diciembre de 2026 · Paso 14.11 · Windows x64 · 0.3.0**

**Recomendación actual para [`eb808b8`](https://github.com/MrTech0/Comparetica/commit/eb808b8217db3171f2a86198240a72fa45deecc8) — integrar una vez aprobada la [PR #1](https://github.com/MrTech0/Comparetica/pull/1) y autorizada la fusión.** Se ha corregido el problema de conservación que motivó el aplazamiento. GitHub no detecta conflictos con `395a608` de `main`. Los dos hilos están resueltos y falta una aprobación válida. La fusión automática está desactivada.

| Verificación tras 14.12 | Resultado |
|---|---|
| [Rama](https://github.com/MrTech0/Comparetica/actions/runs/52174103512) e [integración de prueba](https://github.com/MrTech0/Comparetica/actions/runs/52174108705) | En cada ejecución pasaron 669 pruebas de Node y 103 de Rust, sin fallos ni omisiones. La integración de prueba `2152862` tiene el mismo contenido que `eb808b8`. |
| [CodeQL](https://github.com/MrTech0/Comparetica/actions/runs/52174104245) y [control de la PR](https://github.com/MrTech0/Comparetica/runs/161336151196) | Cero resultados en los tres informes y cero alertas abiertas en la PR. Las advertencias de los trabajos se refieren al límite de 300 archivos para recuperar las diferencias. Se contrastaron directamente los informes del commit. |
| Decisión | Ocho controles superados. Si cambia la revisión de la PR, comprobar de nuevo los resultados y la aprobación antes de integrar. |

La verificación corresponde a 67 commits propios y 345 archivos cambiados. La integración haría visible la corrección del catálogo del actualizador de `0.3.0`. Antes de distribuir otra versión quedan las pruebas en Windows del selector nativo de copias y de una actualización firmada a una versión superior.

**Corrección de 14.12** — El hallazgo se ha corregido en la rama de modernización. Historial distingue los registros «Por revisar» y los protege frente al borrado o la reclasificación. Se repitieron los nueve escenarios con SQLite en memoria y la vista simulada. Pasaron las [pruebas de regresión](../test/history_retention.test.ts) y las 772 pruebas locales en total. La [checklist](superpowers/plans/2026-12-12-modernizacion-comparetica.md) recoge los resultados y límites de la verificación.

## Revisión inicial de 14.11 antes de la corrección

**Recomendación en `4af847e` — aplazar la integración de la [PR #1](https://github.com/MrTech0/Comparetica/pull/1).** Historial permite eliminar o reclasificar una comparativa cuyo estado no se reconoce. En un ensayo con datos ficticios se perdió también la ficha y su suministro en la purga siguiente. Propongo corregir esta incoherencia en 14.12 y repetir las comprobaciones antes de pedir la aprobación que exige GitHub.

## Alcance y estado de la rama

Se comparó [`4af847e`](https://github.com/MrTech0/Comparetica/commit/4af847e3654502aae64e14f73983e448ab3c3692) con [`395a608` de `main`](https://github.com/MrTech0/Comparetica/commit/395a6088e270989dcb3bfcb4e4f67c44e9e3ce1c). La rama incluye la base completa y añade 65 commits. Los 342 archivos cambiados incluyen traslados, pruebas y documentación. Las cifras y controles corresponden al código revisado, anterior a este informe.

La PR está abierta y GitHub calcula la fusión sin conflictos. Los dos hilos de revisión están resueltos. Falta una aprobación válida. La protección de `main` descarta aprobaciones obsoletas, por lo que conviene solicitarla sobre la revisión definitiva. Los cambios locales previos de la carpeta de `main` quedan intactos. Antes de actualizar esa copia habrá que conservarlos, especialmente los de `README.md`, que también cambia en la PR.

## Hallazgo prioritario · Estado desconocido en Historial

Un espacio al final de `Aceptada` basta para que la aplicación la muestre como pendiente. El [esquema](../src-tauri/src/db/schema.rs#L158) admite ese texto. Se introdujo deliberadamente en SQLite para comprobar cómo se tratan los registros antiguos o incoherentes. No se consultaron bases personales ni se conoce la frecuencia de este caso. La prueba tampoco demuestra que la interfaz actual genere esos valores.

| Caso | `Aceptada` exacta | `Aceptada` con espacio final u `Otro` |
|---|---|---|
| Purga inicial con 400 días | Conserva los datos | Conserva los datos |
| Borrar desde Clientes | Bloqueado | Bloqueado por estado desconocido |
| Estado visible en Historial | Aceptada, bloqueada | Pendiente de aceptación, editable |
| Eliminar en Historial | Impedido | Cancelar conserva la fila. Confirmar la elimina |
| Marcar como rechazada en un ensayo independiente | Impedido | Se guarda el cambio |
| Siguiente purga tras confirmar el borrado o rechazar | Conserva la comparativa, la ficha y el suministro | Desaparecen los tres |
| Comparativa de 120 días, sin intervenir en Historial | Cliente activo y seleccionable | Cliente inactivo, fuera del selector de activos. La ficha se conserva |

**La pérdida de datos requiere una acción previa en Historial en los casos reproducidos.** La purga se ejecuta [al desbloquear la aplicación](../src/js/app.ts#L46). Puede retirar las propuestas rechazadas de más de 365 días y las fichas antiguas sin historial restante cuando se cumplen las demás condiciones. En este ejemplo la ficha tenía un único suministro, sin contratos, bloqueos ni otras comparativas. El cambio a inactivo sí ocurre automáticamente en el caso de 120 días.

### Causa y cobertura

- [Clientes](../src/js/data/client_deletion.ts#L27) y la [purga](../src/js/data/maintenance.ts#L26) delimitan las propuestas eliminables. La [prueba de estado desconocido](../test/client_deletion.test.ts#L75) comprueba el borrado de la ficha completa.
- La [lectura del historial](../src/js/data/comparisons.ts#L102) sustituye el estado inesperado por pendiente. La [tabla](../src/js/views/history/table.ts#L69) habilita las acciones. Las consultas de [borrado](../src/js/data/comparisons.ts#L143) y [cambio de estado](../src/js/data/comparisons.ts#L156) permiten operar con texto desconocido. La comprobación del estado nuevo no valida el que ya existe en la fila.
- La [revisión de inactividad](../src/js/data/clients.ts#L165) solo reconoce la aceptación exacta. Sin contratos ni otra aceptación, aplica el plazo ordinario de 90 días. El [selector del comparador](../src/js/views/calculator/supplies.ts#L198) consulta las fichas activas.
- La [base anterior](https://github.com/MrTech0/Comparetica/blob/395a6088e270989dcb3bfcb4e4f67c44e9e3ce1c/src/js/db.js#L362) ya permitía borrar por identificador y [cambiar](https://github.com/MrTech0/Comparetica/blob/395a6088e270989dcb3bfcb4e4f67c44e9e3ce1c/src/js/db.js#L889) un estado no reconocido. Queda una protección incompleta en la rama.

### Cómo reproducirlo

1. Crear una base independiente por caso con [SQLite en memoria](../test-support/sqlite.ts), claves externas activadas, las nueve tablas y dos índices de [schema.rs](../src-tauri/src/db/schema.rs), como en [la prueba de rendimiento](../test-support/client_queries.ts).
2. Insertar una ficha activa de 400 días, un suministro y una única comparativa de gas de 400 o 120 días. Usar `{"clientId":1,"companySnapshot":{},"currentGasCost":600}`, ficha 1, fecha válida, contrato en estado pendiente y `estado_cambiado_en` nulo. Repetir con `Aceptada`, `Aceptada` seguida de U+0020 y `Otro`. Ejecutar [la migración de vínculos](../src-tauri/src/db/comparison_links.sql). Verificar que la ficha está vinculada sin resguardos.
3. Probar `deleteCliente` y `purgeOldData` por separado. Repetir el orden de arranque con `purgeOldData` y `syncClientesEstadoAutomatico`. Montar [Historial con controles simulados](../test-support/history.ts) y las funciones de datos reales. Primero cancelar y después confirmar la eliminación. En otra base elegir «Rechazada». Tras cada operación comprobada, repetir la purga y contar comparativa, ficha y suministro.
4. En el caso de 120 días, comparar `getClientesForSelect('all')` con la consulta que incluye inactivos. Se verificaron los nueve escenarios de la tabla por funciones y con la vista simulada. Son ensayos de diagnóstico adicionales a la batería permanente.

## Resultado de la revisión global

Los problemas prioritarios de la [revisión del 21 de diciembre](revision-final-modernizacion-2026-12-21.md) cuentan con pruebas de [fechas y conservación](../test/data_retention.test.ts), [titularidad](../test/comparison_owner.test.ts), [destinatarios](../test/history_email.test.ts), [borrado con cambios concurrentes](../test/client_deletion.test.ts) y [recuperación del logotipo](../test/comparison_branding.test.ts). Estas pruebas han pasado. El hallazgo de esta revisión afecta a una vía distinta de modificación del historial.

| Comprobación repetida | Resultado en `4af847e` |
|---|---|
| `git diff --check main...HEAD` | Sin incidencias |
| `pnpm format:check`, `pnpm typecheck` y `pnpm lint` | Correctos |
| `pnpm test` | 658 pruebas de Node, sin fallos ni omisiones |
| `pnpm build:frontend` | Vite compiló 196 módulos |
| Rust estable, formato y Clippy para todos los destinos del paquete con `-D warnings` | Correctos |
| `cargo +stable test --quiet --locked --offline --manifest-path src-tauri/Cargo.toml` | 103 pruebas, sin fallos ni omisiones |
| `pnpm exec tauri build --debug --no-bundle -- --locked --offline` | Ejecutable de depuración de Windows, sin instaladores |

Los ocho controles de GitHub pasaron, incluidas la [CI de la rama](https://github.com/MrTech0/Comparetica/actions/runs/52169768268) y la [CI de la PR](https://github.com/MrTech0/Comparetica/actions/runs/52169773591). El [control de CodeQL](https://github.com/MrTech0/Comparetica/runs/161322073486) no mostró anotaciones. Por el tamaño de la PR se contrastó también el [análisis completo](https://github.com/MrTech0/Comparetica/actions/runs/52169769053) del mismo commit. Rust (27 reglas), JavaScript/TypeScript (87) y Actions (17) devolvieron cero resultados. Se consultó además la referencia `refs/pull/1/head` y no había alertas abiertas.

**Mantenimiento y rendimiento.** Los 101 archivos de `src/js` ya son TypeScript. El único JavaScript versionado es la biblioteca externa jsPDF. Mantendría las herramientas actuales y concentraría el esfuerzo en compartir los criterios de conservación. Con `node test-support/client_queries.ts --logo-16k`, 2.000 fichas de nombre único y una propuesta por ficha, el selector tardó 2,7 ms, la primera y la última página 24,4 y 25,7 ms y el historial completo 404,2 ms. Son medianas de cinco ejecuciones en memoria con 16 KiB simulados por logotipo, sin renderizado ni transporte nativo. La [lectura de todas las columnas del historial](../src/js/data/comparisons.ts#L77) es una mejora de rendimiento posterior. Por sí sola no justificaría aplazar la integración.

## Integración y distribución

- La aplicación y el [catálogo](../updates/latest.json) mantienen la versión `0.3.0`. Al comparar ambos catálogos, el único campo distinto es `platforms.windows-x86_64-msvc.signature`. Las tres firmas coinciden con los 424 bytes y la huella SHA-256 documentada en [14.8](verificacion-modernizacion-2026-12-22.md). Se ha comprobado la coherencia con esa evidencia previa sin descargar de nuevo el instalador.
- La [configuración del actualizador](../src-tauri/tauri.conf.json#L38) apunta a `main`. Integrar la PR haría visible esa corrección a los equipos que consulten el catálogo. En el [flujo de publicación](../.github/workflows/publish.yml#L59), la preparación requiere una etiqueta `v*` y la publicación al fusionar requiere una rama `updates/v…` del mismo repositorio. La rama de modernización no cumple esa condición.
- Los [ensayos de escritorio previos](verificacion-modernizacion-2026-12-22.md) cubrieron CSV, instalación y sustitución de la misma versión en Windows, restauración de tres copias y el borrador de Outlook confirmado por el usuario. En 14.10 cambió el selector de copias. Su cancelación se ha simulado. Antes de distribuir, repetir la selección, cancelación y restauración en Windows con datos ficticios y ensayar la descarga, instalación y reinicio con una versión superior firmada. Estos controles quedan separados de la decisión de integrar.

## Condiciones planteadas en la revisión inicial

1. **14.12, propuesto.** Mostrar los estados desconocidos como pendientes de revisión y protegerlos en Historial. Comprobar el estado almacenado dentro de cada sentencia de modificación, incluso si la vista lleva tiempo abierta. Evitar que la duda por sí sola inactive una ficha. Conservar el texto original sin deducir una aceptación ni cambiar los plazos de los estados válidos.
2. Añadir regresiones permanentes con los casos anteriores, las tres opciones válidas, los nulos de bases antiguas, el margen de cinco segundos, los contratos bloqueados y una modificación entre la lectura y la escritura. Comprobar dos arranques y que las operaciones legítimas siguen disponibles.
3. Repetir los controles locales y, cuando se autorice la subida, revisar CI y CodeQL del nuevo commit. Obtener la aprobación requerida por GitHub. La decisión de fusionar y la de publicar siguen siendo independientes.
