# Cierre de la modernización y referencia para la fase 15

**Paso 14.20 · 29 de diciembre de 2026 · Comparetica 0.3.0**

Se examinó [`main` en `f60313a`](https://github.com/MrTech0/Comparetica/commit/f60313aadadf00e062fcfd6ce6c7a0e9d53db29d), tras la [PR #3](https://github.com/MrTech0/Comparetica/pull/3). El commit local `7d50a77` de 14.19 solo añade documentación. Este paso cierra la [checklist de las fases 1 a 14](superpowers/plans/2026-12-12-modernizacion-comparetica.md) y registra los riesgos pendientes. No cambia la aplicación, la base de datos, las dependencias, los permisos de GitHub ni la versión.

**Recomendación principal.** Adelantar 15.3 y empezar por definir y comprobar el alcance del bloqueo. Historial permite preparar un borrador para un cliente bloqueado. Es reproducible incluso cuando el bloqueo se produce durante la preparación del PDF. Hasta resolverlo, evitar el uso comercial de fichas bloqueadas desde Clientes e Historial. La revisión técnica no certifica el cumplimiento jurídico.

Mantendría TypeScript, Oxc, Rust, Tauri y SQLite. Se ha reducido el tamaño de los módulos más grandes y las pruebas cubren comportamientos importantes. Las prioridades que quedan son el uso de datos personales en distintas pantallas, la lectura completa de Historial y la fiabilidad de las comprobaciones.

## 1. Bloqueo de clientes y uso de sus datos

El [diálogo de bloqueo](../src/html/dialogs/client-retention.html#L35) presenta la operación como un bloqueo formal y anuncia el aislamiento de los datos. El selector de clientes activos y la eliminación manual sí distinguen el bloqueo, pero otros recorridos siguen permitiendo acceder a la ficha.

| Recorrido | Evidencia en esta revisión |
|---|---|
| Comparador y borrado | Al bloquear, el selector pasó de una ficha a cero. El borrado manual se rechazó incluso simulando que el usuario confirmaba. |
| Clientes | La consulta sin filtro devolvió el correo. La [tabla](../src/js/views/clients/table.ts#L50) muestra datos identificativos y ofrece edición y reactivación. La [acción de reactivar](../src/js/views/clients.ts#L91) pide confirmación. |
| Historial | Con el bloqueo ya activo, la lectura devolvió el correo y se registró una petición para abrir el borrador con adjunto. Con el bloqueo entre la lectura y la devolución del PDF ocurrió lo mismo. |
| Edición | Una llamada de prueba a [guardar ficha y puntos](../src/js/data/client_writes.ts#L113) con estado activo convirtió la ficha bloqueada en activa y eliminó el vencimiento. El [formulario](../src/js/views/clients/form.ts#L159) permite pedir un cambio de estado. La prueba se hizo sobre la operación de guardado. |
| Purga | En dos bases independientes con bloqueo activo, la ficha se conservó. La propuesta rechazada de 10 días permaneció y la de 400 días se eliminó. La [purga de comparativas](../src/js/data/maintenance.ts#L28) evalúa sus plazos separadamente del bloqueo de la ficha. Hay que determinar qué datos quedan sujetos a cada obligación. |

**Por qué llega el correo a Historial.** La [consulta inicial](../src/js/data/comparisons.ts#L78) recupera el correo por titular. La [segunda lectura](../src/js/data/comparisons.ts#L129) comprueba el identificador de la comparativa y el del cliente. Ninguna consulta comprueba su bloqueo. El [botón de correo](../src/js/views/history/controls.ts#L96) llama a la [acción de borrador](../src/js/views/history/reports.ts#L82), que genera el documento antes de volver a comprobar el destinatario. Si la dirección no ha cambiado, la comprobación deja pasar la operación.

### Cómo reproducirlo sin abrir el correo

1. Crear un entorno nuevo para cada caso con [`connectWithSchema(t)`](../test-support/sqlite.ts). Usar SQLite en memoria con las tablas, índices y vistas del proyecto. Insertar un cliente de prueba con identificador 10, nombre Ficticia, CIF C10, correo `ficticia@example.invalid` y alta hace 500 días, sin contratos.
2. Insertar la comparativa 1 de gas para Ficticia, rechazada hace 10 días, con ahorro anual de 100 y `datos_cliente_json` igual a `{"clientId":10,"companySnapshot":{"config":{},"logo":null},"currentGasCost":600}`. Usar 400 días en la variante de purga antigua.
3. Dejar activa la ficha de control. En la variante bloqueada ejecutar `updateClienteEstado(10, 'bloqueado')` antes de `getComparativas()`. Comparar `getClientesForSelect('all')`, `getClientesPaginated(1, 25)` y el correo de la comparativa.
4. Crear las acciones con `createReportActions`, un objeto de ventana con `__TAURI__` simulado y el verdadero `getComparisonRecipient`. Sustituir la generación del PDF por una función que devuelve texto de prueba y la invocación nativa por un contador de `open_email_with_attachment`. Llamar a `draft` con la fila leída. En la variante de cambio concurrente bloquear dentro de la función de PDF justo antes de que devuelva el resultado.
5. Contrastar el contador y volver a consultar el estado. Se registró una petición en el control y una en cada variante de bloqueo. Comprobar aparte `deleteCliente`, `purgeOldData` y el cambio de estado mediante `saveClienteConPuntos`. Los cinco escenarios fueron diagnósticos temporales. No se generó un PDF real, no se abrió Outlook ni se envió ningún mensaje.

**Criterio para la futura corrección.** Una vez definido el perímetro, impedir en origen la exposición de datos bloqueados a usos ordinarios. Verificarlo también con vistas ya abiertas, cambios durante una operación y fechas dudosas. Con bloqueo previo, el uso comercial debe detenerse antes de preparar el documento. Si el bloqueo se produce durante la generación, debe impedirse la apertura del borrador. Conservar los controles positivos de las operaciones legítimas y comprobar las vías de acceso excepcional por separado.

### Decisiones que requieren validación

El bloqueo legal restringe el tratamiento, incluida la visualización, con excepciones concretas para atender posibles responsabilidades durante su plazo de prescripción. Tras ese plazo procede la destrucción de los datos bloqueados. [LOPDGDD, artículo 32](https://www.boe.es/buscar/act.php?id=BOE-A-2018-16673#a3-4).

La finalidad y la base jurídica condicionan la conservación. Deben distinguirse la inactividad comercial, la supresión, sus excepciones y la limitación del tratamiento. [RGPD, artículos 5, 6, 17 y 18](https://www.boe.es/buscar/doc.php?id=DOUE-L-2016-80807).

La aplicación calcula un [bloqueo de seis años por defecto](../src/js/data/clients.ts#L142) y aplica plazos a las [comparativas aceptadas](../src/js/data/comparison_dates.ts) y a otras propuestas. Estos valores describen el programa. Antes de cambiarlos, validar con el responsable del tratamiento la finalidad, los datos afectados, la base, el inicio y fin del plazo y las excepciones para cada categoría. Incluir contratos, copias, restauraciones, documentos y reactivaciones. Evitar tanto la eliminación prematura como la conservación indiscriminada.

## 2. Coste de abrir Historial

[Al desbloquear la aplicación](../src/js/app.ts#L46) se espera a la [inicialización de Historial](../src/js/views/history.ts#L42). La [recarga](../src/js/views/history.ts#L76) solicita todas las comparativas, incluidos los datos históricos de la consultora y su logotipo. El [filtrado y la ordenación](../src/js/views/history/selection.ts#L25) se hacen después en memoria.

Medianas en milisegundos para 2.000 fichas, una comparativa por ficha. El selector y la primera página corresponden a Clientes. Cada página contiene 25 fichas.

| Muestra | Logotipo por comparativa | Selector | Primera página | Historial completo |
|---|---|---:|---:|---:|
| Nombres únicos, todas aceptadas | Sin imagen | 4,222 | 6,128 | 18,913 |
| Nombres únicos, todas aceptadas | 16 KiB | 2,675 | 29,569 | 426,009 |
| Homónimos, mitad aceptadas | Sin imagen | 3,681 | 2,673 | 18,733 |
| Homónimos, mitad aceptadas | 16 KiB | 2,757 | 15,815 | 416,113 |
| Ninguna aceptada | Sin imagen | 3,059 | 0,812 | 16,780 |
| Ninguna aceptada | 16 KiB | 2,646 | 3,085 | 431,065 |

Ejecutar desde la raíz con [el medidor del proyecto](../test-support/client_queries.ts).

```powershell
node test-support/client_queries.ts
node test-support/client_queries.ts --logo-16k
```

Node 26.15.0 y SQLite 3.54.1 en memoria. Se comprobaron cuatro tamaños de 250 a 2.000 fichas en los tres escenarios, con y sin imagen. Se calentó cada operación una vez y se tomó la mediana de cinco pasadas. El logotipo es texto simulado de 16 KiB dentro del JSON. Quedan fuera el disco, la comunicación real con Tauri, el renderizado y la generación del PDF. Usar estas cifras para comparar cambios en condiciones similares, sin convertirlas en límites de tiempo de la CI.

Con 2.000 nombres únicos, la consulta completa con imágenes tardó unas 22,5 veces más. En otra serie sobre los mismos datos, se cronometró cada llamada a `db_select` del adaptador de prueba durante `getComparativas()`. La [búsqueda de comparativas sin identidad de consultora](../src/js/data/company.ts#L115) tardó 21,78 ms y la lectura principal 403,66 ms, con una mediana total de 424,99 ms. Las medianas se calculan por separado. Estas medidas incluyen la ejecución y la obtención de filas, sin aislar el coste de cada expresión SQL.

**Criterio para 15.1 y 15.2.** Medir primero una lista con solo los campos necesarios y pedir el detalle al realizar una acción permitida. Conservar las instantáneas de la consultora y el resultado de los PDF antiguos. Después, verificar paginación con orden estable, búsquedas con tildes, totales globales, recargas y cambios de estado entre páginas. Comparar de nuevo con y sin imágenes y comprobar la experiencia real en Windows.

## 3. Mantenibilidad

Recuento de archivos versionados con `git ls-files`. Para comparar con la [base inicial](https://github.com/MrTech0/Comparetica/commit/395a6088e270989dcb3bfcb4e4f67c44e9e3ce1c), se usaron `git ls-tree` y `git show`. Se cuentan las líneas físicas, incluidos comentarios y líneas vacías interiores, omitiendo los blancos finales. El corte en 500 líneas sirve para localizar concentraciones de código.

| Área | Archivos | Líneas | Máximo | Más de 500 |
|---|---:|---:|---:|---:|
| `src/js` en `395a608`, JavaScript | 25 | 12.594 | 1.344 | 9 |
| `src/js` actual, TypeScript | 104 | 12.306 | 393 | 0 |
| `src-tauri/src`, incluidos tests internos | 33 | 5.916 | 368 | 0 |
| `src-tauri/tests` | 4 | 583 | 292 | 0 |
| `test` | 53 | 13.228 | 1.024 | 6 |
| `test-support` | 12 | 1.167 | 340 | 0 |
| `scripts` y `vite.config.ts` | 5 | 508 | 256 | 0 |
| HTML en `src` | 46 | 2.930 | 244 | 0 |
| CSS en `src` | 29 | 2.816 | 216 | 0 |

- Hay 174 archivos TypeScript. El único JavaScript versionado es [jsPDF](../src/assets/lib/jspdf.umd.min.js), de terceros. En `src/js` no se hallaron `@ts-ignore`, `@ts-nocheck`, `@ts-expect-error` ni conversiones `as any`. Siguen existiendo compatibilidades deliberadas, por ejemplo [contactos antiguos numéricos](../src/js/domain/company.ts#L26) y [ajustes de consultora anteriores](../src/js/data/company.ts#L13). Retirarlas exige comprobar antes la migración y la restauración de copias antiguas.
- En una compilación de Vite sin escritura se inspeccionaron `getModuleIds()` y `getModuleInfo(id).importedIds` para los archivos TypeScript de `src/js`. El recorrido en profundidad de 102 módulos y 317 importaciones estáticas no detectó ciclos, dependencias directas de `domain` hacia `data`, `db.ts` o `views`, ni de `data` hacia `views`. Los otros dos archivos, `domain/clients.ts` y `tauri_commands.ts`, declaran tipos. Esta medida excluye enlaces solo de tipos y eventos en ejecución.
- Los dos archivos de pruebas más extensos son [suministros de la calculadora](../test/calculator_supplies.test.ts) con 1.024 líneas y [comunicación e interfaz](../test/ipc_and_ui.test.ts) con 954. Separarlos por comportamiento, manteniendo el aislamiento de cada prueba y comparando los casos antes y después.

### Exigencia adicional de TypeScript

Los tres proyectos pasan su configuración vigente con `strict`. Para estimar el trabajo de 15.4 se ejecutó `pnpm exec tsc -p <proyecto> --pretty false` añadiendo por separado cada opción de la tabla y contando las líneas con `error TS`. No se modificó ningún fichero de configuración.

| Proyecto | `--exactOptionalPropertyTypes` | `--noUncheckedIndexedAccess` |
|---|---:|---:|
| `tsconfig.json` | 12 | 142 |
| `tsconfig.tests.json` | 18 | 510 |
| `tsconfig.tools.json` | 0 | 0 |

Los resultados se solapan porque las pruebas importan código de la aplicación. Son diagnósticos de configuraciones más estrictas, no un recuento de fallos funcionales. Las herramientas ya aplican ambas opciones. Conviene empezar por la diferencia entre omitir un campo opcional y enviarlo como `undefined`. Seis de los doce diagnósticos de la interfaz están en [los informes de Historial](../src/js/views/history/reports.ts). Para los índices, validar los resultados vacíos de consultas y colecciones antes de usarlos.

## 4. Verificación reproducible

**Entorno medido.** Windows, Node.js 26.15.0, pnpm 12.31.0, TypeScript 7.1.2, Vite 8.4.6, Oxfmt 0.84.0, Oxlint 1.99.0, Zod 4.6.7, jsPDF 4.2.1, Tauri y su CLI 2.13.1, Rust y Cargo 1.99.1, cargo-audit 0.23.0. Son las versiones verificadas en esta ejecución. Las herramientas locales pueden diferir de las usadas al actualizar las dependencias en 14.13.

**Interfaz.** Se extrajo `git archive` de `f60313a` en un directorio temporal fuera del repositorio. La primera ubicación bajo `target` heredaba exclusiones y Oxlint no encontraba archivos. Se descartó esa ejecución y se repitió la serie completa fuera de dicho directorio. Se verificó la versión fijada de pnpm con acceso al registro. Una consulta auxiliar sin red devolvió la versión del lanzador local 12.29.0 al no poder verificar la fijada.

```powershell
pnpm --version
pnpm install --frozen-lockfile --ignore-scripts
pnpm format:check
pnpm lint
pnpm typecheck
pnpm build:frontend
pnpm test
pnpm audit
```

Pasaron el formato de 174 archivos, el análisis sin avisos, los tres proyectos de tipos, la compilación de 199 módulos y **698 pruebas en 35 suites** sin fallos, cancelaciones ni omisiones. Los cuatro archivos de `dist` coincidieron por SHA-256 con la compilación local. Tamaños sin comprimir de 212.787 bytes de HTML, 49.729 de CSS, 266.081 de JavaScript de aplicación y 420.538 de jsPDF externo.

**Escritorio.** Se usó el árbol de trabajo con el mismo código que `main`, el bloqueo de Cargo y la caché de dependencias disponible. Para repetir el ensayo de perfiles empaquetados hay que compilar antes la interfaz. La consulta de avisos de RustSec requiere acceso al registro y a la base de avisos.

```powershell
$env:CARGO_INCREMENTAL = '0'
cargo +stable fmt --manifest-path src-tauri/Cargo.toml --all --check
cargo +stable clippy --locked --offline --all-targets --manifest-path src-tauri/Cargo.toml -- -D warnings
cargo +stable test --locked --offline --manifest-path src-tauri/Cargo.toml
cargo +stable build --locked --offline --manifest-path src-tauri/Cargo.toml
cargo +stable test --locked --offline --manifest-path src-tauri/Cargo.toml --features tauri/custom-protocol --lib -- profile_tests
cargo audit --file src-tauri/Cargo.lock
```

- Pasaron el formato, Clippy, la compilación de desarrollo y las dos pruebas de perfiles aplicables en modo empaquetado. No se generó un instalador.
- La primera ejecución completa dejó **108 aprobadas y un fallo** por agotar los 30 segundos de espera de la [respuesta de recuperación](../src-tauri/tests/unit/auth_commands.rs#L125). Coincidió con las pruebas de Node y la compilación de cargo-audit. Se trata de una espera distinta de la comprobación de que la ventana queda libre y del error de carpetas duplicadas de 14.18.
- Se repitió tres veces con `cargo +stable test --locked --offline --manifest-path src-tauri/Cargo.toml --lib -- --exact auth_command_tests::recovery_uses_the_supplied_credentials_without_blocking_the_ui`. Pasó las tres veces. Al terminar las otras tareas, la suite completa con el paralelismo habitual dio **109 de 109** en 60,45 s. Se desconoce la causa del primer fallo. Si se repite, registrar los tiempos de cada etapa y distinguir una espera por carga de un bloqueo real. No se cambiaron límites ni se omitieron pruebas.
- `pnpm audit` no informó de vulnerabilidades conocidas. `cargo audit` examinó 509 dependencias frente a 1.709 avisos de RustSec sin emitir alertas. Se usó una instalación temporal del auditor. El resultado depende de los avisos disponibles el día de la revisión.

**GitHub.** En el commit auditado de `main` pasaron [JavaScript y Rust](https://github.com/MrTech0/Comparetica/actions/runs/52581436586) y [CodeQL para Actions, JavaScript/TypeScript y Rust](https://github.com/MrTech0/Comparetica/actions/runs/52581435249). La consulta de alertas abiertas de análisis de código para `refs/heads/main` devolvió cero. Estos resultados corresponden al código integrado. Los commits locales de documentación no se han enviado.

La protección consultada exige una aprobación y descarta las obsoletas, pero no aparecieron comprobaciones de estado obligatorias. El [flujo de CI](../.github/workflows/ci.yml) responde tanto a cambios en ramas como a solicitudes de integración. Para 15.6, revisar qué ejecución debe bloquear una integración, evitar ambigüedades entre controles con el mismo nombre y verificar con una PR de prueba que un fallo impide integrar. Revisar también el [gancho local de subida](../.githooks/pre-push), que puede ejecutar una reorganización automática de commits al detectar cambios en `main`. No se modificó ninguna protección ni automatización.

**Límites de la revisión.** Se conservan como evidencia los [ensayos de la actualización firmada](verificacion-modernizacion-2026-12-22.md#29-de-diciembre-de-2026--paso-1416--actualización-firmada) y los [reintentos y la restauración en Windows](verificacion-modernizacion-2026-12-22.md#paso-1419--reintentos-y-restauración-en-windows). No se repitieron con datos personales ni se ensayó una publicación. Verificar los artefactos, el catálogo y las firmas de una candidata real cuando se autorice su distribución. La [checklist](superpowers/plans/2026-12-12-modernizacion-comparetica.md) recoge el orden propuesto para continuar.
