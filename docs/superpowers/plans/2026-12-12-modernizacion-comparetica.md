# Modernización de Comparetica · Checklist de implementación

**Objetivo** — Poder modificar una regla de negocio o una pantalla sin romper cálculos, datos guardados ni otras vistas.

**Enfoque** — Mantener Rust, Tauri, SQLite y la interfaz actual. Incorporar controles de calidad y migrar el frontend a TypeScript por módulos. Se puede revisar el orden de los pasos con el usuario conforme aparezcan resultados.

**Referencia** — [Auditoría del 12 de diciembre de 2026](../../auditoria-2026-12-12.md). La base es el commit `395a6088e270989dcb3bfcb4e4f67c44e9e3ce1c` de `main`, versión `0.3.0`.

## Punto de reanudación

| Campo | Estado |
|---|---|
| Rama de trabajo | `codex/modernizacion-comparetica` |
| Último paso completado | 7.3 · Renovaciones separadas en módulos y verificadas en Windows |
| Paso en curso | Ninguno |
| Siguiente paso | 7.4 · Migrar clientes, agentes e importación CSV |
| Autorización | Pendiente. Preguntar antes de empezar 7.4 |
| Cambios de aplicación pendientes de verificar | Apertura del gestor de correo en la validación del paso 9.2. Revisar CI tras el siguiente envío autorizado |

**Regla de avance acordada con el usuario** — Cada casilla numerada es una mejora independiente. Al terminarla, actualizar este documento, indicar los resultados y preguntar si se puede pasar a la siguiente. Esperar una respuesta afirmativa. La aprobación de una casilla solo cubre esa casilla. Mantener el trabajo en la rama indicada. La integración en `main` y la publicación de versiones quedan fuera de este plan.

### Cómo continuar tras una interrupción

1. Ejecutar `git worktree list` y abrir la carpeta asignada a `codex/modernizacion-comparetica`. La carpeta original de `main` contiene cambios locales previos de preparación de Windows que deben quedar intactos.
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
- [x] **6.2** Separar el acceso a datos de [`src/js/db.js`](../../../src/js/db.js) por entidad y extraer las consultas SQL de las vistas. Verificar la lectura de bases antiguas y la recuperación tras escrituras fallidas con datos ficticios.

### 7 · Vistas y servicios

- [x] **7.1** Separar formulario, selección de suministros y presentación en el comparador. Verificar el recálculo tras un rechazo.
- [x] **7.2** Separar filtros, tabla y acciones del historial. Comprobar orden, cobros, estados y borrador de correo.
- [x] **7.3** Separar tabla, calendario y formulario de renovaciones. Verificar vencimientos y selección de suministro. Revisar el caso detectado en 6.2 en que la tabla muestra «Renovado» para una renovación pendiente fuera del período de aviso.
- [ ] **7.4** Migrar clientes, agentes e importación CSV. Verificar duplicados, codificaciones y errores de persistencia.
- [ ] **7.5** Migrar tarifas y generación de informes. Comprobar altas, borrados, logotipos y comparativas antiguas.
- [ ] **7.6** Migrar inicio, ajustes, acceso, asistente y copias. Verificar navegación, recuperación, cambio de contraseña y restauración en un perfil de prueba.

### 8 · Organización interna

- [ ] **8.1** Dividir `src/index.html` y los estilos por componentes. Comprobar identificadores, foco, teclado, temas y tamaños de ventana.
- [ ] **8.2** Organizar los módulos de Rust por responsabilidad conservando comandos y formatos de datos. Ejecutar las pruebas nativas y las de integración con el frontend.

### 9 · Cierre técnico

- [ ] **9.1** Activar el tipado estricto en todo el frontend migrado. Retirar configuraciones transitorias, revisar excepciones y repetir todos los controles desde una instalación limpia.
- [ ] **9.2** Validar en un perfil aislado el instalador local, datos anteriores, copias, PDF, arrastre y correo. Distinguir las pruebas realizadas de las pendientes, incluido el actualizador si requiere una versión firmada. Entregar el resumen al usuario sin fusionar ni publicar.

## Verificación y registro

Usar los comandos aplicables a cada paso desde la raíz de la rama. Actualizar esta lista al incorporar nuevas herramientas.

```powershell
pnpm install --frozen-lockfile
pnpm build:frontend
pnpm format:check
pnpm lint
pnpm typecheck
node --test test/calculator_supplies.test.js test/history_email.test.js test/history_status_lock.test.js test/view_script.test.js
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
- La [configuración de Vite](../../../vite.config.js) toma `src/` como raíz y `src/assets/lib/` como [directorio de recursos estáticos](https://vite.dev/config/shared-options.html#publicdir). El HTML carga la biblioteca local de PDF antes del módulo de entrada. La prueba de compilación comprueba que la copia de jsPDF es idéntica byte por byte.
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
- En una copia temporal se sustituyó el SVG por un recurso externo y se retiró cada hoja de estilos por separado. La prueba original dejaba pasar los tres casos. Se amplió [la prueba de compilación](../../../test/frontend_build.test.js) para verificar los scripts, los estilos y ambos logotipos en una sola compilación. Se corrigió la lectura de las comillas simples que Vite conserva dentro del SVG incrustado. Las tres alteraciones fallaron por el motivo esperado y la compilación original pasó las seis comprobaciones.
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
- Se migró el [módulo de estados](../../../src/js/comparison_status.ts) a TypeScript. Las firmas de lectura, aceptación, tramitación y cobro de [db.js](../../../src/js/db.js) y la caché del [historial](../../../src/js/views/history.js) usan los tipos de la comparativa. Los estados de destino se comprueban también al guardar desde JavaScript. La edición ordinaria exige una comparativa aceptada cuyo contrato aún no esté firmado. La operación separada para cancelar la renovación solo devuelve a «En trámite» una firma con cobro pendiente.
- Se ampliaron [las pruebas de tipos](../../../test-support/types/domain.ts), [SQLite](../../../test/comparison_status_persistence.test.js) y [la vista](../../../test/history_status_lock.test.js). Las combinaciones históricas que la aplicación ya no permite escribir se preparan como filas de prueba. Pasaron `pnpm typecheck` y las 83 pruebas específicas. Se cerró y abrió el archivo SQLite para comprobar el plazo de 4.999 y 5.000 ms, la firma y la fecha de cobro. La vista recupera el estado guardado si falla la cancelación.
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
- Se generaron [las declaraciones](../../../src/js/tauri_commands.ts) a partir de las 30 firmas registradas y tres estructuras de Rust mediante [el generador](../../../scripts/tauri-contract.js). Los argumentos externos usan camelCase y los campos de Serde conservan sus nombres. El estado, la ventana y el manejador de Tauri los inyecta el backend. Las cuatro respuestas construidas con `serde_json::Value` se describen por separado.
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
- [La API de datos](../../../src/js/db.js) reúne las funciones de [los módulos por entidad](../../../src/js/data/). Las vistas solicitan operaciones con datos. Ya no contienen SQL. El guardado del formulario de cliente incluye la ficha, los puntos y el cambio de estado en una transacción. También se agrupan la sincronización de puntos y el borrado de la ficha con su historial.
- Pasaron las 85 pruebas específicas y las 377 de la suite completa, incluidas las siete [pruebas nuevas con SQLite](../../../test/data_access.test.js). Pasaron Oxfmt, Oxlint, TypeScript y `pnpm build:frontend`.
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
- El [coordinador](../../../src/js/views/calculator_view.js) utiliza [cinco módulos](../../../src/js/views/calculator/). Se ajustaron los campos obligatorios en [el formulario HTML](../../../src/index.html), se añadieron once [pruebas del comparador](../../../test/calculator_supplies.test.js) y se documentó la recuperación de facturas en el [README](../../../README.md). Si no es posible deducir el precio de una factura antigua, se pide revisarla. El consentimiento no se guarda en el historial ni se traslada a otro cliente.
- No se modificaron Rust, el esquema de datos, las dependencias ni la versión `0.3.0`. No se repitió la suite de Rust. Commit local `refactor: separate calculator modules and restore rejected comparisons (step 7.1)`. Los pasos 6.1, 6.2 y 7.1 quedan pendientes de envío a GitHub. Esperar autorización antes de iniciar el paso 7.2.

### 2026-12-15 · Paso 7.2 completado

- Paso autorizado. Rama limpia al comenzar en `698beb7`. Los pasos 6.1, 6.2 y 7.1 están guardados localmente.
- Pasaron las 98 pruebas de partida de historial, estados, persistencia e identidad de empresa. De ocho pruebas nuevas, siete fallaron antes de editar la aplicación. Se reprodujeron destinatarios duplicados por nombre, un borrado tras aceptación, comisiones nulas, respuestas de carga desordenadas, totales antiguos incorrectos y dos borradores por doble clic.
- Pasaron las 44 pruebas de persistencia e identidad de empresa. `getComparativas` resuelve el correo por `clientId`. Si no hay identificador, solo utiliza un nombre único. SQLite impide borrar una comparativa que se ha aceptado desde la última lectura. No se modificó el esquema.
- El [coordinador](../../../src/js/views/history.js) delega en [siete módulos](../../../src/js/views/history/). La selección, el orden y los totales se calculan en TypeScript. La interfaz mantiene separados los filtros, la tabla, los controles de fila, las acciones, los diálogos y los informes. Las pruebas de estado y correo importan la vista real. Una prueba adicional de jsPDF detectó que un informe antiguo sin período no podía generar el adjunto. Ahora se muestran los totales guardados y se indica cuándo faltan datos, sin reconstruir el desglose con porcentajes arbitrarios. Se evita preparar dos borradores por doble clic.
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

### Plantilla para la siguiente entrada

- Fecha, número de paso, autorización y estado.
- Archivos modificados y motivo.
- Comandos ejecutados, resultados y pruebas manuales pendientes.
- Si se interrumpe, último cambio guardado, bloqueo y acción exacta para reanudar.
- Al cerrar, referencia del commit o asunto identificable y siguiente paso pendiente de permiso.
