<p align="center">
  <img src="src-tauri/icons/128x128.png" width="128" height="128" alt="Comparetica Logo" />
</p>

# Comparetica

<p align="center">
  <a href="LICENSE"><img src="https://img.shields.io/badge/License-AGPL_v3-blue.svg" alt="License: AGPL v3"></a>
</p>

> [!NOTE]
> **Estado del proyecto**: Este proyecto se encuentra en **pleno desarrollo** y es una **versión beta**. Algunas características y funcionalidades podrían cambiar o refinarse en futuras actualizaciones.

**Comparetica** es una aplicación de escritorio B2B diseñada para consultores y asesores energéticos en España. Permite realizar estudios comparativos detallados de facturas de luz (tarifa 2.0TD) y gas (tarifa RL.1) de manera offline y local, identificando oportunidades de ahorro y gestionando las comisiones del asesor de forma profesional y discreta.

---

## 🚀 Características Principales

- **Comparador y Motor de Cálculo**: Proyecta consumos y calcula el gasto anualizado estimado del cliente (incluyendo alquiler de contador, impuestos y cargos regulados) frente a las tarifas disponibles en el mercado.
- **Precisión de hasta 10 Decimales**: Los precios de potencia (€/kW/año) y energía (€/kWh) se muestran con hasta 10 decimales cuando hacen falta, con un mínimo de 2 y sin ceros finales redundantes (por ejemplo, `0.15` se muestra como `0.15`).
- **Precios de la energía regulada (PVPC)**. La pantalla de inicio consulta la [API de Red Eléctrica](https://www.ree.es/es/datos/apidatos) para mostrar la media diaria del PVPC y el desglose por horas. Si el precio mayorista falta o es ilegible, muestra «No disponible» en esa tarjeta y mantiene el PVPC.
- **Gestión de Tarifas (CRUD)**: Panel interno para registrar, editar y dar de baja comercializadoras y tarifas de luz o gas.
- **Modo Privado (Confidencialidad)**: Interruptor en la barra lateral que oculta visualmente (difumina) las comisiones del asesor de cara al cliente en todas las vistas de la aplicación durante presentaciones en vivo.
- **Seguridad y Cifrado Local**: Base de datos SQLite cifrada en reposo mediante AES-256-GCM, con derivación de claves por Argon2id y metadatos de bóveda en `vault.json`. Las operaciones habituales de descifrado y guardado usan memoria (`rusqlite::serialize`/`deserialize`); el archivo cifrado se escribe primero en un temporal sincronizado y después se sustituye mediante `fs::rename`.
- **Gestión Integral de Cartera y Renovaciones**: Módulos completos para administración de clientes, agentes comerciales, panel de alertas de vencimiento de contratos y asistente guiado (*wizard*) para nuevos estudios.
- **Reportes Ejecutivos en PDF**:
  - **Previsualización en Pantalla**: Permite ver el diseño del reporte en tiempo real en un visor integrado sin necesidad de guardarlo en disco.
  - **Exportación Local**: Generación nativa de un PDF estético y estructurado con el desglose de conceptos para entregar al cliente.
- **Copias de Seguridad (Backups)**:
  - **Manuales**: Exportación de copias cifradas `.bak` e importación con verificación de la contraseña y del contenido antes de sustituir los datos actuales. También se pueden importar bases SQLite antiguas `.db` sin cifrar.
  - **Automáticas**: Copia `.bak` generada al cerrar la aplicación en `Comparetica_backups` dentro del directorio personal (o en la ruta personalizada definida por el usuario).
  - Para **cambiar la ubicación**, elige la carpeta contenedora o directamente `Comparetica_backups`. Volver a elegir la ubicación activa conserva todos los archivos. Si eliges otra ubicación que ya contiene archivos en `Comparetica_backups`, la aplicación pide confirmación antes de renombrar esa carpeta a `old_<fecha>_Comparetica_backups` y empezar con una carpeta vacía. Cancelar mantiene la configuración anterior.
  - **Política de Retención**: Limpieza automática de copias de seguridad antiguas basada en el número de días definidos por el usuario (por defecto, 7 días).

---

## 🛠️ Requisitos e Instalación

### Configuración automática en Windows

En Windows 10 u 11, abre una consola normal de PowerShell en la raíz del proyecto y ejecuta el siguiente comando.

```powershell
powershell -NoProfile -ExecutionPolicy Bypass -File .\scripts\setup-windows.ps1
```

1. El script solicita permisos de administrador para instalar las herramientas del sistema. Comprueba **Git**, **Node.js LTS**, **pnpm** y **Microsoft Edge WebView2 Runtime** mediante `winget`.
2. Reutiliza una instalación completa de **Visual Studio** o **Build Tools**. Si faltan las herramientas de C++ (MSVC) o el SDK de Windows, intenta añadirlas con Visual Studio Installer. En un equipo nuevo instala Build Tools.
3. Configura **Rustup** con la cadena de herramientas estable de MSVC, activa el entorno x64 y comprueba que `cl.exe` y `link.exe` pertenecen a la instalación seleccionada.
4. En la consola original ejecuta `pnpm install --frozen-lockfile --ignore-scripts` y configura los hooks locales de Git en `.githooks` si la carpeta tiene su propio repositorio. Usa `-SkipRepoInstall` para omitir este paso.

**Si Visual Studio solicita reiniciar**, el script se detiene con el código 3010. Reinicia Windows y vuelve a ejecutar el mismo comando para completar la preparación. El script conserva las herramientas ya instaladas.

Para comprobar la configuración en Windows, ejecuta `node --test test/setup_windows.test.ts`. Las pruebas usan directorios temporales y simulan los instaladores, la solicitud de permisos, pnpm y Git. Mantén `scripts/setup-windows.ps1` en UTF-8 con BOM para que Windows PowerShell 5.1 interprete los acentos correctamente.

---

### Configuración Manual
Si prefieres configurar tu entorno manualmente o trabajas en otro sistema operativo:

#### Requisitos del Sistema
Para compilar y ejecutar el proyecto desde el código fuente, necesitas:
- **Node.js LTS** (probado con 26.15.1) y **pnpm**. El proyecto fija **pnpm 12.31.0** mediante `packageManager` en `package.json` para usar la misma versión en desarrollo y en GitHub Actions.
- **Rust estable 1.92 o superior** con Cargo y herramientas de compilación de C++. Tauri 2.13 y RFD 0.18 requieren este mínimo.
- **Microsoft Edge WebView2 Runtime** (en Windows).

#### Instalación de Dependencias
Desde la raíz del proyecto, instala las versiones registradas en `pnpm-lock.yaml`.
```bash
pnpm install --frozen-lockfile
```

### Ejecutar en Desarrollo
Desde la raíz, inicia la aplicación de escritorio con el servidor de Vite.

```bash
pnpm tauri dev
```

Tauri ejecuta `pnpm dev`, espera a que Vite responda en `http://127.0.0.1:1420` y abre la ventana con acceso al backend. El puerto es fijo. Si está ocupado, cierra la instancia anterior antes de volver a arrancar. Para trabajar solo con el servidor web se puede ejecutar `pnpm dev`. Las operaciones nativas, como el desbloqueo de la base de datos, requieren Tauri.

#### Datos de desarrollo en Windows

La ventana **Comparetica · Desarrollo** tiene un perfil persistente propio. Al arrancar por primera vez, crea una contraseña de prueba y usa datos ficticios en el asistente. Los siguientes arranques recuperan ese perfil aunque instales o desinstales el MSI.

| Datos | `pnpm tauri dev` | Aplicación instalada |
|---|---|---|
| Base cifrada, bóveda, ajustes y logotipo | `%APPDATA%\com.mrtech0.comparetica.dev` | `%APPDATA%\com.mrtech0.comparetica` |
| WebView2 y preferencias del navegador | `%LOCALAPPDATA%\com.mrtech0.comparetica.dev` | `%LOCALAPPDATA%\com.mrtech0.comparetica` |
| Copias automáticas predeterminadas | `%APPDATA%\com.mrtech0.comparetica.dev\Comparetica_backups` | `%USERPROFILE%\Comparetica_backups` |

En desarrollo puedes elegir otra carpeta de copias dentro del perfil de desarrollo. Se omiten la migración de copias personales y las actualizaciones del MSI. Las importaciones y exportaciones manuales usan los archivos que selecciones expresamente.

Si antes utilizabas ambos modos, los datos compartidos permanecen en la ubicación de la aplicación instalada. No se copian al nuevo perfil. Tras actualizar el código, cierra el proceso de desarrollo anterior y vuelve a ejecutar `pnpm tauri dev` para cargar el nuevo ejecutable.

### Análisis estático

Ejecuta `pnpm lint` desde la raíz para analizar con Oxlint el frontend TypeScript, los scripts y las pruebas. El comando falla si encuentra errores o advertencias. La configuración de `.oxlintrc.json` distingue entre navegador y Node.js y excluye las bibliotecas distribuidas y los archivos de compilación.

### Comprobación de tipos

Ejecuta `pnpm typecheck` desde la raíz. El proyecto fija [TypeScript 7.1.2](https://github.com/microsoft/TypeScript/releases/tag/v7.1.2) en `package.json` y `pnpm-lock.yaml`. Comprueba la versión local con `pnpm exec tsc --version`. El compilador comprueba los tipos sin emitir archivos. [Vite](https://vite.dev/guide/features.html#typescript) se encarga de compilar el frontend. Durante el desarrollo puedes mantener el análisis del frontend activo en otra terminal con `pnpm exec tsc --watch`.

La [configuración](tsconfig.json) comprueba todos los módulos de `src/js/` con `strict` y `erasableSyntaxOnly`. También detecta rutas de retorno incompletas, saltos involuntarios entre casos de `switch`, sobrescrituras sin `override` y variables o parámetros sin usar. Se conserva ES2022 como objetivo de la aplicación. Mantén la extensión `.ts` en las importaciones locales y utiliza `import type` para los tipos. Así Vite y Node.js pueden cargar los mismos archivos. Oxlint rechaza `any` explícito en el código TypeScript de la aplicación, las herramientas y las pruebas. Las pruebas detectan módulos JavaScript o directivas que omiten diagnósticos en `src/js/`. También consultan `tsc --showConfig` para detectar si algún módulo o prueba de tipos queda fuera del proyecto.

[Los tipos de clientes, suministros, comparativas y tarifas](src/js/domain/) se usan en las firmas de [acceso a datos](src/js/db.ts). [Las pruebas de tipos](test-support/types/) comprueban esas firmas, los estados y los datos que pasan de una vista a otra con `pnpm typecheck`. Las directivas `@ts-expect-error` en ese directorio verifican que el compilador rechace llamadas incorrectas. Las pruebas de comportamiento se ejecutan con `pnpm test`. El [inventario de código](test/runtime_assets.test.ts) verifica que cada archivo fuente propio de la interfaz, las herramientas y las pruebas figure como entrada en uno solo de los tres proyectos estrictos de TypeScript. La copia de jsPDF en `src/assets/lib/` se comprueba por separado frente al paquete instalado.

La [configuración de herramientas](tsconfig.tools.json) comprueba `vite.config.ts` y `scripts/**/*.ts` en un segundo proyecto. Usa `NodeNext` y los tipos de Node.js sin incluir el DOM, con `noUncheckedIndexedAccess` y `exactOptionalPropertyTypes`. Los tres proyectos comparten el modo estricto. Para vigilar solo las herramientas, ejecuta `pnpm exec tsc -p tsconfig.tools.json --watch`. [Node.js ejecuta los scripts TypeScript directamente](https://nodejs.org/api/typescript.html#type-stripping). La comprobación de tipos se realiza con `pnpm typecheck`.

El [proyecto de pruebas](tsconfig.tests.json) combina Node.js y el DOM para comprobar los [auxiliares](test-support/) y las pruebas de comportamiento en TypeScript. Las pruebas de tipos de `test-support/types/` permanecen en el proyecto del navegador. Así se detectan las dependencias accidentales de Node.js en el frontend. Para comprobar solo el entorno de pruebas, ejecuta `pnpm exec tsc -p tsconfig.tests.json`.

Guarda los casos en `test/` con el sufijo `.test.ts` y los auxiliares compartidos en `test-support/`. `pnpm test` ejecuta los archivos `.test.ts` directamente con Node.js. Para simular objetos globales usa [mockGlobals](test-support/environment.ts), que restaura las propiedades originales al terminar cada prueba. Los simuladores de Tauri usan `Invocation` para comprobar los argumentos de cada comando con el contrato generado.

El [puente de Tauri](src/js/ipc.ts) asocia los argumentos y el resultado a cada comando. El [registro](src-tauri/src/lib.rs) utiliza rutas del tipo `commands::session::db_login`. Para añadir un comando, declara su función con `#[tauri::command]` y visibilidad `pub(crate)` en el [módulo correspondiente](src-tauri/src/commands/), y registra la ruta en `tauri::generate_handler!`. El frontend continúa usando solo el nombre de la función. Al modificar una firma de Rust o una estructura de importación, ejecuta `node scripts/tauri-contract.ts` y revisa los [tipos generados](src/js/tauri_commands.ts). Si cambia la forma de una respuesta construida como `serde_json::Value`, actualiza también `jsonResponses` en el generador. Los errores nativos se propagan sin traducir para que los diálogos puedan distinguir una cancelación.

Ejecuta `pnpm typecheck` y `pnpm test`. Las pruebas comparan el contrato generado con Rust y verifican los nombres y las claves de los argumentos de las llamadas directas a `invoke` en TypeScript. Las firmas de TypeScript no validan por sí solas el contenido de una respuesta en ejecución.

El [motor de facturación](src/js/calculator.ts) calcula el desglose del periodo y la proyección anual de luz y gas. En luz, 2.0TD y 3.0TD comparten el cálculo de excedentes, descuentos e impuestos. El motor conserva la precisión de los importes hasta su presentación. Para verificar también los ahorros y las comisiones del comparador, ejecuta `node --test test/calculator.test.ts test/calculator_supplies.test.ts`.

El [comparador](src/js/views/calculator_view.ts) coordina [el formulario, la selección de suministros, las ofertas, los resultados y los diálogos](src/js/views/calculator/). Cada tarjeta conserva los datos del cálculo que se envían al PDF y al historial. Las nuevas comparativas incluyen el tipo de tarifa y los precios unitarios originales en `lightInput` o `gasInput`. El precio de potencia se guarda en €/kW/día y se convierte a €/kW/año al calcular.

Tras un rechazo por scoring, «Ver Listado Completo de Ofertas» recupera la factura elegida y compara con el catálogo actual. El recálculo requiere el suministro registrado y la confirmación de consentimiento del mismo cliente en el formulario. Si la factura antigua carece de precios, se recuperan del desglose del período cuando es posible. Si faltan datos o la confirmación, revisa el formulario antes de pulsar «Calcular Comparativa». El nuevo resultado solo se guarda al elegir «Guardar Comparativa».

El [historial](src/js/comparison_status.ts) permite cambiar una aceptación o un rechazo durante cinco segundos desde el último cambio guardado. Un contrato en trámite, firmado o rechazado por scoring bloquea la decisión de inmediato. Solo se puede tramitar una comparativa aceptada. Una firma bloquea el contrato. Si se cancela la renovación que acaba de abrirse, vuelve a «En trámite» siempre que la comisión siga pendiente. El cobro solo se puede registrar una vez y exige un contrato firmado y activado.

El [catálogo](src/js/views/tariffs.ts) usa los mismos campos para crear y editar una tarifa. La potencia se introduce en €/kW/día y se guarda en €/kW/año. El catálogo y la calculadora comparten la [lectura de tramos de comisión](src/js/domain/commissions.ts), incluidos los límites decimales y los tramos antiguos sin tipo.

Los tramos de consumo anual se expresan en kWh y los de potencia en kW. Se admiten importes y límites finitos no negativos, incluidos el cero y los decimales. Un tramo antiguo con `hasta` y `comision` se interpreta como «Hasta». La unidad puede faltar en registros anteriores. Si está presente, debe coincidir con el grupo. El formulario conserva los campos adicionales al editar o reordenar una fila.

La [calculadora](src/js/views/calculator/offers.ts) incluye ambos extremos de un rango. Si coinciden varios tramos, aplica el último que coincida. Por debajo del mínimo del primer tramo aplica cero. Si se alcanza ese mínimo y ningún tramo cubre el valor, mantiene la regla anterior y aplica el importe del último tramo. En luz elige la mayor comisión entre consumo y potencia.

Si un tramo es ilegible, el catálogo marca el grupo como inválido y evita sobrescribir la tarifa. En el cálculo ese grupo aporta cero. Los demás grupos y ofertas siguen disponibles. Las comparativas ya guardadas conservan su comisión original.

Para comprobar estos casos, ejecuta `node --test test/commissions.test.ts test/tariffs_catalog.test.ts test/calculator_supplies.test.ts`.

Los [informes](src/js/pdf.ts) conservan la oferta y la identidad de la consultora guardadas en cada comparativa. Al reimprimir una comparativa antigua, el historial puede recuperar un total a partir del otro y del ahorro. El PDF indica qué precios o desgloses faltan. La eliminación de una tarifa no elimina el historial.

Al guardar o adjuntar una comparativa desde el historial, deja el campo vacío solo si quieres un PDF sin protección. Con contraseña, la aplicación de escritorio [cifra el informe en memoria](src-tauri/src/commands/pdf.rs) con AES-256 (PDF 2.0, revisión 6). Usa una contraseña larga y única y comunícala por otro canal. El correo y el nombre del archivo quedan fuera del cifrado. Los lectores compatibles permiten imprimir y copiar. Las restricciones de edición dependen del lector.

Si la contraseña excede 127 bytes UTF-8 o contiene caracteres que el formato rechazaría o transformaría, la exportación se cancela. Al abrir un archivo, algunos lectores ignoran lo que se escriba después del byte 127. La exportación también se cancela si falta el diálogo o falla el cifrado. La vista previa y los certificados LOPD no se cifran. Los archivos ya exportados se conservan tal cual. Para proteger una comparativa anterior, vuelve a exportarla con contraseña desde el historial.

Para verificar el cifrado y el adjunto sin abrir el gestor de correo, ejecuta `node --test test/pdf_protection.test.ts` y `cargo +stable test --locked --manifest-path src-tauri/Cargo.toml --lib commands::pdf`.

Para verificar el catálogo, los informes y el certificado con datos ficticios, ejecuta `node --test test/tariffs_catalog.test.ts test/tariffs_delete.test.ts test/history_email.test.ts test/pdf_logo.test.ts test/client_lifecycle.test.ts`.

La [vista del historial](src/js/views/history.ts) coordina [los filtros, la tabla, los controles y las acciones](src/js/views/history/). La búsqueda por cliente y CUPS se combina con los filtros de suministro, estado, contrato y cobro. Se puede ordenar por fecha, ahorro conjunto de luz y gas o comisión. Los indicadores resumen el historial completo incluso cuando se filtran las filas.

La acción de correo abre un borrador con el PDF adjunto en Windows. El destinatario se obtiene de la ficha vinculada por identificador. Al terminar el PDF se vuelve a comprobar la relación y la dirección. Si han cambiado o ya no se pueden verificar, se cancela el borrador. Si solo se conservan el coste actual y el ahorro, el informe calcula el coste propuesto por diferencia e indica qué información falta.

**Comparativas anteriores sin identificador.** Al abrir una base anterior, la [migración de titularidad](src-tauri/src/db/comparison_links.sql) busca una única ficha en la que coincidan el nombre, el CUPS y la energía (luz o gas) y cuya alta sea anterior o simultánea a la propuesta. Si el alta solo indica el día, debe ser de un día anterior. El vínculo se guarda una sola vez. Un cambio posterior del nombre o del suministro, incluso mediante CSV, no reasigna el historial a otra ficha. En el PDF se conserva el nombre original.

Cuando faltan pruebas o hay varias fichas compatibles, el historial sigue disponible para consulta y PDF si los datos del informe son válidos. Se bloquean el borrador, la firma y la reutilización automática. La aplicación conserva por separado las posibles fichas relacionadas por nombre, CUPS o referencia para evitar su borrado o inactivación automática. Esta protección no les atribuye la venta. Los plazos de conservación del historial siguen vigentes. Al caducar la comparativa termina la protección que dependía de ella.

Para probar filtros, orden, bloqueos, cobros y el borrador de correo, ejecuta `node --test test/history_column_search.test.ts test/history_status_lock.test.ts test/history_email.test.ts test/comparison_status_persistence.test.ts test/comparison_branding.test.ts test/comparison_owner.test.ts`. Las pruebas usan datos ficticios y verifican el PDF y los parámetros del comando nativo sin abrir el gestor de correo.

La [vista de renovaciones](src/js/views/renewals.ts) coordina [la tabla, el calendario y el formulario](src/js/views/renewals/). Los filtros y los contadores usan las mismas [reglas de vencimiento](src/js/domain/renewals.ts). Con la configuración inicial, los avisos se agrupan hasta 30, 60 y 90 días, con los límites incluidos. Un contrato pendiente a más de 90 días sigue pendiente y queda fuera de aviso. Las cancelaciones y las fechas inválidas se pueden filtrar y quedan fuera de las alertas.

El formulario y el CSV ajustan el vencimiento al último día del mes de destino si el día original no existe. El alta manual exige una duración de 1 a 99 meses y dos fechas válidas en orden, también al guardar desde la capa de datos. Puedes editar la fecha propuesta. Desde el historial se recuperan el cliente por su identificador y la tarifa de la firma. La renovación y la recuperación de consumos requieren la ficha identificada y un suministro compatible con el registro seleccionado.

Para probar renovaciones y la selección de suministros, ejecuta `node --test test/renewals_calendar.test.ts test/renewals_html.test.ts test/renewals_supplies.test.ts test/history_status_lock.test.ts test/data_access.test.ts test/calculator_supplies.test.ts`.

Los [validadores](src/js/utils/validators.ts) comprueban el formato de los CUPS. Para usar un suministro en el comparador o en una renovación, también se verifica que el código y la energía correspondan al mismo punto registrado del cliente. Los puntos admiten luz o gas. Si una comparativa antigua indica `DUAL`, el formulario de renovación consulta el punto registrado.

[CI](.github/workflows/ci.yml) ejecuta `pnpm typecheck` en el trabajo JavaScript después de Oxlint y antes de las pruebas.

### Validación en tiempo de ejecución

Importa `z` desde [validation.ts](src/js/validation.ts). Es el único punto de entrada de [Zod](https://github.com/colinhacks/zod). Usa `zod/mini` del mismo paquete con `jitless: true` para reducir el código distribuido y respetar la política `script-src 'self'` de Tauri. Oxlint detecta las importaciones estáticas directas de Zod en los demás módulos de la interfaz. Evita `z.compile()` en la interfaz porque genera código dinámico.

- Coloca las reglas compartidas en [domain](src/js/domain/) y comprueba las respuestas nativas donde se consumen en [data](src/js/data/). Las vistas conservan la validación del navegador y muestran mensajes específicos sin exponer los datos recibidos.
- Usa `z.validate(esquema, valor)` para comprobar una entrada y conservar el objeto original. Usa `esquema.safeParse(valor)` cuando necesites el resultado de una conversión, aplicar valores predeterminados o seleccionar solo los campos conocidos. Deriva tipos con `z.infer`.
- Si dos operaciones intentan inicializar el mismo ajuste, la primera inserción se conserva. La segunda vuelve a leer y validar el valor de SQLite. Un ajuste ilegible sigue el tratamiento propio de su grupo.

La [prueba de compatibilidad](test/validation.test.ts) comprueba que la validación admita un número, rechace su representación como texto e identifique el campo incorrecto sin intentar crear funciones dinámicas. Ejecútala con `node --disallow-code-generation-from-strings --test test/validation.test.ts`.

El [lector de comparativas](src/js/domain/comparisons.ts) valida el contenido de `datos_cliente_json` antes de usarlo. Los esquemas admiten facturas parciales anteriores y distinguen los campos ausentes de los que tienen tipos incorrectos. `z.validate` comprueba el objeto sin transformarlo, por lo que las claves adicionales de otras versiones se conservan. No se modifican las filas al validarlas.

- Usa `tryReadComparison` si la operación puede omitir una fila inválida o avisar al usuario. Devuelve `null` en caso de error. Al buscar consumos, el comparador puede continuar con otra factura compatible. Al relanzar una comparativa concreta debe utilizar únicamente la seleccionada.
- Usa `readComparison` cuando la operación requiera los datos guardados, como la generación del PDF. Devuelve una comparativa validada o lanza un error sin incluir los valores del cliente.
- Un identificador inválido impide recuperar una ficha por nombre. Los registros antiguos sin titular confirmado conservan la consulta y la generación de informes. La firma comprueba los datos antes de cambiar el estado del contrato y habilitar el cobro.

Para comprobar estos casos, ejecuta `node --test test/saved_comparisons.test.ts test/calculator_supplies.test.ts test/history_email.test.ts test/history_status_lock.test.ts test/renewals_supplies.test.ts`.

### Precios de Red Eléctrica

El [lector de mercado](src/js/domain/market.ts) comprueba por separado el PVPC y el precio mayorista. Para cada indicador se usa la primera serie válida del día solicitado. Se admiten importes numéricos finitos, incluidos cero y precios negativos. Si hay un registro inválido o se repite el mismo instante, se descarta esa serie para evitar una media engañosa. Las dos horas locales repetidas en octubre son válidas si sus desplazamientos horarios son distintos.

[Inicio](src/js/views/home.ts) muestra el PVPC por horas en €/kWh. La media mayorista en €/MWh admite también registros de quince minutos. Si falla la consulta de hoy o falta un PVPC válido, se consulta el día natural anterior y se indica la fecha. Si fallan ambos intentos, el panel retira las cifras y permite reintentar.

Ejecuta `node --test test/home_market.test.ts` para comprobar los cambios de hora, las respuestas parciales y la recuperación tras errores sin depender de la red.

### Acceso a datos y recuperación de escrituras

Las vistas llaman a [las operaciones públicas](src/js/db.ts). Añade consultas parametrizadas al [módulo de la entidad](src/js/data/) y utiliza [el conector](src/js/data/connection.ts). Para operaciones que deben guardarse juntas, pasa una lista de sentencias y sus parámetros a `executeBatch`. La ficha de cliente y sus suministros son un [ejemplo](src/js/data/client_writes.ts).

El conector comprueba que las consultas devuelvan filas con texto, números finitos o `null`. Conserva las columnas adicionales. En las escrituras comprueba `rowsAffected` y `lastInsertId` antes de usar el resultado. Si la escritura se completó pero su respuesta es ilegible, revisa los datos antes de repetirla.

La [comprobación de sesión](src/js/data/session.ts) requiere indicadores booleanos coherentes. Si recibe un estado inválido, mantiene la pantalla de acceso. La [selección de carpeta](src/js/views/backup.ts) requiere una ruta no vacía, tanto en el asistente inicial como en Configuración. Para la [retención de copias](src/js/views/backup/retention.ts), escribe entre 1 y 365 días en cifras enteras, sin exponentes. Si la confirmación no coincide con los días enviados, pulsa **Reintentar lectura** para comprobar el plazo antes de volver a guardar.

Rust prepara cada escritura o lote en una copia de la base en memoria. La sesión solo cambia tras confirmar SQLite y sustituir el archivo cifrado. Esto requiere memoria temporal adicional proporcional al tamaño de la base. Si falla una sentencia o la escritura al disco, la sesión conserva los datos anteriores y se puede reintentar. La importación CSV se confirma en una sola operación, incluidos los agentes nuevos, clientes, puntos y contratos. La vista conserva el archivo y la asociación de campos si la escritura falla. El consumo de memoria depende del tamaño del archivo y de la base.

### Edición de la consultora

Al abrir [Consultora](src/js/views/settings/company.ts), puedes escribir mientras se cargan los datos. Solo se actualizan los campos que no has editado. Si cambias de pestaña o borras el logotipo, el formulario conserva los cambios pendientes durante la sesión. Si falla la lectura, vuelve a pulsar **Consultora** para reintentar. El botón de guardado se activa al cargar la configuración.

**Guardar Datos de Consultora** guarda los valores que había al pulsar el botón. Si sigues escribiendo durante el guardado, pulsa de nuevo para guardar los cambios posteriores. Al cerrar la sesión se pierden los cambios sin guardar.

La [configuración de la consultora](src/js/domain/company.ts) conserva las claves de otras versiones. La migración solo se ejecuta si falta el ajuste en SQLite. El formulario reconoce los campos anteriores `name`, `email` y `phone`. Si ya existen, los actualiza al guardar, incluso al borrar el contacto. Las nuevas comparativas solo incluyen los campos conocidos.

Para [recuperar el logotipo](src/js/data/company.ts), la aplicación consulta primero SQLite y después el almacenamiento del navegador y los [archivos de versiones anteriores](src-tauri/src/logos.rs). Si un archivo falta, se busca el siguiente formato. Si la lectura falla o la imagen es inválida, se aplaza la copia. Una lectura tardía respeta el logotipo que se haya guardado mientras tanto.

**Si falla la lectura**, puedes seguir consultando el historial. En una comparativa antigua sin copia de la consultora, el PDF puede mostrar temporalmente la bombilla. Vuelve a abrir el historial cuando el logotipo esté disponible y regenera el PDF. En Configuración, vuelve a pulsar **Consultora** para reintentar sin perder lo que estabas escribiendo.

Los cambios de identidad y logotipo que requieran conservar una copia anterior esperan a que la lectura se complete. También tendrás que reintentar una comparativa nueva si falta esa información. Las copias ya guardadas se respetan, incluidas las que indican que se eligió la imagen predeterminada.

Si la configuración de la consultora es ilegible, se bloquea el guardado y se mantiene disponible el historial. Las comparativas antiguas sin copia de la consultora esperan a que se recupere el ajuste.

Para probar respuestas fuera de orden, reintentos y guardado simultáneo con la edición, ejecuta `node --test test/comparison_branding.test.ts test/settings_company.test.ts test/settings_logo_save.test.ts test/settings_logo_optimization.test.ts test/pdf_logo.test.ts` y `cargo +stable test --locked --manifest-path src-tauri/Cargo.toml company_logo_tests`.

### Parámetros de renovación e inactividad

Los [esquemas de ajustes](src/js/domain/settings.ts) aplican los límites del formulario tanto al leer como al guardar. Cada grupo se comprueba por separado. Si falla la lectura, el grupo afectado conserva el borrador y permite reintentar la consulta.

| Parámetro | Intervalo de enteros | Valor inicial |
|---|---|---|
| Alerta crítica | 1 a 180 días | 30 |
| Vencimiento próximo | 1 a 365 días | 60 |
| Radar | 1 a 365 días | 90 |
| Inactividad sin contratos ni comparativas aceptadas | 1 a 24 meses | 3 |
| Margen tras el vencimiento | 1 a 180 días | 30 |

Los umbrales de renovación deben cumplir `crítica ≤ próximo ≤ radar`. Si son ilegibles, el radar se muestra con los valores iniciales y conserva el ajuste original. La migración admite los días guardados como texto decimal en las claves anteriores `renewal_*_days`.

Cuando falta el ajuste de inactividad se aplican los plazos iniciales. **Si el ajuste es ilegible, la aplicación aplaza tanto la revisión de inactividad como la limpieza automática de fichas e historial.** Se admiten las claves anteriores `cliente_inactivo_meses_nuevo` y `cliente_inactivo_dias_vencimiento`. Si coexisten con las actuales, los valores deben coincidir. Cada sentencia de borrado comprueba en SQLite que el ajuste sigue siendo el que se validó.

Para probar los límites, las migraciones y la protección de los datos, ejecuta `node --test test/settings_parameters.test.ts test/data_retention.test.ts test/client_lifecycle.test.ts`.

### Clientes, agentes e importación CSV

[Clientes](src/js/views/clients.ts) busca también por los CUPS secundarios. Al guardar se comprueban los documentos sin espacios ni guiones y se evitan puntos repetidos en la misma ficha. La selección de historial usa el identificador de cliente. Si hay homónimos, el borrado conserva el historial antiguo que no se puede atribuir a una ficha concreta. Los plazos de conservación se mantienen.

El [comparador](src/js/views/calculator/supplies.ts) busca sugerencias por nombre o CIF/DNI entre todas las fichas activas. Al calcular, vuelve a comprobar la ficha seleccionada por identificador y valida sus suministros. Al [iniciar una renovación desde el historial](src/js/views/renewals/supplies.ts), solo se admite la ficha activa vinculada a la comparativa. Los selectores consultan los datos básicos sin leer el historial para calcular la marca de aceptadas. La tabla de Clientes mantiene esa marca por titular confirmado.

Para medir las [consultas de clientes](test-support/client_queries.ts) desde la raíz del proyecto, ejecuta `node test-support/client_queries.ts`. Añade `--logo-16k` para simular 16 KiB de texto Base64 por comparativa. El ensayo usa SQLite en memoria con datos ficticios. Comprueba el orden, la identidad y las aceptadas antes de mostrar la mediana de cinco ejecuciones. Los tiempos dependen del equipo y excluyen el puente de Tauri, el disco y el dibujo de la pantalla.

El [borrado manual de un cliente](src/js/data/client_deletion.ts) muestra el nombre, el CIF/DNI y cuántos puntos de suministro, contratos vencidos y comparativas pendientes, rechazadas o sin estado se eliminarán. Puedes cancelar sin guardar cambios. Las aceptadas quedan fuera de este borrado y siguen su propio plazo de limpieza.

- Si hay un bloqueo activo o dudoso, una aceptada dentro del plazo de conservación o dudas sobre la titularidad, la fecha o el estado de una comparativa, la ficha se conserva.
- Todos los contratos deben haber superado el margen de inactividad. Con un margen de 30 días, un contrato que venció hace 30 días aún protege la ficha. Al día siguiente se puede borrar si se cumplen las demás condiciones. Si el margen es ilegible o las fechas del contrato son dudosas, revisa los datos antes de repetir la operación.
- Al confirmar, la [transacción](src-tauri/src/db/queries.rs) vuelve a comprobar las protecciones, la identidad de la ficha y los identificadores de los registros afectados. Si cambia el alcance del borrado o falla una operación, se cancela el lote completo. Revisa la ficha antes de volver a intentarlo.

La [revisión automática de inactividad](src/js/data/clients.ts) se ejecuta al iniciar sesión, después de la limpieza del historial. Solo examina fichas activas. Puedes reactivar una ficha desde **Clientes**.

| Situación de la ficha | Cuándo pasa a inactiva |
|---|---|
| Sin contratos ni comparativas aceptadas | Cuando se supera el plazo desde la fecha más reciente entre el alta y la última comparativa conservada, aunque esté pendiente o rechazada. Cada mes equivale a 30 días. |
| Sin contratos y con comparativas aceptadas | Cuando se supera el plazo de 365 días más el margen configurado desde la última aceptada. |
| Con contratos | Cuando todos han superado el margen desde su vencimiento y tampoco se ha registrado una comparativa dentro de ese margen. Si falta un vencimiento o las fechas de un contrato son incoherentes, la ficha sigue activa hasta que se corrijan. |

En **Configuración → Parámetros** puedes cambiar el plazo inicial de tres meses y el margen de 30 días. El último día de cada plazo está incluido. Por ejemplo, una propuesta rechazada hace 90 días mantiene activa una ficha sin contratos ni aceptadas con el plazo inicial. Puede pasar a inactiva al cumplir 91 días. La [limpieza automática](src/js/data/maintenance.ts) conserva sus propios plazos y se aplica antes de esta revisión.

La limpieza conserva las comparativas aceptadas durante seis años y las pendientes, rechazadas o sin estado durante 365 días. Solo se eliminan al superar el plazo. Si una fecha válida de calendario solo indica el día, se cuenta desde su último segundo en UTC.

**Fechas dudosas.** Si no se puede comprobar la fecha de una comparativa, la limpieza conserva el registro y la ficha vinculada. La revisión de inactividad mantiene activa esa ficha. También se detiene el borrado manual de la ficha o de la comparativa afectada. El resto de la cartera sigue sus plazos habituales.

El [criterio de fecha](src/js/data/comparison_dates.ts) admite la marca de tiempo de SQLite (`AAAA-MM-DD HH:MM:SS`), la fecha `AAAA-MM-DD` y la marca ISO en UTC con `T` y `Z`, con segundos y, opcionalmente, tres cifras de milisegundos. Una fecha ausente o imposible, un número o un formato distinto se conservan sin reinterpretarlos ni sobrescribirlos. Al corregirse la fecha, la siguiente revisión vuelve a aplicar los plazos habituales.

[Agentes](src/js/views/agents.ts) permite cambiar la cartera y eliminar el comercial de origen en una misma operación. Solo se transfieren sus clientes a otro agente activo. La configuración inicial crea el agente principal y asigna los clientes sin comercial en una sola escritura.

El [importador](src/js/csv_importer.ts) acepta CSV o TXT en UTF-8 y pide confirmación para Windows-1252. Admite coma, punto y coma o tabulación, comillas escapadas y campos de varias líneas. En la [vista previa](src/js/csv/preview.ts), comprueba la asociación de columnas antes de guardar. El nombre y el CIF/DNI son obligatorios.

Al arrastrar un CSV, TXT o logotipo desde el Explorador, se [comprueban los bytes recibidos](src/js/utils/file_drop.ts) antes de convertirlos. Si el lector detecta datos inválidos, vuelve a seleccionar el archivo.

El [resumen de importación](src/js/data/client_import.ts) debe contar cada fila como creada, actualizada u omitida. Con la actualización desactivada, el número de actualizaciones debe ser cero. Si Rust confirma la escritura pero el recuento no cuadra, se vacía la vista previa y aparece un aviso. **Revisa los clientes antes de repetir la importación.**

- De forma predeterminada, la primera fila de un documento nuevo crea la ficha. Las filas duplicadas se omiten con sus agentes, puntos y contratos. Al activar la actualización, se aplican las filas en orden y los campos opcionales vacíos o sin asociar conservan el valor anterior. Las fichas bloqueadas se omiten siempre.
- Para un alta sin agente se usa el primer comercial activo por nombre si existe. Un nombre de agente desconocido crea una ficha. Si hay varias coincidencias, revisa la columna antes de reintentar. Los puntos existentes conservan su energía. Para un nuevo punto de gas usa la cabecera `CUPS Gas`. La cabecera genérica `CUPS` mantiene el valor inicial de luz para puntos nuevos.
- Usa fechas `DD/MM/AAAA` o `AAAA-MM-DD`. Si solo se indica la firma, se calculan doce meses de duración. Si solo se indica el vencimiento, la firma queda sin fecha. Con las mismas fechas, cliente, CUPS y energía, repetir el archivo conserva un único contrato.
- El [guardado nativo](src-tauri/src/db/client_import.rs) utiliza índices por cliente en puntos y renovaciones. Para verificarlo ejecuta `cargo test --locked --manifest-path src-tauri/Cargo.toml --lib csv_`. Las pruebas de interfaz, codificación y persistencia se ejecutan con `pnpm test`.

Para probar la importación de clientes con archivos de ejemplo, ejecuta `node --test test/csv_parser.test.ts test/csv_encoding.test.ts test/csv_mapping.test.ts test/csv_import_lifecycle.test.ts`. El [entorno de importación](test-support/csv.ts) simula la selección y el arrastre de archivos y permite comprobar las operaciones enviadas a Tauri.

Para comprobar las consultas y la recuperación, ejecuta `node --test test/native_results.test.ts test/data_access.test.ts test/data_retention.test.ts test/client_deletion.test.ts test/client_agent_views.test.ts test/client_lifecycle.test.ts` y `cargo +stable test --locked --manifest-path src-tauri/Cargo.toml --lib db::tests`. Las pruebas de Rust trabajan con copias temporales de [muestras ficticias de versiones anteriores](src-tauri/tests/fixtures/rusqlite-0.32.1/README.md).

### Formato del código

Desde la raíz, ejecuta `pnpm format:check` para comprobar el formato sin escribir archivos. Si hay diferencias, `pnpm format` las corrige. Revisa el resultado con `git diff` y vuelve a ejecutar `pnpm format:check`, `pnpm lint`, `pnpm typecheck` y `pnpm test`.

Los dos comandos de Oxfmt se aplican a `vite.config.ts` y a los archivos `.ts` de `src/js`, `scripts`, `test` y `test-support`. Quedan fuera las bibliotecas externas, los datos de prueba, los archivos generados, el HTML y el CSS. La configuración de `.oxfmtrc.json` utiliza dos espacios, comillas simples y un ancho de referencia de 120 columnas. Git conserva los saltos de línea LF de estos archivos mediante `.gitattributes`, también en Windows.

### Restablecimiento y recuperación local

El [restablecimiento de fábrica](src-tauri/src/reset.rs) solo actúa sobre los archivos locales enumerados por la aplicación. Conserva las copias de seguridad externas. Durante la preparación, mueve los archivos a `.comparetica-reset-staged` en la carpeta de datos. Si un archivo está bloqueado, intenta revertir los movimientos y comunica el error. Tras confirmar todos los movimientos, cambia el nombre de la carpeta a `.comparetica-reset-committed`, cierra la sesión y elimina los archivos preparados.

Si el proceso se interrumpe, el siguiente arranque revierte una preparación incompleta o termina un borrado ya confirmado. Si encuentra archivos en conflicto, detiene la recuperación para evitar sobrescribirlos. La marca anterior `reset_db.flag` sigue limitada al borrado de la base y la bóveda. Para comprobar estas rutas sin usar una instalación real, ejecuta `cargo test --locked --manifest-path src-tauri/Cargo.toml --lib reset::`.

### Ejecutar Pruebas Automatizadas
El [informe de auditoría del 12 de diciembre de 2026](docs/auditoria-2026-12-12.md) recoge las versiones comprobadas, las correcciones y las pruebas manuales pendientes.

Para ejecutar las pruebas unitarias y de integración de la aplicación, usa estos comandos desde la raíz del proyecto.

- **Pruebas de Frontend (JavaScript)**: Ejecutadas con el test runner nativo de Node.js, sin dependencias externas pesadas:
  ```bash
  pnpm test
  # o directamente: node --test
  ```
- **Pruebas de Backend (Rust)**: Verifican la persistencia atómica, el ciclo de vida del almacén seguro (`vault`) y las operaciones criptográficas en memoria:
  ```bash
  cargo test --locked --manifest-path src-tauri/Cargo.toml
  ```

Para probar la recuperación en escritorio, usa un perfil de prueba aislado, datos ficticios y una carpeta de copias vacía. Completa el asistente, cambia la contraseña y comprueba que la clave anterior queda invalidada. Recupera el acceso con la clave nueva y exporta una copia. Añade un registro y prueba primero una contraseña incorrecta. El registro debe permanecer. Al restaurar con la contraseña de la copia y volver a entrar, solo deben aparecer los datos que existían al exportarla.

---

## 📦 Compilación y Distribución

Para compilar solo el frontend, ejecuta `pnpm build:frontend`. Vite toma `src/index.html` como entrada y regenera `dist/`. La carpeta contiene el HTML, los estilos y módulos empaquetados y la copia local de jsPDF. No guardes archivos propios en `dist/`.

#### Cómo modificar la interfaz

- Edita los fragmentos de `src/html/`. Para añadir uno, coloca `<!-- include views/home.html -->` en su propia línea y sustituye el nombre por su ruta desde esa carpeta. Usa minúsculas, números y guiones. Los paneles pueden incluir otros fragmentos. Cada archivo se incorpora una vez y los identificadores deben ser únicos en toda la página.
- Vite compone la página tanto en desarrollo como al compilar. Las rutas de imágenes y otros recursos se resuelven desde `src/index.html`. La aplicación instalada recibe el documento completo antes de ejecutar TypeScript.
- Añade las hojas locales mediante `@import` en `src/styles/main.css` o `src/styles/components.css`. El orden de esas entradas y sus importaciones determina la cascada. Conserva los estilos en línea que consultan o modifican los controladores al mostrar y ocultar elementos.
- Ejecuta `pnpm test` y `pnpm build:frontend`. En el escritorio comprueba Tab y Mayús+Tab en el acceso, y abre una restauración en Copias. Escape debe cancelar desde cualquier botón del diálogo y devolver el foco al botón de importación.

Tauri ejecuta ese comando antes de compilar el escritorio y empaqueta el contenido de `dist/`. Para verificar el ejecutable sin crear un instalador, usa `pnpm exec tauri build --no-bundle -- --locked`. El comando `pnpm build` ejecuta el [empaquetado local](scripts/build.ts). Si el MSI y su firma tienen el sufijo `_en-US`, el script lo quita y copia los archivos a Descargas cuando existe la carpeta en el perfil de Windows.

En GitHub Actions, una etiqueta de versión prepara un borrador. La [guía de publicación](RELEASE_CHECKLIST.md) detalla la revisión de los metadatos y la publicación tras su integración.

Para generar un instalador optimizado de producción para Windows (.MSI):
```bash
pnpm tauri build
```

> [!WARNING]
> ### ⚠️ Advertencia de Seguridad de Windows al Instalar
> Al instalar la aplicación en un equipo nuevo a través del archivo `.msi`, es muy probable que el sistema operativo o el filtro SmartScreen de Windows muestren una alerta de seguridad de tipo **"Editor no reconocido"** o **"Windows protegió su PC"**.
> 
> **¿Por qué ocurre esto?**
> Esto se debe a que el instalador ejecutable generado no está firmado digitalmente con un certificado de firma de código válido emitido por una autoridad certificadora oficial (como DigiCert o Sectigo). 
> 
> **Solución a futuro:**
> La firma del código es un tema planificado para resolverse en el futuro. Mientras tanto, puedes instalar y ejecutar la aplicación de forma segura haciendo clic en **"Más información"** en el cuadro de diálogo de Windows y posteriormente seleccionando el botón **"Ejecutar de todas formas"**.

---

## 📂 Estructura del Código

Vite compila los módulos TypeScript y los estilos CSS de la interfaz. Tauri conecta esa interfaz con el backend nativo en Rust.

```
├── src/                               # Interfaz de la aplicación
│   ├── index.html                     # Estructura y orden de la página
│   ├── html/
│   │   ├── auth.html                  # Acceso y recuperación
│   │   ├── layout/                    # Navegación y cabecera
│   │   ├── views/                     # Pantallas, comparador y paneles de ajustes
│   │   └── dialogs/                   # Diálogos por función
│   ├── styles/
│   │   ├── main.css                   # Orden de los estilos generales
│   │   ├── components.css             # Orden de los estilos de los controles
│   │   ├── base/                      # Temas, colores y utilidades
│   │   ├── layout/                    # Estructura y navegación adaptable
│   │   ├── components/                # Formularios, tablas, selectores y diálogos
│   │   └── views/                     # Reglas de pantallas concretas
│   ├── assets/                        # Imágenes y biblioteca jsPDF incluida
│   └── js/
│       ├── app.ts                     # Inicio de la aplicación y carga de vistas tras el desbloqueo
│       ├── navigation.ts              # Cambio de vista y actualización de sus datos
│       ├── auth.ts                    # Acceso con contraseña maestra y recuperación
│       ├── db.ts                      # Operaciones de datos para las vistas
│       ├── data/                      # Consultas por entidad y transacciones nativas
│       ├── ipc.ts                     # Puente de llamadas y eventos de Tauri
│       ├── tauri_commands.ts          # Tipos generados desde Rust
│       ├── validation.ts              # Zod Mini compatible con la política de seguridad de Tauri
│       ├── events.ts                  # Eventos internos de la interfaz
│       ├── ui.ts                      # Notificaciones y diálogos comunes
│       ├── calculator.ts              # Cálculos de facturación de luz y gas
│       ├── comparison_status.ts       # Estados y bloqueos de comparativas, contratos y cobros
│       ├── pdf.ts                     # Generación y vista previa de PDF con jsPDF
│       ├── pdf/                       # Informes, certificados, clave de recuperación y salida
│       ├── csv_importer.ts            # Importación CSV de clientes y renovaciones
│       ├── csv/                       # Codificación, lectura, asociación de campos y vista previa
│       ├── domain/                   # Consultora, clientes, suministros, comparativas, renovaciones, tarifas, mercado y ajustes
│       ├── utils/validators.ts        # Validación de DNI, CIF, NIE y CUPS
│       ├── utils/file_drop.ts         # Arrastre de archivos en navegador y Tauri
│       ├── utils/logo.ts              # Validación SVG y conversión única a PNG al adjuntar el logo
│       ├── components/custom_select.ts    # Selectores de formularios estáticos y dinámicos
│       ├── components/date_range_picker.ts
│       └── views/                     # Controladores de cada pantalla
│           ├── home.ts                # Precios PVPC y mayoristas
│           ├── calculator_view.ts     # Coordinación del comparador
│           ├── calculator/            # Formulario, suministros, ofertas, resultados y diálogos
│           ├── wizard.ts              # Configuración inicial guiada
│           ├── history.ts             # Coordinación del historial de comparativas
│           ├── history/               # Filtros, ordenación, tabla, controles, acciones, diálogos e informes
│           ├── tariffs.ts             # Comercializadoras y tarifas
│           ├── tariffs/               # Formularios, tablas y tramos de comisión
│           ├── clients.ts             # Coordinación de la vista de clientes
│           ├── clients/               # Ficha, puntos, tabla, filtros y bloqueo
│           ├── agents.ts              # Agentes comerciales y transferencias
│           ├── agents/                # Tabla de comerciales
│           ├── renewals.ts            # Coordinación de renovaciones
│           ├── renewals/              # Fechas, tabla, calendario, formulario y suministros
│           ├── settings.ts            # Ajustes y datos de la consultora
│           ├── settings/              # Consultora, contacto, parámetros, seguridad y borrado
│           ├── updates.ts             # Comprobación de actualizaciones
│           ├── backup.ts              # Pantalla de copias de seguridad
│           └── backup/                # Restauración desde la bienvenida y la sesión
│
├── src-tauri/                         # Backend nativo
│   ├── Cargo.toml                     # Dependencias Rust, entre ellas rusqlite, aes-gcm, argon2 y lopdf
│   ├── build.rs                       # Preparación de la compilación Tauri
│   ├── tauri.conf.json                # Ventana, empaquetado, actualizaciones y CSP
│   ├── capabilities/default.json      # Permisos de la ventana principal
│   ├── icons/                         # Iconos para los instaladores
│   └── src/
│       ├── main.rs                    # Punto de entrada de escritorio
│       ├── lib.rs                     # Inicio, eventos de ventana y registro de comandos
│       ├── commands/                  # Puente nativo de sesión, datos, archivos, copias, consultora y aplicación
│       ├── dropped_files.rs           # Lectura de CSV/TXT y logos limitada a archivos arrastrados
│       ├── logos.rs                   # Formatos, escritura y borrado de logotipos
│       ├── reset.rs                   # Preparación y recuperación del restablecimiento
│       ├── reset/tests.rs             # Fallos de borrado, bloqueos y recuperación
│       ├── db.rs                      # Estado de la sesión y estructuras compartidas con Tauri
│       └── db/
│           ├── crypto.rs              # Derivación de claves y cifrado
│           ├── session.rs             # Acceso, cierre y recuperación de credenciales
│           ├── storage.rs             # Lectura y persistencia de la bóveda y la base cifrada
│           ├── restore.rs             # Copias, importación y recuperación de interrupciones
│           ├── schema.rs              # Esquema SQLite y migraciones
│           ├── queries.rs             # Consultas, transacciones y lotes
│           ├── client_import.rs       # Importación de clientes
│           └── tests/                 # Pruebas nativas de datos por funcionalidad
│
├── test/                              # Pruebas de comportamiento con node --test
│   ├── auth_alert_html.test.ts        # Texto seguro en avisos de autenticación
│   ├── auth_logout.test.ts            # Cierre de sesión
│   ├── backup.test.ts                 # Configuración, creación y restauración de copias
│   ├── calculator.test.ts             # Facturación y formato de precios
│   ├── calculator_supplies.test.ts    # Selección de suministros y cálculo de propuestas
│   ├── client_agent_views.test.ts     # Vistas de clientes y agentes
│   ├── client_deletion.test.ts        # Protecciones y cambios durante el borrado manual
│   ├── client_lifecycle.test.ts       # Estados y ciclo de vida de clientes
│   ├── commissions.test.ts            # Tramos, unidades y límites de las comisiones
│   ├── comparison_branding.test.ts    # Conservación de los datos de consultora en el historial
│   ├── comparison_owner.test.ts       # Titularidad histórica, renombrados y protección de fichas
│   ├── comparison_status_persistence.test.ts # Cambios de estado, bloqueos y cobros en SQLite
│   ├── csv_encoding.test.ts           # Codificación de archivos seleccionados y arrastrados
│   ├── csv_import_lifecycle.test.ts   # Envíos, errores y reintentos de la importación
│   ├── csv_mapping.test.ts            # Asociación automática de columnas del CSV
│   ├── csv_parser.test.ts             # Separadores, comillas y campos con saltos de línea
│   ├── cups_validation.test.ts        # Identificadores y CUPS
│   ├── data_access.test.ts            # Consultas, altas y cambios concurrentes
│   ├── data_retention.test.ts         # Plazos de inactividad y purga
│   ├── fixtures/                      # Archivos de ejemplo utilizados por las pruebas
│   ├── frontend_build.test.ts         # Servidor de Vite, recursos y empaquetado local
│   ├── history_column_search.test.ts  # Búsqueda y filtros del historial
│   ├── history_email.test.ts          # Preparación del correo desde el historial
│   ├── history_status_lock.test.ts    # Estados y bloqueo de comparativas
│   ├── home_market.test.ts            # Precios del panel de Inicio
│   ├── ipc_and_ui.test.ts             # IPC, eventos y componentes comunes
│   ├── native_results.test.ts         # Resultados de Tauri, SQLite e importaciones por lotes
│   ├── navigation.test.ts             # Navegación entre vistas
│   ├── pdf_logo.test.ts               # Tamaño y compresión del logo en los PDF
│   ├── pdf_protection.test.ts         # Exportación, cancelación y adjunto cifrado
│   ├── release_update.test.ts         # Preparación y publicación con GitHub simulado
│   ├── renewals_calendar.test.ts      # Navegación del calendario
│   ├── renewals_html.test.ts          # Texto seguro en renovaciones
│   ├── renewals_supplies.test.ts      # Suministros de renovaciones manuales y del historial
│   ├── runtime_assets.test.ts         # Configuración de TypeScript, recursos y contrato de Tauri
│   ├── saved_comparisons.test.ts      # Comparativas históricas, datos parciales y errores de lectura
│   ├── settings_dom.test.ts           # Estructura y comportamiento del DOM
│   ├── settings_company.test.ts       # Ediciones durante la carga y el guardado de Consultora
│   ├── settings_flow.test.ts          # Flujo de configuración
│   ├── settings_logo_html.test.ts     # Vista previa segura del logo de empresa
│   ├── settings_logo_drop.test.ts     # Arrastre de logos y separación del importador CSV
│   ├── settings_logo_optimization.test.ts # Conversión única y guardado del PNG optimizado
│   ├── settings_logo_save.test.ts     # Guardado del logo y conservación ante errores
│   ├── settings_logo_resolution.test.ts # Avisos de dimensiones y compatibilidad con CSP
│   ├── settings_logo_svg.test.ts      # Restricción a SVG en selección, arrastre y asistente
│   ├── settings_parameters.test.ts    # Parámetros de configuración
│   ├── tariffs_catalog.test.ts        # Catálogo de tarifas
│   ├── tariffs_delete.test.ts         # Borrado de tarifas
│   ├── ui_structure.test.ts           # Composición, identificadores y referencias
│   ├── validation.test.ts             # Validación con la generación dinámica desactivada
│   └── wizard_steps.test.ts           # Asistente inicial
│
├── test-support/                      # Utilidades compartidas de las pruebas
│   ├── types/                         # Pruebas de tipos del frontend con pnpm typecheck
│   ├── client_queries.ts              # Medición local de las consultas de clientes
│   ├── company_settings.ts            # Datos y logotipo de la consultora
│   ├── csv.ts                         # Selección de archivos, arrastre y vista previa del CSV
│   ├── environment.ts                 # Objetos globales temporales y llamadas de Tauri
│   ├── history.ts                     # Comparativas, controles y servicios del historial
│   ├── page.ts                        # Página completa para pruebas de la interfaz
│   ├── pdf_logo.ts                    # Conversión y generación de PDF
│   └── sqlite.ts                      # Base SQLite en memoria para pruebas de datos
│
├── scripts/                           # Preparación y distribución
│   ├── build.ts                       # Compilación y copia del instalador MSI
│   ├── html.ts                        # Composición de la página en Vite y pruebas
│   ├── tauri-contract.ts              # Generación de tipos a partir del registro y los módulos de Rust
│   ├── setup-windows.ps1              # Preparación del entorno en Windows
│   └── update-latest-json.ts          # Metadatos de actualización
│
├── docs/auditoria-2026-12-12.md      # Versiones, pruebas y límites de la revisión
├── docs/superpowers/                 # Diseños y planes de desarrollo
├── updates/                          # Metadatos de versiones publicadas
├── .githooks/pre-push                # Comprobaciones antes de subir cambios
├── vite.config.ts                    # Servidor local y compilación en dist/
├── tsconfig.json                     # Comprobación estricta de tipos del frontend
├── tsconfig.tools.json               # Comprobación de Vite y los scripts de Node.js
├── tsconfig.tests.json               # Comprobación de los auxiliares y las pruebas de comportamiento en TypeScript
├── package.json                      # Comandos y dependencias del frontend
└── pnpm-lock.yaml                     # Versiones fijadas de dependencias
```

---

## ⚖️ Descargo de Responsabilidad (Disclaimer)

Esta aplicación es una herramienta de simulación y estimación de ofertas energéticas para consultores profesionales. Al utilizar este software, aceptas las siguientes condiciones:

1. **Sin Garantías**: El software se proporciona "tal cual" (*as is*), sin garantías de ningún tipo, explícitas o implícitas, sobre la precisión, exhaustividad, vigencia o ausencia de errores en las fórmulas de cálculo o tarifas cargadas.
2. **Exención de Responsabilidad**: En ningún caso el autor del software (MrTech0) será responsable por reclamaciones, pérdidas de datos, perjuicios comerciales, pérdidas de clientes o cualquier otro daño directo, indirecto o accidental derivado del uso o de la imposibilidad de uso de esta herramienta.
3. **Responsabilidad del Usuario**: Es responsabilidad exclusiva del usuario (consultor o asesor) verificar la validez, vigencia y exactitud de todas las tarifas y términos de facturación directamente con las comercializadoras antes de formalizar cualquier contrato o emitir ofertas comerciales definitivas a clientes externos.
 
---

## 📄 Licencia

Este proyecto se distribuye bajo la licencia **GNU Affero General Public License v3.0** ([AGPL-3.0-or-later](LICENSE)).

Eres libre de usar, estudiar, modificar y compartir este software. De acuerdo con los términos de la licencia AGPLv3, cualquier modificación o trabajo derivado que se distribuya o se ponga a disposición de usuarios a través de una red o servicio debe publicarse bajo esta misma licencia y con su código fuente completo accesible a la comunidad. Para más detalles, consulta el archivo [LICENSE](LICENSE).

