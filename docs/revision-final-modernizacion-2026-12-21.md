# Comparetica · Revisión final de la modernización

**21 de diciembre de 2026 · Windows x64 · 0.3.0**

> **Seguimiento del 22 de diciembre** — Esta revisión describe `0817322`. Las correcciones 14.1 a 14.5 y las pruebas de `a2bf460` se evalúan en el [informe de verificación](verificacion-modernizacion-2026-12-22.md).

**Recomendación — aplazar la fusión.** Mantendría TypeScript, Oxc, Zod Mini, Rust, Tauri y SQLite. La separación de módulos funciona y el tamaño es manejable. La deuda técnica es **moderada en conjunto y alta en la conservación y atribución de datos**. Antes de integrar corregiría tres problemas reproducidos en esta revisión. La aplicación puede eliminar historial de antigüedad incierta, asociar un informe al correo de otra ficha y borrar un cliente cuando acaba de aceptarse una propuesta.

| Referencia | Alcance |
|---|---|
| [Rama en 0817322](https://github.com/MrTech0/Comparetica/commit/081732244051efcf73e3979ab11521037ced5f4a) | Paso 13.7 subido. [49 commits sobre main](https://github.com/MrTech0/Comparetica/compare/395a6088e270989dcb3bfcb4e4f67c44e9e3ce1c...081732244051efcf73e3979ab11521037ced5f4a), ninguno por detrás. 331 archivos cambiados, incluidos formato, documentación y pruebas. |
| [GitHub Actions](https://github.com/MrTech0/Comparetica/actions/runs/50831522679) | JavaScript y Rust correctos en el mismo commit. |
| [Auditoría inicial](auditoria-2026-12-12.md) · [revisión del 19](auditoria-modernizacion-2026-12-19.md) · [checklist](superpowers/plans/2026-12-12-modernizacion-comparetica.md) | La revisión actual evalúa la rama. Se mantienen los cambios locales previos de la carpeta de `main`. Sin cambio de versión, fusión ni publicación. |

## Qué queda resuelto de la revisión del 19

| Hallazgo | Evidencia actual en la rama |
|---|---|
| 1. Purga de fichas con contratos vigentes o bloqueos | `4d58a08` · [Retención](../test/data_retention.test.ts). Tras dos ciclos, siguen la ficha de 400 días, el contrato vigente y el suministro. También sobrevive el bloqueo activo. La ficha de control sin vínculos ni bloqueo se elimina. |
| 2. Sobrescritura de parámetros tras un fallo de lectura | `8d56132` · [Parámetros](../test/settings_parameters.test.ts#L164). Se conserva el borrador y se permite reintentar. |
| 3. Pérdida de acceso a copias al elegir otra vez su carpeta | `f21ab58` · [Pruebas nativas](../src-tauri/src/commands/backup_directory_tests.rs#L44). Se conservan archivos y ruta al repetir el destino o elegir uno equivalente. |
| 4. Sustitución del plazo de copias al editarlo | `8d56132` · [Retención de copias](../test/backup.test.ts#L165). Una lectura tardía respeta la edición en curso. |
| 5. Inactividad incompatible con propuestas recientes | `09a4b4f` · [Ciclo de vida](../test/client_lifecycle.test.ts) y [contratos dudosos](https://github.com/MrTech0/Comparetica/blob/081732244051efcf73e3979ab11521037ced5f4a/test/data_retention.test.ts#L257). Sin contrato ni aceptada se usa la fecha más reciente entre el alta y la última propuesta, incluso rechazada. Una pendiente de hoy mantuvo activa la ficha antigua. |

Se han repetido las pruebas automatizadas. La comprobación de escritorio de estas correcciones sigue pendiente. En [el código de main](https://github.com/MrTech0/Comparetica/blob/395a6088e270989dcb3bfcb4e4f67c44e9e3ce1c/src/js/db.js#L981) ya se comparan las fechas directamente y se elimina por nombre sin comprobar contratos. La [etiqueta v0.3.0](https://github.com/MrTech0/Comparetica/blob/v0.3.0/src/js/db.js#L1165) es otro commit con una purga condicional y un esquema anterior. El efecto en el instalador publicado sigue sin verificar. Probar por separado la actualización desde esa versión sobre un duplicado y conservar una copia verificable del original.

## Tres correcciones antes de integrar

**Método.** Pruebas puntuales con datos ficticios en SQLite 3.54.1 en memoria, las nueve definiciones de tablas de [schema.rs](../src-tauri/src/db/schema.rs), claves externas activas y las funciones de [db.ts](../src/js/db.ts). El transporte simulado usa [prepareSql](../test-support/sqlite.ts) y ejecuta los lotes en transacción. Se repitieron purga y sincronización en ese orden. Las pruebas aíslan el SQL y el código TypeScript. No ejecutan las migraciones completas ni abren una base cifrada de usuario. Los nuevos casos aún deben incorporarse a la batería permanente.

### 1 · Bloqueante. Fechas de comparativas que provocan borrado automático

[Al desbloquear](../src/js/app.ts#L48), [la purga](https://github.com/MrTech0/Comparetica/blob/081732244051efcf73e3979ab11521037ced5f4a/src/js/data/maintenance.ts#L26) compara el valor almacenado con un límite textual de SQLite. Si la fecha se ordena antes del límite, la comparativa desaparece aunque su antigüedad sea incierta. Después, una ficha antigua puede quedar sin protección. [Los suministros se eliminan en cascada](../src-tauri/src/db/schema.rs#L258).

Se creó una ficha de 400 días por caso con un suministro, sin contrato ni bloqueo y una única aceptada con `clientId` entero. Resultados del 21 de diciembre de 2026 tras dos ciclos.

| Fecha almacenada | Ficha / suministro / aceptada |
|---|---|
| Vacía, `0000-00-00`, `2020-02-31` o `01/12/2026` | 0 / 0 / 0 en los cuatro casos |
| `2026-12-01 10:00:00` | 1 / 1 / 1 |
| `ilegible` | 1 / 1 / 1 por el orden del texto |

El [valor de alta predeterminado](../src-tauri/src/db/schema.rs#L149) es `CURRENT_TIMESTAMP`. El riesgo demostrado afecta a fechas anómalas o en otro formato. Se desconoce su frecuencia. El [borrado manual](https://github.com/MrTech0/Comparetica/blob/081732244051efcf73e3979ab11521037ced5f4a/src/js/data/clients.ts#L214) usa la comparación inversa. Con fecha vacía o `01/12/2026` eliminó la ficha y dejó la aceptada suelta.

**Cierre.** Compartir el criterio de fecha válida entre purga, estado y borrado. Conservar los registros y sus vínculos si la antigüedad no se puede demostrar. Verificar los dos lados de los límites de 365 días y seis años, el límite exacto, años bisiestos, horas, fechas ausentes o imposibles y dos arranques. Mantener la eliminación prevista cuando el plazo se ha superado de forma inequívoca.

### 2 · Bloqueante. El historial puede proponer el correo de otro cliente

1. Crear la ficha A de 400 días con un suministro y una aceptada de hoy sin `clientId`, con un coste de 600 y ahorro de 80.
2. [Renombrar A](../src/js/data/client_writes.ts#L96) conservando su identificador y dar de alta B con el nombre anterior y otro correo.
3. [Leer el historial](https://github.com/MrTech0/Comparetica/blob/081732244051efcf73e3979ab11521037ced5f4a/src/js/data/comparisons.ts#L67). La coincidencia actual por nombre es única, pero corresponde a B. [Preparar el borrador](https://github.com/MrTech0/Comparetica/blob/081732244051efcf73e3979ab11521037ced5f4a/src/js/views/history/reports.ts#L76) pasó al comando simulado el destinatario de B con el informe de A. Se simularon la generación del adjunto y la apertura del correo. No se envió ningún mensaje.
4. Al purgar, A perdió ficha y suministro. La comparativa sobrevivió. En el control con identificador entero se conservaron A y el destinatario correcto.

**Cierre.** Establecer una regla común para identificar al titular al editar, consultar, reutilizar, preparar correos y borrar. Preservar el vínculo antes de renombrar si se puede demostrar. Ante incertidumbre, suspender la eliminación y la selección automática del destinatario. Probar homónimos, nombres reutilizados, cambios de CUPS, identificadores ausentes o erróneos y renombrados repetidos. Evitar asignaciones masivas basadas solo en el nombre actual.

### 3 · Alta. La protección del borrado manual puede quedar obsoleta

[deleteCliente](https://github.com/MrTech0/Comparetica/blob/081732244051efcf73e3979ab11521037ced5f4a/src/js/data/clients.ts#L210) comprueba las aceptadas antes del lote. La última sentencia solo comprueba el identificador de ficha. Se cambió una pendiente a aceptada entre la lectura y el inicio de la transacción. Desaparecieron ficha, suministro y contrato vigente. Quedó la aceptada. También sucedió insertando una aceptada en ese intervalo. Esto demuestra una intercalación posible, sin estimar su frecuencia en la interfaz.

Con una aceptada reciente ya guardada y un identificador entero, la operación se bloqueó correctamente. Con `clientId: "13"` para la ficha 13 se eliminó la ficha. [La consulta de titularidad](https://github.com/MrTech0/Comparetica/blob/081732244051efcf73e3979ab11521037ced5f4a/src/js/data/clients.ts#L36) y [el lector tipado](../src/js/domain/comparisons.ts#L138) tratan de manera distinta los identificadores inválidos. `PRAGMA foreign_key_check` no detecta vínculos guardados en JSON.

**Cierre.** Comprobar la elegibilidad y efectuar todos los borrados en la misma transacción. Si cambia la situación, conservar también las pendientes, devolver un resultado explícito y evitar un aviso de éxito incorrecto. Añadir una prueba que intercale una aceptación, otra que cambie el bloqueo y otra con identidad incierta.

## Otras prioridades

**Borrado manual con relaciones activas · decisión de producto previa a la integración.** La [tabla](../src/js/views/clients/table.ts#L86) ofrece eliminar también en una ficha bloqueada. Tras la [confirmación](https://github.com/MrTech0/Comparetica/blob/081732244051efcf73e3979ab11521037ced5f4a/src/js/views/clients.ts#L110) se pudieron eliminar por separado una ficha con un contrato vigente y otra con bloqueo activo, ambas sin aceptadas recientes. El diálogo menciona las pendientes y rechazadas, pero omite contratos y suministros afectados. Recomiendo proteger contratos vigentes o dudosos y bloqueos activos también aquí. Las reglas acordadas para la purga automática no resuelven por sí solas esta decisión sobre el borrado voluntario. El diálogo debe informar de todas las consecuencias y las pruebas deben cubrir confirmación y cancelación.

**Logotipo en informes antiguos · media.** Se simuló un [fallo al recuperar el archivo](https://github.com/MrTech0/Comparetica/blob/081732244051efcf73e3979ab11521037ced5f4a/src-tauri/src/commands/company.rs#L31) sin copia en los ajustes ni en el navegador. [getCompanyLogo](https://github.com/MrTech0/Comparetica/blob/081732244051efcf73e3979ab11521037ced5f4a/src/js/data/company.ts#L41) devolvió `null`. Al leer el historial se [guardó ese valor en la comparativa antigua](https://github.com/MrTech0/Comparetica/blob/081732244051efcf73e3979ab11521037ced5f4a/src/js/data/company.ts#L93). Tras recuperar el logotipo persistió la copia sin imagen. Una respuesta simulada de tipo incorrecto también interrumpió la [lectura del historial](https://github.com/MrTech0/Comparetica/blob/081732244051efcf73e3979ab11521037ced5f4a/src/js/data/comparisons.ts#L60). Distinguir ausencia confirmada, fallo temporal y formato inválido. Comprobar que se pueda consultar el historial y reintentar sin consolidar información incompleta ni reemplazar copias válidas.

### Rendimiento de clientes · prioridad alta con carteras grandes

[La consulta completa](https://github.com/MrTech0/Comparetica/blob/081732244051efcf73e3979ab11521037ced5f4a/src/js/data/clients.ts#L40) busca una aceptada por cada cliente. `EXPLAIN QUERY PLAN` mostró una subconsulta correlacionada y un recorrido de comparativas. Al duplicar el volumen, el tiempo de la lista completa se multiplicó aproximadamente por cuatro. La marca solo se utiliza en la [tabla de clientes](../src/js/views/clients/table.ts#L29).

| Fichas y aceptadas | Lista completa | Control sin calcular la marca | Primera página de 25 | Historial completo |
|---:|---:|---:|---:|---:|
| 250 | 59,53 ms | 1,31 ms | 5,21 ms | 3,36 ms |
| 500 | 228,22 ms | 1,38 ms | 5,29 ms | 6,44 ms |
| 1.000 | 1.020,61 ms | 3,34 ms | 6,36 ms | 11,15 ms |
| 2.000 | 4.200,21 ms | 8,13 ms | 51,71 ms | 28,95 ms |

SQLite en memoria con los dos índices de [schema.rs](../src-tauri/src/db/schema.rs#L267). Clientes de 60 días, nombres únicos, un suministro y una aceptada por cliente con identificador entero, coste y copia de consultora sin imagen. Una ejecución de calentamiento y mediana de cinco por tamaño. El control sustituyó solo el cálculo de `tiene_aceptada` por cero en memoria. Sirve para aislar el coste y cambia el resultado. Se excluyen el puente nativo, el disco y la interfaz.

- [Calculadora](https://github.com/MrTech0/Comparetica/blob/081732244051efcf73e3979ab11521037ced5f4a/src/js/views/calculator/supplies.ts#L194) y [renovaciones](https://github.com/MrTech0/Comparetica/blob/081732244051efcf73e3979ab11521037ced5f4a/src/js/views/renewals/supplies.ts#L22) cargan listas completas sin consumir la marca. Usar una consulta específica con los campos que necesitan. Conservar la marca correcta en la tabla de clientes. Repetir las mediciones con homónimos y casos sin aceptadas.
- [Historial](https://github.com/MrTech0/Comparetica/blob/081732244051efcf73e3979ab11521037ced5f4a/src/js/data/comparisons.ts#L69) y [reutilización de propuestas](https://github.com/MrTech0/Comparetica/blob/081732244051efcf73e3979ab11521037ced5f4a/src/js/views/calculator_view.ts#L164) leen comparativas completas, incluidas las imágenes guardadas. Medir con imágenes antes de decidir si conviene paginar y pedir los detalles bajo demanda.
- Dos purgas en una base vacía enviaron dos lotes con cero cambios. [Rust](../src-tauri/src/db/queries.rs#L59) clona la base y persiste el resultado al escribir. Medir este coste con bases cifradas representativas y conservar la recuperación ante fallos. El ensayo en memoria no cuantifica esa escritura.

## Mantenibilidad y verificación

| Área | Evaluación |
|---|---|
| Tamaño y estructura · baja | De 25 archivos y 12.594 líneas en `src/js` a 98 archivos y 12.017 líneas. El mayor bajó de 1.344 a 387 líneas. Hay 46 archivos HTML, 29 CSS y 33 de Rust en `src-tauri/src` con 5.522 líneas incluidas pruebas. Los 537 identificadores del HTML generado son únicos. |
| Dependencias internas · baja | Vite alcanzó 96 módulos propios de ejecución sin ciclos. El dominio no depende de vistas ni datos, y datos y CSV no dependen de vistas. [validation.ts](../src/js/validation.ts) concentra la importación de Zod Mini 4.6.7. Ocho módulos la usan. El código de compatibilidad para leer históricos sigue teniendo una función. |
| Tipos · media | 162 archivos TypeScript entre aplicación, herramientas y pruebas. El único JavaScript versionado es la copia de jsPDF. Sin supresiones de TypeScript en `src/js`. [Modo estricto](../tsconfig.json) con `noImplicitReturns` activo. Priorizar accesos por índice en PDF, comparativas y tarifas. |
| Pruebas · media | 48 archivos de pruebas Node, cinco con más de 500 líneas. Separar por comportamiento al modificarlos. Añadir los casos de esta revisión y pruebas de escritorio sobre una copia desechable. El recuento de pruebas no mide la cobertura de estos escenarios. |

Diagnóstico opcional con `pnpm exec tsc -p <proyecto>` y cada opción por separado. Los proyectos comparten fuentes. Las cifras no son acumulables ni equivalen a fallos de ejecución.

| Proyecto | `--noUncheckedIndexedAccess` | `--exactOptionalPropertyTypes` |
|---|---:|---:|
| Aplicación y comprobaciones de tipos | 136 | 12 |
| Herramientas | 0 | 0 |
| Pruebas e importaciones | 470 | 18 |

### Controles ejecutados en 0817322

- Exportación limpia de Git con `pnpm install --offline --frozen-lockfile --ignore-scripts`. Pasaron `pnpm format:check`, `pnpm typecheck` con TypeScript 7.1.2 para tres proyectos, `pnpm lint`, `pnpm build:frontend` y las **591 pruebas de Node**, sin omisiones.
- Rust estable con `cargo fmt --all --check`, Clippy con `--locked --all-targets -- -D warnings` y **91 pruebas nativas** correctas con `--locked`. Se generó el ejecutable Windows de depuración con `pnpm tauri build --debug --no-bundle -- --locked`. Coincidieron por SHA-256 los cuatro archivos de la interfaz con la exportación limpia. JavaScript de aplicación sin jsPDF, 262.494 bytes y 80.724 con `gzipSync`.
- Se mantienen como antecedentes las 15.000 comparaciones de facturación del 19 y las 8.460 entradas de validación del paso 13.7. El motor [calculator.ts](../src/js/calculator.ts) no cambió desde el 19. Esta revisión no repitió esas dos campañas.
- `pnpm audit` sin avisos conocidos. [Cargo.lock](../src-tauri/Cargo.lock) coincide con el del 19. Se contrastaron los [cinco avisos añadidos a RustSec](https://github.com/RustSec/advisory-db/compare/5b2b7853b76ff541d8c5af72de0f8b919abed179...6fe4086e32f60eab01f048dee05c271c9b681994) desde aquel análisis. Ninguno corresponde a paquetes del bloqueo. No se repitió el escaneo completo de cargo-audit. Chrono 0.4.46 sigue en el bloqueo con el aviso de mantenimiento previo y sin ruta activa en `cargo tree --locked --all-features --target all -i chrono`.
- Actualizaciones observadas con `pnpm outdated` y el [índice de crates.io](https://index.crates.io/) para las 15 dependencias Rust directas. Tauri y CLI 2.13.0 → 2.13.1, tauri-build 2.8.0 → 2.8.1, Vite 8.4.2 → 8.4.4, Oxfmt 0.82.0 → 0.83.0, Oxlint 1.97.0 → 1.98.0 y pnpm 12.29.0 → 12.30.1. Revisar por grupos después de los problemas de datos. Se mantuvieron las versiones.
- GitHub requiere una aprobación en `main`. Los controles [JavaScript y Rust](../.github/workflows/ci.yml) se ejecutan sin ser obligatorios para fusionar. Recomiendo exigir ambos. Sin cambios de permisos.

## Orden propuesto para continuar

Este orden corresponde al diagnóstico en `0817322`. Los tres primeros puntos bloquean la recomendación de fusión. Cada casilla requiere autorización independiente. El progreso se registra en la [checklist de implementación](superpowers/plans/2026-12-12-modernizacion-comparetica.md).

- [ ] **14.1** Proteger las comparativas con fechas dudosas y las fichas vinculadas en la purga y el borrado manual. Empezar por las pruebas de regresión del hallazgo 1.
- [ ] **14.2** Evitar la reasignación del historial a otro titular tras un cambio de nombre. Verificar el destinatario antes de preparar el borrador.
- [ ] **14.3** Acordar la política de borrado manual de fichas con bloqueo o contrato y aplicar la comprobación dentro de la transacción.
- [ ] **14.4** Aplazar la copia del logotipo cuando falle la lectura y permitir el reintento.
- [ ] **14.5** Evitar el cálculo de aceptadas en los selectores y comparar el resultado con la tabla de tiempos.
- [ ] **14.6** Repetir los controles completos y verificar en Windows, con datos ficticios y copias restaurables, la actualización desde una base anterior, dos arranques, Ajustes, elección de carpeta, instalación registrada, WebView2, arrastre desde el Explorador, borrado de fábrica aislado y borrador en Outlook sin enviarlo. La actualización firmada requiere una versión de prueba posterior y su propio ensayo antes de distribuir.

Tras las correcciones, reconsiderar la integración según la evidencia. Tratar por separado actualizaciones de herramientas, obligatoriedad de la integración continua y endurecimiento gradual de tipos.
