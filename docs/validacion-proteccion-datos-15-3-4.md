# Comparetica · Decisiones de protección de datos para el paso 15.3.4

**30 de diciembre de 2026 · España · [Código examinado](https://github.com/MrTech0/Comparetica/tree/46ae62806f3e47e3cd6b27b615b5fbcf2e86c949) · [Checklist](superpowers/plans/2026-12-12-modernizacion-comparetica.md) · [Análisis inicial](proteccion-datos-15-3-1.md)**

**Alcance** — Comparetica se diseña para consultoras energéticas de España que gestionan luz y gas, tanto si asesoran por cuenta propia como si tramitan contratos por cuenta de otras entidades o combinan ambas actividades. Las 34 respuestas de una consultora se conservan como [caso de referencia](#anexo-de-referencia). La propuesta está pendiente de aprobación. No modifica la aplicación ni certifica el cumplimiento de cada instalación.

## Criterios generales del producto

El diseño debe funcionar para un profesional independiente, una agencia que trabaja con varias comercializadoras y una consultora con equipos separados. El objetivo es que dos organizaciones puedan seguir procedimientos distintos sin perder las protecciones comunes. [RGPD, arts. 5, 24 y 25](https://www.boe.es/buscar/doc.php?id=DOUE-L-2016-80807) y [LOPDGDD, art. 32](https://www.boe.es/buscar/act.php?id=BOE-A-2018-16673#a3-4).

- **Protecciones comunes.** Separar la simulación, la petición de oferta, la contratación, la renovación y la promoción. Solicitar en cada paso solo lo necesario. Respetar bloqueos y restricciones en vistas, búsquedas, informes, exportaciones y restauraciones. El alta, la importación, la inactividad y el vencimiento de un contrato no acreditan por sí solos permiso para contactar o destruir datos.
- **Decisiones de cada consultora.** Documentar por actividad quién decide, quién tramita, la finalidad, la base aplicable, los destinatarios, la evidencia y el criterio de conservación. Adaptar los canales, el seguimiento por suministro, la documentación exigida por destinatario y los perfiles autorizados. Los ajustes comerciales no pueden desactivar las protecciones comunes.
- **Información incompleta.** Ante una duda, detener la actuación afectada, explicar el motivo y fijar una revisión con responsable y fecha. No inferir autorizaciones históricas, ampliar el uso ordinario ni conservar indefinidamente por falta de decisión. Mantener disponibles las operaciones independientes que sigan justificadas.
- **Límite de la aplicación.** Facilitar la revisión de copias externas sin exigir que se dupliquen en Comparetica. La organización verifica lo ocurrido en sus cuentas, dispositivos y servicios externos. La aplicación debe distinguir lo que ha ejecutado de lo que una persona declara haber hecho.

**Ejemplo de informes.** Proponer un resumen agregado para supervisar resultados. Si una tarea requiere el expediente completo de un cliente y sus contratos, permitir seleccionar expresamente ese alcance, revisar destinatario, finalidad y campos antes de generar el documento y excluir datos bloqueados del uso ordinario. La función de dirección por sí sola no concede acceso global. El [PDF de la comparativa actual](../src/js/pdf/report.ts) incluye nombre y CUPS cuando constan y sirve para una propuesta individual. Los informes de gestión y los permisos multiusuario son funcionalidades posteriores.

## 1. Qué requiere una decisión

Una persona puede solicitar una comparativa, contratar el servicio y oponerse después a recibir publicidad. La oposición debe detener la publicidad. Una factura puede seguir sujeta a conservación y la oferta descartada puede haber perdido su finalidad. Resolver por separado el uso de cada dato, su conservación restringida y su destrucción.

| Decisión ya acordada para el producto | Límite que sigue abierto |
|---|---|
| Conservar las aceptadas con su titular y avisar de las antiguas. | Establecer qué documentos sirven de justificante, la obligación concreta y cómo se acredita su final. Separar conservación de acceso comercial. |
| Admitir el borrado manual anticipado de rechazadas solo si se respetan las obligaciones de conservación y bloqueo. | Una confirmación en pantalla no demuestra que esas obligaciones hayan terminado. Hay que separar retirar de la vista, bloquear y destruir. |
| Mantener las comparativas sin titular verificable fuera de las vistas ordinarias, con aviso general. Proteger los resguardos. | Determinar quién puede revisar la procedencia y resolver la duda sin revelar datos a un homónimo. No sustituir el identificador por una coincidencia de nombre. |
| Mantener la regla comercial de inactividad y proteger contratos en vigor, dudosos o dentro del margen, tanto al borrar una ficha como al purgar. | Decidir el destino de cada dato cuando termina la relación. Inactividad, autorización de contacto y plazos de conservación son decisiones independientes. |
| Aplicar el bloqueo a las operaciones ordinarias, incluidos lotes e informes. | Definir un procedimiento separado de atención a la autoridad. No habilitar un botón general para levantar el bloqueo o expedir un certificado. |

### Del primer contacto a la renovación

Recorrido propuesto para validar con un caso ficticio. Una misma persona puede encargar el seguimiento de la luz y pedir solo un estudio puntual de gas. La app debería respetar esa diferencia incluso si los dos suministros comparten ficha.

| Etapa | Qué necesita saber la consultora | Qué debería comprobar Comparetica |
|---|---|---|
| Captación | Quién inició el contacto, por qué canal, para qué servicio, qué información recibió y si actúa por otra persona. | Distinguir una petición propia de una referencia de un tercero. Si falta constancia de la procedencia, impedir que una importación habilite campañas. |
| Estudio | Qué consumos, potencias, precios y condiciones bastan para calcular la oferta. Si es necesario identificar al titular, explicar el motivo. | Valorar una simulación sin crear ficha. Hoy el [alta](../src/html/views/clients.html) exige el identificador fiscal. Evitar conservar facturas completas cuando basten algunos importes. |
| Contratación | Quién recibe los datos, quién tramita y en qué calidad, qué acepta el titular o su representante, quién conserva el justificante. | Distinguir propuesta aceptada, autorización del trámite, contrato y activación. El [estado del historial](../src/js/views/history/actions.ts) no acredita la voluntad del cliente. Si la prueba está fuera, identificar el custodio y cómo localizarla sin duplicarla innecesariamente. |
| Renovación | Para qué suministro se encargó el seguimiento, hasta cuándo, por qué canal y si comprende revisar alternativas. | Separar [alerta interna](../src/js/views/renewals.ts), aviso pactado, promoción y cambio de proveedor. Comprobar la finalidad y las restricciones antes de contactar. Una prórroga del suministro no extiende por sí sola el servicio de asesoría. |
| Cierre | Quién da por finalizado el servicio, quién responde a los derechos y quién confirma el fin de cobros, reclamaciones u obligaciones. | Cesar cada uso al terminar su finalidad y resolver el destino de sus datos. Si falta evidencia, asignar una revisión con fecha. Evitar tanto la destrucción prematura como la conservación indefinida por defecto. |

#### Qué cambia según la actividad

- **Electricidad.** En el cambio de compañía, la comercializadora entrante debe acreditar el consentimiento expreso en soporte duradero y conservarlo al menos cinco años. Si la consultora tramita en su nombre, comprobar las instrucciones, el canal y el acceso a la prueba. Para contratar con personas físicas hay requisitos adicionales de documentación y, en su caso, de grabación. Distinguir la prórroga del contrato existente y el cambio de proveedor. [Reglamento aprobado por RD 88/2026, arts. 13, 18.5 y 28](https://www.boe.es/buscar/act.php?id=BOE-A-2026-3212#a1-10).
- **Gas natural.** La solicitud de cambio debe incluir la conformidad del cliente. Para suministros a presión igual o inferior a 4 bares, el comercializador debe disponer de documentación que acredite la voluntad del cliente. No deducir de la regla eléctrica un plazo general para el gas o la ficha de asesoría. [RD 1434/2002, art. 44.2.d y 44.6](https://www.boe.es/buscar/act.php?id=BOE-A-2002-25421#a44).
- **Organización.** La distribución y la comercialización de electricidad y gas natural figuran entre las actividades que obligan a designar un delegado de protección de datos. Para una consultora independiente, comprobar el papel efectivo y los demás supuestos aplicables. [LOPDGDD, art. 34.1.i](https://www.boe.es/buscar/act.php?id=BOE-A-2018-16673#a3-6) y [RGPD, art. 37](https://www.boe.es/buscar/doc.php?id=DOUE-L-2016-80807).

### Responsable y alcance

- Para cada servicio, identificar quién decide para qué y cómo se tratan los datos. Si la consultora decide sobre la cartera propia, documentar su condición de responsable. Si actúa por instrucciones de otra empresa, identificarla, comprobar el encargo y su alcance, incluida la devolución o supresión al terminar. Si deciden conjuntamente, examinar la corresponsabilidad. La etiqueta de agente en la aplicación no resuelve estas relaciones. [AEPD sobre responsables y encargados](https://www.aepd.es/preguntas-frecuentes/2-tus-obligaciones-como-responsable-del-tratamiento/8-responsable-y-encargado-del-tratamiento/FAQ-0251-como-se-si-soy-responsable-o-encargado) y [RGPD, arts. 4, 24, 26 y 28](https://www.boe.es/buscar/doc.php?id=DOUE-L-2016-80807).
- Distinguir al titular persona física, autónomo, representante de sociedad y persona de contacto. Confirmar el origen, el servicio solicitado, los destinatarios y el canal de información. En la recogida directa informar al obtener los datos. Si proceden de terceros, comprobar las excepciones y, cuando corresponda, informar en un plazo razonable máximo de un mes, antes si se comunica con la persona o se revelan los datos por primera vez. [RGPD, arts. 13 y 14](https://www.boe.es/buscar/doc.php?id=DOUE-L-2016-80807).
- El [formulario del comparador](../src/html/views/calculator.html) pide consentimiento explícito. El [control de cálculo](../src/js/views/calculator_view.ts) comprueba una casilla. El [esquema de la base](../src-tauri/src/db/schema.rs) no registra por finalidad quién consintió, el texto comunicado, la fecha y una retirada posterior. No asignar una autorización retroactiva a fichas antiguas ni a importaciones. Cuando se use consentimiento, debe poder acreditarse y retirarse con facilidad. [RGPD, arts. 6 y 7](https://www.boe.es/buscar/doc.php?id=DOUE-L-2016-80807).

#### Propuestas por tipo de trámite

Los ejemplos siguientes se aplican cuando la organización realiza esa actividad. El conjunto de datos de una fase no se exige para iniciar las demás.

**Texto propuesto para los trámites en los que bastan los datos.** «Por favor, indica únicamente los datos solicitados por escrito. Para este trámite no necesitamos una foto ni un escaneo de tu documento de identidad».

**Propuesta para la identificación.** Evitar que Comparetica pida una imagen del documento por defecto. Verificar el método de identificación aplicable a cada contratación. Si se recibe una copia, revisar qué datos son necesarios antes de conservarla o reenviarla. La AEPD recomienda evitar el envío del DNI por correo electrónico. [AEPD sobre la necesidad de la copia](https://www.aepd.es/preguntas-frecuentes/1-tus-derechos/3-identificacion-con-dni/FAQ-0115-es-necesario-proporcionar-una-copia-del-dni-para-realizar-una-contratacion), [AEPD sobre su envío](https://www.aepd.es/preguntas-frecuentes/1-tus-derechos/3-identificacion-con-dni/FAQ-0116-que-puedo-hacer-si-me-solicitan-una-copia-del-dni) y [Reglamento eléctrico, art. 13.ah](https://www.boe.es/buscar/act.php?id=BOE-A-2026-3212#a1-5).

**Alcance pendiente.** Distinguir la necesidad de un dato para tramitar el contrato de la necesidad de guardarlo en Comparetica. Revisar por separado la conservación de facturas, documentos de identidad y contratos de alquiler o compraventa. Identificar quién puede acceder a cada ubicación. Mantener estos requisitos separados de la comparativa inicial.

**Propuesta para revisar las copias.** Al cerrar el estudio, revisar qué datos siguen siendo necesarios y si se justifica conservar la factura completa en cada ubicación. El espacio disponible no permite determinar ese plazo. Distinguir la factura de suministro que aporta el cliente de los justificantes contables propios de la consultora. Antes de retirar documentos, comprobar las obligaciones concretas, las reclamaciones y el bloqueo aplicable. [RGPD, arts. 5.1.c, 5.1.e y 17](https://www.boe.es/buscar/doc.php?id=DOUE-L-2016-80807) y [LOPDGDD, art. 32](https://www.boe.es/buscar/act.php?id=BOE-A-2018-16673#a3-4).

Si se acepta la oferta, proponer una nueva revisión al formalizar el contrato. Además del mensaje recibido y la descarga local, revisar el canal de entrega utilizado.

- **Correo corporativo.** Comprobar si el mensaje de la carpeta de enviados conserva el adjunto.
- **Portal de contratación.** Identificar quién custodia el documento tras la subida y si la consultora conserva acceso o ha descargado algún justificante con datos personales.

Comprobar si algún trámite de activación o incidencia pendiente requiere aún la factura. Si se conserva alguna copia, anotar el motivo y la próxima revisión. Si se retira, registrar la actuación por ubicación sin adjuntar otra copia. Evitar que el cierre de la comparativa o la formalización del contrato activen un borrado automático o marquen como eliminados archivos externos.

**Propuesta para la solicitud de factura.** Permitir registrar por separado la fecha y el canal de cada paso sin adjuntar el documento. Por ejemplo, el agente podría anotar que pidió la factura por teléfono y que la recibió después por correo electrónico. Mantener el cálculo de la nueva comparativa como una acción separada.

**Propuesta para el radar de renovaciones.** Distinguir por suministro el aviso interno, la propuesta de seguimiento y la respuesta del cliente. Para nuevos acuerdos verbales, permitir que el agente anote la fecha, el alcance acordado y el vencimiento correspondiente. Distinguir la anotación del agente de una confirmación recibida del cliente por escrito. Si solo consta el vencimiento o la propuesta, dejar la respuesta sin registrar. Evitar que el aviso interno active por sí solo un contacto comercial o que la aceptación se dé por supuesta en fichas antiguas o en otros suministros.

**Registro propuesto para recomendaciones.** Anotar el origen de la indicación, la fecha, el medio y el alcance comunicado, sin copiar conversaciones completas. Distinguir el medio por el que llegó la recomendación del canal solicitado para contactar. Un WhatsApp de quien recomienda no debe activar por defecto el envío de mensajes a la persona recomendada. Si el alcance es dudoso, proponer que el cliente le facilite los datos de la consultora para que ella inicie el contacto.

**Propuesta para las recomendaciones.** Distinguir quién inició el contacto, de quién proceden los datos y qué canal se utilizó. Si el interesado se pone en contacto directamente, evitar pedir por defecto la identidad de quien recomendó el servicio. Si un tercero facilita el teléfono, prever el aviso de privacidad con el origen de los datos en la primera comunicación cuando proceda, respetando cualquier vencimiento anterior. Registrar por separado el alcance de la petición sin extenderlo automáticamente a otros canales o campañas. [RGPD, arts. 13 y 14](https://www.boe.es/buscar/doc.php?id=DOUE-L-2016-80807).

**Propuesta para la captación empresarial.** Distinguir la empresa de la persona de contacto. Si se aplica la presunción de interés legítimo del [art. 19.1 LOPDGDD](https://www.boe.es/buscar/act.php?id=BOE-A-2018-16673#a1-11), limitar los datos de la persona a los necesarios para localizarla profesionalmente y utilizarlos exclusivamente para relacionarse con la entidad en la que trabaja.

**Visitas domiciliarias.** Si una consultora contempla este canal, comprobar las condiciones aplicables a su actuación. La publicidad de las comercializadoras requiere que el destinatario haya pedido por iniciativa propia recibir información por esa vía. La contratación directa en el domicilio exige que el cliente haya solicitado expresamente la cita por iniciativa propia. [Ley 24/2013, art. 46.1.s y t](https://www.boe.es/buscar/act.php?id=BOE-A-2013-13645#a46) y [Ley 34/1998, art. 81.2.r y s](https://www.boe.es/buscar/act.php?id=BOE-A-1998-23284#a81).

#### Propuesta para solicitar ofertas personalizadas

1. **Informar al recoger los datos.** Facilitar la información de privacidad aplicable, incluida la identidad del responsable, los fines, la base jurídica, los destinatarios o sus categorías, la conservación y los derechos. Si se plantea una finalidad nueva, revisar su licitud e informar antes del nuevo uso. [RGPD, arts. 5, 6 y 12 a 14](https://www.boe.es/buscar/doc.php?id=DOUE-L-2016-80807).
2. **Empezar por la comparación interna.** Si basta con las tarifas cargadas, mantener el estudio en la consultora. Para una oferta externa, indicar qué compañías se consultarán, qué datos recibirán y para qué. Comprobar si bastan consumos y potencia. Justificar el CUPS por destinatario y omitir la factura completa si bastan datos concretos.
3. **Confirmar la petición y la base aplicable.** Proponer una confirmación específica del cliente antes de comunicar datos personales. Si la persona que sería parte del contrato pide esa oferta, valorar el art. 6.1.b solo para actuaciones objetivamente necesarias y según el papel de cada entidad. Cuando la base sea el consentimiento, debe ser libre, específico, informado, inequívoco, demostrable y fácil de retirar. Mantener disponible la comparación interna si se rechaza la consulta externa. [RGPD, arts. 4.11, 6 y 7](https://www.boe.es/buscar/doc.php?id=DOUE-L-2016-80807) y [guía del Comité Europeo de Protección de Datos](https://www.edpb.europa.eu/sme/be-compliant/process-personal-data-lawfully_es).
4. **Dejar constancia mínima.** Registrar fecha, canal, alcance de la petición, información facilitada y referencia a la prueba. Distinguir la petición de la comunicación efectiva y anotar qué categorías de datos recibió cada compañía. Evitar duplicar la factura o las conversaciones. Si falta justificación para la consulta externa, detener ese envío. No atribuir permisos a fichas antiguas ni deducirlos de la casilla general del comparador.
5. **Limitar el alcance.** La petición de precio no habilita por sí sola el cambio de compañía, la publicidad posterior ni el acceso a otras fuentes de consumo. En electricidad, si una comercializadora sin contrato vigente solicita al distribuidor la curva de carga, el distribuidor debe recabar el consentimiento expreso del consumidor para ese acceso. Distinguir este supuesto del envío de consumos de la factura. [Reglamento aprobado por RD 88/2026, art. 17.2](https://www.boe.es/buscar/act.php?id=BOE-A-2026-3212#a1-9).

**Caso de prueba propuesto.** Al solicitar dos ofertas para el mismo suministro, preparar por separado los datos de cada destinatario. Excluir el CUPS por defecto. Si la compañía A lo pide y se desconoce para qué, dejar en revisión la comunicación del CUPS a esa compañía. Si se justifica su necesidad y la comunicación, incluirlo solo en su solicitud. La compañía B puede recibir los consumos y las potencias que precisa sin esperar a que se resuelva la consulta de A.

**Pendiente de validar.** Revisar las instrucciones de cada comercializadora o solicitarle que precise para qué requiere el CUPS, si consulta otras fuentes y si puede cotizar sin ese dato. Registrar la referencia y fecha de la respuesta en privado. Distinguir el estudio previo, la tramitación con la compañía elegida y la liquidación de comisiones. Identificar quién decide el uso de los datos en cada etapa. Al describir una recomendación, diferenciar el ahorro máximo entre las tarifas estudiadas del ahorro de la oferta propuesta si difieren.

### Acceso multiusuario tras completar la versión local

**Estado actual verificado.** La [sesión local](../src-tauri/src/db/session.rs) desbloquea la base mediante una contraseña. El [listado de clientes](../src/js/data/clients.ts) admite filtrar por comercial de forma opcional. Los [comandos de base de datos](../src-tauri/src/commands/database.rs) operan sobre la sesión local. La asignación de una ficha a un agente no impone permisos individuales.

**Criterio de diseño.** Limitar los datos y las acciones a lo necesario para cada función, documentar las instrucciones de acceso y comprobar que las medidas funcionan. La organización debe evaluar los riesgos y mantener la confidencialidad. [RGPD, arts. 25, 29 y 32](https://www.boe.es/buscar/doc.php?id=DOUE-L-2016-80807) y [LOPDGDD, art. 5](https://www.boe.es/buscar/act.php?id=BOE-A-2018-16673#a5).

**Ejemplo de distribución de funciones para validar en esa fase.** Una empresa pequeña puede reunir varias tareas en una persona. Definir los permisos por operación y por cartera, con independencia del nombre del puesto.

- **Comercial.** Consultar y gestionar exclusivamente la cartera asignada. Al derivar una contratación, compartir con el personal administrativo los datos necesarios para tramitarla. Permitir al comercial consultar el estado sin exponer por defecto el IBAN o las copias de identidad.
- **Personal administrativo.** Acceder a los expedientes que deba tramitar y actualizar su estado. Separar estas funciones de la gestión de usuarios, permisos, copias de seguridad y exportaciones generales.
- **Dirección.** Configurar por tarea el alcance de la consulta y la exportación. Probar tanto la supervisión agregada como un expediente completo autorizado. Denegar el acceso a expedientes ajenos al ámbito autorizado.
- **Aplicación.** Usar cuentas individuales y un servicio central que compruebe en cada operación la identidad, la acción, la asignación del expediente y sus restricciones. Evitar distribuir la base completa entre los equipos. Registrar las acciones relevantes sin copiar documentos ni datos bancarios en los registros. Revisar permisos al reasignar una cartera o dar de baja a una persona. [Guía de seguridad del Comité Europeo de Protección de Datos](https://www.edpb.europa.eu/sme/be-compliant/secure-personal-data_es) y [guía de autorización de OWASP](https://cheatsheetseries.owasp.org/cheatsheets/Authorization_Cheat_Sheet.html).
- **Prueba de aceptación.** Con datos ficticios, verificar que dos comerciales no puedan consultar ni modificar la cartera del otro mediante búsquedas, acceso directo, renovaciones, informes, adjuntos o exportaciones. Comprobar el traspaso a tramitación, la retirada de acceso con una sesión abierta, el tratamiento de posibles copias locales y la protección de los datos bloqueados en todos los perfiles.

## 2. Matriz de tratamiento

Las bases de esta tabla son condicionales. Para cada fin se debe poder identificar la necesidad, la base aplicable y la evidencia. La existencia de un campo en el programa no justifica recogerlo. Los controles de acceso indicados son objetivos para la organización. Asignar un comercial a una ficha no crea credenciales o permisos individuales. [RGPD, arts. 5, 6, 25 y 32](https://www.boe.es/buscar/doc.php?id=DOUE-L-2016-80807).

| Datos y finalidad | Base y destinatarios que deben confirmarse | Inicio y criterio de cierre | Evidencia y excepción |
|---|---|---|---|
| 1. Oferta solicitada. Identificación, CUPS, dirección, consumo y contacto estrictamente necesarios. | Art. 6.1.b si la persona es parte y pide las medidas precontractuales. Para un contacto profesional, examinar art. 6.1.f y los límites del [art. 19 LOPDGDD](https://www.boe.es/buscar/act.php?id=BOE-A-2018-16673#a1-11). Equipo asignado. | Solicitud acreditada hasta la respuesta o cierre. Definir cuándo se considera abandonada. | Petición, origen y aviso entregado. Revisar la necesidad de exigir CIF o DNI para una mera simulación. No reutilizar la factura entera por conveniencia. |
| 2. Propuesta pendiente o rechazada. Resultado, fecha y motivo mínimo. | Necesidad para responder a la solicitud mientras siga abierta. Para seguimiento posterior, acreditar otro fin y su base. Evitar texto libre innecesario. | Separar emisión, respuesta y cierre real. Justificar cualquier periodo adicional. | Registrar si se conserva un justificante, existe reclamación o procede bloqueo. No mantener todo el expediente para estadísticas si bastan datos anónimos. |
| 3. Suministro, contratación y renovación. Fechas de servicio, condiciones y notas pertinentes. | Art. 6.1.b si es necesario para prestar el servicio al interesado. Si interviene la comercializadora, distinguir su papel del de la consultora. | Encargo o contrato hasta fin efectivo y liquidación de prestaciones. Registrar prórrogas. | Contrato e instrucciones sobre avisos. Un vencimiento previsto o una alerta del radar no prueban autorización para una nueva oferta. |
| 4. Aceptación, comisión, cobro y justificantes contables. | Art. 6.1.c solo para obligaciones identificadas. Delimitar lo imprescindible para reclamaciones y acreditar su base. Acceso contable o jurídico según finalidad. | Hecho inicial y vencimiento de cada obligación, con incidencias y revisión. | Referencia privada a factura, asiento, expediente o resolución. Delimitar qué parte de la propuesta forma parte de la prueba. |
| 5. Agentes, consultora, contactos y logotipos incluidos en informes. | Determinar relación laboral o profesional, obligación o interés legítimo ponderado. Acceso de administración y emisión. | Alta hasta fin de relación, sustitución o cambio de datos. Tratar el histórico por separado. | Conservar en el documento anterior solo lo exigible para acreditar su emisión. Revisar también ajustes y archivos heredados. |
| 6. Derechos, bloqueos y resguardos de titularidad. | Obligación jurídica concreta y responsabilidad demostrable. Personal autorizado para tramitar solicitudes. La reserva legal tiene acceso excepcional. | Desde la solicitud o incidencia. Revisar al resolverla y al terminar cada responsabilidad. | Constancia mínima de alcance, actuación y respuesta. Justificar el destino y el plazo de cualquier referencia destinada a evitar reintroducciones. |
| 7. CSV, PDF, borradores, adjuntos y temporales. | Finalidad y base del expediente original. Comprobar origen, destinatario y canal. Evaluar encargos con proveedores. | Desde la importación o generación hasta cancelación, entrega o cierre del proceso. | Retirada comprobable de temporales propios. Separar originales externos, buzones y copias en poder de destinatarios. Mantener solo las copias con finalidad vigente. |
| 8. Base, copias, claves de recuperación y soportes. | Continuidad del tratamiento autorizado y seguridad. Custodia limitada al personal de recuperación. | Creación y rotación documentadas por soporte. Revisar también al retirar equipos y cambiar de carpeta. | Inventario, prueba de restauración y conciliación de restricciones antes de volver al uso. Mantener las claves separadas del inventario y de las copias. |
| 9. Consultas de precios, actualización y fuentes tipográficas. | Identificar prestadores, metadatos técnicos necesarios, base, información al usuario y posibles transferencias internacionales. | En cada solicitud. Analizar por separado el registro del proveedor. | Verificar configuración, solicitudes reales y condiciones de cada servicio. No extrapolar los plazos locales al prestador. |

### Límites por finalidad y canal

- Una propuesta solicitada, un aviso pactado y la promoción de otras ofertas deben distinguirse. Para publicidad por correo u otro medio electrónico equivalente, comprobar solicitud o autorización previa, o todos los requisitos de la excepción para clientes previos. Ofrecer oposición sencilla y gratuita. La oposición a mercadotecnia directa detiene ese uso, incluidos los perfiles relacionados. [LSSI, art. 21](https://www.boe.es/buscar/act.php?id=BOE-A-2002-13758#a21) y [RGPD, art. 21](https://www.boe.es/buscar/doc.php?id=DOUE-L-2016-80807).
- Si se realizan llamadas comerciales, revisar la [Ley General de Telecomunicaciones, art. 66](https://www.boe.es/buscar/act.php?id=BOE-A-2022-10757). En electricidad, comprobar si se actúa como comercializador o en su nombre, el tipo de consumidor y las exigencias de llamada y prueba contractual que correspondan. Una comparación de precios por sí sola no acredita ese papel. No trasladar las obligaciones de electricidad al gas sin verificar la norma y el servicio. [Reglamento aprobado por RD 88/2026, art. 13, letras y y ah](https://www.boe.es/buscar/act.php?id=BOE-A-2026-3212#a1-5).
- Para documentación empresarial comprendida en el [art. 30 del Código de Comercio](https://www.boe.es/buscar/act.php?id=BOE-A-1885-6627#art30), los seis años se cuentan desde el último asiento en los libros, con las salvedades de la normativa aplicable. La [Ley General Tributaria, arts. 66 a 70](https://www.boe.es/buscar/act.php?id=BOE-A-2003-23186) distingue derechos sujetos a prescripción, reglas de cómputo, interrupciones y obligaciones formales. Evitar una caducidad general de cuatro o seis años para toda la cartera. Identificar con asesoría los documentos y las fechas que corresponden a cada caso.

## 3. Procedimiento propuesto para derechos y accesos extraordinarios

**Para validar con el responsable.** No se ha identificado en la aplicación un expediente completo de derechos. Usar un registro privado con control de acceso y una referencia interna. En este repositorio público solo deben figurar criterios generales y ejemplos ficticios. El canal de atención, el responsable de cada fase, su sustituto, los destinatarios y el plazo de conservación de la prueba deben definirse para cada organización.

1. **Recibir y registrar.** Anotar fecha, canal, alcance, responsable y fecha límite. Facilitar un canal accesible sin rechazar una petición solo por el medio utilizado. Si se actúa por encargo, remitirla al responsable y asistirle de acuerdo con las instrucciones. Comprobar la identidad y, si procede, la representación. Ante dudas razonables, pedir solo la información adicional necesaria. Evitar adjuntar copias completas de identificaciones por rutina. [AEPD, ejercicio de derechos](https://www.aepd.es/derechos-y-deberes/ejerce-tus-derechos) y [RGPD, arts. 12 y 28](https://www.boe.es/buscar/doc.php?id=DOUE-L-2016-80807).
2. **Localizar y delimitar.** Utilizar los identificadores verificados de titular, contrato y estudio. Revisar resguardos, cambios de titular, homónimos, contactos anteriores y documentos que mencionen a terceros. Incluir CRM, gestoría, distribuidora o comercializadora, CSV, PDF, buzones, soportes y copias cuando correspondan. Una búsqueda ordinaria vacía no demuestra que los datos hayan desaparecido.
3. **Resolver por finalidad.** Aplicar la tabla siguiente a cada dato. Registrar base, excepciones, motivo de la actuación, destino y fecha de revisión. Si falta evidencia, impedir el uso afectado y la destrucción irreversible mientras se resuelve. Asignar revisión con fecha, persona responsable y escalado. El plazo de respuesta sigue corriendo.
4. **Comunicar y responder.** Notificar rectificación, supresión o limitación a los destinatarios cuando corresponda, salvo imposibilidad o esfuerzo desproporcionado documentado. Informar al interesado de esos destinatarios si lo solicita. Responder por canal seguro, sin dilación y en general dentro de un mes desde la recepción. Si la complejidad o el número de solicitudes lo hacen necesario, se puede ampliar hasta dos meses adicionales informando dentro del primer mes y explicando el motivo. Si no se atiende, comunicar las razones y vías de reclamación y recurso en plazo. [RGPD, arts. 12 y 19](https://www.boe.es/buscar/doc.php?id=DOUE-L-2016-80807).
5. **Comprobar el resultado.** Registrar fecha y evidencia mínima de ejecución y comunicación. Comprobar que una importación o restauración no repone el dato antiguo ni reactiva el contacto. Concretar qué hace el encargado al concluir su prestación y cómo lo acredita. Eliminar las evidencias auxiliares cuando dejen de ser necesarias.

| Petición o incidencia | Acción y comprobación |
|---|---|
| Acceso | Confirmar tratamiento, entregar la información exigible y copia de los datos de la persona de forma inteligible. Revisar los derechos de terceros. Evitar entregar una base completa o abrir el acceso comercial a datos reservados. |
| Portabilidad | Comprobar que se trata de datos facilitados por la persona en un tratamiento automatizado basado en contrato o consentimiento. Entregar formato estructurado, usual y legible por máquina, o transmitir si procede y es técnicamente posible. |
| Rectificación | Corregir el dato operativo, controlar los documentos derivados y delimitar el dato anterior sujeto a bloqueo. Evitar que una importación o copia lo reintroduzca. |
| Retirada de consentimiento | Interrumpir el fin sustentado en ese consentimiento. Registrar la retirada y examinar qué dato sigue siendo necesario para otra finalidad acreditada. |
| Oposición | Para promoción directa detener ese uso. Si la oposición se refiere a interés legítimo u otra base sujeta a oposición, evaluar los motivos y excepciones del artículo 21. Conservar únicamente la referencia de exclusión que se justifique por separado. |
| Limitación | Marcar el alcance, reservar los datos y permitir solo los usos excepcionales del artículo 18. Comprobar la causa de levantamiento e informar a la persona antes de levantarla. |
| Supresión | Evaluar el motivo y las excepciones del artículo 17, incluidas obligaciones concretas o reclamaciones. Retirar el uso que haya terminado. Distinguir conservación necesaria, bloqueo legal y destrucción final. Verificar los efectos sobre contratos y puntos vinculados antes de actuar. |
| Decisión automatizada | Determinar si hay una decisión exclusivamente automatizada con efectos jurídicos o similares significativos. La etiqueta de rechazo por scoring en el historial no acredita por sí sola quién decide ni cómo. Identificar la entidad decisora y comprobar la aplicación del artículo 22 y sus garantías. |

Criterios de la tabla basados en el [RGPD, arts. 7 y 15 a 22](https://www.boe.es/buscar/doc.php?id=DOUE-L-2016-80807) y la [LOPDGDD, arts. 12 a 18 y 32](https://www.boe.es/buscar/act.php?id=BOE-A-2018-16673).

### Cauce reservado para un dato bloqueado

Cuando procede la rectificación o supresión, el artículo 32 impone el bloqueo en los términos que establece. El acceso ordinario, incluida la visualización, debe quedar impedido. La reserva dura el plazo de prescripción de las posibles responsabilidades derivadas del tratamiento. Al concluirlo procede la destrucción. Revisar por separado los supuestos de copia segura y las excepciones que puedan fijar las autoridades competentes. Una copia de seguridad rutinaria no acredita por sí sola los requisitos de una copia de bloqueo. [LOPDGDD, art. 32](https://www.boe.es/buscar/act.php?id=BOE-A-2018-16673#a3-4).

| Fase | Comprobación exigida en el procedimiento propuesto |
|---|---|
| Entrada | Autenticar el requerimiento por un canal independiente. Verificar competencia, causa, alcance, expediente, plazo y destinatario. Revisar si lo solicita un juez, tribunal, Ministerio Fiscal o administración competente, incluida la autoridad de protección de datos, para la exigencia de responsabilidades del tratamiento. |
| Decisión | Ante solicitud comercial, petición informal, competencia dudosa o finalidad incompatible, no abrir la reserva. Escalar al responsable y documentar la resolución. Una persona administradora o un agente no adquieren acceso por su cargo. |
| Entrega | Solo ante habilitación acreditada, preparar los datos estrictamente requeridos por una vía restringida, preservar la integridad y comprobar el receptor y el canal. No devolver la ficha a activa ni habilitar una descarga general del certificado. |
| Cierre | Registrar referencia, alcance, fundamento, autorizante, fecha, destino y resultado sin copiar el contenido al registro de control. Retirar los temporales y revisar vencimientos e incidencias. Comprobar la destrucción por soporte y evitar reapariciones en restauraciones. |

La cuenta de acceso a Comparetica y el [bloqueo de vistas](../src/js/views/clients/block.ts) no constituyen por sí solos este procedimiento. Hasta definirlo, cualquier petición excepcional requiere gestión del responsable por una vía autorizada fuera de la operativa comercial.

## 4. Diferencias comprobadas y pruebas para la siguiente fase

En el código actual, [el arranque](../src/js/app.ts) ejecuta la [limpieza](../src/js/data/maintenance.ts) antes de que [Clientes](../src/js/views/clients.ts) revise la inactividad. Son dos decisiones independientes. Cambiar su orden no basta para resolver sus discrepancias.

Se ejecutaron cuatro ensayos de diagnóstico sobre el código de la rama. Para reproducirlos, iniciar cada caso con [SQLite en memoria y el esquema nativo](../test-support/sqlite.ts), una ficha ficticia activa sin marcas ni contratos salvo indicación y las operaciones de [acceso a datos](../src/js/db.ts). Los resultados describen la versión examinada. No fijan por sí mismos la política futura.

| Escenario | Resultado reproducido | Decisión o prueba de aceptación para 15.3.5 |
|---|---|---|
| A. Ficha de 400 días sin historial. Establecer `mesesNuevo=24` y `diasVencimiento=30`. Evaluar actividad y purga en esa ficha. | La revisión de actividad dejó la ficha activa. La purga la borró pese a que no habían pasado los 720 días configurados. | Resolver la contradicción sin convertir la configuración comercial en base de conservación. No destruir solo por antigüedad ni prolongar un uso sin fin vigente. Probar los dos lados de 365 y 720 días. |
| B. Estudio emitido hace 380 días y rechazado ayer. Purgar y después confirmar la eliminación manual en Historial. | La limpieza lo conservó y la operación manual lo retiró físicamente sin crear una reserva separada. La ficha permaneció activa. | Mantener la posibilidad de retirada manual antes de 365 días. Distinguir retirada, bloqueo y destrucción también al borrar la ficha completa. Exigir una decisión acreditada por cada dato afectado. |
| C. Bloquear con fecha 15/01/2025 y sin fecha final expresa. | Se calculó el 15/01/2031 sin consultar el último asiento ni la causa de responsabilidad. La ficha quedó oculta. | No usar el aniversario como autorización para destruir. Mantener la restricción y revisar los registros antiguos sin deducir una causa o un vencimiento que no consten. |
| D. Dos fichas de ocho años con bloqueo registrado hace siete y finalizado hace uno. Solo una tiene una comparativa aceptada. | La purga borró la primera y mantuvo la segunda con su aceptada. Ambas quedaron fuera de las consultas ordinarias. | Exigir evidencia antes de destruir y programar la revisión de las aceptadas. Verificar varias obligaciones, prórrogas, incidencias, comprobantes fuera de la aplicación y ausencia de reactivación automática. |

### Cómo interpretar los plazos del código actual

- [Actividad comercial](../src/js/data/clients.ts). Sin contrato ni aceptada, se cuentan meses de 30 días desde el alta o la emisión más reciente, incluida una rechazada. Con aceptada y sin contrato se consideran 365 días más margen desde la última emisión aceptada. Con contratos, se comprueban vencimientos y actividad reciente. Los valores iniciales son tres meses y 30 días de margen. Fechas de contrato dudosas y resguardos impiden desactivar automáticamente. [Ajustes](../src/js/domain/settings.ts) y [fechas de contratos](../src/js/data/contract_dates.ts).
- [Propuestas](../src/js/data/comparison_retention.ts). La purga exige más de 365 días desde la emisión para pendientes y antiguos estados nulos compatibles, o desde el rechazo acreditado. Hay comprobaciones adicionales de fechas, indicios contractuales o de cobro, titular y bloqueo. Las aceptadas tienen una señal de revisión a los seis años de la emisión. No se eliminan por edad. El aviso no restringe por sí mismo el acceso a una aceptada antigua.
- [Ficha y vínculos](../src/js/data/client_deletion.ts). Al purgar se exige más de 365 días desde el alta y ausencia de historial conservado, con protección de contratos, resguardos y bloqueos según sus reglas. En un borrado manual la confirmación comprueba otra vez los vínculos. La aplicación no conoce causas externas. No confundir la supresión de un interesado con vaciar la instalación.
- [Uso ordinario](../src/js/data/client_access.ts). Un bloqueo, un estado dudoso o marcas de bloqueo residuales impiden el acceso habitual. Una fecha de fin vencida no habilita por sí misma la reactivación. Esta protección no sustituye un registro de derechos ni la revisión por finalidad de una ficha activa.

### Casos adicionales que debe poder resolver el diseño

| Situación | Resultado esperado antes de permitir el uso o la destrucción |
|---|---|
| Se solicita una simulación sin aceptar promociones. | Resolver la petición bajo la base acreditada. No heredar autorización de marketing ni exigirla para el servicio. |
| Una persona se opone a publicidad y mantiene un contrato. | Detener publicidad por los canales afectados, preservar la atención necesaria y comprobar que el CSV o la restauración no revierten la oposición. |
| Se rectifica el correo mientras se genera un informe. | Invalidar el borrador anterior, resolver el destino del dato corregido y documentar las comunicaciones aplicables. Impedir que el dato antiguo se copie a otra ficha. |
| Hay una factura y una reclamación con cierres distintos. | Retirar usos innecesarios. Evaluar por separado obligación y prueba mínima. Si una causa sigue vigente, preservar solo la parte afectada. |
| Se solicita levantar una limitación o consultar una reserva. | Verificar causa, autoridad, alcance y constancia. Probar una solicitud válida y otra improcedente. No reactivar comercialmente por pasar la fecha. |
| El sistema solo dispone de una fecha de bloqueo histórica. | No inventar el fundamento ni una autorización de destrucción. Asignar revisión con vencimiento y seguimiento. |
| El sistema solo dispone del nombre comercial de una empresa. | Evitar asociar por nombre los representantes o titulares y evitar divulgar información de terceros en la respuesta. |

## 5. Qué queda fuera de Comparetica

Aplicar este inventario a los soportes y canales que realmente use cada organización. Cuando el cliente entregue un documento directamente a otra entidad, evitar pedir una segunda copia para completar una ficha.

| Ubicación | Control a cargo de la organización | Seguimiento |
|---|---|---|
| Solicitud original, formularios, consentimiento, encargo y avisos | Conservar la versión informada, origen, fecha, finalidad, destinatarios e instrucciones que correspondan. Una importación no acredita la licitud de la fuente. | Verificar antes de usar la ficha y ante cambios de finalidad. |
| Contabilidad, gestoría, comercializadora y reclamaciones | Identificar depósito del original, norma o finalidad, responsable, fecha que inicia el cómputo, incidencias y cierre. Guardar una referencia acotada en vez de copiar el expediente a notas. | Revisión al inicio, modificación y cierre de cada obligación. |
| Facturas de suministro aportadas por el cliente | Revisar el canal de recepción, las descargas y los envíos si los hubo. El borrado de la comparativa en Comparetica no acredita que se hayan retirado estos archivos. | Verificar si hacen falta para tramitar el contrato y quién revisa cada copia. |
| Copias de documentos de identidad | Comprobar si se obtuvo una imagen y dónde se conserva. Evitar duplicarla al registrar la revisión. | Evaluar cada ubicación tras extraer los datos y comprobar si el trámite requiere conservar la copia. |
| IBAN para la contratación | Identificar si la consultora interviene en la recogida o transmisión y qué entidades conservan acceso. Documentar las ubicaciones sin reproducir el número. | Definir el criterio de conservación y quién revisa cada ubicación. |
| Identificadores y datos de contacto para la contratación | Verificar qué datos recibe y conserva cada entidad. | Identificar el canal y las copias que quedan al terminar el trámite. |
| Justificante de cambio de titular | Comprobar qué documento o extracto se necesita, a quién se entrega y si contiene datos de otras personas. | Revisar por separado los originales, extractos y copias enviadas. |
| [Importación](../src/js/csv_importer.ts), [informes](../src/js/views/history/reports.ts), descargas y correo | Revisar CSV originales, exportaciones, destinatarios, buzones y carpetas sincronizadas. El [borrador nativo](../src-tauri/src/commands/files.rs) genera un archivo temporal con adjunto. Comprobar su retirada sin interferir con el cliente de correo. | Inventariar responsables y ciclos. Verificar cancelación y salida en 15.3.6. |
| [Copias automáticas](../src-tauri/src/commands/backups.rs), manuales, carpetas anteriores, soportes externos y archivos del sistema | La [rotación configurable](../src-tauri/src/commands/backup_config.rs) admite de 1 a 365 días, con 7 por defecto. Se aplica a las automáticas reconocidas tras una copia correcta en la carpeta activa. Revisar por separado las demás. | Antes de devolver acceso tras restaurar, conciliar los cambios posteriores a la copia. Si no pueden verificarse, aislar la recuperación hasta revisarla. Ensayo pendiente en 15.3.6. |
| Servicios externos | La [consulta a REE](../src/js/views/home.ts) usa fechas. El [actualizador](../src/js/views/updates.ts) consulta el [catálogo de GitHub](../src-tauri/tauri.conf.json). Además, la [hoja de estilos](../src/styles/main.css) importa dos familias de Google Fonts. Se comprobó que la referencia remota permanece en el CSS compilado. | La revisión estática no acredita qué peticiones se realizaron en un equipo concreto ni cuánto conserva cada proveedor. Valorar servir las fuentes localmente. Si siguen siendo externas, verificar metadatos, destinatarios y condiciones antes de informar. |

### Ficha para validar una decisión fuera del repositorio

Completar una copia privada por finalidad y por contexto de servicio. Registrar referencias y roles donde basten. Mantener fuera de GitHub datos personales, contratos, pruebas, identificadores de clientes, contraseñas y ubicaciones internas.

| Campo que debe quedar documentado | Comprobación antes de cerrar |
|---|---|
| Servicio, ámbito y responsable | Quién decide, quién ejecuta, destinatarios, encargos y funciones autorizadas. |
| Datos, origen y fin | Qué se necesita, para qué, de dónde procede, cuándo se informó y qué datos se descartan. |
| Base y evidencia | Norma y supuesto concretos, solicitud, contrato, consentimiento o ponderación según proceda. Referencia privada a la prueba. |
| Ciclo | Hecho inicial y prueba de su fecha, fin del uso, plazo o criterio justificable, calendario, revisiones y persona encargada de resolver faltas de evidencia. |
| Excepciones y derechos | Qué impide usar o destruir, alcance, comunicaciones, autorizante, incidencias, levantamiento y nuevo vencimiento cuando proceda. |
| Destino final | Acción por dato y soporte, tratamiento de copias, prueba de ejecución y prevención de reapariciones. |
| Aprobación | Decisión, fecha, alcance, función autorizante, revisión siguiente y motivo para reabrirla. Dejar expresamente pendiente cualquier extremo no acreditado. |

## 6. Condiciones para cerrar la validación

**Diseño del producto en 15.3.4**

- [x] Definir el alcance general y distinguir las garantías comunes de los criterios que valida cada organización.
- [x] Documentar las nueve categorías, las operaciones sujetas a restricciones, la gestión de derechos y los límites sobre copias externas.
- [x] Proponer la respuesta ante los [cuatro escenarios reproducidos](#4-diferencias-comprobadas-y-pruebas-para-la-siguiente-fase) y los casos ficticios que se indican a continuación. Pendiente de implementación y pruebas.
- [ ] Validar la propuesta de conservación y borrado antes de iniciar 15.3.5. La aprobación del diseño no sustituye la validación jurídica de la actividad concreta.

**Propuesta para los escenarios A a D**

- **A · Ficha sin historial.** La antigüedad puede iniciar una revisión. Antes de destruir, comprobar la finalidad vigente, la inactividad y las obligaciones pendientes. Si las reglas discrepan, suspender la purga de esa ficha y explicar la discrepancia.
- **B · Rechazo reciente.** Permitir solicitar la retirada anticipada. Evaluar los datos afectados y distinguir el fin de uso, la conservación justificada, el bloqueo cuando proceda y la destrucción al finalizar las responsabilidades. La confirmación del usuario no basta para destruir.
- **C · Bloqueo con fecha automática.** Exigir una causa y un criterio de vencimiento verificables. Mantener la restricción de los registros antiguos dudosos y revisar su fecha. No aplicar seis años a todos por defecto.
- **D · Bloqueo vencido con o sin aceptación.** Revisar por separado las obligaciones vigentes y los datos que cubren. Proteger las aceptadas y su titular durante la revisión. Al terminar el último plazo aplicable, ejecutar la destrucción que corresponda sin reactivar la ficha ni mantenerla indefinidamente por la mera aceptación.

**Pruebas propuestas con organizaciones ficticias**

1. Un asesor prepara una simulación con precios y consumo. Debe poder hacerlo sin iniciar una contratación, pedir datos bancarios o habilitar publicidad.
2. Una agencia tramita un contrato por encargo. Debe limitar los datos a la compañía elegida y distinguir la custodia externa de la local. Una autorización para luz no se extiende a gas.
3. Una consultora combina ambas actividades. Un cliente se opone a publicidad y mantiene un servicio contratado. La revisión pactada sigue su propio criterio. Comprobar que los informes y la restauración respetan las restricciones de cada finalidad.

**Validación de cada organización antes de utilizar las funciones afectadas**

La [ficha de validación privada](#ficha-para-validar-una-decisión-fuera-del-repositorio) permite documentar bases, origen, canales, datos necesarios, destinatarios, plazos, excepciones, atención de derechos, accesos extraordinarios y custodia de copias. Cada organización determina las personas responsables y las pruebas de cierre de sus obligaciones. Estas decisiones se validan en su contexto y no obligan a conocer los procedimientos de todas las consultoras para diseñar el producto.

**Después de la validación.** En 15.3.5 trasladar a código solo las decisiones aprobadas, con pruebas sobre bases antiguas y cambios concurrentes. En 15.3.6 ensayar la recuperación y la retirada de archivos con datos ficticios. En 15.3.7 cotejar la wiki, [Información legal](../src/html/views/settings/legal.html), el [README](../README.md), los diálogos y los documentos con el comportamiento final. Corregir particularmente las afirmaciones de plazos fijos, garantías universales, certificado disponible y lista de conexiones externas. En esta fase ninguno de esos textos se ha publicado ni modificado.

## Anexo de referencia

Estas respuestas documentan un ejemplo de trabajo y preferencias de una organización. Sirven para detectar riesgos y preparar pruebas. No establecen requisitos de acceso, canales, datos obligatorios ni plazos de conservación para las demás consultoras. La validación del producto se rige por los [criterios generales](#criterios-generales-del-producto).

**Pregunta 1 · Modelo de actividad confirmado.** La consultora actúa como agente de varias comercializadoras y tramita contratos en su nombre. Revisa la factura del cliente y compara las ofertas de esas compañías. Al recomendar una oferta valora el ahorro para el cliente y la comisión para la consultora. La comercializadora paga la comisión por cada contrato formalizado y activado.

**Pregunta 2 · Uso de la factura antes de elegir una oferta.** Habitualmente la consultora calcula la comparativa en Comparetica con las tarifas ya cargadas, sin facilitar datos del cliente a las comercializadoras. Para solicitar una oferta personalizada puede comunicar consumos, potencia y CUPS a las comercializadoras consultadas. No se ha indicado que se envíe la factura completa.

El CUPS identifica el punto de suministro. Cuando los datos permiten identificar a una persona física, incluso indirectamente, tratarlos como datos personales aunque se omita el nombre. [RGPD, art. 4.1 y considerando 26](https://www.boe.es/buscar/doc.php?id=DOUE-L-2016-80807).

**Pregunta 3 · Práctica actual y objetivo.** La consultora interpreta la petición de una comparativa y la entrega de la factura como autorización para gestionar ofertas personalizadas. Quiere que Comparetica le ayude a cumplir las obligaciones aplicables. Esta respuesta describe la práctica actual. Por sí sola no acredita qué se explicó o solicitó en un caso concreto.

**Pregunta 4 · Datos solicitados por cada comercializadora.** Algunas comercializadoras solicitan el CUPS para preparar una oferta personalizada. A otras les bastan los consumos y las potencias contratadas.

**Pregunta 5 · Uso del CUPS pendiente de verificar.** La consultora conoce los datos que le pide cada compañía para preparar la oferta. Desconoce para qué utiliza el CUPS cada una de las que lo solicitan. No se ha confirmado que consulten el SIPS, el historial de consumo ni ninguna otra fuente.

**Pregunta 6 · Captación.** Las dos vías principales son las recomendaciones de clientes y las visitas presenciales del equipo comercial.

**Pregunta 7 · Visitas presenciales.** La consultora visita exclusivamente a empresas y nunca a particulares. Esta precisión se limita a las visitas.

**Pregunta 8 · Recomendaciones.** Habitualmente el cliente facilita los datos de la consultora a la persona interesada y esta inicia el contacto. En ocasiones el cliente pide permiso a la persona recomendada y facilita su teléfono a la consultora para que la contacte. Los canales utilizados son teléfono, WhatsApp y correo electrónico.

**Pregunta 9 · Permiso comunicado por un tercero.** Cuando el cliente facilita el teléfono de otra persona, normalmente indica de palabra o por WhatsApp que se puede contactar con ella. En ambos casos la indicación procede de quien recomienda. No consta una confirmación directa de la persona recomendada en esta etapa.

**Pregunta 10 · Seguimiento antes del vencimiento.** Al contratar, la consultora suele explicar verbalmente al cliente que se pondrá en contacto con él antes de que venza el contrato para revisar las condiciones y buscar una oferta mejor.

**Pregunta 11 · Respuesta del cliente.** Habitualmente el cliente acepta expresamente de palabra que se le avise antes del vencimiento y se revisen sus condiciones.

**Pregunta 12 · Constancia del acuerdo.** Actualmente el acuerdo queda de palabra. La consultora no guarda un registro de la aceptación.

**Pregunta 13 · Inicio de la revisión.** Al acercarse el vencimiento, la consultora suele contactar primero con el cliente para solicitarle una factura actualizada con la que preparar una nueva comparativa.

**Pregunta 14 · Canales de solicitud y recepción.** Según el cliente, la consultora solicita la factura actualizada por teléfono, WhatsApp o correo electrónico. El documento llega por WhatsApp o correo electrónico. Los canales de solicitud y recepción pueden ser distintos.

**Pregunta 15 · Copias de la factura.** Tras preparar la comparativa, la factura suele permanecer en el correo o la conversación de WhatsApp por la que llegó. La consultora también descarga una copia y la guarda en una carpeta del ordenador.

**Pregunta 16 · Conservación actual.** La consultora conserva las facturas sin plazo definido, tanto en el canal de recepción como en el ordenador. Cuando falta espacio, elimina facturas antiguas.

**Pregunta 17 · Uso después de la comparativa.** Si el cliente acepta la oferta, la consultora utiliza la factura para formalizar el contrato. Después suele conservarla por precaución, aunque normalmente no vuelve a utilizarla.

**Pregunta 18 · Entrega para la contratación.** Al formalizar el contrato, la consultora suele enviar la factura completa a la comercializadora elegida. Distinguir esta entrega de la solicitud previa de precios personalizados descrita en la pregunta 2.

**Pregunta 19 · Canal de entrega.** La consultora suele enviar la factura por correo electrónico corporativo. Algunas comercializadoras pueden solicitar que se suba a su portal de contratación.

**Pregunta 20 · Datos y documentos para contratar.** Además de la factura, la consultora identifica como datos habituales el identificador fiscal de la empresa (CIF), el NIF o NIE, el IBAN, el correo electrónico y el teléfono móvil. En caso de cambio de titular se solicita además el contrato de alquiler o el de compraventa, según corresponda.

**Pregunta 21 · Identificación.** El formato varía según el cliente. Algunos comunican los datos de identificación por escrito y otros envían una fotocopia o un escaneo de ambas caras del documento.

**Pregunta 22 · Origen de la copia.** La consultora suele pedir únicamente los datos de identificación. Algunos clientes envían por comodidad una copia del documento por iniciativa propia.

**Pregunta 23 · Destino de la copia de identidad.** Tras extraer los datos, la consultora suele conservar la copia en el correo electrónico o la conversación de WhatsApp de recepción. También la descarga y guarda en una carpeta del ordenador.

**Pregunta 24 · Recepción del IBAN.** Para tramitar el contrato, el cliente suele facilitar el IBAN por escrito en un mensaje de WhatsApp o en un correo electrónico.

**Pregunta 25 · Ubicaciones del IBAN tras la contratación.** El IBAN suele quedar en el mensaje de WhatsApp o correo recibido del cliente y en el correo enviado a la comercializadora. En algunos casos también puede figurar en el portal de contratación de la comercializadora.

**Pregunta 26 · Cambio de titular.** El cliente suele entregar a la consultora el contrato de alquiler o compraventa completo.

**Pregunta 27 · Envío del justificante.** Según la aclaración del equipo que tramita los cambios de titular, la consultora suele enviar a la comercializadora únicamente la página del contrato de alquiler o compraventa necesaria para el trámite.

**Pregunta 28 · Alcance del requisito.** Una página suele bastar en la práctica. Quedan por verificar las posibles excepciones de cada comercializadora antes de establecer una regla común.

**Pregunta 29 · Copias del contrato completo.** Tras enviar la página necesaria, el contrato de alquiler o compraventa completo suele permanecer en el correo electrónico o la conversación de WhatsApp por la que llegó. La consultora también guarda una copia completa en una carpeta del ordenador.

**Pregunta 30 · Acceso actual al equipo.** Solo el administrativo y el responsable de la empresa tienen acceso al ordenador donde se guardan los documentos de clientes. Revisar por separado el acceso a Comparetica, al correo, a WhatsApp, a las copias de seguridad y a los portales externos.

**Pregunta 31 · Sesión de Windows.** El administrativo trabaja habitualmente en el ordenador. El responsable de la empresa lo revisa de forma ocasional. Ambos usan la misma cuenta y contraseña de Windows.

**Pregunta 32 · Situación de la aplicación.** La consultora todavía no utiliza Comparetica en producción. Está definiendo cómo trabajará con la aplicación. El uso compartido del equipo no determina los futuros permisos de la aplicación.

**Pregunta 33 · Primera etapa en producción.** Hasta disponer de la versión multiusuario, solo el administrativo utilizará Comparetica. Facilitará a dirección los informes que necesite. El acuerdo se refiere al uso de la aplicación y no modifica por sí mismo el acceso a los archivos externos.

**Pregunta 34 · Informes.** Para este caso se solicita un informe con la información completa de cada cliente y sus contratos (opción F). El administrativo lo prepararía para dirección. Este caso sirve para probar el máximo nivel de detalle con los controles de finalidad, destinatario y restricciones del expediente. Otras consultoras pueden necesitar únicamente cifras agregadas.

**Recomendación para el equipo actual.** La cuenta compartida dificulta atribuir las actuaciones a cada persona. Si el responsable necesita acceder por su cuenta, valorar una cuenta individual con permisos limitados a su función. [Guía del Comité Europeo de Protección de Datos sobre identificación y permisos](https://www.edpb.europa.eu/sme/be-compliant/secure-personal-data_es).

La aplicación instalada [abre la base local](../src-tauri/src/lib.rs) en la [carpeta de datos del perfil de Windows](../README.md#datos-de-desarrollo-en-windows). Una cuenta nueva no accede automáticamente a la cartera del perfil actual. Evitar duplicar la base o compartir su carpeta para facilitar informes.

**Objetivo posterior a la versión local.** Una vez terminadas las funciones locales, se quiere instalar Comparetica en los equipos de los comerciales. Cada comercial accedería únicamente a sus clientes. El personal administrativo tramitaría las contrataciones con las comercializadoras. La [propuesta de acceso multiusuario](#acceso-multiusuario-tras-completar-la-versión-local) queda para una fase propia.
