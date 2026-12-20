# Comparetica · Auditoría previa a la integración

**19 de diciembre de 2026 · Windows x64 · Versión 0.3.0**

**Recomendación — aplazar la fusión.** Se ha confirmado pérdida de datos al arrancar con una ficha antigua que aún tiene un contrato vigente. También se elimina una ficha con un bloqueo no vencido. El primer caso se reproduce en `main`. Conviene proteger las instalaciones actuales y la rama antes de continuar.

| Referencia | Resultado |
|---|---|
| Base | [`main` en 395a608](https://github.com/MrTech0/Comparetica/commit/395a6088e270989dcb3bfcb4e4f67c44e9e3ce1c) |
| Versión revisada | [`codex/modernizacion-comparetica` en c66238e](https://github.com/MrTech0/Comparetica/commit/c66238efde27509e7b9d7ffd1c2a0a85ad5e5428) |
| [Diferencias](https://github.com/MrTech0/Comparetica/compare/395a6088e270989dcb3bfcb4e4f67c44e9e3ce1c...c66238efde27509e7b9d7ffd1c2a0a85ad5e5428) | 32 commits por delante y ninguno por detrás. 285 archivos modificados, 29.778 líneas añadidas y 21.623 eliminadas. Incluye formato, pruebas y documentación. |
| [Integración continua](https://github.com/MrTech0/Comparetica/actions/runs/50394421266) | JavaScript y Rust correctos en el commit revisado. |
| Alcance | Exportaciones limpias de ambos commits. Revisión de código por áreas, comprobaciones estáticas, pruebas automatizadas y ejecución del binario extraído del MSI con una base cifrada ficticia. |

## Hallazgos por prioridad

### 1 · Bloqueante. La purga elimina contratos vigentes y fichas bloqueadas

[Al arrancar](../src/js/app.ts#L48) se ejecuta [la purga](../src/js/data/maintenance.ts#L33). Su última sentencia decide qué clientes eliminar según su antigüedad y sus comparativas. No comprueba las renovaciones ni el campo `bloqueado_hasta`. Las claves externas de [renovaciones](../src-tauri/src/db/schema.rs#L241) y [puntos de suministro](../src-tauri/src/db/schema.rs#L258) eliminan los registros vinculados en cascada. La transacción se confirma sin error.

**Reproducción.** En un perfil desechable se crearon cinco fichas activas con un suministro cada una. Los contratos tenían fecha de firma 15 días antes de la prueba y vencimiento 350 días después. Las comparativas pendientes se crearon ese mismo día con identificador de cliente. Se cerró la sesión y se abrió de nuevo el ejecutable del MSI.

| Antigüedad | Renovación | Comparativa | Resultado al volver a entrar |
|---|---|---|---|
| 400 días | Vigente | Ninguna | Desaparecieron ficha, suministro y renovación. Los tres recuentos se mantuvieron en cero tras otro reinicio. |
| 364 días | Vigente | Ninguna | Se conservaron los tres registros. |
| 400 días | Vigente | Pendiente | Se conservaron los tres registros. |
| 400 días | Ninguna | Pendiente | Se conservaron ficha y suministro. El cliente pasó a inactivo. |
| 400 días | Ninguna | Ninguna | Se eliminaron ficha y suministro. Caso de control. |

La prueba independiente con SQLite en memoria ejecutó las funciones de ambas revisiones sobre el mismo esquema y reprodujo el borrado. En una segunda prueba en memoria con la rama se usó [la operación de bloqueo de la aplicación](../src/js/data/clients.ts#L132). La purga eliminó una ficha de 400 días sin comparativas aunque su bloqueo terminaba el 19 de diciembre de 2032. Los controles de 364 días y de 400 días con comparativa aceptada sobrevivieron. Esta comprobación trata la coherencia interna de los datos. No determina los plazos legales aplicables.

**Criterio para integrar.** Impedir la eliminación automática cuando exista una renovación vigente, un bloqueo aún activo o una relación cuya vigencia no pueda determinarse con seguridad. Acordar cómo tratar contratos recién vencidos y el margen configurado. Añadir pruebas con el esquema nativo, claves externas activas, clientes de 364, 365 y 366 días, altas manuales y por CSV, datos incompletos y dos arranques sucesivos. Mantener el borrado previsto de fichas realmente huérfanas. Probar primero sobre copias.

### 2 · Alta. Parámetros puede sustituir valores reales tras un fallo de lectura

[La carga de parámetros](../src/js/views/settings/parameters.ts#L20) muestra valores predeterminados si falla la lectura y escribe los cinco campos al finalizar. Los botones de guardado permanecen disponibles.

En WebView2 se retrasó la respuesta de los umbrales de renovación. El valor escrito, 21, volvió a 17. Al simular un error de lectura se mostraron 30, 60 y 90 aunque SQLite conservaba 17, 45 y 100. Al pulsar Guardar sin editar, los tres valores predeterminados sustituyeron a los originales en la base. El error por sí solo no produjo la escritura.

**Criterio para integrar.** Distinguir una configuración ausente de un fallo de lectura. Conservar el borrador y bloquear únicamente el guardado del grupo que no se pudo cargar. Cubrir reintento, respuestas fuera de orden y edición durante el guardado en ambos grupos. El mismo ensayo sobre [Consultora](../src/js/views/settings/company.ts) conservó el texto.

### 3 · Media. Volver a elegir la misma carpeta aparta las copias anteriores

Al seleccionar de nuevo el mismo directorio padre mediante [la operación nativa](../src-tauri/src/commands/backup_settings.rs#L135), [la preparación de la carpeta](../src-tauri/src/commands/backup_settings.rs#L1) renombró `Comparetica_backups` a `old_<fecha>_Comparetica_backups` y dejó una carpeta vacía en la ruta activa. El archivo ficticio seguía en la carpeta renombrada. Se comprobó el comando nativo sin usar el selector del usuario. Este comportamiento ya está en la base.

**Propuesta.** Si la ruta resuelta ya es la actual, conservarla. Para una carpeta distinta con archivos previos, explicar el efecto y pedir confirmación antes de reorganizarla. Comprobar reintentos, cancelación, falta de permisos y que una segunda selección no cambie las copias existentes.

### 4 · Media. El plazo de copias se puede sobrescribir mientras se edita

En [Copias de seguridad](../src/js/views/backup.ts#L29), al retrasar la consulta de retención y escribir 19 sin cambiar de foco, la respuesta sustituyó el valor por 7. El control de revisiones evita respuestas antiguas, pero no protege la edición antes de que se dispare el evento de cambio. Registrar la edición al escribir y probar también la recuperación de un fallo de guardado.

### 5 · Media. La inactividad y la explicación de la pantalla difieren

En la cuarta fila de la prueba, la ficha con una propuesta pendiente del mismo día pasó a inactiva. [La lógica](../src/js/data/clients.ts#L186) evalúa la actividad reciente al existir contratos, pero para una ficha sin renovaciones ni comparativas aceptadas solo usa la fecha de alta. [La pantalla](../src/html/views/settings/parameters.html#L54) describe como inactivo al cliente nuevo que pasa el plazo sin contratos ni comparativas. Ambos commits dieron el mismo resultado. Conviene acordar qué actividad reinicia el plazo y alinear regla, texto y pruebas.

## Calidad, compatibilidad y entrega

- **Construcción limpia.** Se ejecutaron `pnpm install --offline --frozen-lockfile --ignore-scripts`, `pnpm format:check`, `pnpm lint`, `pnpm typecheck`, `pnpm test` y `pnpm build:frontend`. Pasaron las 487 pruebas, sin omisiones. Rustfmt, Clippy con `-D warnings` para todos los objetivos y las 73 pruebas nativas pasaron con Rust estable y el bloqueo del proyecto. Entorno local con Node 26.15.0, pnpm 12.29.0 y Rust 1.99.1.
- **Facturación.** Se compararon todos los campos de los resultados de 5.000 casos por modalidad de gas, 2.0TD y 3.0TD. Cero diferencias y cero valores no finitos. Se variaron días, consumos, potencias, precios, impuestos, excedentes, descuentos y otros conceptos con semilla 20261219. Se verifica equivalencia con la base, sin validar externamente las reglas tarifarias.
- **Escritorio.** Tauri generó un MSI x64 de 6.647.808 bytes con perfil temporal, sin firma de actualización. Se extrajo administrativamente sin instalarlo. El ejecutable empaquetado difería del compilado únicamente en los tres bytes del marcador de paquete, de `UNK` a `MSI`. Se probaron el acceso con la base de compatibilidad, nueve vistas y nueve pestañas de Ajustes, sin excepciones de interfaz. Se bloqueó el tráfico externo del WebView. El error de lectura de parámetros fue inducido.
- **Datos y documentos.** La batería cubrió migraciones, recuperación de escrituras, restauraciones interrumpidas, estados del historial, suministros, agentes, importación CSV, informes, adjuntos y cifrado PDF. Los ensayos anteriores de lectores externos y adjuntos se detallan en [el paso 10.1](superpowers/plans/2026-12-12-modernizacion-comparetica.md). La apertura del borrador en un cliente de correo real sigue pendiente.
- **Estructura.** En `src/js` se pasó de 25 archivos y 12.594 líneas a 93 módulos y 11.375 líneas. El mayor pasó de 1.344 a 387 líneas. El recorrido estático desde `app.ts` alcanzó los 93 módulos, incluidos los de tipos. No se detectaron supresiones de TypeScript ni identificadores duplicados entre los 530 del HTML compilado. Esta comprobación no descarta exportaciones sin uso ni valida todos los selectores dinámicos.
- **Deuda pendiente.** El modo estricto vigente pasa. Como diagnóstico adicional, `--noImplicitReturns` produjo 7 incidencias y `--noUncheckedIndexedAccess` produjo 139, concentradas en informes y lecturas de datos. Son diagnósticos de compilación opcionales, no 146 errores de ejecución demostrados. Revisarlos gradualmente al modificar cada módulo. Hay cinco archivos de pruebas con más de 500 líneas. No se justifica otra migración de lenguaje para resolver los fallos observados.

## Dependencias y controles de GitHub

`pnpm audit` no notificó vulnerabilidades conocidas. [RustSec](https://rustsec.org/) se consultó con cargo-audit 0.23.0, tras verificar la huella SHA-256 publicada de la herramienta, y la [base de avisos del 19 de diciembre](https://github.com/RustSec/advisory-db/commit/5b2b7853b76ff541d8c5af72de0f8b919abed179). El resultado de 523 dependencias fue cero vulnerabilidades y un aviso de mantenimiento de Chrono 0.4.46. No apareció en `cargo tree --locked --all-features --target all -i chrono`. Se mantiene la [explicación del archivo de bloqueo](auditoria-2026-12-12.md). Los escáneres no garantizan la ausencia de fallos.

Versiones posteriores observadas con `pnpm outdated` y el [índice de crates.io](https://index.crates.io/). La revisión no alteró las versiones ni los bloqueos.

| Componente | Proyecto | Disponible al consultar |
|---|---:|---:|
| Tauri y CLI | 2.13.0 | 2.13.1 |
| tauri-build | 2.8.0 | 2.8.1 |
| Vite | 8.4.2 | 8.4.4 |
| TypeScript | 7.0.2 | 7.1.2 |
| Oxfmt | 0.82.0 | 0.83.0 |
| Oxlint | 1.97.0 | 1.98.0 |
| pnpm | 12.29.0 | 12.30.1 |

- **Protección de rama.** La API de GitHub devolvió una aprobación requerida, sin controles de estado obligatorios y sin reglas adicionales para `main`. Los controles [JavaScript y Rust](../.github/workflows/ci.yml) se ejecutan en ramas y propuestas. Conviene [exigir ambos antes de fusionar](https://docs.github.com/en/repositories/configuring-branches-and-merges-in-your-repository/managing-protected-branches/about-protected-branches#require-status-checks-before-merging). No se cambiaron permisos.
- **Publicación.** Se revisaron [el flujo](../.github/workflows/publish.yml) y [la preparación y verificación de metadatos](../scripts/update-latest-json.ts). La versión publicada sigue siendo 0.3.0. La integración de esta rama no cumple las condiciones de publicación. Queda validar el ciclo firmado cuando exista una versión de prueba posterior.
- **Trabajo local de Windows.** La carpeta de `main` tiene cambios previos en `README.md` y `scripts/setup-windows.ps1`, además de `.editorconfig` y dos archivos de pruebas sin seguimiento. Quedaron intactos. Solo el README coincide con los archivos del cambio revisado. La combinación simulada en memoria no produjo conflictos. Preservar ese trabajo por separado antes de actualizar la carpeta local.

## Orden recomendado antes de integrar

1. Corregir la purga, añadir las pruebas de los límites temporales y repetir el arranque en el perfil aislado. Priorizar una corrección que también sirva para la base actual.
2. Proteger Parámetros y el plazo de copias. Evitar el cambio de carpeta al elegir dos veces la ruta activa. Acordar la regla de inactividad y verificar los casos de transición.
3. Repetir los controles sobre el commit corregido. Valorar en acciones separadas la actualización de dependencias y las protecciones de GitHub.
4. Mantener pendientes las pruebas de instalación y desinstalación registradas, el arrastre físico desde el Explorador, el restablecimiento completo de fábrica en Windows desechable, la edición de un borrador en Outlook de prueba y la actualización firmada. No se usaron datos personales, no se envió correo y no se publicó una versión.
