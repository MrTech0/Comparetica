# Modernización de Comparetica · Checklist de implementación

**Objetivo** — Poder modificar una regla de negocio o una pantalla sin romper cálculos, datos guardados ni otras vistas.

**Enfoque** — Mantener Rust, Tauri, SQLite y la interfaz actual. Incorporar controles de calidad y migrar el frontend a TypeScript por módulos. Se puede revisar el orden de los pasos con el usuario conforme aparezcan resultados.

**Referencia** — [Auditoría del 12 de diciembre de 2026](../../auditoria-2026-12-12.md). La base es el commit `395a6088e270989dcb3bfcb4e4f67c44e9e3ce1c` de `main`, versión `0.3.0`.

## Punto de reanudación

| Campo | Estado |
|---|---|
| Rama de trabajo | `codex/verificar-escritorio-14-19` desde `main` en [`f60313a`](https://github.com/MrTech0/Comparetica/commit/f60313aadadf00e062fcfd6ce6c7a0e9d53db29d). |
| Último paso completado | 15.3.3 · Restringir el uso ordinario de datos bloqueados en consultas, acciones, documentos y lotes. |
| Paso en curso | 15.3.4 · [Criterios generales para consultoras de luz y gas](../../validacion-proteccion-datos-15-3-4.md#criterios-generales-del-producto). Entrevista cerrada. La operativa de un caso concreto se conserva como referencia. |
| Siguiente acción | Validar la [propuesta para los escenarios A a D](../../validacion-proteccion-datos-15-3-4.md#6-condiciones-para-cerrar-la-validación) y solicitar autorización para 15.3.5. Preguntar solo por decisiones de producto pendientes, una cada vez. |
| Autorización | Subido el avance de 15.3.4 en `73a61b9`. La wiki y «Información legal» se actualizarán al terminar las correcciones en 15.3.7. |
| Antes de distribuir | Verificar los archivos y las firmas de la versión real cuando exista una candidata autorizada. El ensayo se hizo con una clave desechable y un catálogo local. |

**Regla de avance acordada con el usuario** — Cada casilla numerada es una mejora independiente. Al terminarla, actualizar este documento, indicar los resultados y preguntar si se puede pasar a la siguiente. Esperar una respuesta afirmativa. La aprobación de una casilla solo cubre esa casilla. Mantener el trabajo en la rama indicada. La integración en `main` y la publicación de versiones quedan fuera de este plan.

### Cómo continuar tras una interrupción

1. Ejecutar `git worktree list` y localizar la rama de trabajo indicada en la tabla. Si la carpeta está en `main`, comprobar que esté limpia y cambiar a la rama de trabajo antes de editar. Los cambios originales de Windows están guardados en `4807908`.
2. En la carpeta de la rama, revisar el estado real antes de editar.

   ```powershell
   git status --short --branch
   git log -3 --oneline
   git diff --stat
   git diff --cached --stat
   git log -1 --oneline -- docs/superpowers/plans/2026-12-12-modernizacion-comparetica.md
   ```

3. Contrastar el historial y los cambios sin confirmar con el punto de reanudación. Si una tarea quedó a medias, revisar el último resultado, conservar los cambios y continuar solo la mejora ya autorizada. Si la autorización no consta, preguntar.
4. Al recibir permiso, anotar aquí el paso en curso, la fecha y la acción inmediata antes de editar código. Tras cada prueba importante, anotar el resultado o el bloqueo para poder recuperar incluso un paso incompleto.
5. Marcar una casilla al cumplir su criterio de aceptación. Registrar archivos, pruebas, limitaciones y próxima acción. Guardar la mejora y este documento juntos en un commit local identificable por el número de paso. Si se interrumpe antes del commit, comprobar el diff y repetir la verificación pendiente.
6. Detenerse y pedir permiso para la siguiente casilla, aunque sea de la misma fase. Si el usuario decide parar, mantener aquí el punto de reanudación.

## Lista de trabajo

- [x] **0** Crear la rama aislada desde `395a608`, verificar la base de JavaScript y registrar el plan.

### 1 · Pruebas independientes del formato

- [x] **1.1** Corregir la carga de las vistas en `test/calculator_supplies.test.js`, `test/history_email.test.js` y `test/history_status_lock.test.js`. Reproducir con importaciones multilínea, verificar el fallo antes del cambio y comprobar ambos formatos después. Mantener las aserciones de negocio.
- [x] **1.2** Sustituir en `test/settings_dom.test.js` las dos comprobaciones de texto de `history.js` por pruebas de comportamiento. Comprobar el bloqueo de contratos, la cancelación que vuelve a «En trámite» y la actualización de la fila. Repetir la suite con el frontend reformateado en una copia temporal.

### 2 · Calidad automatizada

- [x] **2.1** Incorporar Oxlint al proyecto y un comando de análisis en `package.json`. Clasificar los avisos y comprobar que el análisis se puede repetir desde una instalación limpia. Mantener la política de retención al revisar `purgeOldData`.
- [x] **2.2** Incorporar Oxfmt con una configuración explícita. Excluir bibliotecas distribuidas y archivos generados. Separar el cambio de formato de los cambios funcionales. Verificar el formato dos veces y ejecutar la suite.
- [x] **2.2.1** Cerrar explícitamente el contenedor principal de `src/index.html`. Verificar la estructura de la página, la posición de los diálogos, el bloqueo de la interfaz y el aspecto antes y después.
- [x] **2.2.2** Corregir los selectores de los temas oscuros de `src/styles/main.css` y comprobar los modos claro, oscuro y automático.
- [x] **2.3** Añadir un flujo de comprobación en `.github/workflows/` para ramas y solicitudes de integración, incluidas las de Dependabot. Ejecutar pruebas de JavaScript y Rust, Oxlint, Oxfmt, Clippy y rustfmt. Usar permisos de lectura, sin secretos de publicación ni duplicar el CodeQL de GitHub. Verificar que no publica versiones ni modifica `updates/`.
- [x] **2.3.1** Antes de la próxima publicación, adaptar el paso que actualiza `updates/latest.json` en `publish.yml` a la protección de `main`. Verificar el recorrido de revisión y la coherencia de los metadatos con datos de prueba, sin publicar, crear etiquetas ni debilitar las protecciones.

### 3 · Compilación del frontend

- [x] **3.1** Integrar Vite en `package.json` y `src-tauri/tauri.conf.json`. Separar la compilación web de `scripts/build.js`, que ya invoca Tauri. Verificar el arranque en desarrollo y la compilación de escritorio sin recursión.
- [x] **3.2** Verificar en la aplicación compilada las rutas de imágenes, los estilos, la navegación sin red, los precios cuando haya conexión y la creación de PDF sin conexión.
- [x] **3.2.1** Corregir el panel de precios al fallar la conexión. Comprobar el primer arranque, una actualización fallida tras mostrar precios, el respaldo del día anterior y la recuperación al reintentar.

### 4 · TypeScript gradual

- [x] **4.1** Configurar la convivencia de JavaScript y TypeScript. Añadir comprobación de tipos sin emisión y comprobar que detecta un error deliberado en una copia de prueba. Integrar el control en la automatización.

### 5 · Tipos y reglas de negocio

- [x] **5.1** Tipar clientes, puntos de suministro, tarifas y validadores. Verificar identificadores válidos, vacíos e inválidos y la distinción entre luz y gas.
- [x] **5.2** Migrar el motor de `src/js/calculator.js` a [`src/js/calculator.ts`](../../../src/js/calculator.ts). Comparar resultados antes y después con casos de luz 2.0TD, 3.0TD y gas, incluidos excedentes, impuestos y redondeos.
- [x] **5.3** Tipar estados de comparativas, contratos y cobros. Probar los bloqueos temporales, los cambios irreversibles y la persistencia tras recargar.

### 6 · Comunicación y almacenamiento

- [x] **6.1** Tipar los comandos y eventos de [`src/js/ipc.ts`](../../../src/js/ipc.ts) y contrastarlos con los comandos registrados en Rust. Verificar parámetros y respuestas, incluidos errores y valores ausentes.
- [x] **6.2** Separar el acceso a datos de [`src/js/db.js`](../../../src/js/db.ts) por entidad y extraer las consultas SQL de las vistas. Verificar la lectura de bases antiguas y la recuperación tras escrituras fallidas con datos ficticios.

### 7 · Vistas y servicios

- [x] **7.1** Separar formulario, selección de suministros y presentación en el comparador. Verificar el recálculo tras un rechazo.
- [x] **7.2** Separar filtros, tabla y acciones del historial. Comprobar orden, cobros, estados y borrador de correo.
- [x] **7.3** Separar tabla, calendario y formulario de renovaciones. Verificar vencimientos y selección de suministro. Revisar el caso detectado en 6.2 en que la tabla muestra «Renovado» para una renovación pendiente fuera del período de aviso.
- [x] **7.4** Migrar clientes, agentes e importación CSV. Verificar duplicados, codificaciones y errores de persistencia.
- [x] **7.5** Migrar tarifas y generación de informes. Comprobar altas, borrados, logotipos y comparativas antiguas.
- [x] **7.6** Migrar inicio, ajustes, acceso, asistente y copias. Verificar navegación, recuperación, cambio de contraseña y restauración en un perfil de prueba.

### 8 · Organización interna

- [x] **8.1** Dividir `src/index.html` y los estilos por componentes. Comprobar identificadores, foco, teclado, temas y tamaños de ventana.
- [x] **8.2** Organizar los módulos de Rust por responsabilidad conservando comandos y formatos de datos. Ejecutar las pruebas nativas y las de integración con el frontend.

### 9 · Cierre técnico

- [x] **9.1** Activar el tipado estricto en todo el frontend migrado. Retirar configuraciones transitorias, revisar excepciones y repetir todos los controles desde una instalación limpia.
- [x] **9.2** Validar en un perfil aislado el instalador local, datos anteriores, copias, PDF, arrastre y correo. Distinguir las pruebas realizadas de las pendientes, incluido el actualizador si requiere una versión firmada. Entregar el resumen al usuario sin fusionar ni publicar.

### 10 · Correcciones tras la validación de escritorio

- [x] **10.1** Sustituir RC4 por AES-256 en las comparativas protegidas. Comprobar la apertura, los permisos, la descarga y el adjunto de correo.
- [x] **10.2** Evitar que la respuesta de carga de Consultora sobrescriba lo escrito al abrir la pestaña.

## Verificación y registro

Usar los comandos aplicables a cada paso desde la raíz de la rama. Actualizar esta lista al incorporar nuevas herramientas.

```powershell
pnpm install --frozen-lockfile
pnpm build:frontend
pnpm format:check
pnpm lint
pnpm typecheck
node --test test/calculator_supplies.test.ts test/history_email.test.ts test/history_status_lock.test.ts test/history_column_search.test.ts
pnpm test
cargo +stable fmt --manifest-path src-tauri/Cargo.toml --all --check
cargo +stable clippy --locked --all-targets --manifest-path src-tauri/Cargo.toml -- -D warnings
cargo +stable test --locked --manifest-path src-tauri/Cargo.toml
git diff --check
git diff --cached --check
```

El recuento inicial sirve como referencia. Si cambia, explicar las pruebas añadidas, sustituidas o retiradas. Registrar cualquier comprobación que requiera intervención manual.

### 2026-12-12 · Paso 0 completado

- Se creó un directorio de trabajo de Git independiente y se vinculó al chat. La rama parte de la misma revisión que `main`. El único archivo añadido en este paso es esta checklist.
- `pnpm install --offline --frozen-lockfile --ignore-scripts` reutilizó 25 paquetes. `pnpm test` superó 314 de 314 pruebas, sin omisiones. Las 53 pruebas de Rust pasaron en la auditoría de la revisión base. No se repitieron para este cambio documental.
- El ensayo previo de Oxfmt en una copia temporal dejó 62 fallos. Al admitir importaciones multilínea quedaron dos comprobaciones de texto. Con comillas simples y paréntesis opcionales se recuperaron las 314 pruebas. Esos ensayos no modificaron la rama.
- Próxima acción pendiente de permiso del usuario para el paso 1.1. No se ha iniciado la migración.

### 2026-12-13 · Paso 1.1 completado

- Autorizado por el usuario. Rama limpia al comenzar en `f670f1e`.
- Fallo reproducido antes de los cambios. Las tres suites pasaron 60 de 60 pruebas con una línea. Al dividir únicamente la importación de `db.js` en las dos vistas de una copia temporal, las 60 fallaron con `Cannot use import statement outside a module`.
- Las dos pruebas de regresión fallaron con el cargador anterior y pasan con el nuevo. Las tres suites pasan 60 de 60 con las vistas originales y 60 de 60 con importaciones multilínea y saltos CRLF en la copia temporal.
- `test-support/view_script.js` prepara las vistas a partir de las declaraciones del módulo. `test/calculator_supplies.test.js`, `test/history_email.test.js` y `test/history_status_lock.test.js` reutilizan el cargador sin modificar las aserciones de negocio.
- `package.json` y `pnpm-lock.yaml` incorporan Acorn 8.19.2 solo para desarrollo. `test/view_script.test.js` cubre las importaciones multilínea con saltos de Windows y la conservación de texto similar a código dentro de plantillas.
- Oxfmt 0.82.0 reformateó `calculator_view.js` e `history.js` en otra copia temporal. Las 60 pruebas afectadas pasaron. No se formateó el código de la rama.
- `pnpm install --offline --frozen-lockfile --ignore-scripts` verificó el bloqueo. `pnpm test` superó 316 de 316 pruebas (314 anteriores y 2 nuevas), sin omisiones. `pnpm audit` no encontró vulnerabilidades conocidas.
- Alcance limitado a las pruebas de JavaScript. No se modificaron `src/` ni `src-tauri/`. No se repitieron las pruebas nativas. Al migrar las vistas a TypeScript habrá que revisar cómo se carga el código compilado en estas pruebas.
- Commit local previsto con el asunto `test: load calculator and history views with multiline imports (step 1.1)`. Al reanudar, verificarlo con `git log` y consultar al usuario antes del paso 1.2, que se centra en `test/settings_dom.test.js`.

### 2026-12-13 · Paso 1.2 completado

- Autorizado por el usuario. Rama limpia al comenzar en `1eb1520`.
- Reproducción inicial en una copia temporal. La suite pasó 316 de 316 antes de formatear. Tras aplicar Oxfmt 0.82.0 a los 25 archivos de `src/js`, fallaron solo las dos comprobaciones de código en `test/settings_dom.test.js`.
- En `test/history_status_lock.test.js` se añadieron dos pruebas que ejecutan la vista del historial. Comprueban el contador de aceptadas, cuándo se puede editar un contrato y cuándo se abre la renovación. También verifican que cancelar tras recargar devuelve el contrato a «En trámite», mantiene bloqueado el estado de la comparativa y permite volver a editar el contrato.
- Las pruebas detectaron seis errores provocados por separado en copias temporales. Se probó habilitar la edición antes de aceptar, omitir la actualización de la fila, abrir una renovación al aceptar, habilitar la edición tras firmar, guardar «Pendiente» al cancelar y dejar desactualizada la fila recargada.
- Se retiraron las dos comprobaciones del código fuente de `test/settings_dom.test.js`. Las dos suites juntas pasaron 48 de 48 pruebas con `node --test test/history_status_lock.test.js test/settings_dom.test.js`.
- `pnpm test` pasó 316 de 316 pruebas en la rama. En otra copia temporal, `node --test` pasó 316 de 316 antes y después de ejecutar `oxfmt --write src/js` con los valores predeterminados de Oxfmt 0.82.0. El total se mantiene porque dos pruebas de comportamiento sustituyen a dos pruebas de texto.
- Las pruebas usan la vista de historial con un DOM simulado y almacenamiento en memoria. No se modificaron la aplicación ni las dependencias. No se repitieron pruebas de Rust ni de la ventana nativa.
- Commit local con el asunto `test: verify history contract transitions through the UI (step 1.2)`. La fase 1 queda completada. El paso 2.1, que incorpora Oxlint, sigue pendiente de autorización.

### 2026-12-13 · Paso 2.1 completado

- Autorizado por el usuario. Rama limpia al comenzar en `69e1a9d`.
- Oxlint 1.97.0 detectó 21 avisos en 62 archivos propios antes de añadir la prueba de conservación. Los 12 de la aplicación señalan parámetros sin uso. Las pruebas y sus utilidades suman otros 4 identificadores sin uso, 2 comprobaciones de prefijos, un escape innecesario, un valor de respaldo redundante y un literal que pierde precisión.
- Se añadió `test/data_retention.test.js`. Pasó con las consultas originales sobre SQLite en memoria y detectó cuatro cambios provocados en copias temporales, uno por cada plazo de comparativas y clientes y otro sobre la protección de clientes con historial vigente.
- `package.json` y `pnpm-lock.yaml` fijan Oxlint 1.97.0 como dependencia de desarrollo. `.oxlintrc.json` activa las reglas de corrección, referencias sin declarar e importaciones duplicadas. Distingue navegador y Node.js y excluye las bibliotecas distribuidas y las carpetas de compilación. `README.md` documenta `pnpm lint`.
- En `src/js/` se retiraron parámetros de captura y de evento sin uso. En `db.js` se eliminó el argumento ignorado `days` y se corrigió la documentación. La comparación con `69e1a9d` confirmó que el cuerpo de `purgeOldData` es idéntico. Se conservan los plazos de 365 días y seis años.
- En `test/` y `test-support/` se simplificaron las comprobaciones de prefijos y se corrigieron los demás avisos, sin desactivar reglas. Las pruebas comprueban también el importe redondeado, el nombre del PDF y los dos botones de confirmación.
- En la rama y en una copia temporal sin `node_modules`, `pnpm lint` analizó 63 archivos con 98 reglas y cero avisos. `pnpm test` pasó 317 de 317 pruebas sin omisiones, una más por la prueba de conservación. La copia se instaló con `pnpm install --offline --frozen-lockfile` desde la caché. `pnpm audit` no encontró vulnerabilidades conocidas.
- La copia temporal devolvió el código de salida 1 al introducir una variable sin uso, una referencia a `process` en la vista y una a `document` en un script de Node.js. El archivo de control en la carpeta de bibliotecas quedó excluido.
- No se ejecutó la purga con datos reales ni se repitieron las pruebas nativas. Commit local con el asunto `chore: enforce Oxlint checks and preserve data retention behavior (step 2.1)`. Preguntar al usuario antes de comenzar el paso 2.2.

### 2026-12-13 · Paso 2.2 completado

- Autorizado por el usuario. Rama limpia al comenzar en `bd7c0e4`.
- En una copia temporal, Oxfmt 0.82.0 detectó 61 de 63 archivos JavaScript por formatear. Con `quoteProps` en `preserve`, los árboles de sintaxis de Acorn coincidieron en los 63 archivos. Se conservaron las claves del script de actualización. La segunda pasada produjo los mismos bytes y pasaron las 317 pruebas.
- Hallazgo pendiente de aprobación independiente. Oxfmt rechaza `src/index.html` porque el contenedor abierto en la línea 200 queda sin cerrar al llegar a `</body>`. En `src/styles/main.css` hay cuatro selectores con una coma antes de `@media` (líneas 503, 523, 543 y 563). En memoria, añadir el cierre y retirar las cuatro líneas de selector sobrantes resolvió los errores de sintaxis. No se modificaron estos archivos ni se validó todavía el efecto visual.
- Configuración guardada en `35c7685`. Oxfmt se instaló como dependencia de desarrollo. `pnpm format` escribe y `pnpm format:check` comprueba los archivos `.js` y `.ts` en `src/js`, `scripts`, `test` y `test-support`. Las reglas de `.gitattributes` conservan LF en estos archivos al extraerlos con Git.
- En la rama, dos ejecuciones de `pnpm format` dieron los mismos SHA-256 en los 63 archivos. Git registra 57 archivos JavaScript con cambios de contenido. Los otros cuatro cambios del ensayo inicial eran conversiones locales de CRLF a LF. Los árboles de sintaxis de los 63 archivos coincidieron con `bd7c0e4`, sin contar las posiciones y la representación literal de los valores.
- Pasaron `pnpm format:check`, `pnpm lint` (98 reglas y cero avisos) y `pnpm test` (317 de 317). `pnpm audit` no encontró vulnerabilidades conocidas.
- En una copia limpia extraída con `core.autocrlf=true`, los 63 archivos de JavaScript conservaron LF. Tras `pnpm install --offline --frozen-lockfile` pasaron los controles de formato, Oxlint y las 317 pruebas. Un archivo TypeScript de prueba provocó la salida 1 de `format:check` sin escritura. `pnpm format` lo corrigió y mantuvo idénticos los 173 archivos originales y los seis archivos de prueba excluidos.
- El commit local `style: format application JS, scripts and tests with Oxfmt (step 2.2)` contiene el reformateo y el cierre de este paso. No se repitieron las pruebas nativas de Rust. El siguiente paso previsto es 2.3. Las correcciones de HTML y CSS quedan documentadas como propuestas independientes, sin autorización para realizarlas todavía.

### 2026-12-13 · Paso 2.2.1 completado

- Autorizado por el usuario. Rama limpia al comenzar en `93b9af9`.
- Reproducido el error al llegar a `</body>` en la línea 2895. Se añadió una prueba en `test/runtime_assets.test.js` que analiza el HTML completo con Oxfmt en memoria sin exigir un cambio de formato. Antes de la corrección fallaba solo esta prueba del archivo y las otras cuatro pasaban.
- Se añadió un único `</div>` en `src/index.html`, después de `#dialog-renewal-form`. Los 25 diálogos de la aplicación quedan dentro de `#app-container` y sujetos al bloqueo de acceso con `inert`. El acceso y el diálogo de contraseña de la copia permanecen fuera del contenedor.
- Tras el cambio, las 26 pruebas de recursos, cierre de sesión y renovaciones pasaron. `pnpm test` pasó las 318 pruebas, una más que en el paso anterior. `pnpm format:check` y `pnpm lint --format=json` pasaron en los 63 archivos de JavaScript. No se modificaron los estilos, las dependencias ni la versión.
- El árbol de elementos y las seis comparaciones de capturas entre `93b9af9` y el cambio coincidieron en Edge al dejar terminar las transiciones. En capturas repetidas del formulario original a 1366 × 850 se detectaron pequeñas variaciones de color en tres píxeles.
- Verificación final con Playwright temporal y Edge 159 en un perfil aislado con renderizado por software. En 800 × 600 y 1366 × 850 se compararon el acceso, la renovación abierta y la vista tras cerrarla. Para cada estado se esperó a obtener cuatro capturas consecutivas idénticas. Las seis parejas de imágenes coincidieron byte por byte entre versiones.
- Se comprobó que la navegación no admite el foco antes de entrar, que se desbloquea al acceder y que el formulario permite enfocar el buscador y cerrar con Escape y con Cancelar. Se usaron los módulos y estilos de la aplicación con fuentes del sistema, datos ficticios y servicios externos y de Tauri simulados. No se abrió la base real ni se ejecutó el binario nativo.
- Commit local `fix: close the application container after the renewal dialog (step 2.2.1)`. Esperar autorización para 2.2.2 antes de corregir los cuatro selectores de tema oscuro en `src/styles/main.css`.

### 2026-12-13 · Paso 2.2.2 completado

- Autorizado por el usuario. Rama limpia al comenzar en `e22119a`. El usuario comunica que ha activado [gh-secure](https://github.com/GitHubSecurityLab/gh-secure) en el repositorio.
- Antes de corregir, `node --test test/runtime_assets.test.js` dejó cinco pruebas correctas y la nueva prueba de sintaxis de CSS falló en el primer `@media` afectado (línea 504 de `src/styles/main.css`). Se usa la API local de Oxfmt en memoria sin reformatear la hoja.
- Edge descartaba las cuatro reglas automáticas. De 24 combinaciones de paleta, preferencia del sistema y selección de tema, fallaban tres. Sin `data-theme` y con el sistema oscuro, verde, rojo y amarillo heredaban el azul predeterminado. El azul coincidía por defecto.
- Se retiraron únicamente los cuatro selectores que terminaban en coma antes de `@media`. Se conservaron los colores y las reglas de selección manual. Edge reconoció las cuatro reglas automáticas y pasó las 24 combinaciones. Se verificaron el color principal, el fondo del contenedor y el texto sobre ese fondo.
- En la pantalla de Apariencia de la aplicación se comprobaron 32 selecciones en Edge 159 con Playwright temporal. Se probaron las cuatro paletas con ambos temas manuales, preferencias de sistema clara y oscura y ventanas de 800 × 600 y 1366 × 850. El color de la pestaña activa, el indicador de selección y las preferencias guardadas fueron correctos. Las ocho recargas conservaron el tema y el color elegidos.
- En CSS, automático significa que el elemento raíz carece de `data-theme`. El JavaScript actual toma el modo del sistema al arrancar sin preferencia y lo guarda. Este paso no añade un selector automático ni seguimiento continuo del sistema. Se usaron perfiles temporales, fuentes del sistema y servicios simulados, sin abrir la aplicación nativa ni la base de datos real.
- `pnpm test` pasó las 319 pruebas, incluida la nueva de sintaxis de CSS. `pnpm format:check` y `pnpm lint --format=json` pasaron en los 63 archivos de JavaScript. No se modificaron las dependencias, la versión ni los flujos de GitHub.
- Commit local `fix: restore automatic dark palettes for all four color themes (step 2.2.2)`. Esperar autorización para 2.3. Revisar también el impacto de gh-secure descrito a continuación antes de decidir sobre 2.3.1.

### 2026-12-13 · Impacto de gh-secure en el plan

- Se consultó la configuración de GitHub en modo de solo lectura. Están activos el análisis de secretos con protección de envíos, las alertas y actualizaciones de seguridad de Dependabot, la notificación privada de vulnerabilidades y CodeQL predeterminado. Se comprobaron análisis de JavaScript/TypeScript y GitHub Actions en `main`. Mantener los controles de Rust y las pruebas funcionales de 2.3. No se modificaron los ajustes ni los flujos de GitHub.
- La regla de `main` exige una revisión aprobada y conversaciones resueltas. Descarta las aprobaciones obsoletas, no impone comprobaciones de estado y no se aplica obligatoriamente a administradores. Para integrar esta rama, prever una solicitud de integración con revisión. La publicación y la integración siguen fuera del alcance autorizado.
- [El flujo de publicación](../../../.github/workflows/publish.yml) se activa con etiquetas `v*`. Crea la publicación antes del envío directo a `main` con `GITHUB_TOKEN`. Si GitHub rechaza ese envío, la publicación puede quedar disponible con los metadatos del actualizador desfasados. Revisarlo en 2.3.1 antes de otra versión. No se intentó publicar ni enviar cambios.
- Referencias consultadas en la [documentación de gh-secure](https://github.com/GitHubSecurityLab/gh-secure#security-features) y las [reglas de ramas protegidas de GitHub](https://docs.github.com/en/repositories/configuring-branches-and-merges-in-your-repository/managing-protected-branches/about-protected-branches#require-pull-request-reviews-before-merging).

### 2026-12-13 · Paso 2.3 completado

- Autorizado por el usuario. Rama limpia al comenzar en `60e0888`. Se mantienen sin cambios `publish.yml`, `updates/`, las protecciones de GitHub y la versión de la aplicación.
- El único flujo anterior del repositorio era `publish.yml`. Se verificaron los commits de `actions/checkout` v7.0.1 y `pnpm/setup` v3.2.0 y el SHA-256 de actionlint 1.7.12. Las herramientas de validación son temporales.
- `cargo fmt --manifest-path src-tauri/Cargo.toml --all --check` falló en la revisión inicial con Rust 1.99.1 local y 1.100.1 estable instalado en una carpeta temporal. La versión estable señaló 203 diferencias de formato en `db.rs` (137), `dropped_files.rs` (9) y `lib.rs` (57).
- Antes de modificar Rust pasaron las 53 pruebas nativas y Clippy con `--all-targets -- -D warnings`. Tras aplicar `cargo +stable fmt`, los seis archivos Rust coincidieron byte por byte con el resultado del mismo comando en una copia limpia de `60e0888`. Solo cambiaron los tres archivos señalados. Se repitieron rustfmt y Clippy sin errores.
- En la copia limpia se instalaron los 31 paquetes con `pnpm install --frozen-lockfile --ignore-scripts`. Oxfmt y Oxlint pasaron en los 63 archivos y las 319 pruebas de JavaScript pasaron en la copia y en la rama con el código Rust formateado.
- `.github/workflows/ci.yml` pasó actionlint y una comprobación local de la estructura YAML. Se rechazaron ocho variantes incorrectas en memoria, incluidas las que admitían etiquetas, permisos de escritura o ejecución privilegiada en solicitudes externas. Las pruebas de política fueron temporales.
- Las 53 pruebas de Rust volvieron a pasar tras el formato. El commit local `08059ad` contiene exclusivamente los cambios de rustfmt. Una extracción nueva del índice de Git con `core.autocrlf=true` pasó también rustfmt, actionlint y las comprobaciones de estructura YAML.
- El [flujo de CI](../../../.github/workflows/ci.yml) ejecuta JavaScript y Rust por separado en Windows para envíos a ramas y solicitudes de integración, incluidas las de Dependabot. Un nuevo cambio cancela la ejecución anterior de CI de la misma rama o solicitud. Los envíos de etiquetas se excluyen. Se conserva el CodeQL existente.
- El repositorio permite ambas acciones. Están [fijadas por SHA completo](https://docs.github.com/en/actions/reference/security/secure-use), con `contents: read`, sin credenciales persistentes del checkout ni secretos de publicación. La instalación de CI usa el pnpm de `package.json` y Node LTS y omite los scripts de instalación. El trabajo de Rust instala el canal estable con rustfmt y Clippy.
- Comprobación final en la extracción de Windows con Node 26.15.0, pnpm 12.29.0 y Rust 1.100.1. Pasaron los controles de formato y análisis, las 319 pruebas de JavaScript y las 53 de Rust, sin omisiones. Se mantuvieron idénticos los SHA-256 de `publish.yml`, `updates/latest.json`, los dos archivos de bloqueo y los tres manifiestos de versión. Git confirmó que `updates/` no cambió.
- Se ejecutaron localmente los comandos de los dos trabajos. La primera ejecución en GitHub queda pendiente de un envío autorizado de la rama. Cuando se realice, revisar los trabajos JavaScript y Rust, el estado independiente de CodeQL y la ausencia de una ejecución de publicación. No se envió la rama ni se cambiaron los controles obligatorios de `main`.
- Commit local `ci: check JavaScript and Rust on branches and pull requests (step 2.3)`. Esperar autorización para 2.3.1 antes de adaptar la actualización de `updates/latest.json` a la protección de `main`.

### 2026-12-13 · Paso 2.3.1 completado

- Autorizado por el usuario. Rama limpia al comenzar en `f6c1ced`. Trabajar solo en local, sin crear etiquetas, publicaciones ni solicitudes reales y sin modificar los ajustes de GitHub.
- GitHub confirma una revisión obligatoria y conversaciones resueltas en `main`. El permiso [para crear y aprobar solicitudes con GitHub Actions](https://docs.github.com/en/repositories/managing-your-repositorys-settings-and-features/enabling-features-for-your-repository/managing-github-actions-settings-for-a-repository#preventing-github-actions-from-creating-or-approving-pull-requests) está desactivado. Se mantiene la configuración. El bot prepara una rama y el resumen enlaza el formulario que abre una persona.
- El flujo anterior publicaba antes de intentar escribir en `main`. El script original no separaba la preparación de la publicación y las pruebas nuevas fallaron al intentar acceder a las funciones de ambas fases.
- Se modificaron `.github/workflows/publish.yml` y `scripts/update-latest-json.js`. Las nueve primeras pruebas de `test/release_update.test.js` pasaron con archivos ficticios y respuestas simuladas, incluidas una subida parcial, una etiqueta movida, una versión obsoleta y un error de creación de rama. Oxlint y actionlint pasaron.
- El flujo procesa etiquetas `v*` y [solicitudes cerradas por integración](https://docs.github.com/en/actions/reference/workflows-and-actions/events-that-trigger-workflows#running-your-pull_request-workflow-when-a-pull-request-merges) en `main` que cambian `updates/latest.json`. La solicitud debe proceder de `updates/vX.Y.Z` del mismo repositorio. Los envíos directos a `main` y los cierres sin integración no publican. Se comprobó la estructura YAML y el aislamiento de las claves de firma.
- `RELEASE_CHECKLIST.md` documenta los dos trabajos, el enlace para abrir la solicitud, las comprobaciones y la recuperación. El borrador puede dejar un breve intervalo entre la integración del JSON y la disponibilidad del MSI. Comprobar el segundo trabajo antes de anunciar la versión.
- La firma del JSON actual coincide por SHA-256 con la del archivo público de 0.3.0. Al revisar [GitHub CLI 2.106.1](https://github.com/cli/cli/blob/v2.106.1/pkg/cmd/release/edit/edit.go) se comprobó que `gh release edit` solo verifica la etiqueta si se facilita también `--tag`. Dos pruebas detectaron la omisión y las once específicas pasaron tras indicar la misma etiqueta y usar referencias completas.
- El instalador se compila con la CLI de Tauri fijada en el proyecto. El script toma la versión del código etiquetado, conserva la URL de actualización y los tres destinos de Windows y añade `source_commit` y `msi_sha256` para comprobar el origen y la integridad. Se contrastan las huellas SHA-256 del MSI, la firma y el JSON con GitHub antes de proponer la rama y de publicar el borrador.
- Verificación final en Windows. Pasaron `pnpm format:check`, `pnpm lint`, `pnpm test` (330 pruebas, 11 nuevas), actionlint 1.7.12 para ambos flujos y las 53 pruebas de Rust sin conexión. Una prueba adicional en una copia temporal deserializó el JSON real de 0.3.0 y el JSON de prueba con `tauri_plugin_updater::RemoteRelease` 2.14.1. Resolvió las direcciones y firmas de los tres destinos.
- La validación fue local con GitHub simulado y consultas externas de solo lectura. Quedan para el próximo lanzamiento autorizado la compilación firmada, el recorrido de revisión y publicación en GitHub y la instalación desde una versión anterior. No se usaron claves de firma ni se modificaron `updates/`, la versión, las protecciones o la rama `main`.
- Commit local `ci: publish signed updates after the metadata review merges (step 2.3.1)`. Siguiente paso pendiente de autorización, 3.1 para integrar Vite en el frontend y Tauri.

### 2026-12-14 · Paso 3.1 completado

- Autorizado por el usuario. Rama limpia al comenzar en `d865570`, sincronizada con GitHub. La primera [ejecución de CI](https://github.com/MrTech0/Comparetica/actions/runs/49146549631) tras subir los pasos anteriores pasó ambos trabajos.
- Al inicio, `pnpm build:frontend` devolvió `ERR_PNPM_NO_SCRIPT`. Las tres pruebas nuevas en `test/frontend_build.test.js` detectaron que faltaban la conexión al servidor, la compilación previa y la entrada de Vite.
- La primera compilación confirmó que Vite puede empaquetar el HTML, CSS y JavaScript desde `src/` y conservar jsPDF como recurso local. Las nueve pruebas iniciales de compilación y recursos pasaron. Vite avisó de seis módulos importados de forma estática y dinámica a la vez. Se amplió la prueba para detectar advertencias y se confirmó que fallaba.
- [Vite 8.4.3](https://github.com/vitejs/vite/releases/tag/v8.4.3) se publicó el 14 de diciembre a las 09:25 UTC en npm. Se retiró la excepción automática de `pnpm-workspace.yaml`. Una instalación limpia con `--frozen-lockfile` rechazó esa versión con `ERR_PNPM_MINIMUM_RELEASE_AGE_VIOLATION` por no cumplir el plazo de 24 horas.
- Se fijó Vite 8.4.2 como dependencia de desarrollo. La instalación limpia con `pnpm install --frozen-lockfile --ignore-scripts` pasó los controles de pnpm con 47 paquetes y sin cambios en `pnpm-workspace.yaml`. `pnpm audit` no encontró vulnerabilidades conocidas.
- La [configuración de Vite](../../../vite.config.ts) toma `src/` como raíz y `src/assets/lib/` como [directorio de recursos estáticos](https://vite.dev/config/shared-options.html#publicdir). El HTML carga la biblioteca local de PDF antes del módulo de entrada. La prueba de compilación comprueba que la copia de jsPDF es idéntica byte por byte.
- Se sustituyeron las importaciones dinámicas de módulos ya cargados por importaciones estáticas en `app.js`, `csv_importer.js` y las vistas de historial, renovaciones, ajustes y asistente. La compilación quedó sin avisos. `pnpm format:check` y `pnpm lint` pasaron en 66 archivos y las 333 pruebas de JavaScript pasaron en la rama y desde una instalación limpia, incluidas las tres nuevas. Las pruebas de Vite necesitan poder crear su configuración temporal en `node_modules/.vite-temp`.
- En otra copia sin `node_modules/` ni `dist/`, rustfmt, Clippy y las 53 pruebas de Rust pasaron sin conexión. Se mantiene la independencia del trabajo de Rust en CI.
- Se arrancó Tauri en desarrollo con `--no-watch` y una configuración temporal de identificador propio y ventana oculta. WebView2 solicitó la entrada, el acceso y jsPDF a Vite en `127.0.0.1:1420`. La respuesta del servidor incluyó el cliente de Vite. El proceso de prueba se cerró sin utilizar los datos de la instalación normal.
- El comando `pnpm exec tauri build --no-bundle -- --locked` generó el ejecutable optimizado de Windows 0.3.0 con una sola invocación a `pnpm build:frontend`. Los cuatro archivos de `dist/` coincidieron byte por byte con los de la instalación limpia. Se comprobó que Vite rechaza el inicio si el puerto 1420 está ocupado. No se generó un instalador, no se firmó ni se publicó ninguna versión.
- El [README](../../../README.md) distingue entre servidor web, desarrollo de escritorio, compilación web y empaquetado. Se conserva `pnpm build` para `scripts/build.js`. Las entradas de [Tauri](https://v2.tauri.app/start/frontend/vite/) solo llaman a `pnpm dev` y `pnpm build:frontend`. La prueba de compilación de `pnpm test` también se ejecutará en CI.
- Se conservó una copia local en `src-tauri/target/release/comparetica.exe`, excluida de Git. SHA-256 `D66B79D9936382DA16F54E0148F3429DB19806688E5C2F231DFF0BE96BF5572A`. Si falta o cambia la revisión, volver a generar el ejecutable antes de probarlo.
- Commit local `build: integrate Vite with Tauri development and desktop builds (step 3.1)`. Esperar autorización para 3.2 antes de probar imágenes, estilos, navegación, precios y PDF en la aplicación compilada. No se ha enviado este paso a GitHub.

### 2026-12-14 · Paso 3.2 completado

- Autorizado por el usuario. Rama limpia al comenzar en `69f6641`. Se verificó la huella SHA-256 del ejecutable conservado en 3.1.
- Se creó una copia de `69f6641` con las dependencias del lockfile sin red. Tauri compiló en modo `release` con `--no-bundle -- --locked` y solo dos ajustes de prueba, un identificador nuevo y la ventana oculta. Coincidieron por ruta y SHA-256 los cuatro archivos de `dist` con los del paso 3.1.
- Windows y WebView2, con perfil de prueba y carpeta de copias independientes. Se prepararon en la base cifrada un agente y una comparativa ficticios. Se bloquearon las solicitudes web externas y se recargó la interfaz sin caché. Los dos logotipos SVG se decodificaron y las peticiones locales de CSS, JavaScript y jsPDF 4.2.1 devolvieron 200.
- Con las fuentes externas y REE bloqueadas, se pudo iniciar sesión, visitar las nueve secciones, abrir y cancelar una renovación y cambiar el tema y el color. Se comprobó el cambio en los estilos aplicados y el aviso tras los dos intentos de consulta a REE. Sin excepciones de JavaScript.
- Desde Historial se creó y se cerró la vista previa sin peticiones externas. Se comprobó el PDF real de la vista previa con `pdfinfo` y se revisó la página A4 renderizada con `pdftoppm`. Los importes de prueba fueron 720 € actuales, 600 € propuestos y 120 € de ahorro anual. No se usó el diálogo nativo de guardado.
- Al permitir solo la API de REE y pulsar Actualizar, la respuesta real del 14 de diciembre devolvió HTTP 200. Coincidieron los 24 precios horarios y las dos medias calculadas a partir de 24 valores PVPC y 96 mayoristas. Al simular el fallo de la primera petición, la respuesta real del día 13 dio el mismo resultado de verificación y se indicó la fecha anterior.
- Hallazgo previo a Vite en `src/js/views/home.js`. Si fallan las dos consultas, aparece el aviso y se oculta la rejilla, pero la fecha y las medias se quedan en «Cargando…» al arrancar o conservan los últimos valores y la hora de sincronización al reintentar. Se reprodujeron ambos casos. Se propone corregirlo por separado con autorización del usuario.
- En una copia temporal se sustituyó el SVG por un recurso externo y se retiró cada hoja de estilos por separado. La prueba original dejaba pasar los tres casos. Se amplió [la prueba de compilación](../../../test/frontend_build.test.ts) para verificar los scripts, los estilos y ambos logotipos en una sola compilación. Se corrigió la lectura de las comillas simples que Vite conserva dentro del SVG incrustado. Las tres alteraciones fallaron por el motivo esperado y la compilación original pasó las seis comprobaciones.
- Pasaron `pnpm format:check`, `pnpm lint`, `pnpm test` (336 pruebas) y `git diff --check`. Las pruebas de recursos se ejecutan en CI sin consultar servicios externos. La verificación con WebView2 y la API real se hizo localmente. Se retiraron el perfil, la compilación de prueba y sus datos. El ejecutable de 3.1 conserva su SHA-256. No hubo cambios en el código de la aplicación ni en su versión.
- Commit local `test: verify packaged Windows functionality with Vite (step 3.2)`. Esperar autorización para 4.1. La incidencia del panel de precios se puede adelantar como mejora independiente si el usuario lo prefiere.

### 2026-12-14 · Paso 3.2.1 completado

- Autorizado por el usuario tras el hallazgo del paso 3.2. La rama estaba limpia en `58e926a`.
- Se amplió `test/home_market.test.js`. Antes de modificar la vista, `node --test test/home_market.test.js` reprodujo tres fallos. El primer arranque dejaba «Cargando…», una actualización sin conexión conservaba la media anterior y dos pulsaciones seguidas lanzaban consultas simultáneas. Las dos pruebas previas y el caso de respaldo de ayer pasaron.
- Se modificaron `src/js/views/home.js` y `src/index.html`. La vista limpia las cifras, la fecha, la sincronización y la rejilla al actualizar. Si fallan las dos peticiones indica «No disponible». El botón queda desactivado solo durante la consulta. La etiqueta de ayer describe el día consultado sin presuponer la causa del fallo. Los mensajes de carga y error tienen los roles de estado y alerta.
- Las seis pruebas iniciales del panel pasaron. Se desdobló la prueba del respaldo para cubrir los dos cambios de hora en Madrid. En una copia temporal que volvía a restar 24 horas, la consulta del 30 de marzo a las 00:15 retrocedió al día 28 y la del 25 de octubre a las 23:30 repitió el día 25. Con el día natural anterior, la fecha mostrada coincide con la solicitada. Pasaron los siete casos con `TZ=Europe/Madrid` y `TZ=UTC`.
- Pasaron `pnpm format:check`, `pnpm lint`, `pnpm test` (341 pruebas, cinco nuevas) y `git diff --check`.
- En la primera compilación con perfil aislado de WebView2 se verificaron el arranque sin red, los precios reales de REE, la pérdida de conexión y la recuperación con el día anterior. Al revisar la pantalla se observó que el título fijo conservaba «Hoy» y que el encabezado del desglose aparecía sin datos.
- Se retiró «Hoy» del título inicial en `src/index.html` y de la navegación en `src/js/app.js`. Las pruebas de visibilidad del desglose se ampliaron a su cabecera. Fallaron cuatro casos antes de ocultar el grupo completo desde `src/js/views/home.js`. Tras el ajuste pasaron otra vez las siete pruebas en Madrid y UTC, las 341 de la suite y los controles de formato y análisis.
- Verificación final con la compilación optimizada de Tauri 0.3.0 sin instalador, identificador temporal y ventana oculta. En WebView2 a 800 × 600 se simularon cortes de las peticiones externas al arrancar y tras mostrar precios. No quedaron importes, horas ni fecha de una consulta anterior. El botón volvió a habilitarse y se pudo cambiar de sección durante la espera. Una segunda pulsación durante la consulta no generó otra petición.
- Al restaurar el acceso a la API de REE se contrastaron los 24 precios horarios y las dos medias con los 24 registros PVPC y los 96 mayoristas del 14 de diciembre. Se repitió la comprobación con la respuesta real del día 13 tras simular un fallo en la primera petición. Se revisó visualmente el panel en ambos estados, sin datos y con precios de ayer. Sin excepciones de JavaScript. Se retiraron el perfil de prueba y la compilación temporal.
- Commit local `fix: clear stale energy prices when market requests fail (step 3.2.1)`. Siguiente paso pendiente de autorización, 4.1 para permitir JavaScript y TypeScript y comprobar los tipos en CI. Los pasos 3.1, 3.2 y 3.2.1 siguen en local.

### 2026-12-14 · Paso 4.1 completado

- Autorizado por el usuario. Rama limpia al comenzar en `1de38a2`. Se mantiene el código de negocio en JavaScript durante este paso.
- `pnpm run typecheck` falló inicialmente con `ERR_PNPM_NO_SCRIPT`. En una copia de `1de38a2` se instaló [TypeScript 7.0.2](https://github.com/microsoft/TypeScript/releases/tag/v7.0.2), la versión estable indicada por npm. Se respetaron las políticas de pnpm y se desactivaron los scripts de instalación.
- La configuración de prueba incluyó los 25 módulos de `src/js`. Al forzar `--checkJs` globalmente aparecieron 1.940 diagnósticos en 24 archivos, entre ellos accesos al DOM sin tipos específicos o comprobaciones de nulidad. Es una medida del trabajo de tipado pendiente. El módulo `utils/validators.js` ya pasó esta prueba con su JSDoc actual.
- Se fijó TypeScript como dependencia de desarrollo en `package.json` y `pnpm-lock.yaml`. [tsconfig.json](../../../tsconfig.json) admite la [convivencia de JavaScript y TypeScript](https://www.typescriptlang.org/tsconfig/allowJs.html) en `src/js`. El modo estricto se aplica desde el inicio a TypeScript y al JavaScript que active `// @ts-check`, por ahora `src/js/utils/validators.js`. Solo se añadió la directiva al archivo. La migración de sus funciones corresponde al paso 5.1.
- En la copia temporal, `pnpm typecheck` aceptó importaciones en ambos sentidos y conservó todos los archivos de `src/`. Se provocaron por separado cuatro diagnósticos TS2322, en la asignación del resultado de una función de JavaScript en TypeScript, en el uso de una exportación de TypeScript en JavaScript, en el propio módulo con la directiva y al asignar `null` a un número. Cada error hizo fallar el comando y al corregirlos volvió a pasar.
- [CI](../../../.github/workflows/ci.yml) ejecuta `pnpm typecheck` entre Oxlint y las pruebas. Se mantuvo el nombre del trabajo JavaScript. La prueba de comandos de Tauri en `test/runtime_assets.test.js` ignoraba una llamada inexistente en un archivo `.ts` temporal. Al ampliar el filtro la detectó y las seis pruebas de recursos pasaron sin esa llamada. Ambos flujos pasaron actionlint 1.7.12.
- El [README](../../../README.md) explica el alcance de la comprobación y el uso de `pnpm exec tsc --watch`. En la rama y en una copia limpia con `pnpm install --frozen-lockfile --ignore-scripts` pasaron Oxfmt, Oxlint, `pnpm typecheck` y las 341 pruebas. `pnpm audit` no encontró vulnerabilidades conocidas.
- La copia limpia también superó la prueba de errores deliberados. Vite empaquetó un módulo de JavaScript que importaba uno de TypeScript y este llamaba al validador real de JavaScript. Node ejecutó esa cadena con el resultado esperado. Antes de insertar el ejemplo y tras retirarlo, los cuatro archivos generados por `pnpm build:frontend` coincidieron por ruta y SHA-256 con los de `1de38a2`.
- Se retiraron las copias temporales. No se modificaron el backend, la publicación, la versión ni los metadatos de actualización. Las comprobaciones del frontend y de los flujos se hicieron localmente. La ejecución en GitHub queda pendiente del próximo envío autorizado.
- Commit local `build: enable gradual TypeScript checks for the frontend (step 4.1)`. Esperar autorización para 5.1 antes de tipar clientes, puntos de suministro, tarifas y validadores.

### 2026-12-14 · Paso 5.1 completado

- Autorizado por el usuario. Rama limpia al comenzar en `bcc134e`. El motor de cálculo y la migración de las vistas quedan para sus pasos respectivos.
- Se extrajo `bcc134e` en una copia temporal. Antes de migrar pasaron `pnpm typecheck` y las 52 pruebas de identificadores, comparador y renovaciones. El esquema y las consultas distinguen clientes completos, resultados de búsqueda, energía física (`LUZ` o `GAS`), la etiqueta de renovación y los peajes de cada tipo de tarifa.
- En `test/cups_validation.test.js` se añadieron cuatro casos de documentos. Falló el que demostró que `validateNIE` aceptaba un DNI válido si se llamaba directamente. El formulario usa `isValidSpanishId`, que ya distingue esos documentos.
- Se probó antes del cambio una renovación antigua `DUAL` vinculada a un punto de gas. La vista recuperó la energía del punto. Se sustituyeron tres simulaciones del archivo de pruebas por las funciones de producción. Las primeras comprobaciones de tipos fallaron por las respuestas genéricas `Object` de `db.js` y la ausencia del módulo de suministros.
- Se migraron los [validadores](../../../src/js/utils/validators.ts) y se añadieron los [tipos de clientes, suministros y tarifas](../../../src/js/domain/). El comparador y las renovaciones comparten la normalización y la verificación de CUPS y energía. El formulario de clientes valida los puntos antes de guardar. Se enlazaron las firmas de `db.js` con los tipos mediante JSDoc. `test-support/types/domain.ts` se comprueba dentro de `pnpm typecheck`.
- Pasaron las 59 pruebas específicas, `pnpm typecheck` y Oxlint.
- Las seis funciones de validación y normalización se ejecutaron con 79.222 entradas sintéticas en ambas revisiones. En 475.332 comparaciones solo difirieron las 301 llamadas directas a `validateNIE` con un DNI válido. `isValidSpanishId` siguió aceptando esos DNI.
- En la copia limpia se provocaron siete errores de tipo, dos intercambios de tarifas de luz y gas, dos peajes cruzados, un suministro `DUAL`, un identificador de cliente de texto y un estado de cliente desconocido. La comprobación rechazó los siete. Tras retirar la prueba temporal pasaron Oxfmt, Oxlint, TypeScript y las 348 pruebas de comportamiento, siete más que en 4.1.
- Se actualizó el [README](../../../README.md). En la rama pasaron también `pnpm format:check`, `pnpm lint`, `pnpm typecheck`, `pnpm test` (348 de 348) y `git diff --cached --check`. Los 14 archivos de código, pruebas, configuración y README de la copia coincidieron con los objetos del índice de Git. La diferencia de finales de línea de `tsconfig.json` entre la copia de Windows y la rama se comprobó por separado.
- Se compiló la aplicación de Windows con Tauri, `--no-bundle -- --locked` y un identificador de prueba. En WebView2 sin conexión se comprobaron los campos obligatorios y el rechazo de un DNI erróneo, del segundo CUPS inválido y de una energía vacía sin guardar datos parciales. Se registró un cliente ficticio con un NIE y dos puntos. La ficha y los puntos persistieron tras reabrir la aplicación. Al cambiar de energía en el comparador y las renovaciones solo se ofreció el CUPS correspondiente. Las dos tarifas de luz (2.0TD y 3.0TD) y las seis de gas (RL.1 a RL.6) se mostraron por separado.
- Se eliminaron la compilación, el perfil aislado y las copias temporales. No se modificaron las consultas SQL, el esquema, el motor de cálculo ni la versión. Los tipos de las consultas describen los resultados esperados y no validan por sí mismos las filas recibidas en ejecución.
- Commit local `refactor: type clients, supply points, tariffs and validators (step 5.1)`. Esperar autorización para 5.2 antes de migrar el motor de cálculo.

### 2026-12-14 · Paso 5.2 completado

- Autorizado por el usuario. Rama limpia al comenzar en `d7d40c6`.
- Antes de editar el motor se extrajo el índice de `d7d40c6` en una copia temporal. Pasaron las 31 pruebas de `test/calculator.test.js` y `test/calculator_supplies.test.js`. Se registraron 27.300 resultados de referencia con datos sintéticos, incluidos 6.000 por cada una de las cuatro vías de facturación (2.0TD, 3.0TD automática y directa, y gas), 300 de formato y 3.000 de comisiones. La vista del comparador resuelve las comisiones por consumo y potencia.
- Se añadieron tres pruebas de regresión de luz y se reforzaron las dos del comparador para comprobar importes anuales, ahorro y comisión con tramos coincidentes. Pasaron las 34 pruebas sobre el código anterior. La nueva prueba de tipos falló con las firmas JavaScript, entre otros motivos por el resultado genérico `Object`, el precio nulo y la aceptación de una entrada incompleta en la función directa de 3.0TD.
- Se migró el [motor](../../../src/js/calculator.ts) y se actualizaron las importaciones del comparador, tarifas, PDF y pruebas. Los parámetros distinguen los periodos de 2.0TD y 3.0TD, los términos del gas y los precios opcionales de la factura actual. El resultado tipado separa el desglose del periodo y la proyección anual. La comisión sigue calculándose en la vista.
- Pasaron `pnpm typecheck` con [las pruebas de tipos](../../../test-support/types/calculator.ts) y las 34 pruebas específicas. Coincidieron los 27.300 resultados con `d7d40c6` mediante igualdad estricta de todos los campos, sin margen de redondeo. La comparación temporal usó semilla 52026, periodos de 1 a 366 días, los seis peajes de gas, impuestos, excedentes, bono social, conceptos opcionales, reactiva, precios nulos y límites de tramos. Se verificó la equivalencia del comportamiento, sin revisar la normativa fiscal.
- Se extrajo el cálculo común de ambos peajes eléctricos en `calculateLightTotals`. TypeScript señaló que los tipos debían exigir ambos totales, resuelto con `TotalesLuz`. Tras la extracción volvieron a pasar las 34 pruebas, Oxlint y TypeScript. Se repitieron las 27.300 comparaciones y coincidieron también las representaciones JSON, incluido el orden de los campos. Se documentó la comprobación en el [README](../../../README.md).
- En la rama pasaron `pnpm format:check`, `pnpm lint`, `pnpm typecheck`, `pnpm test` (351 de 351, tres más que en 5.1) y `git diff --cached --check`. Se prepararon únicamente los archivos de 5.2.
- La copia extraída del índice se instaló con `pnpm install --offline --frozen-lockfile --ignore-scripts`. Los ocho archivos de código, pruebas y README coincidieron con el índice. Pasaron de nuevo los controles y las 351 pruebas. En una copia temporal de la prueba de tipos, al retirar `@ts-expect-error`, se obtuvieron los siete diagnósticos previstos por tarifas cruzadas, periodos incompatibles, consumo de texto y acceso a un periodo inexistente.
- Tauri compiló la aplicación para Windows con `--no-bundle -- --locked` y un identificador de prueba independiente. El perfil, la base de datos y el directorio de copias de seguridad de la prueba se aislaron de los datos habituales.
- En WebView2 sin conexión se seleccionó un cliente ficticio con dos suministros y se calcularon tres facturas. Los importes de coste actual, oferta y ahorro coincidieron con el motor anterior en pantalla y en el contenido de los tres PDF de vista previa. Se verificaron también las comisiones del comparador, 25 € para RL.1, 25 € para 2.0TD y 42 € para 3.0TD. Hubo cero excepciones y cinco avisos por la desconexión simulada.
- La prueba de escritorio se adaptó a los selectores visibles y al estado activo del diálogo. La política de seguridad bloqueó una lectura adicional mediante `fetch` que hacía la prueba. Se verificaron los PDF al generarse y su enlace al visor sin cambiar esa política.
- Ejemplo de redondeo conservado en 2.0TD. Con los importes sin redondear, 1.035,064561… € menos 577,606571… € dan 457,46 € de ahorro. Restar los importes ya mostrados (1.035,06 € y 577,61 €) daría 457,45 €.
- Se retiraron el perfil de pruebas, los datos ficticios, las copias temporales y la compilación. Se mantienen los tipos impositivos y las fórmulas anteriores, la base de datos y la versión `0.3.0`.
- Commit local `refactor: migrate the billing engine to TypeScript (step 5.2)`. Esperar autorización para 5.3 antes de tipar los estados de comparativas, contratos y cobros.

### 2026-12-14 · Paso 5.3 completado

- Autorizado por el usuario. Rama limpia al comenzar en `e884521`.
- Se extrajo `e884521` en una copia temporal. Antes del cambio pasaron `pnpm typecheck` y las 74 pruebas de persistencia, bloqueos del historial, correo y búsqueda. La interfaz solo deja tramitar contratos de comparativas aceptadas y bloquea los firmados. `updateComparativaContrato` únicamente filtraba por identificador. La cancelación de la renovación recién iniciada debe seguir devolviendo el contrato a «En trámite».
- Se reprodujeron cinco fallos sobre la versión anterior en SQLite. El guardado aceptó un estado de otra categoría, firmó comparativas pendientes o rechazadas, permitió modificar un contrato firmado y comunicó éxito ante un identificador inexistente. Las pruebas de tipos fallaron por el resultado genérico `Object` y los parámetros `string`.
- Se migró el [módulo de estados](../../../src/js/comparison_status.ts) a TypeScript. Las firmas de lectura, aceptación, tramitación y cobro de [db.js](../../../src/js/db.ts) y la caché del [historial](../../../src/js/views/history.ts) usan los tipos de la comparativa. Los estados de destino se comprueban también al guardar desde JavaScript. La edición ordinaria exige una comparativa aceptada cuyo contrato aún no esté firmado. La operación separada para cancelar la renovación solo devuelve a «En trámite» una firma con cobro pendiente.
- Se ampliaron [las pruebas de tipos](../../../test-support/types/domain.ts), [SQLite](../../../test/comparison_status_persistence.test.ts) y [la vista](../../../test/history_status_lock.test.ts). Las combinaciones históricas que la aplicación ya no permite escribir se preparan como filas de prueba. Pasaron `pnpm typecheck` y las 83 pruebas específicas. Se cerró y abrió el archivo SQLite para comprobar el plazo de 4.999 y 5.000 ms, la firma y la fecha de cobro. La vista recupera el estado guardado si falla la cancelación.
- Se reprodujeron dos conflictos con una firma posterior a la apertura del selector de contrato o del diálogo de scoring. El historial ahora recarga la fila tras el conflicto y evita el recálculo. Se probó también que un estado de cobro desconocido no se sobrescribe. Pasaron las 86 pruebas específicas.
- En una matriz temporal de 288 combinaciones (3 estados de comparativa, 4 de contrato, 2 de cobro y 12 fechas), las 576 decisiones de bloqueo y cobro coincidieron con `e884521`. Se probaron 2.304 escrituras en SQLite. Se aplicaron correctamente 408 y se rechazaron 1.896 conservando la fila completa.
- En la rama y en la copia limpia instalada con `pnpm install --offline --frozen-lockfile --ignore-scripts` pasaron Oxfmt, Oxlint, TypeScript y las 363 pruebas de comportamiento, 12 más que en 5.2. Pasó `git diff --cached --check`. Los ocho archivos de código, pruebas y README de la copia coincidieron con el índice.
- TypeScript rechazó ocho ejemplos incorrectos en una prueba temporal de las firmas de escritura, los estados leídos y la combinación del bloqueo con su motivo y plazo.
- Se compiló la aplicación de Windows con Tauri, `--no-bundle -- --locked` y un identificador de prueba independiente. En WebView2 sin conexión se trabajó con un cliente ficticio, dos puntos y tres comparativas. Al cancelar la primera renovación, el contrato volvió a «En trámite», la aceptación siguió bloqueada y no se creó la renovación. Se volvió a firmar, se guardó una renovación y se cobró la comisión. Se comprobó el bloqueo de un rechazo al vencer los cinco segundos y se guardó el motivo de un rechazo por scoring en otra comparativa.
- Tras cerrar la sesión y volver a ejecutar la aplicación con el mismo perfil cifrado, coincidieron la pantalla y los datos de las tres comparativas, incluidos el bloqueo de la firma y del cobro, la fecha de cobro, el motivo de scoring y la renovación guardada. En ambos recorridos hubo cero excepciones y cinco avisos debidos a la desconexión simulada.
- Se actualizó el [README](../../../README.md) y se eliminaron la compilación, las copias temporales y el perfil de prueba. Los controles se aplican en las funciones de guardado de la aplicación. Se conservan el esquema de SQLite, los datos históricos y la versión `0.3.0`.
- Commit local `fix: type and enforce comparison, contract and collection states (step 5.3)`. Esperar autorización para 6.1 antes de tipar los comandos y eventos de Tauri y contrastarlos con Rust.

### 2026-12-14 · Paso 6.1 completado

- Autorizado por el usuario. Rama limpia y sincronizada al comenzar en `aa0dcfa`.
- La [CI de `aa0dcfa`](https://github.com/MrTech0/Comparetica/actions/runs/49337028079) terminó correctamente en JavaScript y Rust. Pasaron `pnpm typecheck` y las 49 pruebas iniciales de `ipc_and_ui` y `runtime_assets`.
- Se encontraron 30 comandos en `generate_handler!` de `src-tauri/src/lib.rs`. El código local de Tauri 2.13.0 de `Cargo.lock` define cuatro eventos nativos de arrastre. La zona de carga también se suscribía al evento antiguo `tauri://file-drop`. Los eventos internos de `events.js` se despachan en el navegador y no pasan por este puente.
- Antes de migrar, falló la nueva prueba de arrastre porque se registraba también `tauri://file-drop`. El puente original dejó pasar los diez ejemplos de llamadas o resultados incorrectos de la prueba de tipos. TypeScript tampoco podía deducir las respuestas del estado de la base, la importación, la información de la aplicación y las escrituras.
- Se generaron [las declaraciones](../../../src/js/tauri_commands.ts) a partir de las 30 firmas registradas y tres estructuras de Rust mediante [el generador](../../../scripts/tauri-contract.ts). Los argumentos externos usan camelCase y los campos de Serde conservan sus nombres. El estado, la ventana y el manejador de Tauri los inyecta el backend. Las cuatro respuestas construidas con `serde_json::Value` se describen por separado.
- Se migraron [el puente](../../../src/js/ipc.ts) y [la zona de carga](../../../src/js/utils/file_drop.ts), se actualizaron las importaciones y las firmas de acceso nativo en `db.js`. Se retiró `tauri://file-drop` y se ignoran rutas ausentes o mal formadas. Se conserva el arrastre del navegador.
- Pasaron las 56 pruebas de `ipc_and_ui` y `runtime_assets`, TypeScript y Oxlint. Se corrigió una referencia a `window` en la prueba de Node. El analizador de Vite permite revisar las llamadas a `invoke` de JavaScript y TypeScript sin usar una API experimental de Node. La prueba contrasta nombres, claves obligatorias y opcionales y el archivo de tipos generado.
- En la rama y en la copia extraída del índice con `pnpm install --offline --frozen-lockfile --ignore-scripts` pasaron Oxfmt, Oxlint, TypeScript y las 370 pruebas, siete más que en 5.3. Pasó `git diff --cached --check`. Los 17 archivos nuevos o actualizados de código, pruebas y README coincidieron con el índice. La regeneración de las declaraciones reprodujo su contenido.
- En la copia temporal, TypeScript rechazó por separado los diez usos incorrectos de [la prueba de tipos](../../../test-support/types/ipc.ts). Se detectaron siete alteraciones simuladas en memoria, incluidos un argumento renombrado, cambios de tipo y opcionalidad, un comando retirado, un nombre sin implementar y un tipo desconocido.
- Se probaron los 30 comandos con un puente simulado y 38 combinaciones de argumentos, incluidos valores nulos y ausentes. Para cada combinación se comprobó una respuesta correcta y un rechazo.
- Se compiló la aplicación de Windows con `pnpm exec tauri build --config <perfil-temporal> --no-bundle -- --locked`. En WebView2 se comprobaron 17 comandos reales con datos ficticios. Se verificaron la apertura y el bloqueo de la base cifrada, las importaciones, los errores de argumentos, los ajustes, el logotipo y las cuatro respuestas JSON descritas manualmente. Si cambia la estructura de estas respuestas habrá que revisar `jsonResponses` en el generador.
- Los otros 13 comandos se cubrieron mediante simulación. Se emitieron los cuatro eventos de arrastre con la API de Tauri y se comprobó que al cancelar cada suscripción cesaban las notificaciones. Queda como prueba opcional arrastrar físicamente un archivo desde el Explorador de Windows.
- Se actualizó el [README](../../../README.md) y se retiraron el perfil temporal, los datos ficticios y la compilación. Se mantienen Rust, el esquema de base de datos, las dependencias y la versión `0.3.0`.
- Commit local `refactor: type Tauri commands and native events (step 6.1)`. Esperar autorización para 6.2 antes de separar el acceso a datos por entidad y extraer consultas SQL de las vistas.

### 2026-12-14 · Paso 6.2 completado

- Paso autorizado. Rama limpia al comenzar en `3039459`, con el paso 6.1 guardado localmente y pendiente de envío.
- Se localizaron tres consultas de renovaciones en las vistas. Las cinco pruebas nuevas de SQLite en memoria fallaron antes de la extracción. Faltaban las operaciones de renovaciones y de guardado conjunto de fichas. Un fallo en el segundo suministro dejó una lista parcial y un borrado de cliente rechazado eliminó parte de su historial.
- Dos pruebas nuevas de Rust con copias de las [muestras antiguas](../../../src-tauri/tests/fixtures/rusqlite-0.32.1/) reprodujeron cambios rechazados que seguían visibles en memoria al impedir la escritura de `.enc.tmp`. Afectaba tanto a una escritura simple como a las importaciones de clientes y renovaciones. Pasaron los dos controles previos de migración y restauración fallidas.
- Se reprodujeron dos fallos adicionales. Una importación ignoraba errores al insertar suministros y la vía de lectura permitía una escritura. En [Rust](../../../src-tauri/src/db.rs), la conexión activa se conserva hasta que la transacción de la copia en memoria y la sustitución del archivo cifrado hayan terminado. Se propagan los errores de los suministros y se exige una consulta de lectura para `db_select`.
- El nuevo comando `db_execute_batch` recibe sentencias parametrizadas en una sola llamada y las guarda juntas. Se regeneró el contrato TypeScript. Pasaron las siete pruebas de Rust de fallos de escritura, reintento, restricciones, migración y restauración.
- Se reprodujeron fallos al interrumpir la purga y el vaciado de tablas en SQLite en memoria. Ahora ambas operaciones agrupan sus sentencias. Se conservaron los plazos y criterios de retención originales.
- [La API de datos](../../../src/js/db.ts) reúne las funciones de [los módulos por entidad](../../../src/js/data/). Las vistas solicitan operaciones con datos. Ya no contienen SQL. El guardado del formulario de cliente incluye la ficha, los puntos y el cambio de estado en una transacción. También se agrupan la sincronización de puntos y el borrado de la ficha con su historial.
- Pasaron las 85 pruebas específicas y las 377 de la suite completa, incluidas las siete [pruebas nuevas con SQLite](../../../test/data_access.test.ts). Pasaron Oxfmt, Oxlint, TypeScript y `pnpm build:frontend`.
- Se añadieron dos pruebas de reintento tras reproducir una transición parcial a inactivo y la asignación del comercial predeterminado cuando fallaba el alta del solicitado. La transición se guarda con una única actualización que excluye las fichas bloqueadas. Si falla el alta de un agente, se interrumpe la importación. Los agentes ya guardados en llamadas previas se conservan.
- Pasaron las 24 pruebas específicas de clientes, acceso a datos e importación. Se simplificó la inserción de suministros durante la importación de clientes. Tras el cambio pasaron `cargo +stable fmt`, Clippy con `-D warnings` y las 58 pruebas de Rust. En la copia limpia del índice, instalada con `pnpm install --offline --frozen-lockfile --ignore-scripts`, coincidieron los 26 archivos de aplicación, documentación y pruebas con el índice. Pasaron Oxfmt, Oxlint, TypeScript y las 379 pruebas de JavaScript.
- Se revisaron las diez vistas con el analizador de Vite. Ninguna contiene consultas SQL ni importa `getDb`. Las 61 funciones que exportaba `db.js` siguen disponibles. Se añadieron las tres operaciones de renovaciones y el guardado conjunto de cliente y puntos. En la rama se repitieron Oxfmt, Oxlint, TypeScript, la compilación web y las 379 pruebas correctamente.
- Se compiló la aplicación de Windows con `pnpm exec tauri build --config <perfil-temporal> --no-bundle -- --locked` en la copia limpia. Un identificador separado aisló los datos de prueba. En WebView2 se leyeron el cliente y la tarifa de gas de la muestra cifrada antigua. Se probaron alta, edición, CIF duplicado, dos puntos de suministro e importación con alta, omisión y actualización sin duplicar puntos.
- Tras esperar a que acabasen las escrituras automáticas del arranque y usar una carpeta temporal de WebView2 por ejecución, se probó la interfaz compilada. Se impidió crear el archivo temporal de persistencia durante la edición de un cliente, el alta de una renovación y su confirmación. Funcionaron los tres reintentos, sin duplicados. Se comprobaron los datos tras volver a entrar. Sin excepciones de página. Los avisos finales correspondían a la desconexión de la red y a los fallos provocados.
- Hallazgo para 7.3. Con la configuración inicial, una renovación con vencimiento el 25 de octubre de 2027 figuraba como «Renovado» en la tabla el 14 de diciembre de 2026 aun estando «Pendiente» en SQLite. El criterio `diffDays > thresholds.radar` ya existía en `3039459`. Revisar la presentación y los filtros al trabajar en renovaciones.
- Se actualizó el [README](../../../README.md). El guardado necesita memoria temporal proporcional al tamaño de la base. No se midió el rendimiento con bases grandes. El formato cifrado, el esquema, las dependencias y la versión `0.3.0` se mantienen. Se retiraron el perfil de prueba, los datos ficticios y la compilación temporal.
- Commit local `refactor: isolate data access and recover failed writes (step 6.2)`. Los pasos 6.1 y 6.2 quedan pendientes de envío a GitHub. Esperar autorización para 7.1 antes de separar el comparador.

### 2026-12-14 a 2026-12-15 · Paso 7.1 completado

- Paso autorizado. Rama limpia al comenzar en `b91e094`. Los pasos 6.1 y 6.2 están guardados localmente.
- Pasaron las 77 pruebas iniciales de suministros, cálculo y estados del historial. El botón de rechazo buscaba un enlace inexistente y usaba la primera comparativa del mismo CUPS. Los nombres de los campos al restaurar la factura diferían de los guardados y faltaban precios unitarios.
- Antes de editar la aplicación fallaron seis pruebas nuevas. Cubren la navegación y la factura elegida, el consentimiento por cliente, los seis periodos de 3.0TD, las facturas incompletas, la retirada del consentimiento durante una consulta y los campos de excedentes ocultos. Pasaron las 18 pruebas previas de la vista.
- Se separaron el formulario, los suministros, la comparación de tarifas en TypeScript, las tarjetas de resultados y los diálogos. Las pruebas importan los módulos reales y comprueban los importes enviados al historial en lugar de consultar una variable global. Pasaron las 24 pruebas del comparador y TypeScript. El primer control general se detuvo porque Oxlint detectó dos importaciones desde el motor en `offers.ts`.
- Se unificaron las importaciones del motor. También se reprodujo la falta de validación de los campos marcados como obligatorios en gas y la asignación de precio cero a un período antiguo sin consumo. Se corrigieron ambos casos y se probaron luz 2.0TD, el orden de las ofertas actuales y el suministro de una comparativa antigua DUAL. Pasaron las 28 pruebas del comparador, Oxlint y TypeScript.
- 15 de diciembre de 2026. Se reanudó el paso en `b91e094` con los cinco módulos y las pruebas en disco. La interrupción había ocurrido antes de actualizar el README, preparar los archivos y empezar la compilación aislada.
- En la rama y en una copia limpia del índice pasaron `pnpm format:check`, `pnpm lint`, `pnpm typecheck` y `pnpm test` (389 de 389 en ambas). Pasó `pnpm build:frontend`. Se verificaron los nueve archivos de la aplicación, pruebas y README contra el índice. La copia se instaló con `pnpm install --offline --frozen-lockfile --ignore-scripts`. Compiló con `pnpm exec tauri build --config <perfil temporal> --no-bundle -- --locked` en Windows.
- La aplicación de Windows leyó la base cifrada de prueba con un identificador aislado. En WebView2 se guardaron dos comparativas de gas para el mismo CUPS, de 300 y 850 kWh. Tras aceptar y rechazar la primera por scoring se recuperaron sus tres ofertas y 517,69 € anuales. Al retirar el consentimiento, la segunda exigió confirmación antes de recalcular los 1.184,39 €. Se conservaron ambos motivos de rechazo sin crear filas nuevas. Sin excepciones. Los avisos de red procedían de bloquear el acceso al mercado desde la prueba.
- En la prueba adicional de Windows se introdujo un alquiler de contador negativo en gas y se cambió a luz. WebView2 seguía validando el campo oculto. Una prueba nueva falló por ese motivo y las otras 28 pasaron. Ahora `form.js` desactiva los controles ocultos y conserva lo escrito para revisarlo al volver. Tras el cambio pasaron las 29 pruebas del comparador, formato, Oxlint, TypeScript, la compilación web y las 390 pruebas en la rama.
- Se actualizó la copia de prueba desde el índice y se volvieron a verificar los nueve archivos. Pasaron de nuevo la compilación de Windows, Oxfmt, Oxlint, TypeScript y las 390 pruebas. WebView2 permitió el cambio de gas a luz con el dato de gas inválido. Se calcularon 2.0TD y 3.0TD. Tras el rechazo de la 3.0TD se recuperaron los seis períodos, el precio diario de potencia, la compensación de excedentes y los 5.937,33 € anuales, sin guardar un duplicado. Se repitieron correctamente ambos casos de gas.
- Al recargar WebView2 durante el arranque se produjeron dos avisos de comunicación con Tauri. Se repitieron las pruebas de luz y gas tras esperar al arranque. No hubo excepciones de página y solo se registraron avisos por la desconexión de la red durante las pruebas. Se retiraron el perfil ficticio y la compilación temporal.
- El [coordinador](../../../src/js/views/calculator_view.ts) utiliza [cinco módulos](../../../src/js/views/calculator/). Se ajustaron los campos obligatorios en [el formulario HTML](../../../src/index.html), se añadieron once [pruebas del comparador](../../../test/calculator_supplies.test.ts) y se documentó la recuperación de facturas en el [README](../../../README.md). Si no es posible deducir el precio de una factura antigua, se pide revisarla. El consentimiento no se guarda en el historial ni se traslada a otro cliente.
- No se modificaron Rust, el esquema de datos, las dependencias ni la versión `0.3.0`. No se repitió la suite de Rust. Commit local `refactor: separate calculator modules and restore rejected comparisons (step 7.1)`. Los pasos 6.1, 6.2 y 7.1 quedan pendientes de envío a GitHub. Esperar autorización antes de iniciar el paso 7.2.

### 2026-12-15 · Paso 7.2 completado

- Paso autorizado. Rama limpia al comenzar en `698beb7`. Los pasos 6.1, 6.2 y 7.1 están guardados localmente.
- Pasaron las 98 pruebas de partida de historial, estados, persistencia e identidad de empresa. De ocho pruebas nuevas, siete fallaron antes de editar la aplicación. Se reprodujeron destinatarios duplicados por nombre, un borrado tras aceptación, comisiones nulas, respuestas de carga desordenadas, totales antiguos incorrectos y dos borradores por doble clic.
- Pasaron las 44 pruebas de persistencia e identidad de empresa. `getComparativas` resuelve el correo por `clientId`. Si no hay identificador, solo utiliza un nombre único. SQLite impide borrar una comparativa que se ha aceptado desde la última lectura. No se modificó el esquema.
- El [coordinador](../../../src/js/views/history.ts) delega en [siete módulos](../../../src/js/views/history/). La selección, el orden y los totales se calculan en TypeScript. La interfaz mantiene separados los filtros, la tabla, los controles de fila, las acciones, los diálogos y los informes. Las pruebas de estado y correo importan la vista real. Una prueba adicional de jsPDF detectó que un informe antiguo sin período no podía generar el adjunto. Ahora se muestran los totales guardados y se indica cuándo faltan datos, sin reconstruir el desglose con porcentajes arbitrarios. Se evita preparar dos borradores por doble clic.
- Pasaron las 107 pruebas específicas y las 399 de la suite en la rama, además de `pnpm format:check`, `pnpm lint`, `pnpm typecheck` y `pnpm build:frontend`.
- En la revisión se añadieron cinco pruebas de recarga durante el guardado de un contrato, cobro ya registrado, fechas desconocidas, tarifa incompleta e informe de luz. Fallaron la lectura anterior a una escritura y la comercializadora ausente en una tarifa parcial. Se corrigieron y pasaron las 112 pruebas específicas. Se actualizó el [README](../../../README.md).
- Se extrajo el índice a una carpeta temporal con `git checkout-index` y se instaló con `pnpm install --offline --frozen-lockfile --ignore-scripts`. Coincidieron con el índice los 16 archivos de la aplicación, pruebas y README. En la copia y en la rama pasaron Oxfmt, Oxlint, TypeScript y las 404 pruebas. Pasó la compilación web en la rama.
- Se compiló la copia con `pnpm exec tauri build --config <perfil temporal> --no-bundle -- --locked`. En Windows se utilizó un perfil aislado con la base cifrada de prueba de rusqlite 0.32.1. El primer intento de preparar los datos desde Node necesitaba `localStorage`. Se repitió con la identidad de empresa ficticia incluida en cada comparativa como hace el comparador.
- WebView2 mostró cuatro filas con dos fichas homónimas. Se comprobaron búsqueda sin tildes, orden por fecha, ahorro y comisión, filtros de estado, contrato, cobro y suministro, bloqueo del borrado tras aceptación, registro de cobro y comisión acumulada. Se validaron la aceptación, el paso a «En trámite» y el rechazo por scoring con motivo. Tras reabrir la base se conservaron el cobro, la fecha y el motivo. También se probaron la cancelación tras una firma, el bloqueo de la decisión tras cinco segundos y la cancelación del borrado.
- Se interceptó únicamente la apertura del gestor de correo en la prueba de borrador. Se comprobaron la cancelación, la ausencia de destinatario en un registro antiguo ambiguo y el contenido de dos PDF reales. En el moderno figuran 600 € y 500 €, en el antiguo 400 € y 220 €. No se abrió el gestor ni se envió correo. La apertura efectiva del archivo EML queda para 9.2. No hubo excepciones de página. Los avisos correspondieron a la desconexión de la red durante las pruebas.
- Para 7.3, revisar también la precarga del cliente en `openNewRenewalDialogFromHistory`. Actualmente elige la primera ficha activa por nombre. Conviene verificar el identificador de cliente de la comparativa y el suministro si existen homónimos. No se modificaron las renovaciones.
- Se retiraron el perfil y la compilación temporales. No se cambiaron Rust, las dependencias ni la versión `0.3.0`. No se repitió la suite de Rust. Commit local `refactor: separate history filters, table and actions (step 7.2)`. Los pasos 6.1, 6.2, 7.1 y 7.2 quedan pendientes de envío a GitHub. Esperar autorización para 7.3.

### 2026-12-15 · Paso 7.3 completado

- Paso autorizado. Rama limpia al comenzar en `e27e304`. Los pasos 6.1, 6.2, 7.1 y 7.2 están guardados localmente.
- Pasaron las 100 pruebas iniciales de renovaciones, datos, historial y comparador. De 15 casos añadidos, pasó la paginación y fallaron 14 antes de editar la aplicación. Se reprodujeron el falso estado «Renovado», alertas incoherentes, una recarga desordenada, selección ambigua entre homónimos, fechas de fin de mes, una tarifa obsoleta al cambiar de energía, cancelación durante una escritura y cambios de estado en filas ya cerradas.
- Se unificaron los días de calendario y la clasificación en `dates.ts`. La tabla y el detalle diario comparten las filas. El filtro y el contador de fuera de aviso separan los contratos pendientes de los renovados. Las cancelaciones y fechas inválidas quedan fuera de las alertas. SQLite comprueba que la renovación sigue pendiente al confirmarla. Pasaron las 18 pruebas de calendario, HTML y acceso a datos.
- Se separaron el formulario, las sugerencias y la selección de suministros. Se conserva la tarifa firmada y se verifica el punto de suministro del cliente. El vencimiento propuesto se ajusta al último día del mes cuando es necesario y admite edición. Se evitan recargas desordenadas y guardados repetidos. Pasaron 115 pruebas específicas y 419 de la suite tras corregir una referencia global en las pruebas.
- De cuatro pruebas finales, pasaba el reintento tras un error y fallaban la fecha numérica en SQLite y dos casos de precarga de consumos. El comparador comprueba el identificador de cliente, el CUPS y la energía. Sin identificador solo recupera consumos para un nombre único. Pasaron las 119 pruebas específicas. Se actualizó el [README](../../../README.md).
- Coincidieron con el índice de Git los 19 archivos de aplicación, pruebas y README de la copia limpia instalada con `pnpm install --offline --frozen-lockfile --ignore-scripts`. Pasaron `pnpm format:check`, `pnpm lint`, `pnpm typecheck` y las 423 pruebas de `pnpm test` tanto en la rama como en esa copia. También pasó `pnpm build:frontend` en la rama. Se probaron por separado fechas de cambio de hora de 2027 en Madrid, Nueva York y Auckland, los límites de 30, 60 y 90 días y el último día de febrero de 2027 y 2028.
- Se compiló la copia con `pnpm exec tauri build --config <perfil temporal> --no-bundle -- --locked`. En Windows se usó WebView2 con el perfil aislado y la base cifrada de prueba de rusqlite 0.32.1. Desde el historial se firmó una comparativa de luz del segundo cliente con el mismo nombre, se recuperaron su tarifa y su suministro, se verificó el ajuste del 31 de enero al 28 de febrero y se editó el vencimiento al 25 de octubre de 2027. Se guardó el aviso del 26 de agosto.
- Se registró manualmente el gas del otro cliente seleccionándolo por CIF. Se verificaron los filtros, contadores, cambios de mes y el paso de pendiente a renovado desde el detalle de día. El comparador cargó los 154 kWh de la ficha correcta y descartó los 812 kWh de otra comparativa más reciente con el mismo nombre y CUPS.
- Al reabrir la aplicación se conservaron ambas altas y sus estados. Se comprobaron un umbral crítico de 75 días exactos, el contador lateral, los filtros de cancelados y fechas inválidas y la protección de SQLite ante el cierre de contratos ya renovados o cancelados. Ambas ejecuciones terminaron sin excepciones de página. Los avisos de red correspondieron a las consultas del mercado bloqueadas durante las pruebas.
- Se retiraron el perfil aislado, la copia y la compilación temporales. No se modificaron Rust, las dependencias ni la versión `0.3.0`. No se repitió la suite de Rust. Commit local `refactor: isolate renewal views and correct expiry and supply selection (step 7.3)`. Los pasos 6.1, 6.2, 7.1, 7.2 y 7.3 quedan pendientes de envío a GitHub. Esperar autorización para 7.4.

### 2026-12-15 · Paso 7.4 completado

- Autorizado el paso 7.4. Rama limpia al comenzar en `fea7957`, sincronizada con GitHub. Pasaron los dos trabajos de [CI del envío anterior](https://github.com/MrTech0/Comparetica/actions/runs/49524825085).
- Primera acción, contrastar las pruebas existentes con las reglas de duplicados, codificaciones y persistencia de clientes, agentes e importaciones.

- Antes de editar la aplicación pasaron las 38 pruebas de referencia. Se añadieron casos para la transferencia de clientes, fallos de lectura y escritura, documentos equivalentes, homónimos, CUPS repetidos, puntos secundarios, fechas imposibles, doble envío y bytes nulos en CSV. Se observaron 15 fallos de frontend, incluidos los de las dos operaciones atómicas nuevas que faltaban. Siguiente acción, comprobar los cuatro casos nativos y asegurar la escritura conjunta de cada archivo.

- Fallaron los cuatro casos nativos nuevos en `db.rs`. Se amplió `ClienteImportRow` con campos opcionales, se regeneró el contrato de Tauri y se aisló el guardado en `src-tauri/src/db/client_import.rs`. Pasaron las seis pruebas de `cargo test --locked --manifest-path src-tauri/Cargo.toml --lib csv_`. Se revirtió un error forzado en la segunda renovación y se verificó la reapertura después del reintento. Falta conectar la interfaz y repetir los controles de rama.

- Se migraron el importador, el análisis de texto, la asociación de campos, la vista previa y el acceso a datos de clientes y agentes a TypeScript. La prueba del alta de agente por CSV ahora fuerza el fallo en SQLite nativo. Pasaron 19 pruebas del importador y siete nativas. Tras corregir la resolución de homónimos, documentos y transferencias, pasaron las 51 pruebas específicas del frontend. Al simular dos inicios y dos envíos de agente se creaban cuatro fichas. Se migraron la vista y su tabla y la prueba ya registra una. Al fallar la lectura de puntos se abría una ficha incompleta. Siguiente acción, terminar la vista de clientes y repetir los controles.

- Se separaron formulario, filtros, tabla y bloqueo de clientes. Se protege la lectura de la ficha y los envíos simultáneos. Falló la primera ejecución completa de renovaciones porque la simulación interpretaba la búsqueda de clientes por sus CUPS secundarios como la lectura de los puntos de un solo cliente. Tras ajustar el transporte simulado pasaron Oxfmt, Oxlint, TypeScript, la compilación web y las 438 pruebas. Pasaron rustfmt, Clippy y 63 pruebas de Rust.
- En la revisión se añadieron tres casos. Ya se impedía asignar la misma columna a varios campos. Se reprodujeron la firma inventada al recibir solo un vencimiento y el borrado automático de una ficha renombrada con una comparativa vigente identificada. Corregidos sin alterar los plazos, pasaron las 25 pruebas de asociación, persistencia y conservación. Se añadieron dos índices por cliente y se actualizó el [README](../../../README.md).
- Tras añadir los índices pasaron `cargo fmt --manifest-path src-tauri/Cargo.toml --all --check`, `cargo clippy --locked --all-targets --manifest-path src-tauri/Cargo.toml -- -D warnings` y las 63 pruebas de `cargo test --locked --manifest-path src-tauri/Cargo.toml`. En la rama y en una copia limpia del índice instalada con `pnpm install --offline --frozen-lockfile --ignore-scripts` pasaron `pnpm format:check`, `pnpm lint`, `pnpm typecheck` y las 441 pruebas de `pnpm test`. También pasó `pnpm build:frontend` en la rama. Se verificaron los 38 archivos presentes y los seis retirados, excluida esta checklist.
- Se compiló la copia con `pnpm exec tauri build --config <perfil temporal> --no-bundle -- --locked` y se abrió en Windows con WebView2 y la base cifrada de ejemplo de rusqlite 0.32.1. Pasaron la conversión y reselección de Windows-1252, UTF-8, doble actualización sin pérdida de campos, gas, año bisiesto, edición con dos puntos, filtros y reasignación. Se impidió escribir el archivo cifrado temporal durante una importación y una transferencia. En ambos casos se conservó el estado previo y se pudo reintentar. Se reabrió la base y se comprobaron los datos.
- Se importaron 5.002 filas ficticias, se conservaron 5.001 clientes tras reabrir y se comprobó la paginación y el respeto al bloqueo. La primera tabla tardó 22,2 segundos, incluidos inicio de sesión y recarga. Comprobar el número de lecturas por cliente, repetir el recorrido y retirar el perfil temporal `comparetica-csv-c74k561rsw`.

- La prueba de 100 fichas nuevas y dos antiguas activas detectó 204 lecturas entre ajustes, fichas, contratos y comparativas. Se sustituyeron las consultas por ficha por una sola consulta de actividad. Las pruebas de ciclo de vida ahora ejecutan las consultas reales en SQLite. Pasaron las 36 pruebas de clientes, agentes y persistencia, incluidos los cambios de estado y los plazos.
- Se actualizó la copia, se verificaron los 39 archivos presentes y los seis retirados y se recompiló el ejecutable. Pasaron nuevamente Oxfmt, Oxlint, TypeScript y las 442 pruebas de frontend en la rama y en la copia. La primera tabla con el mismo lote de 5.001 clientes apareció en 1,86 segundos frente a los 22,2 iniciales. Se repitió con una ficha adicional y se midieron 1,86 segundos. Son tiempos locales con entrada y recarga incluidas.
- También se comprobaron en WebView2 el rechazo de una fecha imposible, el vencimiento sin firma tras reabrir, la permanencia del bloqueo y la asignación del agente principal a una sola ficha sin comercial. No hubo excepciones de página. Los avisos de red correspondieron a la desconexión de las consultas del mercado para estas pruebas.
- Se retiraron el perfil aislado, la copia y la compilación temporales. No se modificaron las dependencias, la versión `0.3.0` ni los metadatos de publicación. Commit local `refactor: migrate clients, agents and atomic CSV imports to TypeScript (step 7.4)`. Pendiente de envío a GitHub. Esperar autorización para 7.5.

### 2026-12-18 · Paso 7.5 completado

- Autorizado el paso 7.5. Rama limpia al comenzar en `f0768e3`, sincronizada con GitHub. Pasaron los dos trabajos de [CI del envío anterior](https://github.com/MrTech0/Comparetica/actions/runs/49583824806).
- Pasaron las 86 pruebas de referencia. Se reprodujeron cuatro fallos antes de migrar. La edición de luz y de gas ignoraba el cambio de comercializadora. Un desglose parcial podía impedir generar el PDF. Al borrar una tarifa de luz, una comparativa dual podía interpretarse como gas.
- Se migraron las consultas de [tarifas](../../../src/js/data/tariffs.ts) y [comercializadoras](../../../src/js/data/suppliers.ts), la [vista](../../../src/js/views/tariffs.ts) y sus [formularios, tramos y tablas](../../../src/js/views/tariffs/). Las escrituras reciben campos con nombre y comparten las columnas del alta y la edición. El catálogo y la calculadora comparten la [lectura de comisiones](../../../src/js/domain/commissions.ts). Se conservan los límites decimales y los tramos antiguos sin tipo. Se verificaron los seis periodos, el conflicto de nombres y el borrado en SQLite. Pasaron las 61 pruebas de tarifas, calculadora y renovaciones.
- Se separaron [datos, logotipos, desglose, composición, certificado y salida del PDF](../../../src/js/pdf/) y se migró la [regeneración desde el historial](../../../src/js/views/history/reports.ts). Se respeta la oferta guardada aunque la referencia del catálogo sea nula. El informe indica si falta el desglose o los precios. El certificado lee los campos actuales de la consultora y los anteriores. Se probó con PNG válido y dañado. Los logotipos conservan su proporción y las pruebas importan los módulos reales. Se actualizó el [README](../../../README.md).
- Pasaron las 136 pruebas específicas. Se corrigieron dos avisos de Oxlint y pasaron las 448 pruebas iniciales. La inspección visual motivó una prueba que reprodujo el solapamiento de un nombre largo con la fecha. Se ajustaron las columnas y el margen derecho. La cabecera admite hasta dos líneas y abrevia los textos que aún no caben al reducir la fuente, sin modificar los datos almacenados.
- Comprobación final en la rama y en una extracción limpia del índice instalada con `pnpm install --offline --frozen-lockfile --ignore-scripts`. Pasaron `pnpm format:check`, `pnpm lint`, `pnpm typecheck` y las **449 pruebas** de `pnpm test`, sin omisiones. Se contrastaron los 37 archivos presentes y los seis retirados, excluida la checklist. Pasaron `pnpm build:frontend` y la compilación optimizada de Windows con `pnpm exec tauri build --config <perfil temporal> --no-bundle -- --locked`. Sin cambios de Rust ni de esquema.
- Se abrió la aplicación con WebView2 y la base cifrada de ejemplo de rusqlite 0.32.1. Se probaron altas, cambio de comercializadora, filtros, edición, seis periodos, tramos decimales, cancelación y borrados individuales y en cascada. Se canceló una exportación con contraseña. Tras reabrir la base persistían las cuatro comparativas. Sin excepciones de página. Los avisos de mercado se debieron al bloqueo deliberado de la red externa.
- La política CSP impidió al verificador leer la URL de previsualización mediante `fetch`. Se recogió el mismo PDF al crear la URL, sin cambiar la política. Se revisaron visualmente con Poppler los informes 2.0TD con nombres largos, 3.0TD con nueve conceptos, RL.6 y un registro antiguo incompleto, además del certificado con guardado simulado. Los cinco ocuparon una página A4 cada uno. La apertura real del gestor de correo sigue pendiente para 9.2.
- Retirados la copia, los PDF ficticios, el perfil y la compilación temporales. Sin cambios de dependencias, versión `0.3.0` ni metadatos de publicación. Commit local `refactor: migrate tariffs and PDF reports to TypeScript (step 7.5)`. Pendiente de envío a GitHub. Esperar autorización para 7.6.

### 2026-12-18 · Paso 7.6 completado

- Autorizado el paso 7.6. Rama limpia al comenzar en `7b1d17f`, un commit local pendiente de envío. Revisar la navegación, el inicio de sesión, la configuración, el asistente y el ciclo de copias antes de migrar.

- Pasaron las 156 pruebas de referencia. Se añaden casos de reenvío de formularios, limpieza de claves, cancelación de restauración, retención y datos incompletos de REE.

- Se reprodujeron seis fallos. El acceso y la recuperación aceptaban envíos duplicados y el inicio de restauración podía reemplazar el diálogo pendiente. La retención no volvía al valor guardado. REE podía mostrar un precio nulo como cero o un indicador opcional incorrecto como importe. Se continúa con la migración del acceso, copias e inicio.

- Pasaron TypeScript y las 69 pruebas de acceso, inicio, copias e IPC. La restauración comparte el diálogo entre bienvenida y copias. Las claves se limpian al confirmar. Se continúa con la configuración de consultora, seguridad, ajustes y asistente.

- Pasaron 75 pruebas de ajustes, imágenes, asistente, comparativas y ciclo de vida. Se reprodujeron tres fallos con servicios simulados. Se podía enviar dos veces el asistente o el cambio de contraseña y un error de restablecimiento nativo se trataba como éxito después de vaciar tablas. Se separan las acciones de Ajustes y se retira el borrado previo del frontend.

- Pasaron 166 pruebas específicas. Se separaron la navegación, las actualizaciones, la configuración, el PDF de recuperación y la restauración compartida. Una prueba adicional detectó que se podía editar durante la espera del reinicio. Tras bloquear la interfaz al confirmar el éxito, pasaron los 15 casos de copias y ciclo de vida de clientes. Se actualizó el mapa de módulos y la guía de comprobación en `README.md`. Queda validar la compilación limpia y el perfil aislado de Windows.

- Pasaron `pnpm format:check`, `pnpm lint`, `pnpm typecheck`, `pnpm build:frontend` (94 módulos), `pnpm test` (462 pruebas), `cargo fmt --all --check` y `cargo test --locked` (63 pruebas). Se verificó el contenido del índice en una copia limpia con instalación sin red y bloqueo de dependencias. Se repitieron los controles del frontend y se compiló el ejecutable de Windows con `pnpm exec tauri build --config <perfil-aislado> --no-bundle -- --locked`.

- Con WebView2 y una bóveda ficticia se probaron el alta, las nueve vistas, las nueve pestañas de ajustes, el cierre y el nuevo inicio de sesión. El cambio de contraseña rechazó la incorrecta. Se rechazaron la contraseña y la clave antiguas tras el cambio. La nueva clave permitió recuperar el acceso, rotarla y conservar los datos. Los plazos incoherentes se rechazaron. Los ajustes de renovación, inactividad y retención persistieron. Sin excepciones de página. Quedan el asistente y las copias con los selectores de archivo sustituidos en la copia de prueba.

- Se migraron a TypeScript `app`, `auth`, `data/{session,company,settings}` y `views/{home,settings,wizard,backup}`. Se separaron `navigation.ts`, `views/updates.ts`, `views/settings/`, `views/backup/restore.ts` y `pdf/recovery.ts`. El asistente y los ajustes comparten la lectura y validación de los datos de contacto. Se añadieron pruebas en `test/backup.test.js`, `test/navigation.test.js`, `test/settings_flow.test.js` y las suites de acceso e inicio.

- Se completó el asistente en Windows, incluida la vuelta al paso anterior, la selección de carpeta y el guardado de consultora y agente. Se exportó un archivo cifrado `.bak` y se añadió un registro después. Una contraseña incorrecta conservó los datos. La contraseña correcta devolvió exactamente los registros de la copia. Se verificó la persistencia tras cerrar y volver a abrir el proceso. Se repitió la restauración desde la bienvenida de un perfil vacío, incluido el rechazo de la contraseña errónea y el reintento.

- La segunda compilación temporal sustituyó los selectores de archivo y carpeta por rutas de prueba y utilizó la recarga de desarrollo. Rust ejecutó el cifrado, la lectura y la restauración reales. Se comprobó el inicio con respuestas simuladas de REE de 24 horas, valores nulos, datos de ayer y fallo de red. Sin excepciones de página. Pasó también `cargo clippy --locked --all-targets -- -D warnings`.

- El error de restablecimiento se probó con un servicio simulado. No se ejecutó el borrado nativo. Queda para 8.2 revisar los errores de eliminación que `factory_reset` omite en `src-tauri/src/lib.rs`. Para 9.2 quedan los diálogos nativos y el reinicio automático tras restaurar con el instalador. Se retiraron los perfiles, las copias ficticias y las compilaciones de prueba. Sin cambios en Rust, dependencias, versión `0.3.0` ni publicación.

- Commit local `refactor: migrate startup, settings, access, wizard and backups to TypeScript (step 7.6)`. Los pasos 7.5 y 7.6 quedan pendientes de envío a GitHub. Esperar autorización para 8.1.

### 2026-12-18 · Paso 8.1 completado

- Autorizado el paso 8.1. Rama limpia al comenzar en `f0d2ef7`, con 7.5 y 7.6 pendientes de envío. Obtener una referencia del HTML, los estilos, las pruebas y el comportamiento en Windows antes de dividir la interfaz.

- Se compiló la referencia y pasaron las 462 pruebas existentes. Los 530 identificadores son únicos y las referencias de etiquetas y accesibilidad apuntan a elementos presentes. Cuatro pruebas nuevas reproducen la ausencia de composición HTML, validación de inclusiones y hojas por componente. Se continúa con la composición estática antes de que Vite procese los recursos.

- Se separaron 45 fragmentos en `src/html/` y 27 hojas locales en `src/styles/`, manteniendo el orden de las reglas. Las pruebas que antes leían la plantilla vacía ya analizan la página completa. Pasaron 194 pruebas específicas. WebView2 en `f0d2ef7` reprodujo un fallo de teclado previo. Tab recorría controles de diálogos invisibles desde el acceso y Copias. La confirmación no capturaba el foco y Escape dejaba el foco en el campo oculto. Siguiente acción, corregir estos casos en los componentes compartidos y comparar ambos ejecutables.

- `src/index.html` conserva la estructura y el orden de montaje. `scripts/html.js` y `vite.config.js` incorporan los fragmentos antes de transformar recursos en desarrollo y producción. Se rechazan rutas no válidas e inclusiones repetidas o circulares. Vite detectó un cambio en el fragmento de inicio y volvió a servir la página completa. No se añadieron dependencias ni peticiones en tiempo de ejecución para montar la interfaz.

- `main.css` y `components.css` ordenan las importaciones de base, estructura, controles y vistas. Se conservaron las reglas y los estilos en línea existentes. Se documentó la composición en `README.md`. `test-support/page.js` comparte la página con las pruebas. `test/ui_structure.test.js`, `test/frontend_build.test.js` y las pruebas de cada vista comprueban composición, identificadores, referencias y sintaxis.

- Los diálogos inactivos quedan ocultos al teclado. La confirmación general y la contraseña de copia usan `<dialog>` y `showModal()` con nombre y descripción accesibles. Se añadieron pruebas de cancelación, limpieza, reapertura y devolución del foco. El cambio se limita a estos dos diálogos compartidos y a la visibilidad de los demás.

- En WebView2 se compararon los ejecutables de `f0d2ef7` y 8.1 con la base cifrada de ejemplo y un identificador de prueba. Se mantuvieron los 530 identificadores en orden y coincidieron 24 mediciones de dimensiones y colores con 177 controles registrados. Se probaron las nueve vistas, el menú plegado, las cuatro paletas con temas claro y oscuro y ventanas de 800 × 600, 1023 × 740, 1024 × 740 y 1440 × 900. Se compararon las medidas de los elementos visibles, sin exigir que un diálogo cerrado ocupe espacio.

- Se completó el alta del agente ficticio y se repitió la navegación sin modales pendientes. Se verificaron Tab, Mayús+Tab, Intro, barra espaciadora y Escape. El foco vuelve al botón tras cancelar la restauración o el cierre de sesión. También se probó la bienvenida en un perfil vacío, el tema automático claro y oscuro y el bloqueo del contenido hasta autenticarse. Sin excepciones de página. Red externa bloqueada para las vistas de prueba.

- Pasaron `pnpm format:check`, `pnpm lint`, `pnpm typecheck`, `pnpm build:frontend` y `pnpm test` (471 pruebas). Se verificó el contenido preparado en una copia limpia con instalación sin red y se repitieron los controles. Se compiló la aplicación para Windows con `pnpm exec tauri build --config <perfil-aislado> --no-bundle -- --locked`. Se retiraron los archivos y perfiles temporales. No se modificaron Rust, las dependencias, la versión `0.3.0` ni los metadatos de publicación.

- Commit local `refactor: split HTML and CSS by component and fix dialog focus (step 8.1)`. Los pasos 7.5, 7.6 y 8.1 quedan pendientes de envío a GitHub. Esperar autorización para 8.2.

### 2026-12-18 · Paso 8.2 completado

- Autorizado el paso 8.2 y el envío de la rama de modernización al terminar. Inicio en `73e70af` con la rama limpia y tres commits pendientes. Revisar la distribución de responsabilidades, los comandos Tauri, las pruebas de compatibilidad y las operaciones de restablecimiento antes de editar el backend.

- Referencia verificada. Pasaron 63 pruebas nativas y 64 de integración, IPC, ajustes y copias. Hay 31 comandos registrados. Se identificaron errores de borrado ignorados en el restablecimiento, la limpieza con `reset_db.flag` al arrancar y el borrado de logotipos. Se extrae el código actual para probar sus fallos con datos ficticios antes de corregirlo.

- Se reprodujeron tres fallos del restablecimiento original. El código nuevo prepara los archivos conocidos en el mismo directorio de datos, revierte un fallo de preparación y permite completar un borrado ya confirmado tras una interrupción. Pasaron seis pruebas específicas, incluida una con bloqueo exclusivo de Windows. Se conservan las copias del usuario. La marca `reset_db.flag` mantiene el alcance histórico limitado a la base.

- Se separaron el registro, siete módulos de comandos, la persistencia, la autenticación, el cifrado, la restauración, el esquema, las consultas, los logotipos y las pruebas. Pasaron 70 pruebas de Rust. Se adaptaron el generador del contrato y la prueba del correo. La comparación con `73e70af` mantuvo las 31 firmas TypeScript sin cambios. Pasaron 77 pruebas de contrato, correo, IPC, ajustes y copias. Se reprodujo el error oculto al borrar un logo, se propagó a la vista sin vaciar antes la configuración y pasaron 29 pruebas relacionadas. Queda validar los controles finales, el ejecutable de Windows y el envío autorizado.

- `src-tauri/src/lib.rs` coordina el arranque, la ventana y el registro de los comandos de `commands/`. `db.rs` mantiene las estructuras compartidas y el estado. `db/` separa las responsabilidades y `db/tests/` conserva las 38 pruebas originales de la base y la de escritura de la bóveda. `logos.rs`, `reset.rs` y `reset/tests.rs` aíslan los archivos de aplicación. Se actualizaron el mapa y las indicaciones de `README.md`, `scripts/tauri-contract.js`, las pruebas del contrato y de correo y la gestión de errores en `src/js/data/company.ts`.

- Se verificaron el mismo esquema SQLite y las mismas firmas de las órdenes. En `src/js/tauri_commands.ts` solo cambió el comentario de origen. Sin cambios en dependencias, formatos, versión `0.3.0` ni metadatos de publicación. Pasaron `cargo fmt --all --check`, `cargo clippy --locked --all-targets -- -D warnings`, `cargo test --locked` (70), `pnpm format:check`, `pnpm lint`, `pnpm typecheck`, `pnpm build:frontend` y `pnpm test` (473). Se repitieron los controles del frontend desde la copia limpia con instalación sin red, se contrastaron los archivos con el índice y se compiló el ejecutable de Windows con `pnpm exec tauri build --config <perfil-aislado> --no-bundle -- --locked`.

- En WebView2 se abrió la bóveda de ejemplo de rusqlite 0.32.1. Se verificaron el cliente, la tarifa de gas con decimales, el registro de una comparativa, la configuración de copias y el guardado, lectura y eliminación del logotipo. La doble confirmación de restablecimiento devolvió un error provocado con un directorio en lugar de un archivo. Se compararon las huellas SHA-256 de la base, la bóveda y la configuración antes y después. Se conservaron las tres y la sesión activa. Tras cerrar y abrir sesión persistieron las escrituras. Otro arranque recuperó la bóveda de una preparación interrumpida. Sin excepciones de página. Red externa bloqueada en WebView2.

- El borrado completo se probó en Rust con datos ficticios. El ejercicio de escritorio se limitó al fallo recuperable y al arranque tras interrupción. El reinicio automático de la instalación queda para 9.2. Se retiraron los perfiles y la compilación temporales.

- Commit `refactor: organize Rust modules and handle interrupted factory resets (step 8.2)`. Al cerrar, enviar 7.5, 7.6, 8.1 y 8.2 a `origin/codex/modernizacion-comparetica` y comprobar el SHA remoto y CI. Si se interrumpe el envío, consultar `git status -sb`, `git ls-remote origin refs/heads/codex/modernizacion-comparetica` y `gh run list --branch codex/modernizacion-comparetica` antes de reintentarlo. Esperar autorización para 9.1.

### 2026-12-18 · Paso 9.1 completado

- [x] **Alcance**. La rama partió de `043fed5`, sincronizada con GitHub al cerrar 8.2. La línea base superó las 473 pruebas, aunque la configuración mixta dejaba 24 módulos de JavaScript sin comprobar. Al activar `--checkJs` se detectaron 418 diagnósticos.
- [x] **Migración**. Se pasaron a TypeScript los 24 módulos de eventos, interfaz, selectores, acceso a datos, comparador, historial y renovaciones. Se actualizaron las importaciones, el README y las pruebas. [El formato de las comparativas guardadas](../../../src/js/domain/comparisons.ts) se comparte entre el comparador, los informes y la renovación. Se distinguen las facturas de luz y gas y se conserva la recuperación de precios antiguos.
- [x] **Controles**. Se retiraron `allowJs`, `checkJs` y la inclusión de JavaScript en `tsconfig.json`. Se comprobó con `tsc --listFilesOnly` que entran los 93 archivos de `src/js/` y las cuatro pruebas de tipos. [Los contratos entre vistas](../../../test-support/types/views.ts) comprueban eventos, fechas, estados, suministros y firmas de cálculo. Oxlint rechaza `any` explícito en el frontend. [La prueba de cobertura](../../../test/runtime_assets.test.ts) detecta módulos sin migrar, comprobación desactivada y directivas de omisión.
- [x] **Excepciones**. No hay directivas de omisión en el frontend. Se mantienen los 17 `@ts-expect-error` de pruebas negativas de cálculo e IPC. El compilador debe rechazar esas llamadas. Los scripts de Node.js y las pruebas de comportamiento siguen en JavaScript y se revisan con Oxlint. La biblioteca jsPDF distribuida se compara con la copia instalada. Los tipos estáticos no validan por sí solos el contenido de SQLite o JSON.
- [x] **Regresiones**. Se conservó la carga de tarifas sin calendario y se corrigió la lectura de valores históricos como «Luz». Los suministros desconocidos se mantienen visibles sin asignarles un tipo y los nombres ausentes no se convierten en texto. Se ajustaron dos comprobaciones de consumos restaurados a la representación textual de los campos HTML. No cambian el esquema de base de datos ni los importes de prueba.
- [x] **Pruebas**. Se añadieron tres pruebas de comportamiento y se retiraron dos exclusivas del cargador obsoleto `test-support/view_script.js`. Las vistas ya se importan directamente. Se eliminó Acorn 8.19.2 y se actualizó el fichero de bloqueo. Pasaron 474 pruebas, frente a las 473 iniciales.
- [x] **Instalación limpia**. Se extrajo el índice de Git a una carpeta temporal sin dependencias ni compilaciones anteriores. Se instalaron los paquetes de la caché con `pnpm install --offline --frozen-lockfile --ignore-scripts`. Se cotejaron los archivos con el índice. Pasaron `pnpm format:check`, `pnpm lint`, `pnpm typecheck` y `pnpm test`. Se comprobó por separado que Oxlint rechaza un ejemplo deliberado con `any`.
- [x] **Windows**. Pasaron `pnpm build:frontend` y la compilación optimizada de Tauri con `--no-bundle`, Cargo bloqueado e identificador de prueba. En WebView2, con la base cifrada de pruebas y sin acceso a la red externa, se comprobaron el acceso por teclado, los diálogos de confirmación y contraseña, las nueve vistas y la selección y limpieza de fechas de luz y gas. Se calculó y guardó una oferta de gas, se buscó por CUPS y se recuperaron desde una renovación el consumo de 317 kWh y el término fijo de 6,25 €. Un mes a partir del 31/01/2028 dio 29/02/2028. Cero excepciones, cinco avisos de red con la conexión externa bloqueada.
- [x] **Rust**. Desde la misma copia limpia se ejecutaron con la cadena estable `cargo fmt --all --check`, `cargo clippy --locked --all-targets -- -D warnings` y `cargo test --locked` sobre el manifiesto de `src-tauri`. Pasaron las 70 pruebas nativas. Se retiraron el perfil y las compilaciones de prueba.
- [x] **Reanudación**. Commit local identificable por `refactor: complete strict TypeScript coverage of the frontend (step 9.1)` en `codex/modernizacion-comparetica`. La aplicación sigue en 0.3.0. Sin envío a GitHub, fusión en `main` ni publicación. Esperar autorización para 9.2. Quedan la validación del instalador, las operaciones de escritorio con archivos, el reinicio automático, el arrastre, la apertura del gestor de correo y la revisión del actualizador según la disponibilidad de una versión firmada.

### 2026-12-18 · Paso 9.2 completado con comprobaciones manuales pendientes

**Punto de reanudación**

Antes de la interrupción, la rama estaba en `981e2f0` y faltaba registrar el resultado de la última restauración y los controles finales. Al retomar, se compararon los 356 archivos de la copia de prueba con la rama. Solo difería esta checklist. La base cifrada y la bóveda del perfil de prueba coincidían con la última copia automática. Se abrió de nuevo el ejecutable extraído del MSI y se verificó el contenido de la restauración sin volver a importarla.

#### Pruebas realizadas

- [x] **Instalador local** — Se compiló la versión 0.3.0 con dependencias bloqueadas, un identificador de prueba y la generación de artefactos de actualización desactivada. Windows Installer desplegó el MSI x64 en una carpeta temporal con `msiexec /a` y código 0. Se comprobó el nombre y la versión del producto. El ejecutable de 16.118.272 bytes solo difería en los tres caracteres que Tauri cambia de `UNK` a `MSI`. No se registró el producto en Windows.
- [x] **Datos anteriores y recuperación** — Se abrió la [muestra cifrada de rusqlite 0.32.1](../../../src-tauri/tests/fixtures/rusqlite-0.32.1/README.md) y se comprobó la tarifa de gas con valores 12,5 y 0,065125. Se importó desde el diálogo nativo una copia SQLite antigua sin cifrar. Tras el reinicio automático se recuperó la ficha 73 con las columnas actuales y sin dejar una base SQLite sin cifrar. Se restauró después el archivo cifrado exportado desde la interfaz. Se comprobaron los dos clientes, la comparativa, el correo de prueba, el consumo de 317 kWh, la tarifa y el logo.
- [x] **Copias de seguridad** — Se verificaron los diálogos de guardar, abrir, cancelar y elegir carpeta y la retención de 11 días. Una contraseña incorrecta y un archivo dañado conservaron la sesión abierta y las huellas SHA-256 de la base y la bóveda. El cierre normal produjo una copia automática con los mismos datos cifrados.
- [x] **Arrastre** — WebView2 recibió un CSV y un SVG mediante eventos de arrastre con archivos locales. Se verificaron el texto UTF-8, el suministro de gas, el duplicado omitido, el rechazo del PNG y la conversión del SVG de 1024 × 512 a PNG de 512 × 256. El backend rechazó la lectura directa de rutas que no había recibido mediante un arrastre nativo.
- [x] **PDF y correo** — Se probó la vista previa y el guardado con y sin contraseña. `pdfinfo` reconoció una página A4 en ambos archivos y rechazó la clave incorrecta. Cancelar el borrador interrumpió la operación. Se capturó en la interfaz la petición con destinatario ficticio y se probó la función Rust que escribe el EML, sustituyendo la llamada al programa de correo. Se verificaron `X-Unsent: 1`, el destinatario, el tipo MIME y los 12.845 bytes del PDF adjunto. No se envió ningún correo.
- [x] **Actualizador** — La consulta manual al servicio configurado en GitHub indicó «Aplicación al Día» para 0.3.0. No se descargó ni instaló otra versión.
- [x] **Controles repetidos al retomar** — Pasaron `pnpm format:check`, `pnpm lint`, `pnpm typecheck`, `pnpm test` (474), Rustfmt, Clippy con advertencias tratadas como errores y `cargo +stable test --locked` (70). Las pruebas de Windows se hicieron en un perfil temporal con datos ficticios. Se retiraron el despliegue, las copias, los perfiles y la compilación temporales.

#### Incidencias detectadas y pendientes de autorización

1. **Protección de PDF** — `pdfinfo` identificó RC4 en el informe guardado con contraseña. La [documentación de qpdf](https://qpdf.readthedocs.io/en/stable/weak-crypto.html) clasifica este algoritmo como débil. Evaluar AES-256 para los PDF protegidos y comprobar compatibilidad, permisos y borradores. Este resultado corresponde al PDF y no describe el cifrado de las copias de seguridad.
2. **Ediciones durante la carga de Consultora** — Al abrir la pestaña y escribir de inmediato, la respuesta de [refreshCompanySettings](../../../src/js/views/settings/company.ts) sustituyó el nombre recién introducido por el guardado. Al esperar a que terminara la carga, el valor se conservó. Añadir una prueba de regresión y proteger las ediciones iniciadas mientras se leen los ajustes.

#### Límites de la validación

- En una máquina Windows desechable queda probar la instalación y desinstalación registradas, el arrastre físico desde el Explorador y el restablecimiento de fábrica completo. La restauración sí reinició la aplicación. Se evitó el borrado de fábrica en el escritorio compartido porque elimina la configuración del directorio de copias y el siguiente arranque puede reorganizar la carpeta del usuario.
- Queda abrir un borrador en un perfil de correo de prueba y verificar la edición y el adjunto. La asociación detectada era Outlook. No se usó la cuenta personal.
- La descarga, verificación de firma, instalación y reinicio del actualizador requieren una versión de prueba posterior firmada.

**Cierre**

El único archivo modificado en 9.2 es esta checklist. Commit local `docs: record desktop validation and remaining manual checks (step 9.2)`. Al revisar, GitHub seguía en `043fed5` para la rama de modernización y en `395a608` para `main`. Sin envío a GitHub, fusión ni publicación. Solicitar autorización antes de iniciar una corrección.

### 2026-12-18 · Paso 10.1 completado

#### Protección del PDF

- [x] Se retiró la opción RC4 de jsPDF en [las comparativas](../../../src/js/pdf.ts). La [salida común](../../../src/js/pdf/output.ts) usa el resultado de `encrypt_pdf` para guardar o preparar el adjunto. [El comando nativo](../../../src-tauri/src/commands/pdf.rs) procesa el informe en memoria y fuera del hilo de la interfaz. Usa PDF 2.0, AES-256, revisión 6, y genera una clave de archivo y una contraseña de propietario aleatorias e independientes en cada exportación. La elección sigue la [recomendación de qpdf](https://qpdf.readthedocs.io/en/stable/weak-crypto.html).
- [x] La [contraseña](../../../src/html/dialogs/pdf-password.html) queda oculta mientras se escribe. El campo se vacía al cerrar el diálogo. Cancelar, perder el diálogo o no disponer del cifrado impide guardar y adjuntar. Una confirmación en blanco conserva la salida sin contraseña. La vista previa, los certificados LOPD y los archivos antiguos no se modifican.
- [x] Se rechazan las contraseñas que SASLprep rechazaría o cambiaría y las que exceden 127 bytes UTF-8. Así se evita que el formato recorte la contraseña del usuario. En la prueba con una clave de 127 bytes, pypdf ignoró un sufijo posterior al límite al abrir el archivo y mantuvo los permisos de usuario. Cambiar el último byte válido impidió abrirlo.
- [x] Se incorporaron `lopdf 0.48.0` sin funciones predeterminadas y `stringprep 0.1.5`. El árbol de Windows sigue sin activar Chrono. Se contrastaron las 18 entradas añadidas a `Cargo.lock` con [RustSec](https://github.com/RustSec/advisory-db) en la revisión `d1dd20e`. El único aviso encontrado, [RUSTSEC-2026-0187](https://rustsec.org/advisories/RUSTSEC-2026-0187.html), está corregido desde lopdf 0.42.0.

#### Pruebas y alcance

- [x] Las [pruebas del historial](../../../test/pdf_protection.test.ts) detectaron que la ausencia del diálogo permitía exportar en claro. Cubren también la cancelación, el fallo del cifrado, la ausencia de Tauri, la salida sin contraseña y el uso de los bytes protegidos. Las [pruebas nativas](../../../src-tauri/tests/unit/pdf.rs) verifican claves, permisos, contenido, cifrado distinto en exportaciones repetidas y conservación exacta del adjunto en [el borrador MIME](../../../src-tauri/src/commands/files.rs).
- [x] Pasaron Oxfmt, Oxlint, TypeScript, Vite, las 479 pruebas del frontend, Rustfmt, Clippy con advertencias tratadas como errores y las 73 pruebas de Rust. Se compiló la aplicación 0.3.0 con dependencias bloqueadas, sin instalador ni artefactos de actualización.
- [x] En Windows y WebView2 se probaron gas y luz de seis periodos con datos ficticios. Se capturaron las salidas justo antes del diálogo de disco y del cliente de correo. pypdf y Poppler verificaron los seis PDF cifrados, las claves válidas e incorrectas, los permisos de impresión y copia y las restricciones de edición y anotación. El texto y el renderizado a 96 ppp coincidieron con los originales. Poppler mostró los mismos avisos de fuentes locales en ambas versiones. También se comprobaron la salida sin contraseña, la cancelación y el rechazo de claves de 128 bytes.
- [x] Retirados el perfil aislado, la compilación y los archivos de prueba. No se abrió Outlook ni se envió correo. La apertura del borrador en un perfil de correo de prueba sigue pendiente en el apartado 9.2.

**Reanudación**

Commit local `fix: protect comparison PDFs with AES-256 (step 10.1)`. Sin envío a GitHub, fusión ni publicación. Solicitar autorización antes de iniciar el paso 10.2. La incidencia se reproduce al escribir en Consultora antes de que termine [la carga de los ajustes](../../../src/js/views/settings/company.ts).

### 2026-12-18 · Paso 10.2 completado

#### Corrección

- [x] Se reprodujo la pérdida de lo escrito al abrir Consultora tanto cuando se retrasaba la configuración como cuando se retrasaba el logo. La navegación a Ajustes y la activación de la pestaña podían iniciar dos lecturas seguidas. La que terminaba en último lugar sustituía el formulario completo.
- [x] [Consultora](../../../src/js/views/settings/company.ts) aplica solo la última lectura solicitada. [Los campos de contacto](../../../src/js/views/settings/contact.ts) registran las ediciones antes de empezar a cargar, incluidos los borrados. Se actualizan los demás campos y se conserva el borrador al cambiar de pestaña o borrar el logotipo.
- [x] El usuario puede escribir durante la carga. El guardado queda desactivado mientras se lee la configuración o se procesa otra operación. Si la lectura de la configuración falla, se informa de cómo reintentar sin perder lo escrito. Tras guardar texto y logo se dejan de proteger solo los campos que siguen teniendo el valor enviado. Si el usuario sigue escribiendo, debe guardar esos cambios posteriores antes de cerrar la sesión. El [README](../../../README.md) explica el flujo.

#### Verificación

- [x] Se añadieron [ocho pruebas de regresión](../../../test/settings_company.test.ts) con respuestas controladas, sin esperas arbitrarias. Cubren ambas lecturas, respuestas fuera de orden, edición durante el guardado, borrado del logo, fallos de lectura y escritura, reintentos y reapertura durante la escritura del logo.
- [x] Pasaron Oxfmt, Oxlint, TypeScript, Vite, las 487 pruebas del frontend, Rustfmt, Clippy con advertencias tratadas como errores y las 73 pruebas de Rust. La compilación de escritorio de prueba usó dependencias bloqueadas, versión 0.3.0 y un identificador temporal, sin instalador ni artefactos de actualización.
- [x] En Windows y WebView2 se retrasaron respuestas reales de SQLite en un perfil aislado con datos ficticios. El formulario conservó el nombre y el borrado del correo mientras se actualizaba la ciudad. Una respuesta anterior al volver a Ajustes no reemplazó los valores nuevos. Se comprobó el primer guardado mientras se seguía escribiendo, se simuló un fallo de lectura y se reintentó con éxito.
- [x] Al reiniciar y desbloquear la base cifrada se verificaron los cuatro campos guardados. La edición posterior sin enviar se mantuvo al cambiar de vista y se descartó al cerrar la sesión. La prueba se ejecutó sin acceso a los servicios de precios. No hubo excepciones de interfaz.
- [x] Los 358 archivos comparados de la copia de prueba coincidían con la rama al normalizar los finales de línea. Se excluyeron los dos documentos actualizados durante la validación. Se retiraron el perfil, las copias y la compilación temporales.

**Reanudación**

Commit local `fix: preserve edits while company settings load (step 10.2)`. Las casillas numeradas del plan están completas. Quedan las comprobaciones manuales indicadas en 9.2. Al cerrar el paso, los commits del 10.1 y 10.2 estaban pendientes de envío a GitHub. Revisar `git status -sb` y `git log --oneline '@{upstream}..HEAD'` antes de continuar. Pedir autorización para la siguiente acción. Sin fusión ni publicación.

### 2026-12-19 · Auditoría previa a la integración completada

**Decisión recomendada — aplazar la fusión.** [Informe de la auditoría](../../auditoria-modernizacion-2026-12-19.md) sobre `c66238e` frente a `395a608`. GitHub confirmó los pasos 10.1 y 10.2. Las comprobaciones de la rama y las pruebas adicionales se hicieron sin cambiar el código de la aplicación ni las dependencias.

- [x] Instalación limpia, Oxfmt, Oxlint, TypeScript, Vite, 487 pruebas de frontend, Rustfmt, Clippy, 73 pruebas nativas y compilación del MSI de prueba. Sin diferencias frente a la base en 15.000 cálculos sintéticos.
- [x] Reproducción del borrado con SQLite en memoria en las dos revisiones. Confirmación en el ejecutable del MSI con perfil de prueba y base cifrada tras dos reinicios. Comprobados nueve apartados, nueve pestañas de Ajustes, edición durante lecturas, fallo simulado de parámetros y nueva selección de la carpeta de copias.
- [x] Revisados dependencias, integración continua, ramas y automatización de versiones. Se retiraron los datos de prueba y los archivos temporales. Las verificaciones manuales de 9.2 siguen pendientes.

**11 · Correcciones de la auditoría**

- [x] **11.1** Evitar que la purga elimine clientes con renovaciones vigentes o bloqueos activos. Probar límites, dependencias en cascada y dos inicios de sesión.
- [x] **11.2** Proteger los borradores y el guardado en Parámetros y en la retención de copias ante respuestas tardías o fallos de lectura.
- [x] **11.3** Conservar la carpeta de copias si el usuario vuelve a elegir la misma ubicación.
- [x] **11.4** Acordar cómo afecta una propuesta reciente a la inactividad sin contrato y alinear lógica, texto y pruebas.

**Reanudación**

Commit local `docs: record final modernization audit and integration risks`. La renovación de dependencias y las reglas de GitHub se mantienen como recomendaciones independientes. Sin envío, fusión ni publicación.

### 2026-12-19 · Paso 11.1 completado

**Criterio acordado** — El usuario autorizó el paso sobre `3320402` y eligió permitir la purga tras el margen de inactividad configurado, una vez vencidos todos los contratos. El último día del margen y el del bloqueo están incluidos. Por ejemplo, con 45 días se conserva la ficha el día 45 y se puede borrar desde el día 46 si cumple el resto de condiciones.

**Cambios**

- En `src/js/data/maintenance.ts` la purga exige más de 365 días desde el alta, ninguna comparativa conservada por nombre o identificador, ningún bloqueo vigente y todos los contratos fuera del margen. Evalúa las fechas de vencimiento y de fin de bloqueo por día local. Protege las fichas ante fechas imposibles, vencimientos ausentes o plazos invertidos. El CSV admite una firma vacía si se conoce el vencimiento.
- En `src/js/data/settings.ts` se reutiliza la lectura de parámetros actuales y anteriores. Si no existen, la purga aplica los 30 días iniciales sin escribir ajustes. Si no se pueden interpretar, conserva las fichas con contratos. Si el ajuste cambia antes de eliminar las fichas, se pospone su borrado. Se mantienen los plazos del historial, la transacción y el esquema nativo.
- En `src/html/views/settings/parameters.html` y `legal.html` se explica el efecto del margen y el borrado en cascada. El cambio se limita a la limpieza automática. El borrado manual y la detección de inactividad conservan su comportamiento.

**Comprobaciones**

- [x] Ocho regresiones en `test/data_retention.test.js` con claves externas y eliminaciones en cascada. Se completó el esquema de pruebas en `test/data_access.test.js`. Las seis primeras fallaron con el código anterior. La séptima reprodujo el cambio de margen durante la purga y la octava detectó altas vacías o imposibles y bloqueos invertidos. Las 43 pruebas específicas pasaron con `node --test test/data_retention.test.js test/data_access.test.js test/client_lifecycle.test.js`.
- [x] Se ejecutaron `pnpm format:check`, `pnpm lint`, `pnpm typecheck`, `pnpm test` y `pnpm build:frontend` en la copia limpia con los cambios y en la rama. Al acortar el aviso, `test/settings_dom.test.js` detectó el cambio en la etiqueta de los 30 días. Se conservó la etiqueta original y en la verificación final pasaron los 495 casos sin omisiones y todos los controles. El código nativo se mantuvo intacto. Pasaron 73 pruebas con `cargo +stable test --locked --manifest-path src-tauri/Cargo.toml`.
- [x] En Windows se compilaron la aplicación y un controlador temporal de pruebas con `pnpm tauri build --debug --no-bundle -- --locked`. Identificador y directorio de copias exclusivos, red externa deshabilitada y credenciales de la muestra cifrada de rusqlite 0.32.1. El primer intento detectó un CIF duplicado en los datos ficticios. Se cambió el CIF de prueba y se repuso la muestra antes de repetir el ensayo.
- [x] El alta manual, la importación CSV y los controles generaron 11 fichas, 11 suministros y 5 contratos. Tras cada uno de los dos reinicios posteriores se conservaron las mismas 7 fichas, 7 suministros y 4 contratos. Se verificaron los extremos de 364 y 366 días y ambas caras del límite de 365 días con una hora de margen. Con 45 días de cortesía se mantuvo el contrato del día 45 y se eliminó el del día 46. La ficha bloqueada continuó bloqueada. Sin errores de integridad referencial.
- [x] Ensayo adicional en memoria con una vista que fija la edad exacta al ejecutar el borrado. Tras corregir un sufijo decimal en los nombres sintéticos, coincidieron las 7.200 combinaciones de antigüedad, estado, bloqueo, comparativa y contratos con márgenes de 1, 15, 30, 45 y 180 días. Se conservaron 6.885 fichas y se eliminaron 315. Se retiraron el entorno de compilación, la base ficticia, sus copias y el perfil de WebView2.

**Límites y reanudación**

La ficha sin vencimiento legible sobrevivió a ambos arranques y la revisión de inactividad la marcó como inactiva. Valorar este caso con el usuario en 11.4. No se recuperan datos ya eliminados. La corrección solo está en la rama de modernización y las comprobaciones manuales de 9.2 siguen pendientes.

Commit local `fix: protect clients with retained contracts or active blocks during cleanup (step 11.1)`. Solicitar autorización para 11.2 antes de empezar. Sin envío a GitHub, fusión ni publicación.

### 2026-12-19 · Paso 11.2 completado

**Alcance** — El usuario autorizó el paso sobre `4d58a08` en la rama de modernización. Se mantienen los plazos, los límites del formulario y la selección de carpeta. El caso de volver a elegir la misma ubicación sigue en 11.3.

**Cambios**

- En `src/js/views/settings/parameters.ts` y `src/html/views/settings/parameters.html` los umbrales de renovación y los plazos de inactividad se cargan y guardan por separado. Se conservan las ediciones y los borrados desde el primer cambio. Una respuesta antigua se descarta. Si falla la lectura, solo se desactiva el guardado del grupo afectado y se ofrece **Reintentar lectura**. Guardar confirma los valores enviados y deja pendientes los cambios posteriores.
- En `src/js/data/settings.ts` un ajuste ausente admite valores iniciales y uno ilegible no se presenta como listo para guardar. Al inicializar las claves se evita reemplazar una escritura concurrente. Si otra operación se adelanta, se vuelve a leer su valor.
- En `src/js/views/backup.ts`, `src/js/views/backup/retention.ts` y `src/html/views/backup.html` el directorio y el plazo se leen de forma independiente. La respuesta del plazo no pisa lo escrito antes de salir del campo. Si el usuario confirma durante la lectura, el guardado espera a conocer el valor anterior. Tras un fallo de lectura se conserva el borrador y se pide confirmación después del reintento. Si falla la escritura se recupera el último plazo confirmado.
- En `src-tauri/src/commands/`, `backup_config.rs` centraliza la lectura y el reemplazo del archivo compartido. Se integró en `mod.rs`, `backup_settings.rs` y `backups.rs`. El valor inicial de siete días se aplica cuando falta el ajuste. Se validan los límites de 1 a 365 días y se evita sobrescribir un JSON ilegible. Si no se conoce el plazo, se sigue intentando crear la copia automática y se omite la eliminación de copias anteriores. Se conserva la carpeta predeterminada de respaldo cuando no se puede leer la ruta.

**Comprobaciones**

- [x] Se reprodujeron los fallos antes de corregirlos. Una lectura tardía cambió 21 a 17. Tras un error se sustituyeron 17/45/100 por 30/60/90 al guardar. Una inicialización antigua también reemplazó ajustes recién escritos. Se verificaron los reintentos, el orden de las respuestas y la edición durante el guardado con `node --test test/settings_parameters.test.js test/backup.test.js`. Pasaron los 19 casos, incluidos 16 nuevos.
- [x] Se reprodujo en Rust el uso de siete días ante JSON dañado, la sustitución del archivo y la aceptación de plazos inválidos. Con la bóveda de ejemplo, la versión anterior eliminó copias al leer un JSON incompleto. La corregida creó una copia y conservó las anteriores. Al recuperar un plazo de 19 días, solo se eliminó la automática de 30, respetando la de 10 y la manual de 30.
- [x] En la rama y en una exportación con los cambios pasaron `pnpm format:check`, `pnpm lint`, `pnpm typecheck`, `pnpm test` (511 casos, sin omisiones) y `pnpm build:frontend`. En Rust estable pasaron el formato, Clippy con `--all-targets -- -D warnings` y las 77 pruebas con dependencias bloqueadas. Se recompiló el ejecutable de Windows con `pnpm tauri build --debug --no-bundle -- --locked` y la configuración original.
- [x] En dos procesos independientes de Node con SQLite en disco, el segundo recuperó los valores guardados 21/45/100 y 11/75. La modificación posterior de 21 a 24 quedó en el borrador de la primera sesión. Pasó la comprobación de integridad de SQLite.

**Límites y reanudación**

- [x] Comprobación visual completada en 14.19. Se verificaron en WebView2 los avisos y botones de reintento de renovación, inactividad y retención de copias tras volver a ser legibles los ajustes.
- [x] Copia temporal `%TEMP%\cmp-112-f913a040` retirada en 14.19 tras comprobar que solo quedaban directorios vacíos.

Commit local `fix: preserve parameter drafts and protect backup retention on read errors (step 11.2)`. Solicitar autorización para 11.3 antes de continuar. Sin envío a GitHub, fusión ni publicación.

### 2026-12-19 · Paso 11.3 completado

**Alcance** — El usuario autorizó subir los commits pendientes y continuar con el siguiente paso. Se subieron `3320402`, `4d58a08` y `8d56132` a `origin/codex/modernizacion-comparetica`. Se verificó la referencia remota y [GitHub Actions](https://github.com/MrTech0/Comparetica/actions/runs/50495242378) completó correctamente JavaScript y Rust para `8d56132`. La rama `main` se mantuvo en `395a608`.

**Cambios**

- En `src-tauri/src/commands/backup_directory.rs` se resuelve el destino para la vista previa y el guardado. Elegir la carpeta activa, su contenedora o una ruta equivalente conserva los archivos y la configuración sin pedir confirmación. Se respetan incluso las rutas anidadas que pudieron crear versiones anteriores.
- Para un destino distinto se siguió la propuesta de la auditoría. Si está vacío, se reutiliza. Si tiene contenido, el aviso nativo de `backup_settings.rs` muestra el destino y el nombre de la carpeta que conservará los archivos anteriores. Solo aceptar permite renombrarla e iniciar una carpeta vacía. Cancelar conserva ambas ubicaciones. Se comprueba de nuevo la configuración después del aviso y se intenta revertir el cambio si falla el guardado. Si la reversión está bloqueada, se informa de la ruta de la carpeta anterior.
- En `src/js/views/wizard.ts` el asistente consulta la ruta nativa con `preview_backup_directory` y vuelve al segundo paso al cancelar, antes de guardar la consultora. Se actualizaron el registro de Tauri, el contrato de TypeScript generado, las pruebas y el README. La política de retención y la migración automática inicial de perfiles anteriores conservan su comportamiento. Esta corrección no recupera carpetas apartadas en versiones anteriores.

**Comprobaciones**

- [x] Se reprodujeron los tres fallos originales con archivos ficticios. El directorio activo se vaciaba al volver a elegir el padre, se creaba otra carpeta al elegirlo directamente y se trataba una ruta con `..` como nueva.
- [x] Pasaron las 14 pruebas de `backup_directory_tests.rs` en carpetas temporales. Incluyen confirmación, cancelación, reintento, conflictos de nombres, protección de datos de la aplicación, retención modificada durante la confirmación y vista previa sin escrituras. En Windows se verificó la recuperación al bloquear una copia y al impedir el reemplazo de `config.json`.
- [x] Pasaron los 13 casos de `node --test test/backup.test.js test/settings_flow.test.js`. Las pruebas del asistente y de Copias usan controles simulados y respuestas de Tauri simuladas.
- [x] Pasaron `pnpm format:check`, `pnpm lint`, `pnpm typecheck`, `pnpm build:frontend` y `pnpm test` con 513 pruebas. Con Rust estable pasaron el formato, Clippy con `--all-targets -- -D warnings` y las 91 pruebas con dependencias bloqueadas. Se compiló el ejecutable de Windows con `pnpm tauri build --debug --no-bundle -- --locked`.
- [x] Comprobación visual del diálogo nativo completada en 14.15. Se verificaron la cancelación, la conservación del archivo, la ruta anunciada al aceptar y la selección repetida de la carpeta activa.

Commit local `fix: preserve the active backup directory on repeated selection (step 11.3)`. El paso 11.3 queda pendiente de envío. Solicitar autorización para 11.4 antes de continuar. Sin fusión ni publicación.

### 2026-12-19 · Paso 11.4 completado

**Criterio acordado** — El usuario autorizó el paso sobre `f21ab58` y eligió contar la inactividad desde el alta o la última comparativa conservada, lo que sea más reciente, incluidas las rechazadas. Este criterio se aplica cuando no hay contratos ni aceptadas. Si falta un vencimiento o algún contrato tiene fechas incoherentes, la ficha activa conserva su estado hasta que se corrijan las fechas.

**Cambios**

- En `src/js/data/clients.ts` la consulta agrupa el historial por identificador y, para las comparativas antiguas sin identificador, por coincidencia de nombre. El plazo en meses mantiene los bloques de 30 días y el último día incluido. Una aceptada sin contrato conserva el plazo de 365 días más el margen. Si no se puede interpretar su fecha, se evita aplicar el plazo corto.
- La revisión se detiene si no se pueden leer los plazos. Si hay candidatos, la escritura vuelve a comprobar la actividad, los estados y los ajustes para respetar cambios concurrentes. Si no hay candidatos, se evita volver a guardar la base cifrada.
- `src/js/data/contract_dates.ts` comparte entre la revisión y `src/js/data/maintenance.ts` la comprobación de cada vencimiento por día local. El CSV sigue admitiendo la firma vacía. Se conservan las condiciones y plazos de la purga de 11.1.
- Se actualizaron el README y `src/html/views/settings/parameters.html`. La revisión se aplica al iniciar sesión después de la limpieza del historial. Las fichas ya inactivas se pueden reactivar desde Clientes. No se desbloquean fichas ni se recuperan comparativas ya eliminadas.

**Comprobaciones**

- [x] En la reproducción inicial con diez fichas, siete pasaron a inactivas. Con la corrección solo cambiaron las tres que habían agotado su plazo. En la segunda revisión se mantuvieron las siete activas y las tres inactivas.
- [x] Antes de corregir el comportamiento fallaron cinco pruebas específicas. Una comprobación posterior detectó el caso de la aceptada con fecha ilegible y se añadió una regresión. Pasaron los 64 casos de `node --test test/client_lifecycle.test.js test/data_retention.test.js test/data_access.test.js test/client_agent_views.test.js test/settings_dom.test.js`. Incluyen dos ciclos de purga y revisión, cambios concurrentes, límites, corrección de fechas y texto de Parámetros.
- [x] En SQLite en memoria con las nueve tablas y dos índices de `src-tauri/src/db/schema.rs` se probaron 22.464 casos sintéticos con distintos plazos, contratos, estados y comparativas. Coincidieron los 1.356 cambios previstos y los resultados del selector. El segundo pase no produjo cambios. Sin errores de claves externas.
- [x] Se verificó el plan de ejecución con 5.000 fichas y 6.666 comparativas sintéticas. Al igualar el tipo de identificador en la unión, SQLite usó un índice automático en el historial agrupado. La revisión de esa muestra pasó de 1.067 ms en la primera implementación a 28 ms en la final. Los tiempos dependen del equipo y de los datos.
- [x] Pasaron `pnpm format:check`, `pnpm lint`, `pnpm typecheck`, `pnpm build:frontend` y `pnpm test` con 523 pruebas sin omisiones. Con Rust estable pasaron el formato, Clippy con `--all-targets -- -D warnings` y las 91 pruebas con dependencias bloqueadas. Se recompiló el ejecutable de Windows con `pnpm tauri build --debug --no-bundle -- --locked`. Se verificó el HTML con pruebas automatizadas. No se abrió una sesión de escritorio con datos reales.

**Reanudación** — Commit local `fix: count recent proposals and protect uncertain contracts during inactivity checks (step 11.4)`. Todas las casillas numeradas están completas. Quedan en local los pasos 11.3 y 11.4. Pendiente acordar con el usuario el siguiente envío y las comprobaciones manuales de 9.2, 11.2 y 11.3. Sin fusión en `main` ni publicación.

## 12 · TypeScript 7.1.2 en todo el código propio de JavaScript y TypeScript

El usuario confirmó el 20 de diciembre de 2026 que quiere incluir herramientas, auxiliares y pruebas por etapas verificables. El backend de Rust, PowerShell, los recursos de terceros y los archivos compilados conservan su formato. Mantener el modo estricto sin silenciar errores. Al cerrar cada etapa comprobar los tipos, el formato, el análisis estático, todas las pruebas y la compilación. Revisar las rutas de automatización que cambien, sin publicar versiones.

- [x] **12.1** Verificar la versión estable, actualizar el compilador y el archivo de bloqueo. Comprobar todos los módulos de la aplicación y las pruebas de tipos.
- [x] **12.2** Migrar la configuración de Vite y los cuatro scripts de Node.js. Separar los tipos de Node de los del navegador, actualizar las rutas de ejecución y verificar los flujos de compilación y publicación con datos ficticios.
- [x] **12.3** Migrar los cuatro auxiliares de `test-support` y comprobar los consumidores y la detección de pruebas de Node.js.
- [x] **12.4** Migrar las pruebas de datos, reglas de negocio, cálculos, importación y herramientas. Comprobar que Node descubre y ejecuta todos los casos.
- [x] **12.5** Migrar las pruebas de las vistas, los diálogos y el puente de escritorio. Tipar las simulaciones e impedir que queden archivos propios sin comprobar. Revisar las referencias y repetir la verificación completa.

### 2026-12-20 · Paso 12.1 completado

- [x] Inicio desde `09a4b4f`. Los pasos 11.3 y 11.4 están en GitHub. El [control de la rama](https://github.com/MrTech0/Comparetica/actions/runs/50532570435) superó JavaScript y Rust.
- [x] `npm view typescript dist-tags` y la [publicación de Microsoft](https://github.com/microsoft/TypeScript/releases/tag/v7.1.2) confirman 7.1.2 como estable. La rama partía de 7.0.2 con 95 módulos en `src/js`, cuatro pruebas de tipos y 53 archivos JavaScript propios fuera del frontend.
- [x] Con 7.0.2 pasaron los tipos, la compilación y 523 pruebas. Se guardaron las huellas SHA-256 de los cuatro archivos compilados para compararlas. La comprobación previa con 7.1.2 mediante `pnpm dlx` pasó con la configuración del proyecto. Un ensayo adicional con `noImplicitReturns` localizó nueve retornos implícitos que revisar.
- [x] `package.json` y `pnpm-lock.yaml` fijan 7.1.2. Se comprobó la integridad del paquete con los metadatos de npm y se revisó que los cambios del bloqueo se limitan a TypeScript y sus binarios de plataforma. `pnpm install --frozen-lockfile --ignore-scripts` y `pnpm exec tsc --version` confirmaron la instalación.
- [x] Se mantienen `strict`, `erasableSyntaxOnly`, la resolución de Vite y ES2022. Se activaron `noImplicitReturns`, `noFallthroughCasesInSwitch`, `noImplicitOverride`, `noUnusedLocals` y `noUnusedParameters`. Se aclararon seis retornos síncronos o asíncronos y tres resultados opcionales en CSV, PDF, agentes, copias, historial, renovaciones y parámetros. Sin supresiones de diagnósticos.
- [x] En `test/runtime_assets.test.js` se comprueba la versión instalada y la lista efectiva con `tsc --showConfig`. Se contrastó además `tsc --listFilesOnly` con los archivos de Git. Se cubren los 95 módulos de la aplicación y las cuatro pruebas de tipos. La compilación de control de `09a4b4f` en memoria reprodujo el JavaScript inicial. La única diferencia en el JavaScript final es un retorno explícito al terminar el manejo de errores de Parámetros. El HTML referencia el nuevo nombre de archivo. El CSS y jsPDF conservaron sus huellas.
- [x] Pasaron `pnpm format:check`, `pnpm lint`, `pnpm typecheck`, `pnpm build:frontend` y `pnpm test` con 524 pruebas sin omisiones. Se compiló la aplicación de Windows con `pnpm tauri build --debug --no-bundle -- --locked`. Sin cambios en Rust, sin generar instalador ni publicar una versión.
- El ensayo adicional con `noUncheckedIndexedAccess` y `exactOptionalPropertyTypes` produjo 143 diagnósticos en 30 archivos. Son controles optativos ajenos a `strict`. Quedan documentados para valorar el tratamiento de datos ausentes en una mejora independiente. Se mantienen desactivados.

**Reanudación** — Commit local `build: upgrade to TypeScript 7.1.2 and verify strict frontend coverage (step 12.1)`. Solicitar autorización para 12.2. Los 53 archivos JavaScript propios son cinco herramientas, cuatro auxiliares y 44 archivos de pruebas. No convertir `src/assets/lib/jspdf.umd.min.js`, que se contrasta con la dependencia distribuida. Sin envío a GitHub, fusión ni publicación.

### 2026-12-20 · Paso 12.2 completado

**Alcance** — El usuario autorizó migrar Vite y los cuatro scripts de Node.js sobre `f582a68`. Se mantienen la rama de modernización, TypeScript 7.1.2 y la versión de la aplicación.

**Cambios**

- `pnpm typecheck` comprueba el frontend y luego `tsconfig.tools.json`. Las herramientas heredan el modo estricto y la sintaxis borrable. Usan NodeNext, los tipos de Node.js 26.6.12, `noUncheckedIndexedAccess` y `exactOptionalPropertyTypes`. El cliente conserva sus opciones. Se ajustaron Oxlint, Oxfmt y los finales de línea de Git.
- `vite.config.ts` y `scripts/html.ts` comprueban el plugin de Vite y la composición de fragmentos HTML. `scripts/tauri-contract.ts` tipa el registro, las firmas y los campos de los comandos. Se regeneró `src/js/tauri_commands.ts` y se actualizaron las rutas de las pruebas, el montaje de la página y la documentación.
- `scripts/build.ts` separa la ejecución de Tauri del tratamiento de los archivos. Solo se renombran y copian el MSI y su firma con el sufijo de idioma. La carpeta de Descargas depende de que exista el perfil de Windows. Las pruebas usan directorios temporales.
- `scripts/update-latest-json.ts` comprueba la forma de los datos externos antes de usarlos. Se validan los estados de borrador y versión preliminar, los archivos, las referencias y las variables de Actions. En `.github/workflows/publish.yml` cambiaron solo las dos rutas del script. La fase de publicación sigue usando únicamente módulos nativos de Node.js.

**Comprobaciones**

- [x] Con la versión previa pasaron 47 pruebas específicas. Las nuevas comprobaciones detectaron cinco fallos iniciales, entre ellos que el simulador podía aceptar `"false"` como indicador de borrador. Durante la migración se corrigió además el error de contenido vacío para que siguiera identificando `main`. Pasaron los 51 casos de `node --test test/frontend_build.test.js test/release_update.test.js test/runtime_assets.test.js test/ui_structure.test.js test/history_email.test.js`.
- [x] Se comparó `tsc --listFilesOnly` con los archivos del proyecto. Se verificaron 95 módulos y cuatro pruebas de tipos sin los globales de Node, y cinco herramientas sin DOM. El contrato de Tauri solo cambia el comentario con el nombre del generador. El HTML, el JavaScript, el CSS y la biblioteca de PDF compilados con Vite conservaron sus cuatro huellas SHA-256.
- [x] Pasaron la instalación con archivo de bloqueo congelado, `pnpm format:check`, `pnpm lint`, `pnpm typecheck`, `pnpm build:frontend` y `pnpm test` con 528 pruebas sin omisiones. Con Rust estable pasaron el formato, Clippy y las 91 pruebas. Se compiló la aplicación de Windows con `pnpm tauri build --debug --no-bundle -- --locked`.
- [x] Se probaron MSI y firmas ficticios, respuestas simuladas de GitHub, reintentos, borrador inválido y rechazo de los dos modos del script fuera de Actions. No se usaron claves reales ni se generó o publicó una versión.

**Reanudación** — Commit local `build: migrate Vite and Node tooling to strict TypeScript (step 12.2)`. Los pasos 12.1 y 12.2 están en local. Quedan 48 archivos propios en JavaScript, cuatro auxiliares y 44 pruebas. Solicitar autorización para 12.3 antes de continuar.

### 2026-12-20 · Paso 12.3 completado

**Alcance** — Se subieron los commits `f582a68` y `8142690` a `origin/codex/modernizacion-comparetica` antes de iniciar la migración. Se verificaron la referencia remota y el [resultado de la integración continua](https://github.com/MrTech0/Comparetica/actions/runs/50568287233). El usuario autorizó el paso 12.3.

**Cambios**

- Se migraron a TypeScript 7.1.2 los cuatro auxiliares de `test-support/` para la consultora, el montaje de la página, el PDF y SQLite. Se actualizaron los 27 archivos que los importan. La utilidad compartida [environment.ts](../../../test-support/environment.ts) usa los tipos del contrato de Tauri y restaura las propiedades globales con sus descriptores originales.
- Se añadió [tsconfig.tests.json](../../../tsconfig.tests.json) a `pnpm typecheck`. Combina los tipos de Node.js y el DOM en modo estricto. Oxlint rechaza `any` explícito en auxiliares y pruebas de TypeScript. Las cuatro pruebas de tipos permanecen en el proyecto del navegador.
- La única modificación del frontend es la anotación del temporizador de sugerencias de renovación. `ReturnType<typeof setTimeout>` admite el identificador que devuelve el entorno en que se ejecuta. Se mantienen los 150 ms y la cancelación.

**Comprobaciones**

- [x] Antes de la migración pasaron 528 casos de 44 archivos, incluidos 364 de los 27 consumidores. Las pruebas nuevas detectaron la ausencia del proyecto de tipos y la pérdida del descriptor de `localStorage` al desmontar la simulación. Se corrigieron ambos problemas. En la primera ejecución completa, la prueba de vista previa detectó que el simulador inicializaba el campo de contraseña demasiado pronto. Se conservó la distinción entre campo sin abrir y contraseña en blanco.
- [x] Con Node.js 26.15.0 pasaron 531 casos y 35 suites, sin omisiones ni cancelaciones. Los 27 consumidores pasaron sus 367 casos. Descontados los tres casos nuevos, coincidieron los nombres de las pruebas y suites anteriores en ambos conjuntos. En los 44 archivos se comparó también el código previo, con las únicas diferencias de las rutas y los casos añadidos. En un directorio temporal `node --test` descubrió juntos un archivo `.test.js` y otro `.test.ts` que importaban el mismo auxiliar TypeScript.
- [x] `tsc --listFilesOnly` confirmó los 95 módulos y cuatro pruebas de tipos sin los globales de Node, las cinco herramientas sin DOM y los cinco auxiliares de pruebas con Node y DOM. Pasaron la instalación con el archivo de bloqueo congelado, `pnpm format:check`, `pnpm lint`, `pnpm typecheck`, `pnpm build:frontend` y `pnpm test`.
- [x] Pasaron el formato de Rust, Clippy con `--all-targets -- -D warnings` y las 91 pruebas con dependencias bloqueadas. Se compiló la aplicación de Windows con `pnpm tauri build --debug --no-bundle -- --locked`. Coincidieron las cuatro huellas SHA-256 de `dist/` con las de 12.2.

**Reanudación** — Commit local `test: migrate shared helpers to strict TypeScript and restore Node globals (step 12.3)`. Quedan 44 archivos propios en JavaScript, todos en `test/`. Solicitar autorización para 12.4 antes de migrar las pruebas de datos, reglas de negocio, cálculos, importación y herramientas. Sin fusión en `main` ni publicación de versión.

### 2026-12-20 · Paso 12.4 completado

**Alcance** — El usuario autorizó subir el commit `8650b86` del paso 12.3 y continuar con 12.4. La referencia de GitHub coincidió con ese commit y [la integración continua de 12.3](https://github.com/MrTech0/Comparetica/actions/runs/50571525858) terminó correctamente. Los cambios de 12.4 se limitan a pruebas, auxiliares y documentación.

**Cambios**

- Se migraron 15 archivos `.test.js` a `.test.ts` con TypeScript 7.1.2 y el modo estricto del proyecto de pruebas. Se actualizaron los comandos del README y los enlaces de este plan.
- En `calculator`, `cups_validation`, `client_lifecycle`, `comparison_branding`, `comparison_status_persistence`, `data_access` y `data_retention` se tiparon las entradas y los resultados de SQLite. [prepareSql](../../../test-support/sqlite.ts) comparte el enlace de parámetros entre las simulaciones. Las pruebas que envían valores deliberadamente inválidos usan firmas locales para reproducir entradas ajenas al contrato de TypeScript. Las firmas de producción permanecen intactas.
- En `csv_parser`, `csv_encoding`, `csv_mapping` y `csv_import_lifecycle` se conservan los casos de importación y sus archivos de ejemplo. Los tres archivos de integración reutilizan el [entorno de CSV](../../../test-support/csv.ts) para simular los controles, el arrastre, la selección y las llamadas a Tauri. Cada prueba restaura las propiedades globales al finalizar.
- En `frontend_build`, `release_update`, `runtime_assets` y `ui_structure` se tiparon los datos de compilación, la simulación de GitHub, los nodos de sintaxis de Vite y la composición de los fragmentos. Se comprueban también comandos y claves dinámicos y claves literales válidas. Las pruebas de publicación usan archivos y respuestas ficticias.

**Comprobaciones**

- [x] Con Node.js 26.15.0 se compararon los 44 archivos y los nombres de los casos y suites antes y después. Coincidieron las 200 pruebas y 18 suites de los 15 archivos migrados y las 531 pruebas y 35 suites detectadas con `node --test`. Sin fallos, omisiones ni cancelaciones.
- [x] `tsc --listFilesOnly` confirmó los 15 archivos de pruebas y seis auxiliares, los 95 módulos del frontend y cuatro pruebas de tipos sin los globales de Node, y las cinco herramientas sin DOM. Se corrigieron dos importaciones duplicadas detectadas por Oxlint. Pasaron `pnpm install --frozen-lockfile --ignore-scripts`, `pnpm format:check`, `pnpm lint`, `pnpm typecheck`, `pnpm build:frontend` y `pnpm test`.
- [x] Pasaron el formato de Rust, Clippy con `--all-targets -- -D warnings` y las 91 pruebas con dependencias bloqueadas. Se compiló la aplicación de Windows con `pnpm tauri build --debug --no-bundle -- --locked`. Las cuatro huellas SHA-256 de `dist/` coinciden con las de 12.3.

**Reanudación** — Commit local `test: migrate data, calculation, CSV and tooling tests to TypeScript (step 12.4)`. Solicitar autorización para 12.5. Quedan 29 archivos `.test.js` de vistas, diálogos e integración con el escritorio, incluidos el comparador y las pruebas de PDF. Sin fusión en `main` ni nueva versión.

### 2026-12-20 · Paso 12.5 completado

**Alcance** — El usuario autorizó el último paso de la migración a TypeScript sobre el commit local `9919b09` de 12.4. Se mantuvo la versión `0.3.0`.

**Cambios**

- [x] Se migraron a `.test.ts` los 29 archivos restantes de configuración, logotipos, autenticación, copias, clientes y agentes, navegación, Inicio, tarifas, calculadora, renovaciones, historial, PDF, diálogos y puente de escritorio. Los simuladores conservan los casos con fechas no válidas, registros antiguos, cancelaciones y respuestas fuera de orden.
- [x] El [entorno de pruebas](../../../test-support/environment.ts) permite simular la ausencia de objetos globales y restaura sus descriptores al finalizar. Se comparten controles por identificador y el acceso al puente simulado de Tauri. Los [auxiliares del historial](../../../test-support/history.ts) reúnen los datos de las comparativas y los controles de sus filas. Los comandos ficticios y los registros incompletos se acotan a las pruebas.
- [x] En la aplicación solo cambió el tipo del temporizador de los [controles del historial](../../../src/js/views/history/controls.ts). Se deduce de `setTimeout` para que el mismo código compile con el DOM y en pruebas con los tipos de Node.js. Se conservan el plazo y la cancelación.
- [x] Una [prueba de inventario](../../../test/runtime_assets.test.ts) compara los archivos propios con las entradas de los tres proyectos estrictos de TypeScript. Antes de la migración detectó los 29 archivos JavaScript. La copia externa de jsPDF se verifica por separado frente al paquete instalado. El [README](../../../README.md) recoge los comandos y las rutas actuales. Oxfmt comprueba los archivos TypeScript.

**Comprobaciones**

- [x] Con Node.js 26.15.0 coincidieron los nombres de las 331 pruebas y 17 suites de los 29 archivos migrados y los de las 531 pruebas y 35 suites previas en los 44 archivos. Con la nueva prueba pasaron 532, sin fallos, omisiones ni cancelaciones.
- [x] Con TypeScript 7.1.2, `tsc --listFilesOnly` confirmó los 95 módulos de la aplicación y las cuatro pruebas de tipos, cinco herramientas y los 44 archivos de pruebas con siete auxiliares. Pasaron `pnpm install --frozen-lockfile --ignore-scripts`, `pnpm format:check`, `pnpm lint`, `pnpm typecheck`, `pnpm build:frontend` y `pnpm test`.
- [x] Pasaron el formato de Rust, Clippy con `--all-targets -- -D warnings` y las 91 pruebas de Rust con dependencias bloqueadas. Se compiló la aplicación para Windows con `pnpm tauri build --debug --no-bundle -- --locked`. Las huellas SHA-256 de los cuatro archivos de `dist/` coinciden con las del paso 12.4.
- [x] Se verificaron los enlaces locales del README y de este plan y se actualizaron diez rutas que aún apuntaban a archivos JavaScript migrados. Las menciones a extensiones antiguas en las entradas históricas describen el estado de cada etapa.

**Reanudación** — La migración a TypeScript 7.1.2 queda completada. El commit local `test: finish strict TypeScript migration for views and desktop integrations (step 12.5)` sigue a `9919b09` de 12.4. Solicitar autorización para subir ambos a la rama de trabajo y comprobar la integración continua en GitHub. Se conservan las comprobaciones manuales de escritorio indicadas al inicio del plan. Sin fusión en `main`, instalación ni publicación de versión.

## 13 · Validación de datos en tiempo de ejecución

Incorporar Zod de forma selectiva en la interfaz. Conservar los controles de Rust y las reglas de negocio. Distinguir datos ausentes, antiguos e ilegibles. Evitar conversiones implícitas y conservar los campos desconocidos cuando haya que volver a guardar un registro. Usar datos ficticios en las pruebas y omitir los valores personales de los diagnósticos.

- [x] **13.1** Integrar Zod y comprobar su compatibilidad con TypeScript, Vite, Node y la política de seguridad de Tauri. Medir el tamaño de compilación y el coste de validación.
- [x] **13.2** Validar las comparativas actuales y antiguas al leerlas. Cubrir las renovaciones, la calculadora y los informes. Reproducir el caso de `tipo_tarifa` numérico en la precarga y comprobar que una fila dañada no impida usar el resto.
- [x] **13.3** Revisar la configuración de la consultora, los umbrales de renovación y los plazos de inactividad. Conservar las claves anteriores y bloquear la purga si los parámetros son ilegibles.
- [x] **13.4** Validar los tramos de comisiones conservando los formatos anteriores y los límites.
- [x] **13.5** Validar la respuesta de Red Eléctrica manteniendo los precios PVPC válidos cuando falte otro indicador.
- [x] **13.6** Revisar la importación CSV y los resultados de Tauri y SQLite. Incorporar esquemas solo donde aporten comprobaciones adicionales y registrar las decisiones.
- [x] **13.7** Unificar validaciones redundantes, revisar el impacto en la arquitectura, repetir las mediciones y completar las pruebas de regresión.

### 2026-12-20 · Paso 13.1 completado

- [x] Los commits de 12.4 y 12.5 están en GitHub. [CI de `bae1609`](https://github.com/MrTech0/Comparetica/actions/runs/50662120068) superó las 532 pruebas de Node.js y las 91 de Rust.
- [x] El usuario autorizó añadir la fase 13 y ejecutar solo 13.1. En la rama limpia, pasaron las 532 pruebas iniciales. Vite generó 224 556 bytes de JavaScript de aplicación, 69 169 con `gzipSync` de Node.js 26.15.0, sin contar jsPDF.
- [x] Se instaló Zod 4.6.7 con versión exacta y sin scripts de instalación. El registro de npm y [GitHub](https://github.com/colinhacks/zod/releases/tag/v4.6.7) coincidieron. Se añadió únicamente Zod al bloqueo.
- [x] El ensayo de `test/validation.test.ts` detectó un intento de usar `Function` con la importación directa. Al usar `src/js/validation.ts` con `jitless` pasó sin intentos. Pasaron TypeScript, Oxlint y Oxfmt.
- [x] Con Edge 159.0.4402.72 sin interfaz, dos páginas temporales ejecutaron el mismo esquema empaquetado con Vite y la CSP de `src-tauri/tauri.conf.json`. Ambas aceptaron un número y rechazaron el texto equivalente. La página de control con Zod directo registró un evento de infracción de `script-src` por `eval`. Con [la configuración de la aplicación](../../../src/js/validation.ts) hubo cero. Oxlint rechazó las importaciones estáticas de `zod` y `zod/v4` y aceptó la entrada común. La comprobación de Edge es independiente del WebView2 de una instalación real.

**Mediciones del paso 13.1**

Vite 8.4.2 compiló en memoria la misma aplicación con y sin un esquema ficticio añadido a la entrada. Para mantenerlo en el paquete se expuso solo en la variante experimental. El esquema declaraba los tipos de `{"label":"Demo","amount":0,"enabled":true,"details":{"unit":"kWh","values":[1,2,3]}}`. La entrada incorrecta usó `"0"` en `amount`. Se midió el JavaScript de la aplicación con `Buffer.byteLength` y `gzipSync`, sin la copia externa de jsPDF.

| Variante | Bytes | Bytes gzip | Aumento gzip |
|---|---:|---:|---:|
| Aplicación de referencia | 224 556 | 69 169 | 0 |
| Con el esquema en Zod | 308 941 | 92 786 | 23 617 |
| Con el mismo esquema en Zod Mini | 239 300 | 73 878 | 4 709 |

Se mantiene Zod convencional por la legibilidad de su API. La carga es local. Revisar la diferencia en 13.7 con los esquemas de negocio. La aplicación de 13.1 todavía no importa el módulo desde una vista. Las variantes de medición no se distribuyen.

En Node.js 26.15.0, tras tres series de calentamiento, la mediana de once series fue de 0,59 µs por lectura con `JSON.parse`, 1,63 µs al añadir `safeParse` y 3,88 µs con un valor incorrecto. Se procesaron 10 000 entradas válidas o 1 000 inválidas por serie, reutilizando el esquema. Son tiempos orientativos en este equipo para datos ficticios. Excluyen el arranque, la base de datos y el renderizado.

**Verificación final**

- [x] Pasaron la instalación con el bloqueo congelado y sin scripts, Oxfmt, Oxlint, TypeScript 7.1.2 y las 533 pruebas de Node.js, incluida [la nueva prueba](../../../test/validation.test.ts). También pasó al ejecutarla con `--disallow-code-generation-from-strings`. `pnpm audit --prod` no informó de vulnerabilidades conocidas.
- [x] Pasaron el formato de Rust, Clippy con las advertencias como errores y las 91 pruebas con dependencias bloqueadas. Se completaron `pnpm build:frontend` y `pnpm tauri build --debug --no-bundle -- --locked`. Las cuatro huellas SHA-256 de `dist/` coinciden con las de `bae1609`. Sin cambios en la CSP, instalación ni publicación de versión.

**Reanudación** — Commit local `build: configure Zod for the Tauri content security policy (step 13.1)`. Solicitar autorización para 13.2. El caso de la tarifa numérica sigue pendiente de ese paso. La prueba con el WebView2 de la aplicación instalada queda para la validación de escritorio con esquemas de negocio.

### 2026-12-21 · Paso 13.2 completado

- [x] El usuario autorizó solo 13.2 sobre el commit local `ff77060`. El diagnóstico previo reprodujo una excepción al leer una tarifa numérica en la precarga de una renovación. La aplicación ya admite comparativas con precios parciales y registros anteriores sin identificador.
- [x] Antes del cambio fallaron tres pruebas de lectura y cinco de integración. Una tarifa numérica dejó guardar una renovación vacía después de fallar la precarga. También se reprodujeron la selección por nombre con un identificador nulo y la generación de un informe con datos dañados. Las cuatro pruebas de lectura ya pasan tras sustituir la aserción de tipo por el esquema.
- [x] Los esquemas admiten registros parciales y validan los campos conocidos sin reconstruir el objeto. Pasaron 153 pruebas de lectura, cálculo, PDF, historial y renovaciones con la generación dinámica desactivada.
- [x] Una prueba adicional detectó que el historial podía escribir «Firmado y Activado» antes de detectar datos inválidos. Ahora la [acción de firma](../../../src/js/views/history/actions.ts) valida la comparativa antes de escribir. Pasaron las 72 pruebas de bloqueo y suministros.
- [x] Se generaron en memoria facturas ficticias de luz 2.0TD, luz 3.0TD y gas RL.1 con el motor de `395a608`. Se recuperaron sin pérdidas en los tres casos. Edge 159 ejecutó el nuevo lector empaquetado con Vite y la CSP de Tauri. Aceptó los dos registros de prueba válidos y rechazó los cuatro dañados sin infracciones de la política.
- [x] Pasaron la instalación con el bloqueo congelado y sin scripts, Oxfmt, Oxlint, TypeScript, la compilación con Vite y las 543 pruebas de Node.js (10 nuevas). Pasaron también el formato de Rust, Clippy con advertencias como errores y las 91 pruebas de Rust. Se compiló la aplicación de Windows con `pnpm tauri build --debug --no-bundle -- --locked`.

**Comportamiento comprobado**

- El [lector](../../../src/js/domain/comparisons.ts) valida los campos conocidos de luz, gas, tarifas, importes y consultora sin alterar los campos adicionales ni reescribir la base de datos. Los [casos de lectura](../../../test/saved_comparisons.test.ts) cubren ceros, campos ausentes, identificadores inválidos, tipos incorrectos y errores sin valores personales.
- Al buscar consumos, [la calculadora](../../../src/js/views/calculator_view.ts) puede saltar una fila dañada y recuperar la siguiente compatible. Al relanzar un registro concreto avisa y limpia los datos anteriores si el registro es inválido. El tipo de la propuesta asocia cada energía con los datos de su factura.
- Una tarifa numérica ya no permite firmar ni guardar una renovación vacía. La precarga valida antes de buscar la ficha. Un identificador inválido impide buscar por nombre. Los informes rechazan la comparativa dañada antes de preparar el PDF o el correo.

**Tamaño y reanudación**

Con el primer esquema de negocio en uso, el JavaScript de la aplicación pasó de 224 556 a 313 243 bytes. Con `gzipSync` de Node.js y excluyendo jsPDF, pasó de 69 169 a 94 475 bytes (+25 306). Repetir la medición en 13.7 con los demás esquemas.

Commit local `fix: validate saved comparisons before reuse and signing (step 13.2)`. Quedan en local 13.1 (`ff77060`) y 13.2. Sin cambios en `main` ni publicación de versión. Las pruebas usaron datos ficticios. Queda pendiente comprobar la aplicación instalada en WebView2. Solicitar autorización para 13.3.

### 2026-12-21 · Paso 13.3 completado

- [x] Se subieron `ff77060` y `83ce44f` a `codex/modernizacion-comparetica` y se verificó la referencia remota. `main` sigue en `395a608`. Pasaron JavaScript y Rust en la [CI de 13.2](https://github.com/MrTech0/Comparetica/actions/runs/50710516864).
- [x] Antes del cambio pasaron las 92 pruebas específicas con `--disallow-code-generation-from-strings`. Se revisaron las entradas de la consultora, los límites del formulario, los nombres anteriores de los ajustes y los controles de los borrados en SQLite.
- [x] Fallaron inicialmente siete pruebas de plazos, umbrales, migración y borrado. Fallaron otras cinco de configuración, formulario e historial de la consultora. Tras los cambios, las doce pasaron. Pasaron TypeScript, Oxlint y 555 pruebas de Node.js.
- [x] Dos pruebas más reprodujeron el bloqueo del historial y la falta de acceso a contactos con nombres anteriores. Tras la corrección pasaron las 36 pruebas de consultora y comparativas del grupo.
- [x] Pasaron las 106 pruebas específicas con generación dinámica desactivada, las 557 de Node.js (14 nuevas) y las 91 de Rust. También pasaron la instalación con el bloqueo congelado y sin scripts, Oxfmt, Oxlint, TypeScript, Vite, el formato de Rust y Clippy con advertencias como errores.
- [x] Edge 159 ejecutó los esquemas empaquetados con Vite y la política de seguridad de Tauri sin infracciones. Se probaron contactos numéricos, ceros iniciales, claves anteriores, umbrales desordenados y plazos fuera de rango o contradictorios. Se completó `pnpm tauri build --debug --no-bundle -- --locked` para Windows. El JavaScript de la aplicación sin jsPDF pasó de 313 243 a 314 464 bytes y de 94 475 a 94 719 con `gzipSync` (+244).

**Decisiones y comprobaciones**

- La [consultora](../../../src/js/domain/company.ts) comparte el esquema de campos conocidos con las comparativas. Al editar se conservan las claves desconocidas en Ajustes. La migración solo inicializa una clave ausente y respeta las ediciones concurrentes. Si la identidad es ilegible, el historial sigue disponible y aplaza la copia. La [edición de contactos](../../../src/js/views/settings/contact.ts) actualiza las claves anteriores de nombre, teléfono y correo cuando existen.
- Los [parámetros](../../../src/js/domain/settings.ts) respetan los límites del formulario. Si los umbrales de renovación no se pueden leer, el radar usa 30, 60 y 90 días sin escribirlos. Los ajustes ausentes de inactividad admiten los plazos iniciales de 3 meses y 30 días. Si hay dos nombres para un mismo plazo, ambos deben ser válidos y coincidir.
- Un ajuste de inactividad ilegible bloquea la [revisión de estado](../../../src/js/data/clients.ts) y toda la [purga automática](../../../src/js/data/maintenance.ts), incluidas las comparativas y las fichas sin contratos. Cada borrado comprueba dentro de la transacción que el ajuste sigue intacto. Las [pruebas con SQLite](../../../test/data_retention.test.ts) cubren la corrección del ajuste y un cambio entre la lectura y el inicio del lote. No se modificaron los plazos de conservación ni el borrado manual.

**Reanudación** — Commit local `fix: validate stored settings and suspend cleanup on invalid inactivity periods (step 13.3)`. En GitHub están 13.1 y 13.2. Las comprobaciones usaron datos ficticios. Queda pendiente la prueba manual en el WebView2 de la aplicación instalada. Sin cambios en `main` ni publicación de versión. Solicitar autorización para 13.4.

### 2026-12-21 · Paso 13.4 completado

- [x] Se subió `9fbd63f` a `codex/modernizacion-comparetica` y se verificó la referencia remota. `main` sigue en `395a608`. Pasaron JavaScript y Rust en la [CI de 13.3](https://github.com/MrTech0/Comparetica/actions/runs/50771534671).
- [x] Antes del cambio pasaron las 58 pruebas específicas con `--disallow-code-generation-from-strings`. Se revisaron las tarifas antiguas de `fe330c8`, las unidades de `4e20e01`, las reglas de cálculo de `395a608` y el comportamiento actual del catálogo.
- [x] Antes de corregir los fallos se reprodujeron cinco problemas de lectura y cálculo y dos de guardado de tarifas. Edge también confirmó que editar el tramo descartaba los campos adicionales y que se aceptaba una unidad incorrecta. Tras el cambio pasaron las 65 pruebas específicas iniciales y la comprobación de edición en Edge.
- [x] Se compararon 11 352 ofertas ficticias de gas RL.1 y luz 2.0TD y 3.0TD con `9fbd63f` mediante igualdad estricta de los resultados completos. Coincidieron todas las ofertas válidas. Cuando un tramo de potencia indicaba kWh en vez de kW se aplicaban 90 € por error. Ahora se conserva la comisión válida de consumo de 12,50 €. Se añadió una prueba de guardado de la comparativa para este caso.
- [x] Pasaron las 66 pruebas específicas con generación dinámica desactivada, las 565 de Node.js (8 nuevas) y las 91 de Rust. También pasaron la instalación con el bloqueo congelado y sin scripts, Oxfmt, Oxlint, TypeScript, la compilación con Vite, el formato de Rust y Clippy con advertencias como errores.
- [x] En Edge 159 con Vite y la política de seguridad de Tauri, cambiar «Hasta» por «Desde» conservó los datos adicionales de la fila y eliminó el límite sobrante. Una unidad incorrecta no sustituyó las filas ya mostradas. No se registraron infracciones. Se revisó además la tabla del catálogo con tres tarifas ficticias y seis grupos de consumo y potencia.
- [x] Se completó `pnpm tauri build --debug --no-bundle -- --locked` para Windows. El JavaScript de la aplicación sin jsPDF pasó de 314 464 a 315 383 bytes y de 94 719 a 94 814 con `gzipSync` (+95).

**Decisiones y comprobaciones**

- El [esquema de tramos](../../../src/js/domain/commissions.ts) admite los registros antiguos con `hasta` y `comision`, además de «Hasta», «Desde» y «Rango». Conserva ceros y decimales. Rechaza tipos, unidades y límites contradictorios, importes negativos y valores no finitos. Los errores omiten el JSON recibido.
- El [formulario](../../../src/js/views/tariffs/tiers.ts) conserva las claves adicionales al editar o reordenar un tramo. Antes de insertar o actualizar una tarifa, la [capa de datos](../../../src/js/data/tariffs.ts) comprueba el grupo de consumo en kWh y el de potencia en kW cuando corresponde. La unidad puede faltar en registros anteriores. SQLite conserva la tarifa previa si la edición es inválida.
- El [cálculo](../../../src/js/views/calculator/offers.ts) sigue aplicando los límites inclusivos, la última coincidencia, la regla para huecos y la mayor de las comisiones de luz. Un grupo ilegible aporta cero sin afectar a los demás. Las [pruebas de comisiones](../../../test/commissions.test.ts) y el [README](../../../README.md) describen estos casos. No se recalculan comparativas guardadas.

**Reanudación** — Commit local `fix: validate commission tiers and units without changing valid payouts (step 13.4)`. En GitHub está el trabajo hasta 13.3. Se usaron datos ficticios. Queda pendiente comprobar la aplicación instalada en WebView2. Sin cambios en `main` ni publicación de versión. Solicitar autorización para 13.5.

### 2026-12-21 · Paso 13.5 completado

- [x] Se subió `a9ffa43` a `codex/modernizacion-comparetica` y se verificó la referencia remota. `main` sigue en `395a608`. Pasaron JavaScript y Rust en la [CI de 13.4](https://github.com/MrTech0/Comparetica/actions/runs/50781992125).
- [x] Antes del cambio pasaron las nueve pruebas de Inicio con `--disallow-code-generation-from-strings`. Se revisó el formato de la [API de Red Eléctrica](https://www.ree.es/es/datos/apidatos) y se consultaron tres fechas. El 20 de diciembre de 2026 se recibieron 24 precios PVPC y 96 mayoristas. El 29 de marzo se recibieron 23 y 92, y el 25 de octubre, 25 y 100.
- [x] Se reprodujeron siete fallos en la identificación y validación de series, fechas, medias y diagnósticos. Con el nuevo lector pasaron las 17 pruebas de Inicio, TypeScript y Oxlint. Se contrastaron los 72 precios PVPC, 288 mayoristas y las seis medias de los tres días de prueba. Al retirar o dañar el indicador mayorista se mantuvo el PVPC íntegro.
- [x] Se corrigió un caso adicional en el que un precio de las 10:15 se mostraba como una hora completa. El precio mayorista sigue admitiendo intervalos de quince minutos. Se volvió a comprobar la igualdad de las tres respuestas reales y sus variantes sin mayorista válido. Las 19 pruebas de Inicio pasaron tanto con `TZ=Europe/Madrid` como con `TZ=UTC`, sin generación dinámica de código.
- [x] Edge 159 ejecutó la plantilla de Inicio y el código empaquetado con Vite bajo la política de seguridad de Tauri. Con respuestas simuladas, la falta del precio mayorista y un importe en texto mantuvieron las 24 tarjetas PVPC. Se probó además la consulta de ayer, el fallo de ambos intentos y la recuperación posterior. Sin infracciones de la política.
- [x] Pasaron la instalación con el bloqueo congelado y sin scripts, Oxfmt, Oxlint, TypeScript, la compilación con Vite, las 575 pruebas de Node.js (10 nuevas), el formato de Rust, Clippy con advertencias como errores y las 91 pruebas de Rust.
- [x] Se completó `pnpm tauri build --debug --no-bundle -- --locked` para Windows. El JavaScript de la aplicación sin jsPDF pasó de 315 383 a 315 746 bytes y de 94 814 a 95 006 con `gzipSync` (+192).

**Decisiones y comprobaciones**

- El [lector de mercado](../../../src/js/domain/market.ts) comprueba el contenedor y cada indicador de manera independiente. Para cada uno toma la primera serie válida. Descarta los que identifican a la vez PVPC y mercado mayorista. Admite el cero y los precios negativos. Rechaza valores JSON `null`, cadenas y cifras no finitas.
- Las fechas deben pertenecer al día consultado. Una entrada incorrecta o un instante repetido invalida su serie completa. Se distinguen las dos horas locales repetidas de octubre por su desplazamiento. No se impone una longitud fija a las series.
- [Inicio](../../../src/js/views/home.ts) conserva el PVPC de hoy si solo falta el mayorista. Si no obtiene un PVPC válido, consulta el día natural anterior. Si ambos intentos fallan, retira las cifras. Los errores de lectura de JSON no incluyen el cuerpo de la respuesta. Las [pruebas automatizadas](../../../test/home_market.test.ts) usan datos ficticios sin consultar la red. Las comprobaciones con la API pública se hicieron aparte en memoria.

**Reanudación** — Commit local `fix: validate REE price series independently and keep valid PVPC data (step 13.5)`. En GitHub está el trabajo hasta 13.4. Queda pendiente comprobar la aplicación instalada en WebView2. Sin cambios en `main` ni publicación de versión. Solicitar autorización para 13.6.

### 2026-12-21 · Paso 13.6 completado

- [x] Se subió 13.5 a la rama de modernización y se verificó la referencia remota. La [CI de `fa00f62`](https://github.com/MrTech0/Comparetica/actions/runs/50792625108) superó JavaScript y Rust. Pasaron las 93 pruebas iniciales de CSV, acceso a datos e IPC.
- [x] Contrastados los resultados con los comandos nativos. Se reprodujeron errores de recuento, formato de filas y escrituras, estado de sesión, archivos arrastrados y confirmación de retención.
- [x] Se añadieron doce pruebas. Se ajustaron las respuestas simuladas de tarifas y renovaciones para incluir los dos campos que Rust devuelve tras una escritura. Las 211 pruebas específicas pasaron con `--disallow-code-generation-from-strings`.
- [x] Edge 159 ejecutó el panel de importación compilado con Vite bajo la política de seguridad de Tauri. Con el puente simulado se verificaron la vista previa, el éxito, el aviso sin segundo envío, el rechazo de bytes incorrectos y los resultados de SQLite y sesión. También se probaron las respuestas inválidas de carpeta, retención y logotipo. Sin infracciones de la política.
- [x] Pasaron la instalación con el bloqueo congelado y sin scripts, Oxfmt, Oxlint, TypeScript, Vite, las 587 pruebas de Node.js, el formato de Rust, Clippy con advertencias como errores y las 91 pruebas de Rust.
- [x] Se completó `pnpm tauri build --debug --no-bundle -- --locked` para Windows. El JavaScript de aplicación sin jsPDF pasó de 315 746 a 320 350 bytes y de 95 006 a 96 157 con `gzipSync` (+1 151).

**Decisiones y comprobaciones**

- Se revisaron los 32 comandos del [contrato generado](../../../src/js/tauri_commands.ts). La validación se hace en las funciones que consumen los resultados. El puente conserva los rechazos y las cancelaciones de Rust. Los comandos sin datos de retorno, los mensajes, las versiones y los textos opacos de PDF y recuperación no reciben esquemas genéricos. La configuración de consultora ya tiene lector desde 13.3.
- Los esquemas Zod comprueban tres resultados de estructura fija. La [sesión](../../../src/js/data/session.ts) requiere tres booleanos coherentes para decidir entre acceso, alta y migración. El [conector](../../../src/js/data/connection.ts) exige enteros seguros para las filas afectadas y el último identificador, que puede tener signo. El [resumen de clientes](../../../src/js/data/client_import.ts) exige tres enteros no negativos que sumen todas las filas enviadas. Sin permiso para actualizar, el segundo contador debe valer cero. En [renovaciones](../../../src/js/data/renewals.ts) basta comparar el total con el tamaño del lote.
- El [importador CSV](../../../src/js/csv_importer.ts) conserva el archivo y la asociación de campos tras un rechazo. Si Rust confirma el lote pero los contadores no cuadran, se devuelve `null`, se retira la vista previa y se pide revisar los clientes para no repetir la escritura. Se mantienen los controles de codificación, columnas, fechas, duplicados, bloqueos y transacciones en sus módulos originales.
- Se comprueban los [bytes de CSV y SVG](../../../src/js/utils/file_drop.ts) antes de convertirlos. Se impide migrar un logotipo de tipo incorrecto. En [copias](../../../src/js/views/backup.ts) se rechaza una carpeta vacía o de tipo incorrecto antes de pasarla a Rust. Si el plazo confirmado difiere del solicitado, se exige releerlo antes de volver a guardar.
- La lectura SQLite admite columnas adicionales y conserva el resultado original. Se rechazan filas mal formadas y celdas que no sean texto, número finito o `null`. Los controles nuevos omiten consultas, parámetros y valores personales en los errores. Los esquemas específicos siguen comprobando los datos de cada entidad.
- Medición local con Node.js 26.15.0, cinco pasadas de calentamiento y mediana de quince. Con 10 000 filas ficticias de once columnas en memoria, el puente simulado tardó 0,009 ms sin validar, 0,47 ms con el recorrido directo y 28,87 ms al probar `z.array(z.record(...))` sobre las filas. Convertir 1 MiB a `Uint8Array` pasó de 1,19 ms a 2,27 ms con la comprobación de cada byte. No se incluyeron el disco ni la comunicación real con Tauri.

**Reanudación** — Commit local `fix: validate CSV imports and native database results (step 13.6)`. En GitHub está el trabajo hasta 13.5. Queda por comprobar el arrastre desde el Explorador en la aplicación instalada con WebView2. Sin cambios en `main` ni publicación de versión. Solicitar autorización para 13.7.

### 2026-12-21 · Paso 13.7 completado

- [x] Subido `f89ec8d` con [CI correcta](https://github.com/MrTech0/Comparetica/actions/runs/50824212292) a la rama de modernización. Se verificaron la referencia remota y `main` en `395a608`. Antes de editar pasaron las 587 pruebas de Node.js. El JavaScript de Vite sin jsPDF ocupa 320 350 bytes y 96 157 con `gzipSync`.
- [x] Se compartieron las validaciones de los ajustes y de las fechas entre CSV, renovaciones y datos. Los casos nuevos reprodujeron errores de conversión de plazos, mensajes, duración y vencimiento. Pasaron 84 pruebas de importación, renovaciones y acceso a datos y 77 de ajustes y limpieza.
- [x] Con los esquemas de negocio de 13.6, la compilación experimental de Zod Mini en memoria produjo 262 306 bytes y 80 611 con gzip. Se adoptó la entrada `zod/mini` del mismo paquete 4.6.7. Se mantuvieron el bloqueo de versiones, `jitless` y la política de seguridad de Tauri.
- [x] Se compararon 8 460 casos ficticios contra los lectores de `f89ec8d`, incluidas entradas incorrectas. Coincidieron 780 lecturas de comparativas, 180 de consultora, 4 500 de comisiones, 2 700 de inactividad y 300 de precios.
- [x] Las 591 pruebas de Node.js pasaron con `pnpm test` y con `node --disallow-code-generation-from-strings --test`. Las 69 pruebas seleccionadas de fechas, mercado, importación y comparativas pasaron tanto en `Europe/Madrid` como en `UTC`.
- [x] Edge 159 ejecutó el formulario de Parámetros y los esquemas compilados con Vite desde un servidor temporal en `127.0.0.1`. Con Tauri simulado se probó el guardado, el rechazo de plazos desordenados, CSV, sesión, comparativas, consultora, comisiones y horario de octubre. Cero infracciones de la política de seguridad. Se retiró el perfil de prueba.
- [x] Pasaron la instalación con `pnpm install --frozen-lockfile --ignore-scripts`, Oxfmt, TypeScript, Oxlint, Vite, el formato de Rust, Clippy con advertencias como errores y las 91 pruebas nativas. `pnpm audit --prod` no informó de vulnerabilidades conocidas. `pnpm tauri build --debug --no-bundle -- --locked` generó el ejecutable de Windows 0.3.0. Los cuatro archivos de `dist` coincidieron con la compilación independiente de Vite por SHA-256.

**Arquitectura y comportamiento**

- El grafo de ejecución de Vite contiene 96 módulos propios y ningún ciclo. [validation.ts](../../../src/js/validation.ts) es la única entrada de Zod. La usan cinco módulos de dominio y tres de datos. El paquete final no contiene módulos de Zod Classic. Los módulos de dominio no importan vistas ni datos. Tanto la capa de datos como los módulos de CSV son independientes de las vistas.
- [Parámetros](../../../src/js/views/settings/parameters.ts) usa la API pública de datos y muestra los errores de validación por separado de los de escritura. Las [reglas de plazos](../../../src/js/domain/settings.ts) se comparten al leer y guardar. La retención acepta de 1 a 365 días escritos en cifras, sin hexadecimal ni exponentes. En consultora, radar e inactividad solo se vuelve a leer y validar un ajuste recién inicializado si otra escritura se adelantó.
- El [calendario de contratos](../../../src/js/domain/renewals.ts) se trasladó desde la vista al dominio. CSV y formulario comparten el cálculo del vencimiento. Se conservan el mes de destino y los años de cuatro cifras incluso al calcular el último día del mes. El alta manual exige dos fechas válidas en orden y de 1 a 99 meses tanto en la vista como al escribir. El CSV sigue admitiendo solo el vencimiento. Se retiraron dos comprobaciones de listas que ya garantiza el conector SQLite.
- Se mantienen los controles de Rust y las comprobaciones en SQL que protegen operaciones concurrentes. No se modificaron los plazos, los cálculos de importes ni el formato de los registros.

**Mediciones de cierre**

Vite 8.4.2 y Node.js 26.15.0. Tamaño del JavaScript de aplicación medido con `Buffer.byteLength` y `gzipSync`, sin la copia externa de jsPDF.

| Referencia | Bytes | Bytes gzip |
|---|---:|---:|
| Antes de integrar Zod, `bae1609` | 224 556 | 69 169 |
| 13.6 con Zod, `f89ec8d` | 320 350 | 96 157 |
| 13.7 con Zod Mini | 262 494 | 80 724 |

La reducción frente a 13.6 es de 15 433 bytes comprimidos (16,05 %). La fase 13 completa añade 11 555 bytes comprimidos respecto al final de 12.5.

Mediana en microsegundos por operación, tres series de calentamiento y once medidas. Se repitió el caso de 13.1 junto a ejemplos de negocio, con los mismos datos ficticios antes y después del cambio. Se usaron 10 000 operaciones por serie para las lecturas válidas sencillas y 1 000 para las rechazadas, las comisiones y los precios.

| Operación | 13.6 | 13.7 |
|---|---:|---:|
| JSON de ejemplo sin esquema | 0,59 | 0,59 |
| JSON de ejemplo con esquema | 1,75 | 1,70 |
| JSON de ejemplo con importe incorrecto | 3,33 | 3,29 |
| Comparativa de luz 2.0TD | 28,17 | 27,82 |
| Comparativa con identificador de texto | 2,82 | 2,71 |
| Tres tramos de comisión | 19,68 | 14,97 |
| Consultora con teléfono antiguo | 2,94 | 2,81 |
| Plazos de inactividad | 1,26 | 1,20 |
| 24 precios PVPC y 96 mayoristas | 106,65 | 104,43 |

Con el procedimiento de 13.6, cinco pasadas de calentamiento y mediana de quince, en 13.7 se midieron 0,43 ms para comprobar 10 000 filas de once columnas y 2,92 ms para convertir 1 MiB de bytes. Son mediciones locales en memoria. Excluyen el disco, la comunicación real con Tauri y el renderizado. La elección de Mini se basa en el tamaño y la equivalencia funcional.

**Reanudación** — Commit local `refactor: consolidate validation rules and use Zod Mini (step 13.7)`. GitHub contiene hasta 13.6. No hay más pasos numerados en esta fase. El ensayo en Edge utiliza respuestas simuladas. Sigue pendiente la comprobación con el WebView2 de una instalación real y el arrastre desde el Explorador. Pedir autorización para subir 13.7 antes de cualquier nuevo envío. Sin cambios en `main` ni publicación de versión.

### 2026-12-21 · Revisión global completada

- [x] Se subió `0817322` a la rama de modernización. `main` se mantiene en `395a608`.
- [x] Se repitieron los casos de la auditoría anterior y se comprobaron en memoria fechas de comparativas, borrado manual, aceptación concurrente y logotipos antiguos. Se reprodujeron pérdidas de datos con fechas de comparativas no normalizadas.
- [x] [CI correcta](https://github.com/MrTech0/Comparetica/actions/runs/50831522679). Pasaron formato, tipos, lint, Vite, 591 pruebas de Node, Rustfmt, Clippy, 91 pruebas nativas y la compilación Windows de depuración sin empaquetar. Se contrastaron las dependencias, la arquitectura y el tamaño de la aplicación.
- [x] Se reprodujeron la reasignación del correo al reutilizar un nombre y el borrado de una ficha tras una aceptación concurrente. Se midieron las consultas de 250 a 2.000 clientes. Solo se usaron datos ficticios.
- [x] El [informe final](../../revision-final-modernizacion-2026-12-21.md) separa las cinco correcciones anteriores de los tres problemas que aún desaconsejan la fusión. Incluye los criterios de aceptación y la lista propuesta para la fase 14. Se modificaron únicamente el informe y esta checklist.

**Reanudación** — GitHub contiene hasta `0817322`. El informe queda en un commit local. Solicitar autorización para subirlo y para iniciar solo 14.1. No se ha cambiado el funcionamiento de la aplicación ni se ha creado una versión.

## 14 · Estabilización tras la revisión global

Los criterios y las reproducciones están en el [informe del 21 de diciembre](../../revision-final-modernizacion-2026-12-21.md). Cada paso requiere autorización propia.

- [x] **14.1** Conservar las comparativas con fechas dudosas y las fichas vinculadas durante la purga, la revisión de inactividad y el borrado manual.
- [x] **14.2** Evitar asociar el historial de un cliente al correo de otro tras un cambio de nombre.
- [x] **14.3** Acordar las protecciones del borrado manual y comprobarlas dentro de la transacción.
- [x] **14.4** Aplazar la copia del logotipo cuando falle la lectura.
- [x] **14.5** Evitar el cálculo de aceptadas en los selectores y medir de nuevo las consultas.
- [x] **14.6** Repetir la verificación y los ensayos de escritorio para reconsiderar la integración.
- [x] **14.7** Mostrar la selección y el foco de la casilla de actualización de duplicados del CSV.
- [x] **14.8** Corregir la firma de la entrada MSVC y verificar la coherencia de las entradas de Windows antes de publicar.
- [x] **14.9** Revisar las 83 alertas de CodeQL de la PR #1 y verificar localmente los cambios y la compatibilidad con los datos guardados.
- [x] **14.10** Revisar y corregir los tres avisos restantes con pruebas del acceso y del PDF. Conservar las reglas de CodeQL y verificar el resultado en GitHub.
- [x] **14.11** Valorar la integración en `main` mediante una revisión global de la rama y de la PR, sin fusionar ni publicar.
- [x] **14.12** Proteger las comparativas con estado desconocido frente al borrado y la reclasificación en Historial y evitar inactivar una ficha por esa incertidumbre. Añadir pruebas de regresión.
- [x] **14.13** Revisar los paquetes de la aplicación, las herramientas y las acciones de GitHub. Actualizar a las versiones estables compatibles y verificar la aplicación.
- [x] **14.14** Recuperar la configuración de Windows, comprobar la gestión de permisos y reinicios, y migrar las pruebas a TypeScript.
- [x] **14.15** Verificar en Windows el selector nativo de copias tras la actualización de dependencias.
- [x] **14.16** Ensayar una actualización firmada y el reinicio automático con un instalador de prueba.
- [x] **14.17** Aislar el perfil, los datos y las copias de desarrollo del entorno instalado.
- [x] **14.18** Aislar las carpetas temporales de las pruebas de autenticación en paralelo.
- [x] **14.19** Cerrar los ensayos de escritorio de 11.2 y 14.10 y retirar los archivos temporales.
- [x] **14.20** Cerrar la checklist de modernización y establecer una [referencia reproducible para la fase 15](../../cierre-modernizacion-2026-12-29.md).

### 2026-12-21 · Paso 14.1 completado

- [x] Se subió el informe en `56aed69` y se verificaron la referencia remota y la [CI de GitHub](https://github.com/MrTech0/Comparetica/actions/runs/50837577261). `main` se mantiene en `395a608`.
- [x] Antes de modificar la aplicación, cinco de las 92 pruebas seleccionadas reprodujeron el fallo. Se perdían comparativas en la purga, se desactivaban fichas, se permitían borrados desde Clientes e Historial y una fecha sin hora podía caducar antes de terminar el día. El control de los límites exactos con hora pasó.
- [x] [Criterio compartido](../../../src/js/data/comparison_dates.ts) en purga, inactividad, borrado desde Clientes y borrado individual del historial. Se conservan las fechas dudosas sin reescribir los datos. Cuatro pruebas alertaron de un intercambio de parámetros al reordenar la consulta de inactividad. Corregido el orden, pasaron las 92 pruebas seleccionadas.
- [x] Se añadieron seis casos a [retención](../../../test/data_retention.test.ts) y [persistencia del historial](../../../test/comparison_status_persistence.test.ts). Se usaron SQLite, claves externas activas y una vista para fijar el segundo exacto de vencimiento dentro de cada sentencia. Se comprobaron los dos lados de 365 días y seis años, años bisiestos, horas, fechas sin hora y corrección de fechas.
- [x] Las 92 pruebas de retención, historial, acceso a datos y ciclo de vida pasaron en `Europe/Madrid` y `UTC`. En cada zona se reprodujeron dos arranques en memoria con las nueve tablas y dos índices de [schema.rs](../../../src-tauri/src/db/schema.rs). Se conservaron 108 casos dudosos y sus suministros, se purgaron 24 casos vencidos y `PRAGMA foreign_key_check` quedó vacío. Se comprobó el rechazo de los dos borrados manuales en los 108 casos. No se usaron datos reales.
- [x] Pasaron Oxfmt, TypeScript, Oxlint, Vite y las 597 pruebas de Node.js. El [README](../../../README.md) indica los formatos contemplados y los plazos.
- [x] Pasaron Rustfmt, Clippy con advertencias como errores y las 91 pruebas nativas con el bloqueo de versiones. `pnpm tauri build --debug --no-bundle -- --locked` generó el ejecutable 0.3.0 para Windows. Las huellas SHA-256 de los cuatro archivos de la interfaz coincidieron con la compilación independiente de Vite.
- [x] Se comprobaron los enlaces y se fijaron nueve referencias del informe al código auditado en `0817322` para preservar la reproducción original.

**Criterio aplicado** — Se admite la hora de SQLite y las marcas ISO en UTC con `Z`, con segundos y opcionalmente tres cifras de milisegundos. Para una fecha de calendario sin hora se toma el último segundo del día en UTC. Los valores ausentes, imposibles o de otros formatos se conservan. Se mantienen los plazos de conservación, los márgenes de inactividad y las reglas de titularidad actuales. Sin migración, cambios de versión ni publicación.

**Reanudación** — Commit local `fix: preserve comparisons with uncertain dates and their clients (step 14.1)`. Solicitar autorización para subirlo e iniciar 14.2. Siguen pendientes los cambios de titularidad de 14.2, la comprobación transaccional del borrado de 14.3 y los ensayos de escritorio de 14.6. Las pruebas en memoria reproducen las operaciones de inicio con el transporte de Tauri simulado.

### 2026-12-21 · Paso 14.2 completado

- [x] Se subió `41cd55a` (14.1) a la rama de modernización. Se verificaron la [CI de GitHub](https://github.com/MrTech0/Comparetica/actions/runs/50839502909), la referencia remota y `main` en `395a608`.
- [x] Se reprodujeron la selección de destinatario por nombre y la apertura de un borrador con el contacto desactualizado. Corregidas ambas rutas, pasaron 40 pruebas de correo, historial y PDF.
- [x] El usuario eligió vincular una comparativa antigua sin identificador solo si coincide con una única ficha en nombre, CUPS y energía y la ficha ya existía en la fecha de la propuesta. Se probó la migración en Rust con cambio de nombre por CSV y reapertura de la base cifrada.
- [x] Tras el corte se revisaron las modificaciones y se repitieron 139 pruebas. Fallaron las dos que detectan ventas atribuidas a una ficha ajena y borrado manual de un registro dudoso. Corregidas las consultas de titularidad y protección, pasaron las 139.
- [x] Se reprodujeron tres vías de reutilización sin titular confirmado en el comparador y las renovaciones. Corregidas, pasaron las 63 pruebas de ambas vistas. Dos pruebas más detectaron la firma antes de identificar la ficha y el alta de comparativas sin cliente. Se comprueba la firma antes de habilitar el cobro y la existencia del cliente en la propia inserción.
- [x] En `Europe/Madrid` y `UTC`, el ensayo de dos arranques con SQLite en memoria conservó ocho fichas, ocho suministros y cuatro comparativas. Al reutilizar los nombres solo se prepararon dos borradores, uno con identificador previo y otro con vínculo recuperado. Se impidieron los otros dos por falta de CUPS y cambio del correo durante el PDF. Se simularon el adjunto y la apertura del correo. Sin envío ni datos reales.
- [x] Pasaron Oxfmt, TypeScript, Oxlint, Vite, `pnpm test` (610 pruebas), Rustfmt, Clippy con advertencias como errores y las 92 pruebas nativas con el bloqueo de versiones. `pnpm tauri build --debug --no-bundle -- --locked` generó el ejecutable Windows 0.3.0. Coincidieron por SHA-256 los cuatro archivos de la interfaz con la compilación independiente. Se actualizaron el [README](../../../README.md) y los enlaces del informe.

**Migración** — [SQLite](../../../src-tauri/src/db/comparison_links.sql) evalúa los registros anteriores una sola vez en una transacción, antes de permitir cambios y de completar suministros antiguos con energía por defecto. Añade el identificador a los casos comprobados y conserva el nombre histórico. Si solo se conoce el día de alta, debe ser anterior. La tabla `resguardos_comparativas` protege posibles fichas por nombre, CUPS o referencia ante una duda. No autoriza a usar sus datos. Los plazos de retención del historial no cambian. Las comparativas dudosas siguen disponibles para consulta e informe si los datos son legibles. Las altas nuevas exigen un identificador existente.

**Comprobaciones** — [Casos en SQLite](../../../test/comparison_owner.test.ts) y [prueba de CSV y reapertura](../../../src-tauri/src/db/tests/imports.rs). Se midió también una migración en memoria con 5.000 registros ficticios. Se resolvieron 2.500 y se protegieron los otros 2.500 sin asignar titular. La prueba no mide el cifrado ni el disco.

**Reanudación** — Commit local `fix: preserve comparison ownership across client changes (step 14.2)`. Pedir autorización para subirlo e iniciar 14.3. Quedan pendientes el borrado concurrente y la política para contratos o bloqueos activos. Antes de integrar, probar la actualización con una copia desechable de una instalación anterior y revisar el borrador en Outlook en 14.6. Sin fusión ni publicación de versión.

### 2026-12-21 · Paso 14.3 completado

- [x] Se subió `b96ab5f` a la rama de modernización. Pasó la [CI de GitHub](https://github.com/MrTech0/Comparetica/actions/runs/50886823289). Se comprobaron la referencia remota y `main` en `395a608`.
- [x] El usuario eligió impedir el borrado manual con contratos vigentes, dudosos o dentro del margen de inactividad configurado, igual que en la purga automática. También se protegen los bloqueos activos o dudosos y las comparativas que deben conservarse.
- [x] Antes de la corrección fallaron las pruebas de borrado y la vista llegó a mostrar un aviso de éxito con un contrato recién renovado. Se reprodujeron también el cambio de una propuesta a aceptada, la inserción de otra aceptada, el bloqueo, el cambio de plazo, la titularidad incierta y la sustitución de un suministro sin variar el total.
- [x] Las 70 pruebas de borrado, titularidad, retención, acceso a datos y vista de clientes pasaron tras la corrección. La vista muestra los recuentos, permite cancelar y distingue un cambio de datos del éxito de la operación.
- [x] Con el esquema nativo y la migración de titularidad en SQLite en memoria se ensayaron siete fichas ficticias en `Europe/Madrid` y `UTC`. Solo se eliminaron las dos autorizadas. Una conservó su aceptada antigua hasta la limpieza. Tras dos ciclos de limpieza y revisión quedaron cinco fichas, cinco suministros, cinco contratos y siete comparativas. Las comprobaciones de integridad y claves foráneas pasaron en ambos casos. Se simuló el transporte de Tauri.
- [x] Pasaron Oxfmt, las tres configuraciones de TypeScript, Oxlint, Vite, `pnpm test` (630 pruebas), Rustfmt, Clippy con advertencias como errores y `cargo +stable test --locked --manifest-path src-tauri/Cargo.toml` (93 pruebas). Se verificó la correspondencia entre las declaraciones de Tauri y Rust.
- [x] `pnpm tauri build --debug --no-bundle -- --locked` generó el ejecutable Windows 0.3.0. Coincidieron por SHA-256 los cuatro archivos de la interfaz con la compilación independiente. Se actualizaron el [README](../../../README.md) y el enlace histórico al diálogo del informe.

**Comprobación antes de borrar** — La [consulta de borrado](../../../src/js/data/client_deletion.ts) se ejecuta al preparar el diálogo y dentro del borrado de la ficha. Comprueba el nombre, el CIF/DNI, las protecciones, los plazos guardados y los identificadores de los registros afectados. La [purga automática](../../../src/js/data/maintenance.ts) comparte el criterio de bloqueos y [vencimientos](../../../src/js/data/contract_dates.ts). Se conserva la ficha si un contrato depende de un margen ilegible. Por precaución se conservan también los estados desconocidos y las fechas con año cero o negativo.

**Transacción** — El [lote de Rust](../../../src-tauri/src/db/queries.rs) admite un recuento esperado opcional por sentencia. Exige una ficha y las comparativas confirmadas. Los suministros y contratos se eliminan por las claves foráneas existentes. Las [pruebas de SQLite](../../../test/client_deletion.test.ts) cubren la reversión de un borrado parcial y las [pruebas nativas](../../../src-tauri/src/db/tests/transactions.rs) comprueban que un recuento incorrecto mantiene la sesión y el archivo cifrado. El reintento correcto se conserva tras reabrir la base.

**Reanudación** — Commit local `fix: guard manual client deletion within the transaction (step 14.3)`. Solicitar autorización para subirlo e iniciar 14.4. Las [pruebas de la vista](../../../test/client_agent_views.test.ts) simulan la confirmación. En 14.6 comprobar también el diálogo de escritorio con datos ficticios, tanto al cancelar como al confirmar. Sin cambios en `main` ni publicación de versión.

### 2026-12-21 · Paso 14.4 completado

- [x] Se subió `8d1df28` a la rama de modernización. Pasó la [CI de GitHub](https://github.com/MrTech0/Comparetica/actions/runs/50891895966). Se comprobaron la referencia remota y `main` en `395a608`.
- [x] Se reprodujo el guardado de `logo: null` tras un error temporal, la interrupción del historial ante una respuesta inválida y la sustitución de un logotipo guardado durante la migración. También se comprobó el caso de un ajuste nulo que impedía guardar el archivo recuperado.
- [x] Las [pruebas de historial](../../../test/comparison_branding.test.ts) cubren la recuperación del archivo, de SQLite y del almacenamiento del navegador. Se comprobaron los errores de formato, contenido y decodificación, la conservación de las copias anteriores y la protección de los cambios de consultora. Pasaron 74 pruebas específicas de historial, datos nativos, PDF y ajustes.
- [x] La [prueba de Rust](../../../src-tauri/src/logos.rs) detectó el archivo vacío. Se comprobó la diferencia entre ausencia, error de lectura y recuperación con un PNG válido en un directorio temporal. Pasaron las nueve pruebas de archivos de logotipo.
- [x] Se generaron en memoria tres PDF con jsPDF y datos ficticios desde las acciones del historial. El primero usó una imagen provisional sin fijarla. El segundo incorporó el PNG recuperado y el tercero mantuvo la misma imagen y el contacto original tras cambiar la configuración. Se comprobaron las dimensiones incrustadas y el texto. Se simularon el lienzo y el transporte de Tauri. Sin envío de correo.
- [x] Pasaron Oxfmt, las tres configuraciones de TypeScript, Oxlint, Vite, `pnpm test` (644 pruebas), Rustfmt, Clippy con advertencias como errores y `cargo +stable test --locked --manifest-path src-tauri/Cargo.toml` (94 pruebas). La compilación `pnpm tauri build --debug --no-bundle -- --locked` generó el ejecutable Windows 0.3.0. Coincidieron por SHA-256 los cuatro archivos de la interfaz con la compilación independiente.

**Recuperación** — La [lectura del logotipo](../../../src/js/data/company.ts) valida el [formato y el contenido Base64](../../../src/js/domain/company.ts) y en WebView2 comprueba la decodificación antes de migrar o fijar la imagen. Si falta el ajuste, la [inserción condicional](../../../src/js/data/settings.ts) conserva cualquier cambio simultáneo. Un fallo deja pendiente la copia hasta la siguiente lectura del historial. [Consultora](../../../src/js/views/settings/company.ts) avisa de cómo reintentar sin perder el borrador. El [README](../../../README.md) explica el procedimiento.

**Límite** — Si una versión anterior ya guardó `logo: null`, no es posible distinguir un fallo antiguo de una elección expresa de la bombilla. Se mantienen esas copias y las demás identidades históricas sin reescribirlas.

**Reanudación** — Commit local `fix: retry historical branding after logo read failures (step 14.4)`. Solicitar autorización para subirlo e iniciar 14.5. En 14.6 comprobar la vista previa y el reintento con archivos de ejemplo en WebView2. Sin cambios en `main` ni publicación de versión.

### 2026-12-22 · Paso 14.5 completado

- [x] Se subió `949bfea` y pasó la [CI de GitHub](https://github.com/MrTech0/Comparetica/actions/runs/51017278799). Se verificaron la rama remota y `main` en `395a608`.
- [x] Se midió el rendimiento antes de editar el código. Con 2.000 fichas activas y una aceptada por cliente, la lista usada para sugerencias tardó 2.440,153 ms de mediana en SQLite en memoria.
- [x] Se reprodujeron los accesos al historial desde la calculadora y las renovaciones y la lectura reiterada del titular. Se mantuvo el límite predeterminado de 100 del selector existente y se añadió una opción sin límite para el comparador. Las 115 pruebas específicas pasaron tras los cambios. Se comprobaron homónimos, búsqueda con tildes, clientes más allá de la posición 100, estados antiguos nulos y fichas desactivadas o bloqueadas después de elegirlas.
- [x] Se añadió la herramienta [client_queries.ts](../../../test-support/client_queries.ts) para repetir las mediciones con carteras de 250 a 2.000 fichas.
- [x] Pasaron Oxfmt, las tres configuraciones de TypeScript, Oxlint, Vite, `pnpm test` (648 pruebas), Rustfmt, Clippy con advertencias como errores y `cargo +stable test --locked --manifest-path src-tauri/Cargo.toml` (94 pruebas). La compilación `pnpm tauri build --debug --no-bundle -- --locked` generó el ejecutable Windows 0.3.0. Los cuatro archivos de la interfaz coincidieron por SHA-256 con la compilación independiente.

**Consultas** — La [calculadora](../../../src/js/views/calculator/supplies.ts) sigue buscando por nombre o CIF/DNI entre todas las fichas activas. Al validar la selección consulta por identificador, incluidos los estados inactivo y bloqueado para explicar por qué no se puede comparar. La [renovación desde el historial](../../../src/js/views/renewals/supplies.ts) exige la ficha activa del identificador y comprueba el suministro. Los [tipos de los selectores](../../../test-support/types/domain.ts) excluyen los datos de contacto y la marca de aceptadas. La tabla y la lista completa [calculan la marca](../../../src/js/data/clients.ts) una vez por consulta a partir de titulares válidos, sin crear índices ni cambiar el esquema.

**Comprobación de las lecturas** — Con 104 fichas y 55 comparativas, la [prueba de acceso a datos](../../../test/data_access.test.ts) instrumenta la evaluación de los datos del titular en SQLite. El recuento en la lista completa bajó de 16.386 a 209. Los selectores no consultan las comparativas. `EXPLAIN QUERY PLAN` confirma la búsqueda de la ficha por clave primaria.

**Medición del 22 de diciembre** — `node test-support/client_queries.ts` usa Node 26.15.0 y SQLite 3.54.1 en memoria, sin interfaz, disco ni puente nativo. Se calentó cada operación una vez y se tomó la mediana de cinco ejecuciones en milisegundos. Cada ficha activa tiene 60 días, un suministro y una propuesta sin imagen. En la primera serie todas están aceptadas. En la segunda hay dos fichas por nombre y solo la de identificador par tiene una aceptada. En la tercera todas están rechazadas.

La columna «Antes» es la lista completa que usaba el comparador en `949bfea`, medida antes de cambiar el código. «Selector» es la nueva lista de datos básicos y «Por ID» recupera una sola ficha. Las últimas tres columnas incluyen el cálculo de aceptadas. Cada página contiene 25 fichas.

| Caso | Fichas | Antes | Selector | Por ID | Lista completa | Primera página | Última página |
|---|---:|---:|---:|---:|---:|---:|---:|
| Únicos | 250 | 41,063 | 0,531 | 0,035 | 1,273 | 0,772 | 0,888 |
| Únicos | 500 | 183,352 | 0,693 | 0,053 | 2,474 | 1,125 | 1,453 |
| Únicos | 1.000 | 689,747 | 1,569 | 0,031 | 4,536 | 2,058 | 2,791 |
| Únicos | 2.000 | 2.440,153 | 3,437 | 0,030 | 9,355 | 3,882 | 5,388 |
| Homónimos | 250 | 35,343 | 0,381 | 0,032 | 0,863 | 0,495 | 0,631 |
| Homónimos | 500 | 185,105 | 0,707 | 0,031 | 1,640 | 0,736 | 1,081 |
| Homónimos | 1.000 | 614,590 | 1,400 | 0,052 | 3,705 | 1,287 | 1,904 |
| Homónimos | 2.000 | 2.197,099 | 3,137 | 0,030 | 7,886 | 2,037 | 3,827 |
| Sin aceptadas | 250 | 5,298 | 0,371 | 0,028 | 0,651 | 0,283 | 0,418 |
| Sin aceptadas | 500 | 19,788 | 0,698 | 0,028 | 1,187 | 0,354 | 0,600 |
| Sin aceptadas | 1.000 | 77,603 | 1,313 | 0,028 | 2,298 | 0,453 | 0,975 |
| Sin aceptadas | 2.000 | 304,037 | 3,415 | 0,048 | 5,183 | 0,843 | 1,741 |

El [informe original](../../revision-final-modernizacion-2026-12-21.md) registró 4.200,21 ms para la lista de 2.000 fichas con nombres únicos y 8,13 ms para el control que sustituía la marca por cero. Al repetir la medición se usó la referencia local de 2.440,153 ms para comparar en el mismo entorno. El selector actual tarda 3,437 ms. La nueva lista completa calcula la marca real en 9,355 ms.

**Coste de paginar** — Con nombres únicos, todas las propuestas aceptadas y los identificadores ya en orden, la primera página de 2.000 fichas pasó de 1,251 a 3,882 ms. Con homónimos bajó de 19,600 a 2,037 ms. La consulta anterior podía encontrar enseguida las primeras 25 coincidencias. La nueva calcula el conjunto de titulares una vez y evita repetir la búsqueda al avanzar de página.

En un ensayo adicional con tablas reducidas y 16 KiB de texto por logotipo, la primera página pasó de 3,43 a 21,17 ms y la última de 21.177,96 a 22,86 ms. Se mantuvo la consulta que reduce el coste de las páginas finales. En el esquema completo, `node test-support/client_queries.ts --logo-16k` dio 22,505 y 24,101 ms en esas páginas. Leer el historial completo pasó de 15,899 ms sin imágenes a 371,800 ms con esa carga. Se simula el volumen de texto sin decodificar imágenes. La paginación del historial queda como posible mejora posterior.

**Reanudación** — Commit local `perf: avoid comparison scans in client selectors (step 14.5)`. Solicitar autorización para subirlo e iniciar la verificación global y los ensayos de escritorio de 14.6. Sin fusión con `main` ni publicación de versión.

### 2026-12-22 · Paso 14.6 · Verificación global y validación parcial de escritorio

- [x] Subido `a2bf460` a la rama de modernización. `main` permanece en `395a608`. Pasaron formato, tipos, lint, compilación del frontend y 648 pruebas de Node. `pnpm audit` sin avisos.
- [x] Rustfmt, Clippy, 94 pruebas Rust y compilación Windows de depuración correctos. [CI de GitHub](https://github.com/MrTech0/Comparetica/actions/runs/51020657484) correcta.
- [x] En la copia temporal con rutas de datos e inicio aisladas, cuatro procesos de WebView2 probaron la base anterior, cancelación y confirmación de borrado, fallos y reintentos, conservación de datos, restablecimiento de fábrica y restauración cifrada. Se comprobó el EML local con un PDF de ejemplo. Sin enviar correo.
- [x] En una exportación limpia con instalación sin red pasaron los controles del frontend y 648 pruebas en cada zona horaria, `Europe/Madrid` y `UTC`. Coincidieron por SHA-256 los cuatro archivos compilados. Pasó de nuevo la medición de consultas de clientes hasta 2.000 fichas.
- [x] Se creó un MSI temporal 0.3.0 con nombre e identificador de prueba. La extracción administrativa devolvió 0 y coincidió con la de WiX. Se consultó el diálogo final en las tablas del MSI. Se retiraron la compilación, el MSI, los datos ficticios y los perfiles temporales del ensayo.
- [x] El [informe del 22](../../verificacion-modernizacion-2026-12-22.md) recoge los resultados, las adaptaciones del ensayo, la advertencia del descompilador de WiX y las comprobaciones pendientes. Se añadió un enlace desde el diagnóstico histórico. Sin cambios en el código de aplicación, las dependencias, la versión o `main`.

**Estado al finalizar los ensayos del 22** — Los commits `64039f4` y `f15b309` están en GitHub. Quedan pendientes los ensayos sin marcar. La corrección del formulario de importación se verificó en 14.7.

- [x] El 27 de diciembre se comprobó la instalación registrada, la transición desatendida desde el MSI publicado, dos arranques y la desinstalación. El asistente interactivo se evalúa por separado en la continuación de 14.6.
- [x] Repetido el ensayo tras recuperar el acceso a la ventana. El [selector nativo](../../verificacion-modernizacion-2026-12-22.md) conservó el archivo y la configuración al cancelar. Al aceptar, el archivo quedó en la ruta anunciada. Repetir con la carpeta ya activa conservó el contenido y la configuración sin pedir otra confirmación.
- [x] Con ayuda del usuario se comprobó el arrastre físico de CSV y SVG a la copia aislada. Tras reabrir la ventana se seleccionaron los mismos archivos desde el diálogo nativo y se autorizó el guardado de prueba. El CSV omitió el duplicado. Después de reiniciar se conservaron la única ficha original, el nombre de la consultora y el logotipo verde. Ver el [alcance del ensayo](../../verificacion-modernizacion-2026-12-22.md). Se retiró el entorno temporal.
- [x] **Importación CSV.** En 14.7 se comprobó la casilla de actualización de duplicados con ratón y teclado. La actualización requiere una selección explícita en cada archivo.
- [x] El usuario confirmó el 27 de diciembre que la prueba del borrador de Outlook funcionó correctamente.
- [x] En 14.16 se comprobó la actualización firmada a una versión de prueba posterior en una máquina desechable.

### 2026-12-27 · Paso 14.7 · Casilla de actualización de duplicados del CSV

El usuario autorizó corregir el [hallazgo del ensayo de escritorio](../../verificacion-modernizacion-2026-12-22.md) sobre `f15b309`. Cada archivo empieza con la casilla desmarcada. Se mantiene la omisión de la fila duplicada completa, incluidos sus suministros y contratos. Las fichas bloqueadas se omiten siempre.

- [x] Se reprodujo el fallo. La nueva [prueba del formulario](../../../test/ui_structure.test.ts) falló al faltar el indicador. Edge midió 0 × 0 píxeles y ningún foco visible en ambos temas. La [prueba del importador](../../../test/csv_import_lifecycle.test.ts) confirmó que ya enviaba `false`, `true` y `false` al seleccionar la actualización solo en la segunda de tres cargas.
- [x] En el [formulario](../../../src/html/views/settings/import.html) la etiqueta agrupa la casilla nativa, el indicador y el texto de la opción. La explicación está asociada mediante `aria-describedby` y pulsarla conserva la decisión. Los [estilos compartidos](../../../src/styles/components/checkbox.css) resaltan el foco de teclado y usan los colores del tema para el borde y la marca. Se mantuvo la lógica del importador.
- [x] En Edge, con las etiquetas y estilos compilados, los indicadores de importación, licencia y consentimiento midieron 20 × 20 píxeles en los temas claro y oscuro. Se comprobó el foco visible y el cambio de estado en las seis combinaciones.
- [x] En WebView2 se probó la casilla del CSV con el ratón sobre el indicador, la etiqueta y la ayuda. Se recorrió el formulario en ambos sentidos con Tab y Mayús + Tab, se marcó con Espacio y se confirmó desde el botón con Intro.
- [x] En la copia temporal de Tauri se aislaron el perfil y la base de ejemplo. Un script de prueba cargó tres archivos ficticios en el campo CSV con el mismo CIF y distintos nombres y correos. El JavaScript y el CSS compilados coincidieron por SHA-256 con los de la rama. Se retiraron los datos, los perfiles y el paquete de prueba al terminar.

| CSV | Decisión | Resultado en la base de prueba |
|---|---|---|
| Primero | Desmarcada por defecto | Una fila omitida. Se conservó la ficha original. |
| Segundo | Marcada con Espacio | Una ficha actualizada. Cambiaron el nombre y el correo. |
| Tercero | Volvió a aparecer desmarcada | Una fila omitida. Se conservó la única ficha con los datos del segundo archivo. |

Pasaron las 16 pruebas de `node --test test/ui_structure.test.ts test/csv_import_lifecycle.test.ts`, `pnpm format:check`, `pnpm typecheck`, `pnpm lint`, `pnpm test` (650 pruebas) y `pnpm build:frontend`. También pasaron Rustfmt, Clippy con `-D warnings`, las 94 pruebas de Rust y la compilación Windows con `pnpm tauri build --debug --no-bundle -- --locked`.

**Reanudación** — Commit local `fix: show the CSV duplicate update checkbox and keyboard focus (step 14.7)`. Pedir autorización para subirlo y retomar las comprobaciones pendientes de 14.6. Sin cambios en dependencias, versión ni `main`.

### 2026-12-27 · Paso 14.6 retomado tras 14.7

- [x] Con autorización del usuario se subió [`d3ab44a`](https://github.com/MrTech0/Comparetica/commit/d3ab44a1dc0f284e4e629f1e99dca7c7f1fc2587) a `codex/modernizacion-comparetica`. La [CI de Windows](https://github.com/MrTech0/Comparetica/actions/runs/52095935231) pasó con 650 pruebas de Node y 94 de Rust. El destino remoto de `main` seguía en `395a608`.
- [x] Se compararon el MSI publicado de 0.3.0 y el MSI local de diagnóstico de la misma versión. La extracción administrativa de ambos terminó con código 0. Se comprobó el contenido, la identidad de actualización y la acción del botón final. Se mantuvo el estado de registro de ambos productos.
- [x] Con los módulos reales de datos de la etiqueta `v0.3.0` y de `d3ab44a` se probaron dos aperturas, la carpeta y el plazo de copias, la restauración de ambas generaciones y la protección de dos fichas homónimas. La ausencia de energía acreditada en la ficha antigua impidió asignar un titular. Se comprobó también el caso con energía explícita.
- [x] En el historial, una coincidencia inequívoca produjo un borrador local con el PDF de la aplicación. Una comparativa sin CUPS con dos posibles titulares no ofreció destinatario. Se verificaron los campos del EML y se abrió el adjunto con PDFium. No se envió ningún mensaje.
- [x] La firma publicada de 0.3.0 se verificó con la clave de la aplicación para `windows-x86_64` y `win64`. Se reprodujo un error en la entrada `windows-x86_64-msvc` del catálogo de `main`. Ver [evidencias del 27](../../verificacion-modernizacion-2026-12-22.md). Se mantiene el catálogo publicado.
- [x] **Instalación registrada.** En Windows Server 2025 de GitHub se comprobó la instalación inicial, el reemplazo desatendido, dos arranques de la candidata, la configuración, la restauración de tres copias y la desinstalación. Ver el [ensayo final con Windows Installer](https://github.com/MrTech0/Comparetica/actions/runs/52101143640).
- [x] **Asistente.** Al usar `msiexec`, «Finalizar» abrió la ventana tanto en 0.3.0 como en la candidata. El retorno 1631 de un ensayo anterior mediante la interfaz COM no se reprodujo. Se retiró la rama temporal de GitHub y del equipo. No se publicaron artefactos.
- [x] **Outlook.** El usuario confirmó que la prueba con el borrador `comparativa-qa.eml` funcionó correctamente. El archivo de prueba queda fuera de Git.
- [x] **Antes de distribuir.** El [ensayo de 14.16](../../verificacion-modernizacion-2026-12-22.md) comprobó la transición a una versión de prueba superior, incluidos el rechazo de una firma incorrecta y el reinicio automático.

**Seguimiento** — El informe se subió como `682017d`. El usuario confirmó la prueba del EML. La discrepancia de la firma se aborda en 14.8.

### 2026-12-27 · Paso 14.8 · Firmas del actualizador de Windows

- [x] Con autorización del usuario se subió [`682017d`](https://github.com/MrTech0/Comparetica/commit/682017db69873f509ab42e6c481697bab3314b6d) con el informe de 14.6 a la rama de modernización. Pasó [su CI](https://github.com/MrTech0/Comparetica/actions/runs/52131688157).
- [x] Se descargaron el MSI y su `.sig` de la [publicación 0.3.0](https://github.com/MrTech0/Comparetica/releases/tag/v0.3.0) en una carpeta temporal. Se cotejaron los SHA-256 con los publicados por GitHub. El verificador `minisign-verify` aceptó el MSI con la firma original y la clave pública de la aplicación. La firma de MSVC ocupaba 396 bytes frente a los 424 del archivo oficial y devolvió `InvalidEncoding`.
- [x] Antes de corregir el problema fallaron las siete [pruebas de regresión](../../../test/release_update.test.ts) nuevas. Se comprobó el catálogo de la rama y se simularon borradores con la misma huella de JSON que la propuesta revisada, pero con entradas ausentes o adicionales, firmas distintas, base64 inválido o URL incorrectas.
- [x] En [`updates/latest.json`](../../../updates/latest.json) se sustituyó únicamente la firma de `windows-x86_64-msvc` por el contenido del archivo oficial. Las tres firmas coincidieron byte a byte con ese archivo y verificaron el MSI de 0.3.0. No se modificaron las URL, el instalador, la fecha, la clave pública ni la versión.
- [x] El [script de publicación](../../../scripts/update-latest-json.ts) comprueba las tres entradas, la URL exacta del MSI de la versión y la igualdad de las firmas antes de proponer los metadatos y de publicar el borrador. Mantiene el cotejo de las huellas SHA-256 del MSI, la firma y el JSON. Se actualizó la [guía de publicación](../../../RELEASE_CHECKLIST.md).
- [x] En una simulación local con los archivos oficiales y la API de GitHub simulada se reprodujo el cambio de nombre del MSI con sufijo de idioma. Se conservaron los bytes del instalador y su firma. El generador produjo las mismas tres entradas que el catálogo corregido y un reintento no duplicó la publicación simulada.

Pasaron `node --test test/release_update.test.ts` (20 pruebas), `pnpm format:check`, `pnpm typecheck`, `pnpm lint`, `pnpm test` (657 pruebas en total), `pnpm build:frontend` y `cargo +stable test --quiet --locked --offline --manifest-path src-tauri/Cargo.toml` (94 pruebas). Se retiraron los archivos de ensayo. No se ejecutó el instalador ni se crearon etiquetas, borradores o versiones.

**Seguimiento** — La corrección de 14.8 se guardó en [`17d14bf`](https://github.com/MrTech0/Comparetica/commit/17d14bf646e6664cb07384362ef0b8e99a842308). Las instalaciones consultan el catálogo de `main`. Recibirán la corrección cuando se integre allí.

### 2026-12-27 · Cierre de 14.6 tras la prueba de Outlook

El usuario confirmó el funcionamiento del borrador y autorizó subir los cambios. Se cierra la verificación de escritorio en `docs: record user confirmation of the Outlook draft (step 14.6)`. La apertura de una solicitud de integración y la fusión en `main` requieren autorización aparte. La actualización firmada a una versión posterior se comprobará antes de distribuir.

### 2026-12-27 · Paso 14.9 · Revisión de CodeQL

**Origen** — [PR #1](https://github.com/MrTech0/Comparetica/pull/1) abierta sobre `e16e404`. La [comprobación de CodeQL](https://github.com/MrTech0/Comparetica/runs/161241922499) notificó 82 ubicaciones en Rust y una en TypeScript. La [CI funcional](https://github.com/MrTech0/Comparetica/actions/runs/52144768747) pasó en ese mismo commit.

- [x] **Aplicación, 10 avisos**. En [sesión](../../../src-tauri/src/db/session.rs), siete inicializaciones precedían al llenado aleatorio y dos a la copia de una clave ya descifrada. En [cifrado](../../../src-tauri/src/db/crypto.rs), Argon2 escribía en el búfer antes de devolverlo. No se confirmó el uso de una clave o sal constante. El alta, la recuperación y el cambio de contraseña comparten la renovación de credenciales. Se generan directamente los valores aleatorios, se comprueba la longitud al convertir la clave y la salida de Argon2 usa el tamaño de clave de AES-256. Se conservan el formato, los parámetros y los mensajes de error.
- [x] **Pruebas de Rust, 72 avisos**. Había 69 en las pruebas de la base de datos, uno en las de restablecimiento y dos en las de PDF. Las pruebas generan claves y contraseñas por caso y las reutilizan cuando reabren los mismos datos. La base y los comandos de Tauri leen las credenciales de la copia histórica desde su [manifiesto](../../../src-tauri/tests/fixtures/rusqlite-0.32.1/metadata.json) mediante [utilidades exclusivas de pruebas](../../../src-tauri/tests/unit/support.rs). Se mantienen intactos los archivos de compatibilidad. La [validación del PDF](../../../src-tauri/src/commands/pdf.rs) se comprueba por separado y durante la exportación, con casos de 127 y 128 bytes UTF-8.
- [x] **Prueba de TypeScript, un aviso**. La expresión que retiraba etiquetas en [Ajustes](../../../test/settings_dom.test.ts) solo se usaba en aserciones sobre la plantilla estática. Se consultan los bloques de ayuda del panel y solo se normalizan los espacios. No se inserta HTML ni se ha cambiado la vista.
- [x] Seis pruebas pasaron antes y después de modificar la bóveda. Incluyen la independencia de dos bóvedas con igual contraseña, la renovación de sales, el rechazo de claves de 31 y 33 bytes sin escribir datos, los vectores históricos de Argon2 y la compatibilidad con las copias anteriores. Pasaron también 22 comprobaciones de importación, transacciones, compatibilidad y acceso desde Tauri, cinco de PDF y diez de Ajustes.

**Verificación local** — Pasaron `pnpm format:check`, `pnpm typecheck`, `pnpm lint`, `pnpm test` (657 pruebas) y `pnpm build:frontend`. En Rust pasaron `cargo +stable fmt --all --check`, Clippy con `--all-targets -- -D warnings` y las 98 pruebas de `cargo +stable test`. Se usó `--manifest-path src-tauri/Cargo.toml` y, para Clippy y las pruebas, `--locked --offline`. Se compiló la aplicación para Windows con `pnpm exec tauri build --debug --no-bundle -- --locked --offline`. No se crearon instaladores ni versiones.

**Comprobación de cobertura** — Se contrastaron las 83 ubicaciones del informe original con el diff. En [la prueba del PDF](../../../src-tauri/tests/unit/pdf.rs) se conserva deliberadamente la tabla de entradas inválidas de la antigua línea 91. Se pasa solo al validador. También se comprueba que la exportación rechace entradas inválidas y admita el límite de 127 bytes. No se han silenciado reglas ni descartado avisos en GitHub.

**Reanudación** — Localizar el commit `refactor: clarify vault key handling and isolate test credentials (step 14.9)` en la rama de modernización. Con autorización, subirlo a la misma rama y revisar CodeQL y la CI de la PR #1 para su nuevo identificador. El análisis de `e16e404` no permite confirmar cuántas alertas quedan en el nuevo código. La revisión de la PR y la autorización para integrar en `main` siguen pendientes.

### 2026-12-27 · Paso 14.10 · Sesión, PDF e importación de copias

- [x] Se subió [14.9](https://github.com/MrTech0/Comparetica/commit/f8f6ca6b816e6f759577aa713450576a299aaf4a). Tanto en [la rama](https://github.com/MrTech0/Comparetica/actions/runs/52147422816) como en [la PR](https://github.com/MrTech0/Comparetica/actions/runs/52147431069) pasaron 657 pruebas de Node y 98 de Rust. El [control de CodeQL](https://github.com/MrTech0/Comparetica/runs/161250418294) pasó de 83 a 2 anotaciones. Dado el aviso por tamaño de la PR se comprobó también el informe completo de su commit, con 3 resultados de Rust y ninguno de TypeScript o de Actions.
- [x] El informe de Rust `2495406861` señala el registro de comandos de Tauri ([#111](https://github.com/MrTech0/Comparetica/security/code-scanning/111)), entradas que deben rechazarse al proteger un PDF ([#152](https://github.com/MrTech0/Comparetica/security/code-scanning/152)) y una contraseña vacía provisional en una prueba de cambio de contraseña, ya presente en `main` ([#4](https://github.com/MrTech0/Comparetica/security/code-scanning/4)).
- [x] Se añadieron dos pruebas de los comandos reales de Tauri con una ventana simulada y la base ocupada. Antes del cambio fallaron ambas porque `db_setup_master_password` y `db_recover_access` retenían el hilo que atiende la ventana. Pasaron los ocho controles de acceso, cambio de contraseña y PDF ya existentes.
- [x] Los [comandos de sesión](../../../src-tauri/src/commands/session.rs) conservan los nombres y los argumentos de Tauri. La macro genera los nombres de los campos, mientras que los valores provienen de la solicitud. El alta, la recuperación, el inicio de sesión y el cambio de contraseña comparten una función que ejecuta el trabajo en segundo plano. La espera del mutex y el trabajo de Argon2 ocurren fuera del hilo de la ventana.
- [x] Las [pruebas de sesión](../../../src-tauri/tests/unit/auth_commands.rs) construyen cada petición con su comando y su cuerpo definitivo, sin preparar un inicio de sesión con contraseña vacía. Comprueban que la ventana responde mientras espera, que se usa la contraseña recibida y que un intento fallido de recuperación conserva la bóveda de prueba.
- [x] El [protector de PDF](../../../src-tauri/src/commands/pdf.rs) convierte la entrada a `PdfPassword` solo si respeta las mismas reglas de longitud y compatibilidad. Las [pruebas](../../../src-tauri/tests/unit/pdf.rs) conservan las entradas inválidas y verifican también que un PDF protegido admite la contraseña con espacios y caracteres acentuados y rechaza su versión recortada.
- [x] Tras el cambio pasaron las 11 pruebas dirigidas de sesión y PDF. Pasaron `pnpm format:check`, `pnpm typecheck`, `pnpm lint`, `pnpm test` (657 pruebas), `pnpm build:frontend`, rustfmt y Clippy con las advertencias como errores.
- [x] Pasaron las 101 pruebas de Rust con `cargo +stable test --quiet --locked --offline --manifest-path src-tauri/Cargo.toml` y la compilación Windows con `pnpm exec tauri build --debug --no-bundle -- --locked --offline`. Se conservan el contrato de TypeScript, la configuración de CodeQL y las reglas de exportación del PDF.
- [x] Se subió [`ed341af`](https://github.com/MrTech0/Comparetica/commit/ed341afecaa3149a6406419d9736196c9e5086eb) y pasaron las ocho comprobaciones. En [la rama](https://github.com/MrTech0/Comparetica/actions/runs/52151247034) y [la PR](https://github.com/MrTech0/Comparetica/actions/runs/52151252349) pasaron 657 pruebas de Node y 101 de Rust. El [control de la PR](https://github.com/MrTech0/Comparetica/runs/161262748049) no notificó alertas nuevas. El informe completo de Rust `2495505967` mantuvo una ubicación de #111. Solo quedaba el recorrido de `true` a un `match` de la macro de Tauri. Ese booleano indica que se ha gestionado el mensaje cuando falla la extracción de un argumento. No se encontró una contraseña constante.
- [x] La [importación de copias](../../../src-tauri/src/commands/backups.rs) era el último comando síncrono con argumento de contraseña. El selector asíncrono se asocia a la ventana. La lectura, validación y restauración se ejecutan fuera del hilo de la interfaz y la base no queda retenida mientras se elige el archivo. Se mantienen los argumentos de TypeScript y la distinción entre copias cifradas y SQLite sin cifrar.
- [x] Una prueba nueva falló antes del cambio porque la bienvenida admitía interacción con el selector pendiente. La [interfaz de restauración](../../../src/js/views/backup/restore.ts) impide editar durante la operación, mantiene el bloqueo tras el éxito y, al cancelar o fallar, reactiva solo lo que antes estaba habilitado. Pasaron 23 [pruebas de copias](../../../test/backup.test.ts) y acceso. Se simuló la respuesta del selector, sin abrir la aplicación con datos reales.
- [x] Pasaron las 11 pruebas dirigidas de restauración de Rust. Se importaron archivos sintéticos en directorios temporales. Se verificaron los intentos sin contraseña o con contraseña errónea, la reapertura de la copia válida y el reintento con SQLite antiguo tras un archivo inválido. Oxlint detectó un acceso directo a `document` en la prueba de Node. Tras usar el auxiliar tipado pasaron formato, tipos, lint, las 658 pruebas de Node, Vite, rustfmt y Clippy.
- [x] Se repitieron los controles locales tras la interrupción. Pasaron 658 pruebas de Node, 103 de Rust, formato, tipos, lint, Clippy y la compilación de Windows en depuración sin instaladores. Las pruebas nativas emplean archivos ficticios. El diálogo de selección de la copia no se probó manualmente en esta iteración.
- [x] Se subió [`6281eb9`](https://github.com/MrTech0/Comparetica/commit/6281eb91af2bfe9aede90926851875f32d91e131). Pasaron las ocho comprobaciones. En la [CI de la rama](https://github.com/MrTech0/Comparetica/actions/runs/52168764608) y de [la PR](https://github.com/MrTech0/Comparetica/actions/runs/52168771603) se verificaron 658 pruebas de Node y 103 de Rust, sin fallos ni omisiones.
- [x] El [control de CodeQL](https://github.com/MrTech0/Comparetica/runs/161318851044) pasó. Por el tamaño de la PR se contrastó también el [análisis completo](https://github.com/MrTech0/Comparetica/actions/runs/52168765726) de ese mismo commit con el listado de alertas abiertas de `refs/pull/1/head`. Rust (27 reglas), JavaScript/TypeScript (87) y Actions (17) devolvieron cero resultados. No quedan alertas abiertas en la PR. No se suprimieron reglas, no se excluyeron archivos y no se descartó ningún aviso.

**Cierre de 14.10** — El resultado corresponde a la rama de modernización. El cierre documental se identifica por `docs: record passing CI and zero open CodeQL alerts (step 14.10)`. La [PR #1](https://github.com/MrTech0/Comparetica/pull/1) sigue abierta. No se ha modificado `main`, generado un instalador ni publicado una versión. Antes de continuar, consultar las comprobaciones del último commit y esperar autorización para el siguiente paso.

### 2026-12-27 · Paso 14.11 · Revisión previa a la integración

- [x] La [PR #1](https://github.com/MrTech0/Comparetica/pull/1) se revisa en `4af847e` frente a `395a608`. Se parte de una rama limpia con 65 commits propios, 342 archivos cambiados y ningún commit de la base pendiente.
- [x] Los ocho controles de GitHub son satisfactorios. CodeQL no devuelve resultados para el commit y faltan una revisión aprobatoria y la decisión de integración.
- [x] Las 658 pruebas de TypeScript y las 103 de Rust han pasado. También se han comprobado el formato, los tipos, el análisis estático, la compilación web y el ejecutable de depuración de Windows.
- [x] Se reprodujeron nueve casos en SQLite en memoria con el esquema completo y controles de Historial simulados. Si el estado es desconocido, Historial permite eliminar o rechazar la comparativa. En una ficha de 400 días sin otras comparativas ni contratos, la siguiente purga eliminó también el suministro y la ficha. En el caso de 120 días la ficha pasó a inactiva sin intervención manual. No se usaron datos personales.
- [x] Se repitió `node test-support/client_queries.ts --logo-16k`. Con 2.000 fichas de nombre único, las páginas inicial y final se consultaron en unos 25 ms. La lectura completa del historial tardó 404 ms. Se deja la paginación del historial como mejora posterior.
- [x] Se comprobó que la versión sigue siendo `0.3.0`. Integrar esta rama haría visible la corrección de la firma MSVC en el catálogo, sin publicar una versión.
- [x] El [informe de integración](../../revision-integracion-2026-12-27.md) recoge los comandos, la reproducción, las evidencias de GitHub y las comprobaciones de escritorio pendientes antes de distribuir.

**Cierre de 14.11** — Se recomienda aplazar la integración. Solo se modifican el informe y esta checklist en el commit local `docs: assess integration readiness and history retention (step 14.11)`. La [PR #1](https://github.com/MrTech0/Comparetica/pull/1) sigue en `4af847e` y requiere una aprobación. Esperar autorización antes de iniciar 14.12 o subir cambios.

### 2026-12-27 · Paso 14.12 completado · Estados desconocidos en Historial e inactividad

- [x] Autorizado el paso 14.12. La rama parte de `8ea26f9`, con el informe de 14.11 en local y sin cambios pendientes en la carpeta de modernización.
- [x] Antes del cambio, 8 de las 159 pruebas dirigidas fallaron como se esperaba. Historial agrupaba estados desconocidos con los pendientes y permitía borrar o rechazar desde una vista antigua. La revisión de inactividad excluía del selector de activos a los clientes de los casos de 120 y 400 días. Las otras 151 pasaron, incluidas las comprobaciones del estado nulo antiguo.
- [x] Tras proteger las consultas y la interfaz pasaron las 159 pruebas dirigidas. TypeScript detectó cuatro comprobaciones que igualaban los estados de lectura y escritura o los motivos de bloqueo anteriores. Las pruebas de tipos ahora exigen que «Por revisar» sea exclusivo de la lectura. Pasaron `pnpm format:check`, `pnpm typecheck` y `pnpm lint`.
- [x] Pasaron las 668 pruebas de Node de la primera ejecución completa, Vite, rustfmt, Clippy con `-D warnings` y las 103 pruebas de Rust. Se añadió además un ensayo con dos clientes homónimos con contratos vencidos y varias comparativas. Solo se protegió al titular de la dudosa. Se atenuó el botón de borrado deshabilitado. Pasaron los controles de TypeScript y las 160 pruebas dirigidas.
- [x] [Historial](../../../src/js/views/history/table.ts) muestra «Por revisar» con un [filtro propio](../../../src/html/views/history.html), explica el bloqueo y desactiva el cambio de estado y el borrado. Se conserva el valor original. [La lectura](../../../src/js/comparison_status.ts) distingue el `NULL` antiguo de cualquier texto desconocido. Los importes y plazos de los estados reconocidos conservan sus reglas.
- [x] Las [condiciones de conservación](../../../src/js/data/comparison_states.ts) se comparten entre el [borrado de la ficha](../../../src/js/data/client_deletion.ts), la [purga](../../../src/js/data/maintenance.ts), la [inactividad](../../../src/js/data/clients.ts) y las [operaciones de Historial](../../../src/js/data/comparisons.ts). El borrado y el cambio de estado comprueban la fila en el momento de escribir. Una fecha reciente tampoco habilita el cambio de un estado desconocido.
- [x] Las [pruebas de Historial](../../../test/history_retention.test.ts) comparten el [esquema de SQLite](../../../test-support/sqlite.ts) con la medición de consultas. Las de [persistencia](../../../test/comparison_status_persistence.test.ts) y [filtros](../../../test/history_column_search.test.ts) comprueban también los nulos antiguos, los estados admitidos y el filtro de revisión. Se repitieron los nueve escenarios de [14.11](../../revision-integracion-2026-12-27.md) con datos ficticios y controles simulados, sin perder comparativas, fichas ni suministros.
- [x] Verificación final con `pnpm test` (669 pruebas en 35 suites), `pnpm build:frontend` (197 módulos), `cargo +stable test --quiet --locked --offline --manifest-path src-tauri/Cargo.toml` (103 pruebas) y `pnpm exec tauri build --debug --no-bundle -- --locked --offline`. Sin fallos ni omisiones. `node test-support/client_queries.ts --logo-16k` completó las 12 combinaciones de tamaño y composición de la cartera.
- [x] Se verificó el filtro con el HTML de la aplicación y eventos simulados. No se abrió la ventana nativa con datos de usuario. La corrección evita que una comparativa de estado desconocido provoque la inactividad automática de una ficha activa, mantiene los bloqueos y deja intactas las fichas que ya estaban inactivas. No se modificaron el esquema ni la versión.

**Cierre de 14.12** — Commit local `fix: protect comparisons with unrecognized statuses (step 14.12)`. La corrección y el informe de 14.11 están pendientes de subida. Las comprobaciones de GitHub de `4af847e` corresponden al código anterior. Esperar autorización para subir ambos commits, revisar CI y CodeQL y volver a valorar la integración.

### 2026-12-27 · Comprobaciones de GitHub tras 14.12

- [x] Con autorización del usuario se subieron [el informe de 14.11](https://github.com/MrTech0/Comparetica/commit/8ea26f98451365748140acae0bd7535f556b3a39) y [la corrección de 14.12](https://github.com/MrTech0/Comparetica/commit/eb808b8217db3171f2a86198240a72fa45deecc8) a `codex/modernizacion-comparetica`. La PR sigue abierta sobre `395a608` de `main`, sin conflictos ni fusión automática.
- [x] Se iniciaron la [CI de la rama](https://github.com/MrTech0/Comparetica/actions/runs/52174103512), la [CI de la PR](https://github.com/MrTech0/Comparetica/actions/runs/52174108705) y [CodeQL](https://github.com/MrTech0/Comparetica/actions/runs/52174104245) para `eb808b8`.
- [x] Los trabajos de Windows para [la rama](https://github.com/MrTech0/Comparetica/actions/runs/52174103512/job/161335865302) y [la integración de prueba](https://github.com/MrTech0/Comparetica/actions/runs/52174108705/job/161335882335) superaron formato, lint, tipos y 669 pruebas de Node, incluidas las regresiones de Historial, sin fallos ni omisiones. El commit de prueba `2152862` combina `eb808b8` con `395a608`. Se comprobó que tiene el mismo contenido que la rama. La PR reúne 67 commits propios y 345 archivos cambiados, sin cambios de la base pendientes.
- [x] Los trabajos de Rust de [la rama](https://github.com/MrTech0/Comparetica/actions/runs/52174103512/job/161335865637) y de [la PR](https://github.com/MrTech0/Comparetica/actions/runs/52174108705/job/161335882709) superaron rustfmt, Clippy y 103 pruebas, sin fallos ni omisiones. Ambas ejecuciones de CI finalizaron correctamente, con 772 pruebas en cada una.
- [x] El [control de CodeQL](https://github.com/MrTech0/Comparetica/runs/161336151196) terminó correctamente. Los tres trabajos avisaron de que no se podía recuperar toda la diferencia al superar 300 archivos. En la referencia `refs/pull/1/head` se verificaron los informes completos del mismo commit. Rust (`2496118896`, 27 reglas), JavaScript/TypeScript (`2496099072`, 87) y Actions (`2496097511`, 17) registraron cero resultados. La PR tenía cero alertas abiertas.
- [x] Los ocho controles pasaron y los dos hilos de revisión están resueltos. GitHub requiere una aprobación. Las tres revisiones existentes contienen comentarios y ninguna aprueba la PR. Comprobar de nuevo el estado del último commit antes de integrar, ya que las aprobaciones obsoletas se descartan.
- [x] Se actualizó el [informe de integración](../../revision-integracion-2026-12-27.md). Se verificó que `main` sigue en `395a608` y que la versión continúa en `0.3.0`. Quedan separados los ensayos de escritorio previos a una futura distribución.

**Resultado** — La rama en `eb808b8` está técnicamente preparada para integrarse una vez aprobada la PR. La decisión de fusionar corresponde al usuario. El registro de esta verificación se guarda en el commit local `docs: record GitHub verification and integration decision after 14.12`. Si se autoriza subirlo, comprobar la nueva referencia de GitHub antes de solicitar la aprobación.

### 27 y 28 de diciembre de 2026 · Paso 14.13 completado · Dependencias y acciones de GitHub

- [x] Se subió el cierre documental de 14.12 en [`e5ddbb4`](https://github.com/MrTech0/Comparetica/commit/e5ddbb4574b6d26cf8698777381a87ffa80cedf6) con autorización del usuario. Pasaron los ocho controles, las 772 pruebas en [la rama](https://github.com/MrTech0/Comparetica/actions/runs/52175384306) y en [la PR](https://github.com/MrTech0/Comparetica/actions/runs/52175389741). Los tres informes de [CodeQL](https://github.com/MrTech0/Comparetica/actions/runs/52175384891) registraron cero resultados. Estos controles corresponden al código anterior a la actualización de dependencias.
- [x] Autorizado el paso 14.13. La rama de modernización estaba limpia y sincronizada. Se comprobaron los siete usos de acciones en los dos flujos y se consultaron los paquetes directos de npm.
- [x] Se consultaron las últimas versiones estables de npm y crates.io. Antes del cambio, `pnpm audit` no encontró avisos y `cargo-audit 0.23.0` examinó 523 paquetes. Indicó que Chrono 0.4.46 carece de mantenimiento y que field-offset 0.3.6 fue retirado. Se simuló la resolución de Cargo antes de actualizar.
- [x] Se actualizaron los manifiestos y los dos archivos de bloqueo. Se mantuvo `cargo-platform 0.3.3` porque la versión 0.3.5 exige Rust 1.97. El proyecto admite Rust 1.92. Al actualizar Tauri, Cargo retiró Chrono y actualizó field-offset a 0.3.8.
- [x] El 28 de diciembre se retomó el trabajo en `e5ddbb4` con los seis archivos modificados presentes. En Node 26.15.1 y pnpm 12.31.0 pasaron formato, tipos, lint, las 669 pruebas de Node y la compilación web. Se comprobaron los permisos mediante `pnpm permissions list`. Pasaron `cargo +1.92.0 check --locked --offline --all-targets` y los 103 casos de Rust estable. En una nueva consulta del índice aparecieron versiones más recientes de syn, thiserror y thiserror-impl y se incorporaron al bloqueo.
- [x] Los 15 paquetes directos de Rust coinciden con las versiones estables del índice. Tauri y su CLI pasaron de 2.13.0 a [2.13.1](https://github.com/tauri-apps/tauri/releases/tag/tauri-v2.13.1) y tauri-build de 2.8.0 a 2.8.1. [Cargo.lock](../../../src-tauri/Cargo.lock) pasó de 523 a 509 paquetes. La nueva versión de tauri-utils utiliza las macros de serde_with sin activar sus características predeterminadas. Cargo ya no incluye Chrono. La aplicación sigue utilizando Jiff para las fechas.
- [x] En el [manifiesto de la interfaz](../../../package.json) y el [bloqueo de pnpm](../../../pnpm-lock.yaml) se actualizaron [pnpm](https://github.com/pnpm/pnpm/releases/tag/v12.31.0) de 12.29.0 a 12.31.0, [Vite](https://github.com/vitejs/vite/releases/tag/v8.4.6) de 8.4.2 a 8.4.6, Oxfmt de 0.82.0 a 0.84.0 y Oxlint de 1.97.0 a 1.99.0. TypeScript 7.1.2, @types/node 26.6.12, jsPDF 4.2.1 y Zod 4.6.7 se mantienen al día. Se actualizaron también dependencias indirectas dentro de los rangos admitidos.
- [x] Se contrastaron los identificadores completos de [actions/checkout v7.0.1](https://github.com/actions/checkout/releases/tag/v7.0.1) y [pnpm/setup v3.2.0](https://github.com/pnpm/setup/releases/tag/v3.2.0) con GitHub. Las cuatro referencias de checkout y las tres de setup de [CI](../../../.github/workflows/ci.yml) y [publicación](../../../.github/workflows/publish.yml) ya apuntan a las últimas versiones estables. `pnpm outdated --include-github-actions --format json` devolvió `{}`.
- [x] Con el bloqueo definitivo, `pnpm audit` y `cargo-audit 0.23.0` no comunicaron vulnerabilidades ni avisos. El índice de RustSec consultado contenía 1.695 avisos. La simulación de Cargo mostró solo dos versiones más recientes que requerirían modificar la compatibilidad. Además del mínimo de Rust de cargo-platform, cfg-expr 0.20.11 exige exactamente target-lexicon 0.13.5. Se repitió la verificación correcta de los destinos del paquete en Rust 1.92.0 para Windows.
- [x] En la revisión definitiva se usaron Node LTS 26.15.1 y Rust estable 1.101.0 en un entorno temporal, retirado tras las pruebas. Se verificaron `pnpm install --frozen-lockfile --ignore-scripts`, `pnpm format:check`, `pnpm typecheck`, `pnpm lint`, `pnpm test` (669 pruebas) y `pnpm build:frontend` (197 módulos). Se comprobó que las versiones instaladas coinciden con el bloqueo. Se actualizó el [README](../../../README.md) con las versiones probadas.
- [x] Con el [manifiesto de Rust](../../../src-tauri/Cargo.toml) y el bloqueo definitivos pasaron rustfmt, Clippy para todos los destinos del paquete con `-D warnings`, `cargo +stable test --quiet --locked --offline --manifest-path src-tauri/Cargo.toml` (103 pruebas) y `pnpm exec tauri build --debug --no-bundle -- --locked --offline`. Se generó el ejecutable de depuración de Windows. No se generaron instaladores ni se cambió la versión 0.3.0, el catálogo ni los flujos de GitHub.

**Cierre de 14.13** — Commit local `chore: update stable dependencies and verify GitHub Actions (step 14.13)`. Antes de integrar, subir este commit cuando se autorice, comprobar CI y CodeQL para la nueva revisión y obtener la aprobación exigida por GitHub. Los controles de `e5ddbb4` corresponden a las dependencias anteriores.

### 28 de diciembre de 2026 · Paso 14.14 · Preparación del entorno de Windows

- [x] La [PR #1](https://github.com/MrTech0/Comparetica/pull/1) integró `f91a167` en `main`. Se guardaron los cinco archivos previos en una rama separada, se avanzó `main` a `7c5d41d` y se verificó con `git range-diff` que el cambio original se conservó íntegro en `4807908`.
- [x] `scripts/setup-windows.ps1` detecta instalaciones parciales, selecciona las herramientas de C++ y comprueba el entorno x64. Si Visual Studio devuelve 3010, se detiene hasta que el usuario reinicie y repita el comando. Al iniciar desde una consola normal, el proceso elevado omite el repositorio. La consola original instala las versiones fijadas sin scripts de paquetes y configura Git solo en un repositorio propio.
- [x] El [README](../../../README.md) explica el flujo. `.editorconfig` conserva la codificación de PowerShell 5.1. Las doce pruebas originales pasaron antes de migrar. El inventario detectó el archivo JavaScript pendiente y volvió a pasar después de migrarlo a `test/setup_windows.test.ts`.
- [x] Con `test/fixtures/setup-windows-check.ps1` se reprodujo el fallo al comprobar las herramientas antes de reiniciar. Se añadieron seis casos para el reinicio pendiente, los permisos, pnpm y Git. Pasaron los 18 casos en Windows PowerShell 5.1. La instalación, la elevación y el reinicio se simularon. Con las herramientas reales del equipo se compiló y enlazó un programa temporal con MSVC x64 y el SDK de Windows.
- [x] Con pnpm 12.31.0 pasaron la instalación con bloqueo y sin scripts, el formato, el análisis estático, los tres proyectos de TypeScript, `pnpm test` (687 casos) y `pnpm build:frontend` (197 módulos).
- [x] En Rust pasaron `cargo +stable fmt` con `--check`, Clippy con `--locked --all-targets -- -D warnings` y los 103 casos de `cargo +stable test --locked`.

- [x] En la [primera ejecución de la PR #2](https://github.com/MrTech0/Comparetica/actions/runs/52283677231) fallaron tres pruebas de activación de MSVC. Se reprodujeron al incluir también el `link.exe` de Git en el PATH. Se corrigió la comprobación para respetar el orden de búsqueda. Un caso adicional rechaza un enlazador ajeno cuando tiene prioridad. Con ambos ejecutables presentes se repitió la compilación real y pasaron los cuatro casos de activación, los controles de formato, tipos y análisis, la compilación web y las 688 pruebas de Node, incluidas 19 de Windows.

**Cierre de 14.14** — Tras `a7ea497`, la corrección se identifica por el asunto `fix(windows): respect MSVC tool precedence on PATH`. Consultar los [controles de la PR #2](https://github.com/MrTech0/Comparetica/pull/2/checks) para comprobar el resultado remoto. Se mantiene la versión `0.3.0`.

### 28 de diciembre de 2026 · Incidencia tras 14.14 · El asistente reaparece al desbloquear

- [x] Se confirmó la integración de la [PR #2](https://github.com/MrTech0/Comparetica/pull/2) en `342a7da` y la [CI de main](https://github.com/MrTech0/Comparetica/actions/runs/52286238537). Se abrió una rama independiente para la incidencia.
- [x] Se reprodujo el fallo con una consultora y un comercial guardados, pero sin la marca web `first_run_completed`. El caso inverso ocultaba el asistente en una base vacía. La introducción de Vite cambió el origen de desarrollo a `http://127.0.0.1:1420`, por lo que la interfaz puede tener un almacenamiento web distinto aunque abra la misma base.
- [x] Al desbloquear, [la comprobación inicial](../../../src/js/data/setup.ts) consulta la base y contempla la migración de configuraciones anteriores. [El arranque](../../../src/js/app.ts) elige un único flujo. Si hay datos previos, se conserva la comprobación habitual del comercial activo. Ante un fallo de lectura se avisa y se evita abrir los formularios de alta. Finalizar el asistente o restaurar una copia ya no requiere guardar la marca web.
- [x] Las [pruebas de inicio](../../../test/initial_setup.test.ts) usan SQLite en memoria con el esquema nativo. Cubren una base configurada en modo de solo lectura, otra vacía, configuraciones anteriores, comerciales inactivos, clientes sin asignar, errores de lectura y almacenamiento web lleno. Se ajustaron las pruebas de restauración y envío fallido.
- [x] Superados formato, Oxlint, los tres proyectos de TypeScript, 697 pruebas de Node, compilación web, formato de Rust, Clippy y 103 pruebas de Rust. Dos ensayos adicionales cargaron los módulos con Vite y simularon la contraseña, la interfaz y el puente nativo con bases temporales. No se abrió la bóveda del usuario.
- [x] Comprobación opcional sustituida en 14.17. El perfil habitual se abre desde la aplicación instalada. Desde este paso, `pnpm tauri dev` usa otro perfil y muestra el asistente en su primer inicio.

**Referencia local** — `fix(setup): check the unlocked database before opening the welcome wizard`. La subida, la integración y la publicación quedan fuera de esta intervención.

### 28 de diciembre de 2026 · Paso 14.15 · Selector nativo de copias en Windows

- [x] Se inició la verificación en `codex/verificar-selector-copias` sobre `926df18`, con autorización para probar el selector actualizado. Se reservó una carpeta temporal con una configuración de 17 días y dos archivos de control, uno en las copias activas y otro en la ubicación de destino.
- [x] Las 26 pruebas de `node --test test/backup.test.ts test/settings_flow.test.ts test/initial_setup.test.ts` y los 27 casos de `cargo +stable test --offline --locked --manifest-path src-tauri/Cargo.toml --lib -- backup` pasaron. Entre ellos están la conservación de archivos, los errores de escritura y los cambios concurrentes de configuración.
- [x] Se preparó una ventana temporal de Tauri con la vista de Copias del proyecto. Se comprobó que `backup_directory.rs` y `backup_config.rs` eran idénticos a los originales. Se conservaron las versiones de `Cargo.lock`, incluidas Tauri 2.13.1, RFD 0.18.0 y Jiff 1.1.1. Para proteger el perfil habitual, la prueba dirige las rutas al directorio temporal y limita la selección a la carpeta de ensayo y su subcarpeta de copias.
- [x] Se abrió el selector nativo desde **Seleccionar Carpeta**. La ruta de prueba contenía espacios y una tilde. Tanto al cancelar el selector como al elegir **No** en el aviso de cambio de nombre, la pantalla conservó la ubicación anterior. Se compararon las huellas SHA-256 de la configuración y los dos archivos. Ninguna cambió.
- [x] Al elegir **Sí**, el archivo anterior quedó intacto en `old_2026_12_28_17_23_14_Comparetica_backups`, el nombre exacto anunciado en el aviso. La nueva carpeta `Comparetica_backups` estaba vacía. La pantalla y `config.json` indicaban el mismo destino. El contenido de la ubicación de origen y el plazo de 17 días se conservaron.
- [x] Se añadió un archivo de control al nuevo destino. Se eligió primero la carpeta superior y luego directamente `Comparetica_backups`. En ambos casos se mantuvo la ruta sin otra confirmación, sin nuevos archivos históricos y sin subcarpetas anidadas. Las huellas de los tres archivos y de la configuración siguieron intactas.
- [x] Se cerró y volvió a abrir la ventana de prueba. La vista recuperó la misma carpeta y los 17 días de retención. Se verificaron otra vez las huellas y se retiraron el ejecutable, la compilación, los archivos ficticios y el perfil temporal de WebView2.

**Cierre de 14.15** — Commit `docs: verify the native Windows backup picker (step 14.15)`. La prueba usó el selector y los diálogos de Windows en una ventana aislada de Copias. No se abrió la bóveda habitual. El único cambio versionado de este paso es la checklist. El ensayo de actualización firmada de 14.16 queda pendiente de autorización.

### 29 de diciembre de 2026 · Paso 14.16 · Actualización firmada en Windows

- [x] Se subieron por separado la [corrección del asistente](https://github.com/MrTech0/Comparetica/commit/926df1843727eeffed8fcaa5a76260adaad9065f) y la [verificación del selector](https://github.com/MrTech0/Comparetica/commit/99b73fb8c9b95ce68ae26c74f4f2dbada8231d22). Se comprobó que `main` seguía en `342a7da`.
- [x] Pasaron las comprobaciones de GitHub de [la corrección](https://github.com/MrTech0/Comparetica/actions/runs/52516083454) y [el selector](https://github.com/MrTech0/Comparetica/actions/runs/52516084897). Cada ejecución completó 697 pruebas de interfaz y herramientas, además de 103 pruebas de Rust.
- [x] Pasaron las 22 pruebas de `node --test test/release_update.test.ts test/navigation.test.ts`. Cubren, entre otros casos, la coherencia del catálogo, el control de versiones y la recuperación ante fallos de publicación.
- [x] En la [primera ejecución](https://github.com/MrTech0/Comparetica/actions/runs/52518623833) se generaron y firmaron los dos MSI de ensayo. Windows Installer devolvió 1619 al abrir el primero, antes de arrancar la aplicación. La [CI de los auxiliares](https://github.com/MrTech0/Comparetica/actions/runs/52518623407) detectó referencias sin declarar. Se resolvieron las rutas de los MSI a nombres absolutos de Windows, se aislaron los auxiliares de TypeScript en módulos y se comprobó su código con Oxlint y TypeScript.
- [x] Pasó el [segundo ensayo](https://github.com/MrTech0/Comparetica/actions/runs/52519670024). Se rechazó una firma que correspondía al otro archivo. Con la firma correcta se actualizó de `0.3.0` a `0.3.1`, se reinició la aplicación y se recuperaron los datos de prueba sin repetir el asistente. Las huellas de los ejecutables instalados coincidieron con las de los respectivos MSI extraídos. El [informe de verificación](../../verificacion-modernizacion-2026-12-22.md) recoge las condiciones, las evidencias y los límites.
- [x] La [prueba de estructura](https://github.com/MrTech0/Comparetica/actions/runs/52519669963) señaló dos auxiliares fuera de los proyectos de TypeScript. Se trasladaron a `test-support` en la rama temporal. En esa copia pasaron el formato, Oxlint, los tres proyectos de TypeScript y las 697 pruebas de `node --test` sin modificar los controles del repositorio.
- [x] En la [tercera ejecución](https://github.com/MrTech0/Comparetica/actions/runs/52520593731) pasó la [CI completa](https://github.com/MrTech0/Comparetica/actions/runs/52520593732). El servidor de prueba registró la siguiente consulta del catálogo antes de registrar el fin de la descarga de control. La instalación se detuvo y Windows conservó `0.3.0`. Se corrigió el servidor temporal para entregar la firma correcta en cuanto la aplicación confirma el rechazo. Cada descarga tiene ahora su propia ruta para distinguirlas en el registro.
- [x] Pasaron el [ensayo final](https://github.com/MrTech0/Comparetica/actions/runs/52521692814) y [la CI](https://github.com/MrTech0/Comparetica/actions/runs/52521692644) sobre `d42380c`. Se repitió el recorrido completo en otra máquina desechable. Pasaron las 697 pruebas de interfaz y herramientas y las 103 de Rust.
- [x] Se retiraron la rama temporal `qa/actualizacion-firmada-1416-99b73fb` y la copia de trabajo independiente. Se comprobó que las dos ramas subidas conservaban sus commits y que `main` seguía en `342a7da`. El diagnóstico local de Windows se cerró y se retiraron sus archivos. Ningún MSI del ensayo se instaló en el equipo personal.

**Cierre de 14.16** — Commit local `docs: verify signed Windows updates and automatic restart (step 14.16)`. Solo se modificaron esta checklist y el informe de verificación. La aplicación y el catálogo público conservan la versión `0.3.0`. No se crearon etiquetas ni se publicaron versiones.

### 29 de diciembre de 2026 · Paso 14.17 · Aislamiento del entorno de desarrollo

- [x] Se confirmó que el MSI y `pnpm tauri dev` usaban el mismo identificador de Tauri. La migración de copias también podía mover archivos del directorio personal al iniciar un perfil nuevo.
- [x] En `src-tauri/src/lib.rs`, Tauri elige el perfil antes de preparar la base y abrir la ventana. El MSI mantiene `com.mrtech0.comparetica`. Desarrollo usa `com.mrtech0.comparetica.dev` para la base, la contraseña, los ajustes, el logotipo y WebView2. Su ventana se identifica como «Comparetica · Desarrollo».
- [x] En `commands/backup_directory.rs`, `backup_settings.rs` y `backups.rs`, las copias automáticas y su limpieza en desarrollo quedan dentro del perfil de prueba. Se omite la migración personal y se rechazan carpetas externas y enlaces. El selector y el asistente explican la restricción. Las importaciones y exportaciones manuales siguen usando el archivo elegido.
- [x] Se desactivaron el actualizador nativo y las consultas de actualizaciones en desarrollo. Se documentaron las rutas y el [primer inicio en Windows](../../../README.md#datos-de-desarrollo-en-windows). Los datos compartidos por versiones anteriores permanecen en la ubicación del MSI.
- [x] Las pruebas de regresión detectaron antes de la corrección el identificador compartido, la limpieza de una copia ficticia externa y la consulta de actualizaciones. Tras corregirlo, pasaron `pnpm format:check`, `pnpm lint`, `pnpm typecheck`, `pnpm build:frontend` y `pnpm test` (698 pruebas).
- [x] Con Cargo estable pasaron `fmt --all --check`, `clippy --all-targets -- -D warnings`, `test` (108 pruebas) y `build`. Se repitieron las dos pruebas de perfil aplicables al modo empaquetado con `--features tauri/custom-protocol --lib -- profile_tests`.
- [x] En un Windows temporal sin red se ejecutó dos veces el binario de desarrollo con una página de prueba local. Sin instalación arrancó vacío y creó su propia copia cifrada al cerrar. Con un perfil de instalación simulado recuperó los datos de desarrollo y las preferencias, rechazó una carpeta enlazada al exterior y se restableció sin cambiar los cinco archivos del otro perfil ni las copias personales ficticias. Se cerró el entorno y se retiraron los archivos de prueba. Se usaron exclusivamente datos ficticios.
- [x] Se preparó el cambio en `codex/aislar-entorno-desarrollo` sobre `876ead2`. Con autorización del usuario, se incorporó el commit a la rama de la [PR #3](https://github.com/MrTech0/Comparetica/pull/3) sin modificar `main`.

**Cierre de 14.17** — Commit [`4fd107c`](https://github.com/MrTech0/Comparetica/commit/4fd107c18ebf79811832e22f286cec822c746269). La versión sigue siendo `0.3.0`. La fusión de la PR #3 requiere aprobación del usuario.

### 29 de diciembre de 2026 · Paso 14.18 · Carpetas independientes para las pruebas de autenticación

- [x] En la [primera ejecución de la PR #3](https://github.com/MrTech0/Comparetica/actions/runs/52573623340/attempts/1), Windows devolvió el error 183 al crear una carpeta en `LoginFixture::empty`. Las cinco pruebas usaban el identificador de proceso y la hora para elegir el nombre.
- [x] Se añadió `parallel_login_fixtures_isolate_data_and_cleanup` en `src-tauri/tests/unit/auth_commands.rs`. Dos hilos crean a la vez un entorno vacío y otro con datos ficticios. La prueba comprueba que al cerrar uno se elimina su carpeta y el otro conserva su archivo. Con la implementación anterior se reprodujo el error 183 al tercer intento en Windows.
- [x] Cada entorno reserva una carpeta independiente con `tempfile::TempDir`. La conexión se cierra antes de la limpieza automática. `tempfile` 3.27.0 ya figuraba en `Cargo.lock` y se declaró como dependencia directa de pruebas en `Cargo.toml`. No cambió ninguna versión ni el código de la aplicación.
- [x] La prueba de regresión pasó 100 veces seguidas sin esperas ni cambios en el paralelismo de la suite. Pasaron `cargo +stable fmt --all --check`, `cargo +stable clippy --locked --all-targets -- -D warnings`, `cargo +stable test --locked` (109 pruebas) y `pnpm test` (698 pruebas).
- [x] Se ejecutó tres veces el grupo de autenticación con `cargo +stable test --locked --lib -- auth_command_tests:: --test-threads=6`. Pasaron las seis pruebas en cada ronda.

**Cierre de 14.18** — Commit `test: isolate parallel Rust login fixtures with temporary directories (step 14.18)` en la rama de la [PR #3](https://github.com/MrTech0/Comparetica/pull/3). La fusión queda pendiente de la aprobación del usuario.

### 29 de diciembre de 2026 · Paso 14.19 · Verificación de escritorio y limpieza

- [x] La [PR #3](https://github.com/MrTech0/Comparetica/pull/3) se integró en `f60313a` y pasó la [CI de main](https://github.com/MrTech0/Comparetica/actions/runs/52581436586). Se creó una rama nueva desde ese commit con el árbol limpio.
- [x] En WebView2 se comprobaron por separado los tres avisos de lectura y la conservación de los borradores. Reintentar permitió confirmar los cambios sin sustituirlos por los valores anteriores.
- [x] En el selector de archivos de 14.10 se canceló, se probó una copia inválida y se restauró la copia cifrada ficticia con autorización del usuario. Se verificaron los datos al recargar y al abrir un segundo proceso. El selector de carpetas se probó en 14.15.
- [x] Pasaron las 42 pruebas dirigidas de interfaz y las 37 de Rust. Se documentaron los comandos, las comprobaciones y sus límites en el [informe de verificación](../../verificacion-modernizacion-2026-12-22.md#paso-1419--reintentos-y-restauración-en-windows).
- [x] Se verificó la ruta de 11.2 y se retiraron las 588 subcarpetas y su directorio raíz mediante borrado de directorios vacíos, sin archivos ni enlaces. Se cerró el Windows temporal y se retiraron los archivos auxiliares de 14.19. Ambas rutas quedaron ausentes.

**Cierre de 14.19** — Commit local `docs: verify Windows retries and native backup restoration (step 14.19)`. Solo se modificaron la checklist y el informe. El paso 14.20 queda pendiente de autorización.

### 29 de diciembre de 2026 · Paso 14.20 · Auditoría final

- [x] Confirmada la rama de trabajo y la base de `main`. Entre `f60313a` y `7d50a77` solo cambian la checklist y el informe de 14.19.
- [x] En una exportación limpia de `f60313a` pasaron la instalación con el bloqueo, el formato, los tipos, el análisis estático, las 698 pruebas de Node y la compilación web. Sin avisos en `pnpm audit` y `cargo audit`. En GitHub pasaron dos controles de CI y tres de CodeQL.
- [x] Con SQLite en memoria y el correo interceptado se reprodujo la preparación de un borrador de una ficha bloqueada, también si se bloquea mientras se genera el PDF. No se abrió el correo ni se usaron datos personales. Priorizar la revisión de 15.3.
- [x] Pasaron el formato de Rust, Clippy, la compilación de desarrollo y las dos pruebas de perfiles en modo empaquetado. Una prueba de recuperación agotó el tiempo de espera en la primera ejecución. Pasó tres veces por separado y la segunda ejecución completa terminó con 109 de 109. Causa sin confirmar.
- [x] Se midieron 24 combinaciones de tamaño, nombres e imágenes con `test-support/client_queries.ts`. Con 2.000 nombres únicos, la mediana de Historial pasó de 18,913 ms sin imágenes a 426,009 ms con 16 KiB por logotipo. Medición en memoria, sin interfaz ni disco.
- [x] Se registraron dimensiones, dependencias entre módulos, compatibilidades, diagnósticos de las dos opciones adicionales de TypeScript y protecciones de GitHub en el [informe de cierre](../../cierre-modernizacion-2026-12-29.md). Se mantienen las verificaciones específicas de una futura versión real.
- [x] Se comprobaron los enlaces locales del informe y las entradas de reanudación. Se retiraron las dos carpetas de ensayo, incluida la instalación temporal de cargo-audit, y se verificó que ya no existen.

**Cierre de 14.20** — Commit local `docs: audit integrated main and establish the phase 15 baseline (step 14.20)`. Solo se modifican la checklist y el nuevo informe. La revisión identifica riesgos pendientes y no certifica el cumplimiento normativo.

## 15 · Mantenimiento

Se conservan los números de la propuesta inicial. Se adelanta 15.3 por la posibilidad de perder historial y usar datos de clientes bloqueados. Cada paso requiere autorización por separado.

| Orden propuesto | Objetivo | Cómo verificarlo |
|---|---|---|
| 15.3 | Revisar y corregir el tratamiento de datos. | Seguir el desglose de 15.3.1 a 15.3.7 y la [matriz de pruebas](../../proteccion-datos-15-3-1.md#4-pruebas-necesarias-antes-de-cambiar-las-reglas). |
| 15.1 | Reducir los datos leídos al abrir Historial. | Repetir las mediciones con y sin logotipos y comprobar la identidad de la consultora en informes antiguos. |
| 15.2 | Paginar Historial. | Mantener filtros, orden estable, totales y acciones correctas entre páginas. |
| 15.4 | Aplicar progresivamente `exactOptionalPropertyTypes` y `noUncheckedIndexedAccess`. | Comparar los diagnósticos por proyecto sin ocultarlos con excepciones. |
| 15.5 | Dividir las suites extensas y revisar la espera de recuperación de Rust. | Conservar todos los casos y comprobar el comportamiento en paralelo y bajo carga. |
| 15.6 | Revisar las protecciones de GitHub y el flujo de integración. | Identificar las comprobaciones obligatorias y probar que un fallo bloquea la integración sin duplicar controles. |

### 15.3 · Protección de datos

- [x] **15.3.1** Revisar finalidades, accesos, conservación, bloqueo, inactividad y supresión. Identificar decisiones del responsable y pruebas de aceptación. [Informe](../../proteccion-datos-15-3-1.md).
- [x] **15.3.2** Proteger las comparativas frente a la purga y al borrado prematuros, y evitar dejar aceptadas sin titular o perder resguardos por cascada. Empezar por las pruebas que reproducen la incidencia. No fijar plazos legales por inferencia. Dar una vía de revisión a los expedientes dudosos.
- [x] **15.3.3** Impedir el uso ordinario de datos bloqueados en lecturas, acciones, documentos y operaciones por lotes. Comprobar cambios mientras la vista o el PDF están abiertos, sin perder los casos válidos.
- [ ] **15.3.4** Validar las protecciones comunes del producto y documentar qué debe determinar cada organización para los fines, bases, plazos, excepciones, derechos, accesos extraordinarios y soportes externos. Distinguir la aprobación del diseño de la validación jurídica de cada tratamiento.
- [ ] **15.3.5** Unificar las decisiones validadas de actividad, conservación, oposición, limitación, rectificación, supresión, bloqueo y destrucción. Verificar transacciones, migración y compatibilidad con bases anteriores.
- [ ] **15.3.6** Verificar copias y restauración sin reactivar datos restringidos. Cubrir archivos temporales, exportaciones, cambios de carpeta y restablecimiento con perfiles ficticios.
- [ ] **15.3.7** Al terminar las correcciones, actualizar **la wiki y la pestaña «Información legal» de la aplicación**. Revisar también diálogos, certificados y PDF. Contrastar ambos canales con los casos corregidos, verificar enlaces y registrar la versión y revisión de la wiki. [Páginas y textos identificados](../../proteccion-datos-15-3-1.md#6-documentación-al-terminar-las-correcciones).

Antes de unificar las reglas, documentar por categoría de datos la finalidad, la base jurídica, el hecho que inicia el plazo, su justificación y las excepciones. Validar estos criterios con el responsable del tratamiento. No dar por válidos los plazos actuales por el mero hecho de estar implementados.

Distinguir inactividad comercial, limitación del tratamiento, supresión, bloqueo legal y destrucción. Verificar los accesos permitidos durante el bloqueo y qué ocurre al vencer los plazos. Incluir borrado manual, purga, copias y restauración para evitar que se reactiven datos suprimidos o bloqueados. Contrastar con los artículos 5, 6, 17 y 18 del [RGPD](https://www.boe.es/buscar/doc.php?id=DOUE-L-2016-80807) y el [artículo 32 de la LOPDGDD](https://www.boe.es/buscar/act.php?id=BOE-A-2018-16673#a3-4).

### 29 de diciembre de 2026 · Paso 15.3.1 · Protección de datos

- [x] Se subieron `7d50a77` y `28d360e` y se verificó la [rama en GitHub](https://github.com/MrTech0/Comparetica/tree/codex/verificar-escritorio-14-19). `main` permaneció en `f60313a`.
- [x] Pasaron 219 pruebas dirigidas de Node. En 13 diagnósticos temporales con SQLite en memoria se comprobaron casos adicionales. La purga usa la emisión, incluso cuando la aceptación es posterior. Con la misma comparativa antigua, borrar la ficha manualmente puede dejar una aceptada sin titular existente.
- [x] Pasaron las 25 pruebas dirigidas de Rust sobre importaciones, copias, restauración y restablecimiento. La [CI de GitHub](https://github.com/MrTech0/Comparetica/actions/runs/52629506628) de `28d360e` terminó correctamente en JavaScript y Rust.
- [x] Se contrastaron el RGPD, la LOPDGDD, el Código de Comercio, la LSSI y las orientaciones de la AEPD. Se inventariaron finalidades, categorías de datos, accesos, fechas y decisiones que debe validar el responsable.
- [x] Se especificaron once grupos de pruebas y se revisaron la wiki en `fb45a9d` y la pestaña «Información legal». Quedan pendientes de actualización en 15.3.7, después de las correcciones.

**Cierre de 15.3.1** — Commit local `docs: define data protection rules and regression scenarios (step 15.3.1)`. Solo se modifican la checklist y el informe. No se cambiaron plazos, reglas, datos del usuario ni la wiki. La revisión no certifica el cumplimiento jurídico.

### 29 y 30 de diciembre de 2026 · Paso 15.3.2 · Protección del historial al borrar

- [x] Se subió [`6893e2c`](https://github.com/MrTech0/Comparetica/commit/6893e2c659e4bcc5c45645d8de210d9a1a812acd) a la rama de trabajo y se comprobó que `main` sigue en `f60313a`.
- [x] Las 25 pruebas iniciales de `test/comparison_retention.test.ts` fallaron con el código anterior en SQLite en memoria con el esquema de la aplicación.
- [x] El usuario eligió conservar las aceptadas junto a sus fichas y avisar de las antiguas. Se admite borrar manualmente una rechazada antes de 365 días tras confirmar que no quedan obligaciones de conservación o bloqueo.
- [x] La [CI de GitHub](https://github.com/MrTech0/Comparetica/actions/runs/52631796594) de `6893e2c` pasó en JavaScript y Rust. Este resultado corresponde al informe de 15.3.1.
- [x] Se compartieron las comprobaciones de [titularidad, bloqueo, contrato, cobro y fechas](../../../src/js/data/comparison_retention.ts) entre la [purga](../../../src/js/data/maintenance.ts), el [borrado de cliente](../../../src/js/data/client_deletion.ts) y [Historial](../../../src/js/data/comparisons.ts). Se retiró `clearAllTables`, una operación sin usos en la aplicación que eliminaba todas las fichas y comparativas sin esas comprobaciones. El restablecimiento de fábrica es independiente y queda para 15.3.6.
- [x] Ninguna aceptada se elimina por antigüedad. Se mantiene la ficha del titular. Los seis años desde la emisión son solo una señal de revisión. [Historial](../../../src/js/views/history/table.ts) muestra un aviso sin identificadores y marca las filas que requieren revisión. Los diálogos de borrado ya no presentan la aceptación como prueba de vencimiento legal.
- [x] En la purga, los 365 días se cuentan desde el rechazo acreditado o desde la emisión para pendientes y nulos antiguos. Las fechas dudosas, los titulares sin verificar, los resguardos, los indicios de contrato o cobro y los bloqueos activos o dudosos impiden borrar. Se comparan de nuevo el titular, los estados y las fechas al confirmar. Si el lote no afecta a las filas revisadas, se revierte la operación.
- [x] Se repitieron cinco escenarios del [informe](../../proteccion-datos-15-3-1.md#1-qué-puede-pasar-con-una-misma-comparativa) con datos ficticios. La aceptada del 20/11/2020, confirmada el 18/02/2021, se conservó con su ficha y suministro, también con contrato vigente y bloqueo. La propuesta emitida hace 380 días y rechazada hace 290 sobrevivió a dos purgas y pudo eliminarse mediante confirmación manual en una base independiente.
- [x] Se añadieron [29 pruebas de regresión](../../../test/comparison_retention.test.ts) y se adaptaron los esquemas reducidos de prueba a las columnas que ahora se comprueban. Se corrigieron dos casos adicionales, la pérdida de un día de actividad con fechas ISO fraccionarias y el cambio de la fecha de rechazo entre las dos eliminaciones de una transacción.
- [x] El 30 de diciembre se retomó el trabajo con los dos archivos nuevos y los 22 modificados en la rama prevista. Al no conservarse la salida de la última ejecución se repitió la verificación completa.
- [x] Se ajustó el simulador de búsqueda de Historial para reconocer la consulta con subconsulta. Las 15 pruebas que fallaron al cambiar la consulta quedaron resueltas. Pasaron `pnpm format:check`, `pnpm lint`, `pnpm typecheck`, `pnpm build:frontend`, `pnpm test` (727 pruebas) y `cargo +stable test --offline --locked --manifest-path src-tauri/Cargo.toml` (109 pruebas). Sin fallos ni omisiones. Se comprobó el cambio con `git diff --check`.
- [x] Se probaron las reglas con datos ficticios en SQLite y las vistas con simulaciones. No se usaron datos personales ni se ensayó la interfaz de escritorio con un perfil real. La aplicación comprueba lo que consta en la base. Antes del borrado manual desde Historial o Clientes, quien confirma debe comprobar también las obligaciones externas. Ante la duda, debe cancelar. La validación de fines, bases y plazos sigue pendiente en 15.3.4.

**Cierre de 15.3.2** — Commit local `fix: protect retained comparisons across cleanup and manual deletion (step 15.3.2)`. Pendiente de subir. La restricción de usos ordinarios de datos bloqueados corresponde a 15.3.3 y requiere autorización.

### 30 de diciembre de 2026 · Paso 15.3.3 · Datos bloqueados

- [x] Se subió [`21cd458`](https://github.com/MrTech0/Comparetica/commit/21cd458e7e1fedabe513a9185f7a651fb26be80c) a la rama de trabajo y se comprobó que `main` sigue en `f60313a`.
- [x] El usuario decidió mantener las comparativas sin titular verificable fuera del uso ordinario y avisar de su revisión sin revelar identificadores.
- [x] La [CI de GitHub de 15.3.2](https://github.com/MrTech0/Comparetica/actions/runs/52735267754) terminó correctamente. Esta ejecución no incluye los cambios locales de 15.3.3.
- [x] Se reprodujeron los casos 05 a 07 del [informe de protección de datos](../../proteccion-datos-15-3-1.md#4-pruebas-necesarias-antes-de-cambiar-las-reglas). Las 11 primeras [pruebas de acceso](../../../test/client_access.test.ts) fallaron antes de corregir las consultas y escrituras. La prueba nativa de renovaciones reprodujo la admisión de un lote con una ficha restringida.
- [x] [Consultas y escrituras](../../../src/js/data/client_access.ts) solo admiten fichas activas o inactivas sin marcas de bloqueo. Se conserva la compatibilidad con el estado nulo antiguo sin marcas. Ni una fecha vencida ni un estado contradictorio habilitan el uso ordinario o el borrado manual. La purga automática conserva sus criterios independientes. El filtro afecta también a búsqueda, contadores, suministros, agentes, inactividad, comparativas, contratos, comisiones y renovaciones.
- [x] [Historial](../../../src/js/views/history.ts) excluye las comparativas sin titular verificable o con resguardo. Un aviso general de revisión no muestra nombres, identificadores ni cantidades. Se preservan las filas originales, sin asignar un titular por nombre ni actualizar la instantánea de la consultora en las filas restringidas. Se han probado homónimos, ofertas válidas, expedientes dudosos y registros con y sin correo.
- [x] En la [ventana de la aplicación](../../../src/js/views/clients/block.ts) se descartan respuestas tardías y se cierra la vista previa al confirmar el bloqueo. Se vacía la ventana y se recarga para retirar también formularios, resultados y selecciones ocultas. El diálogo avisa de que deben guardarse antes los cambios pendientes. Una escritura fallida no recarga la ventana. Se retiraron el filtro de bloqueados, la reactivación y la descarga de certificado de las vistas ordinarias. El generador de certificado permanece aislado, sin conexión con la aplicación compilada, hasta definir el acceso excepcional.
- [x] [Informes](../../../src/js/views/history/reports.ts) revalida el acceso antes de preparar o entregar la vista previa, el PDF o el correo. También se comprueba después de elegir contraseña y de cifrar. El [código nativo](../../../src-tauri/src/commands/files.rs) verifica de nuevo comparativa, titular y restricciones al volver del selector de archivos y antes de escribir el borrador. En el correo comprueba además la dirección vigente. Se mantiene la exclusión de escrituras simultáneas durante la entrega.
- [x] En los lotes, la reasignación simple y el [CSV de clientes](../../../src-tauri/src/db/client_import.rs) omiten fichas restringidas. Transferir y eliminar un agente revierte la transferencia completa si queda alguna asignación. La [importación directa de renovaciones](../../../src-tauri/src/db/queries.rs) revierte todo el lote si alguna ficha no está disponible. Se conserva el rechazo de duplicados ambiguos.
- [x] Se ajustaron los simuladores de búsqueda, los esquemas reducidos y las expectativas de las pruebas que antes permitían visualizar o reactivar fichas restringidas. Se corrigió el simulador que confundía una consulta de puntos con otra de clientes y dejaba una prueba de renovación esperando. Se verificaron la compilación, el tipado, el formato y el análisis estático con `pnpm build:frontend`, `pnpm typecheck`, `pnpm format:check` y `pnpm lint`. `pnpm test` superó 744 pruebas en 35 suites. Se regeneró el contrato TypeScript de Tauri y se comprobó su correspondencia con Rust.
- [x] El alcance son los usos ordinarios en la aplicación de una ventana. No se retiran copias o documentos ya entregados a terceros. Las solicitudes excepcionales, los plazos, los accesos y la revisión del certificado requieren decisiones en 15.3.4 y 15.3.5. Las copias y restauraciones corresponden a 15.3.6. Se mantienen previstas la wiki y «Información legal» para 15.3.7. Referencias de diseño consultadas en el [artículo 32 de la LOPDGDD](https://www.boe.es/buscar/act.php?id=BOE-A-2018-16673#a3-4) y el [artículo 25 del RGPD](https://www.boe.es/buscar/doc.php?id=DOUE-L-2016-80807). La comprobación técnica no certifica el cumplimiento jurídico.
- [x] Se verificó la persistencia tras reabrir la base de prueba. Un bloqueo posterior a la elección de la comparativa impidió sobrescribir un fichero temporal y crear uno nuevo al reabrir la base. También se verificó la ausencia de cambios parciales en importaciones. Pasaron `cargo +stable fmt --manifest-path src-tauri/Cargo.toml -- --check`, `cargo +stable clippy --locked --offline --all-targets --manifest-path src-tauri/Cargo.toml -- -D warnings` y `cargo +stable test --offline --locked --manifest-path src-tauri/Cargo.toml` (112 pruebas). Se repitieron las 14 pruebas de recursos y comandos tras el último ajuste nativo. Pasó `git diff --check`.
- [x] Se comprobaron los controles presentes y ausentes en el frontend compilado. Los datos eran ficticios. El diálogo de Windows, la interfaz y la entrega al cliente de correo se probaron mediante simulaciones o en sus funciones internas. No se abrió Outlook ni se utilizaron perfiles personales. Para un ensayo manual futuro, usar una base desechable y comprobar que el bloqueo retira resultados, selección y vista previa sin exponer nombres al recargar.

**Cierre de 15.3.3** — Commit local `fix: restrict everyday access to blocked client data (step 15.3.3)`. Pendiente de subir. Solicitar autorización antes de iniciar 15.3.4.

### 30 de diciembre de 2026 · Paso 15.3.4 · Validación de reglas y responsabilidades

- [x] Se subió [`46ae628`](https://github.com/MrTech0/Comparetica/commit/46ae62806f3e47e3cd6b27b615b5fbcf2e86c949) a la rama de trabajo y se comprobó que `main` sigue en `f60313a`.
- [x] Se revisaron las nueve categorías de 15.3.1 y los cambios de 15.3.2 y 15.3.3. Se consultaron las fuentes oficiales del BOE y de la AEPD.
- [x] La [CI de 15.3.3](https://github.com/MrTech0/Comparetica/actions/runs/52785478561) terminó correctamente en JavaScript y Rust.
- [x] Se preparó el [documento de validación](../../validacion-proteccion-datos-15-3-4.md). Distingue acuerdos anteriores, supuestos jurídicos por finalidad, evidencias, derechos, acceso excepcional y tareas externas. La ficha de validación se rellena en privado. No añadir al repositorio expedientes ni datos personales.
- [x] Cuatro ensayos con SQLite en memoria reprodujeron los [escenarios A a D](../../validacion-proteccion-datos-15-3-4.md#4-diferencias-comprobadas-y-pruebas-para-la-siguiente-fase). Con 24 meses de inactividad configurados, la limpieza borró una ficha activa de 400 días sin historial. La retirada manual confirmada de una rechazada la eliminó físicamente sin reserva separada. También se verificaron el fin de bloqueo predeterminado y el efecto de una aceptada en la purga tras el vencimiento. Resolver en 15.3.5 tras validar criterios.
- [x] Se identificó la referencia externa a Google Fonts en la hoja de estilos y en el CSS compilado. Revisar la necesidad de esta conexión y reflejar su situación real junto a REE y GitHub en 15.3.7.
- [x] `node --test` superó las 744 pruebas en 35 suites. Se comprobaron los enlaces locales, las ocho tablas del documento, las nueve categorías, los cuatro escenarios y `git diff --check`. Solo se actualizaron la documentación y la checklist.
- [x] Se delimitó qué debe validar cada organización en privado sobre orígenes, usos, plazos, excepciones, derechos, requerimientos y custodia externa. Los valores actuales de la aplicación no se consideran plazos legales universales.

### 30 de diciembre de 2026 · Paso 15.3.4 · Recorrido de luz y gas

- [x] Se subió [`694d57a`](https://github.com/MrTech0/Comparetica/commit/694d57a49c18442b632290f8a17afa0534d8a292) a la rama de trabajo. Se verificó el identificador remoto y `main` siguió en `f60313a`.
- [x] Se confirmó el objetivo de gestionar captación, estudio, contratación y renovación. El [recorrido propuesto](../../validacion-proteccion-datos-15-3-4.md#del-primer-contacto-a-la-renovación) distingue entre suministro de luz y de gas, las instrucciones del titular y el papel de cada empresa. Se contrastaron los requisitos de cambio de compañía con el BOE. Sin cambios en la aplicación.
- [x] La [CI de `694d57a`](https://github.com/MrTech0/Comparetica/actions/runs/52794387784) pasó en JavaScript y Rust. En la ampliación local se comprobaron los enlaces relativos, los dos apartados enlazados para reanudar, las nueve tablas, las nueve categorías, los cuatro escenarios y `git diff --check`.
- [x] Se definieron casos ficticios para asesoría propia, tramitación por cuenta ajena y actividad mixta. Las comprobaciones de funcionamiento quedan previstas para 15.3.5 y 15.3.6.

### 30 de diciembre de 2026 · Paso 15.3.4 · Entrevista de referencia

Las respuestas describen un ejemplo de uso. La [propuesta general](../../validacion-proteccion-datos-15-3-4.md#criterios-generales-del-producto) recoge las decisiones aplicables al producto. Las comprobaciones sobre una comercializadora concreta corresponden a su relación con cada consultora.

<details>
<summary>Ver las 34 respuestas del caso de referencia</summary>

- [x] Se subió [`73a61b9`](https://github.com/MrTech0/Comparetica/commit/73a61b9b80117e339ae09a43c67468d099a96ecb) a la rama de trabajo. La [CI](https://github.com/MrTech0/Comparetica/actions/runs/52848937952) pasó en JavaScript y Rust.
- [x] Pregunta 1. La consultora del ejemplo actúa para varias comercializadoras. Valora el ahorro y la comisión, que corresponde a contratos formalizados y activados. El [papel de cada entidad](../../validacion-proteccion-datos-15-3-4.md#responsable-y-alcance) se determina por actividad.
- [x] Pregunta 2. El cálculo habitual es interno. Para una oferta personalizada se pueden facilitar consumos, potencia y CUPS a las comercializadoras consultadas.
- [x] Pregunta 3. La consultora entiende que la petición y la entrega de la factura cubren estas gestiones. Se documentó un [procedimiento propuesto](../../validacion-proteccion-datos-15-3-4.md#propuesta-para-solicitar-ofertas-personalizadas) para comprobar el alcance, la base aplicable, los destinatarios y los datos necesarios. Pendiente de validar antes de implementar.
- [x] Pregunta 4. Algunas comercializadoras piden el CUPS y a otras les bastan los consumos y las potencias contratadas. Se propuso probar dos solicitudes con requisitos distintos para un mismo suministro.
- [x] Pregunta 5. La consultora desconoce el uso concreto del CUPS por parte de las comercializadoras que lo piden para cotizar.
- La consultora debe verificar por compañía la finalidad y necesidad del CUPS antes de dar por justificada su comunicación.
- [x] Pregunta 6. Predominan las recomendaciones de clientes y las visitas presenciales de captación propia. Se contrastaron las reglas para visitas domiciliarias de luz y gas con el BOE.
- [x] Pregunta 7. Las visitas presenciales se realizan exclusivamente a empresas. Se excluyen las visitas a particulares de la operativa actual, sin extender esa conclusión a las recomendaciones.
- [x] Pregunta 8. Lo habitual es que la persona recomendada contacte directamente con la consultora. En ocasiones un cliente facilita el teléfono con permiso previo. Los canales utilizados son teléfono, WhatsApp y correo electrónico.
- [x] Pregunta 9. Quien recomienda suele indicar de palabra o por WhatsApp que se puede contactar con la persona recomendada. Distinguir esa indicación de una confirmación directa y del canal de contacto solicitado.
- [x] Pregunta 10. Al contratar, la consultora suele anunciar verbalmente que contactará antes del vencimiento para revisar las condiciones y buscar una oferta mejor.
- [x] Pregunta 11. El cliente suele aceptar expresamente de palabra el aviso y la revisión de condiciones antes del vencimiento. Evitar presumir esa respuesta para todos los contratos.
- [x] Pregunta 12. El acuerdo queda de palabra y actualmente la consultora no guarda constancia de la aceptación. Se propone distinguir el vencimiento de la respuesta del cliente.
- [x] Pregunta 13. Antes del vencimiento, la consultora suele pedir al cliente una factura actualizada para preparar una nueva comparativa.
- [x] Pregunta 14. La factura se solicita por teléfono, WhatsApp o correo electrónico y se recibe por WhatsApp o correo electrónico.
- [x] Pregunta 15. La factura suele permanecer en el correo o WhatsApp de recepción y en una carpeta del ordenador. Se incluyeron ambas ubicaciones en la revisión de documentos externos.
- [x] Pregunta 16. Se conservan las facturas sin plazo definido en el correo o WhatsApp y en el ordenador. Cuando falta espacio se eliminan facturas antiguas. Se propuso revisar cada copia según su finalidad al cerrar el estudio.
- [x] Pregunta 17. La factura se utiliza para formalizar el contrato si el cliente acepta. Después se guarda por precaución y rara vez se consulta. Se propone revisar las copias al formalizar, teniendo en cuenta la activación y las incidencias pendientes.
- [x] Pregunta 18. Al formalizar el contrato, la consultora suele enviar la factura completa a la comercializadora elegida.
- [x] Pregunta 19. La factura suele enviarse por correo corporativo. Algunas comercializadoras pueden pedir la subida a su portal. Se propone revisar los adjuntos enviados y la custodia tras la subida, según el canal.
- [x] Pregunta 20. Para contratar se suelen necesitar CIF de la empresa, NIF o NIE, IBAN, correo y móvil. El cambio de titular requiere además el contrato de alquiler o de compraventa según el caso.
- [x] Pregunta 21. Según el cliente, se reciben los datos de identificación por escrito o una fotocopia o escaneo por ambas caras. Se revisaron las orientaciones de la AEPD sobre la necesidad y el envío de la copia.
- [x] Pregunta 22. La consultora suele pedir únicamente los datos. Algunos clientes envían una copia del documento por comodidad. Se propuso un aviso para evitar envíos innecesarios.
- [x] Pregunta 23. Tras extraer los datos, la copia de identidad suele quedar en el correo o WhatsApp y en una carpeta del ordenador. Se propone revisar ambas ubicaciones por separado de las facturas.
- [x] Pregunta 24. Los clientes suelen facilitar el IBAN por escrito mediante WhatsApp o correo electrónico.
- [x] Pregunta 25. El IBAN suele quedar en el mensaje de WhatsApp o correo recibido y en el correo enviado a la comercializadora. En ocasiones puede figurar en su portal de contratación.
- [x] Pregunta 26. Para un cambio de titular, la consultora suele recibir del cliente el contrato de alquiler o compraventa completo.
- [x] Pregunta 27. Tras confirmar la operativa con el equipo de tramitación, se corrige el alcance del envío. La consultora suele enviar únicamente la página necesaria del contrato de alquiler o compraventa.
- [x] Pregunta 28. Normalmente basta con esa página para tramitar el cambio de titular.
- Las posibles excepciones se comprueban con cada comercializadora al definir la documentación de un trámite.
- [x] Pregunta 29. El contrato completo suele quedar en el correo o WhatsApp de recepción y en una carpeta del ordenador, aunque solo se envíe una página.
- [x] Pregunta 30. Solo el administrativo y el responsable de la empresa acceden al ordenador que guarda los documentos. Se verificó que el filtro actual por comercial no constituye un control de acceso individual.
- [x] Pregunta 31. El administrativo es el usuario habitual del equipo y el responsable lo revisa ocasionalmente con la misma cuenta y contraseña de Windows. La base local se abre desde el perfil de Windows activo.
- [x] Pregunta 32. La consultora aún no utiliza Comparetica en producción. El acceso actual al equipo no define los permisos futuros de la aplicación.
- [x] Pregunta 33. Hasta la versión multiusuario, solo el administrativo utilizará Comparetica y facilitará a dirección los informes necesarios.
- [x] Pregunta 34. En este ejemplo, dirección necesita informes con información completa de cada cliente y sus contratos. Esta preferencia no atribuye acceso general a toda persona con ese cargo.

</details>

### Paso 15.3.4 · Diseño para distintas consultoras energéticas

- [x] Se separó el [caso de referencia](../../validacion-proteccion-datos-15-3-4.md#anexo-de-referencia) de las reglas del producto. Se mantienen los acuerdos de conservación y la protección de datos bloqueados.
- [x] Se propusieron límites comunes, decisiones por organización y casos de prueba para distintas modalidades. El nivel de detalle de los informes dependerá de la finalidad y del alcance autorizado.
- [x] Se contrastaron los criterios con el RGPD y la LOPDGDD. Se comprobaron las 34 respuestas en ambos documentos, los enlaces locales, las nueve tablas, los cuatro escenarios y `git diff --check`. El cambio es documental.
- [ ] Aprobar las respuestas propuestas para los escenarios A a D antes de unificar el comportamiento en 15.3.5.
- [ ] Tras completar las funciones locales, estudiar en una fase independiente el [acceso multiusuario](../../validacion-proteccion-datos-15-3-4.md#acceso-multiusuario-tras-completar-la-versión-local). Mantener la separación por cartera y por tareas, con funciones adaptables a cada organización. Esta fase queda fuera de 15.3.4.

**Punto de reanudación de 15.3.4** — La entrevista ha terminado. Revisar la [propuesta de conservación y borrado](../../validacion-proteccion-datos-15-3-4.md#6-condiciones-para-cerrar-la-validación) como decisión de producto. Mantener el paso abierto y no iniciar 15.3.5 hasta acordar los criterios y recibir autorización.

### Plantilla para la siguiente entrada

- Fecha, número de paso, autorización y estado.
- Archivos modificados y motivo.
- Comandos ejecutados, resultados y pruebas manuales pendientes.
- Si se interrumpe, último cambio guardado, bloqueo y acción exacta para reanudar.
- Al cerrar, referencia del commit o asunto identificable y siguiente paso pendiente de permiso.
