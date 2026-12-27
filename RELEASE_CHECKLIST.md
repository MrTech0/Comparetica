# Publicar Comparetica para Windows

El flujo [publish](.github/workflows/publish.yml) prepara un borrador al subir una etiqueta estable. Una persona abre la solicitud de integración de los metadatos. Tras la revisión y la integración en `main`, el flujo comprueba los archivos y publica ese mismo borrador. El actualizador de las instalaciones anteriores conserva la dirección de [updates/latest.json](updates/latest.json).

## 1. Preparar la versión

- [ ] Trabajar en una rama. Actualizar la misma versión `X.Y.Z` en `package.json`, `src-tauri/tauri.conf.json`, `src-tauri/Cargo.toml` y la entrada de `comparetica` en `src-tauri/Cargo.lock`.
- [ ] Escribir las novedades en `RELEASE_NOTES.md`. El actualizador resume las líneas de texto sin encabezados en un máximo de 200 caracteres.
- [ ] Mantener `updates/latest.json` en la versión publicada. El instalador firmado se genera más adelante.
- [ ] Integrar la preparación mediante una solicitud revisada. Comprobar CI y CodeQL. Confirmar que no haya otra versión pendiente y que las claves de firma sigan configuradas en GitHub Actions.
- [ ] Cuando se haya autorizado el lanzamiento, crear y subir únicamente la etiqueta `vX.Y.Z` del commit revisado que está en la punta de `main`. Comprobar antes que la versión sea superior a la publicada y que la etiqueta no exista. No mover ni reutilizar etiquetas.

## 2. Revisar el borrador y abrir la solicitud

- [ ] Seguir el trabajo `prepare-update` en Actions. Antes de firmar, exige que la etiqueta coincida con la versión de Tauri y con `main`. Ejecuta las pruebas y compila el MSI con las dependencias bloqueadas.
- [ ] Confirmar que el borrador contiene `Comparetica_X.Y.Z_x64.msi`, su `.msi.sig` y `latest.json`. La fecha del JSON corresponde a la preparación del borrador. El script comprueba las huellas SHA-256 devueltas por GitHub.
- [ ] Abrir el enlace del resumen de Actions. Si falta, comparar `updates/vX.Y.Z` con `main` en GitHub. Crear la solicitud desde esa rama del mismo repositorio. El bot carece de permiso para abrirla y aprobarla.
- [ ] Verificar que la única diferencia sea `updates/latest.json` y que coincida con el JSON del borrador. Revisar la versión, las notas, el commit de la etiqueta, el SHA-256 del MSI y las URL de los tres destinos de Windows. El [script](scripts/update-latest-json.ts) exige exactamente `windows-x86_64`, `windows-x86_64-msvc` y `win64`. Las tres entradas deben apuntar al mismo MSI de la versión e incluir la misma firma en base64. El script compara la huella de esa firma con la del archivo `.sig` del borrador.
- [ ] Esperar los controles de la solicitud, obtener la revisión aprobada y resolver las conversaciones. Integrar mediante GitHub. Conservar los archivos del borrador sin cambios hasta terminar.

## 3. Confirmar la publicación

- [ ] Comprobar el trabajo `publish-reviewed-update` de la solicitud integrada. Verifica la rama, el JSON vigente en `main`, el commit etiquetado y las huellas de los tres archivos antes de hacer público el borrador. Una solicitud cerrada sin integrar no publica.
- [ ] Hasta que ese trabajo termine, el JSON integrado puede apuntar brevemente a un instalador que aún no está disponible. Antes de anunciar la versión, confirmar que GitHub la muestra como última publicación y que se descargan el MSI y su firma.
- [ ] Comparar el JSON que sirve [el endpoint de actualización](https://raw.githubusercontent.com/MrTech0/Comparetica/main/updates/latest.json) con el publicado. Tener en cuenta la caché. Desde una instalación anterior en un perfil de prueba, verificar la detección de la versión, las notas, la descarga, la firma y el reinicio.

## Recuperar una ejecución interrumpida

- **Antes de crear el borrador**, corregir la causa del fallo. Reintentar el trabajo solo si la etiqueta sigue correspondiendo al mismo commit de `main`.
- **Con un borrador y sin solicitud**, comprobar primero si existe la rama `updates/vX.Y.Z`. Si está completa, usar el enlace de comparación. Si falló la creación de la rama, recuperar el archivo `latest.json` del borrador verificado en una rama del mismo nombre basada en el commit etiquetado. Confirmar los tres archivos y sus huellas antes de solicitar revisión. Si falta algún archivo o hay dudas sobre el origen, detenerse y revisar el borrador sin publicarlo.
- **Después de integrar**, ante un fallo temporal, reintentar el trabajo de publicación de la misma solicitud desde Actions. Si ya se publicó y los archivos coinciden, el script termina sin volver a publicar. Si falla una verificación, investigar la discrepancia. Si no se puede recuperar de inmediato, restaurar el último JSON válido mediante otra solicitud revisada desde una rama de recuperación fuera de `updates/v*`.
- **Si falla un destino de Windows**, comparar las tres entradas con el MSI y el archivo `.sig` originales de esa versión. Verificar el MSI con la clave pública configurada antes de corregir el catálogo. Ejecutar `node --test test/release_update.test.ts` y revisar el cambio en una rama fuera de `updates/v*` cuando se trate de una corrección de la versión ya publicada. La comprobación de igualdad y formato de las firmas por sí sola no acredita su validez criptográfica.
- Evitar envíos directos a `main`, cambios de protección, sustitución de firmas y publicación manual de borradores sin verificar.
