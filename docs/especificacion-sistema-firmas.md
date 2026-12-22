# Imsspira · Sistema de firma de documentos — Especificación v3.3

Actualizado: 19 de noviembre de 2026. Estado: borrador para construir el MVP. Las decisiones de negocio están confirmadas por el equipo; los puntos legales requieren validación de un abogado.

Cambios de la v3.3: la **base de datos, la autenticación del panel y los archivos privados pasan a Supabase** (plan Pro); la aplicación sigue en Vercel. La v3.2 fijó la paleta digital con **los valores del manual de marca** (azul #0F1B4C, verde #518F22, gris #858585). La v3.1 agregó la identidad visual completa; la v3 trajo el hospedaje en **Vercel**, permisos confirmados (solo el admin desmarca "Pagado") y el rango de $30,000. Se mantienen: código abierto y bajo costo, CURP/NSS visibles con copiar, contraseña de AFORE opcional con estado, y cláusulas legales en un JSON versionado.

## 1. Objetivo

Que cada cliente reciba un enlace único (enviado por WhatsApp) y, desde su celular, verifique su identidad, revise sus datos, acepte los honorarios y firme los dos documentos del trámite de retiro por desempleo. Los asesores generan y dan seguimiento desde un panel interno. Volumen esperado: ~100 trámites al mes.

## 2. Decisiones confirmadas

| Tema | Decisión |
|---|---|
| Envío del enlace | **Manual** desde el panel: botón "Abrir en WhatsApp" (`wa.me`) con el mensaje prellenado y "Marcar como enviada". Sin API de pago por ahora |
| Verificación de identidad | Foto de INE (frente y reverso) con validación propia de legibilidad, nombre y CURP, más selfie con prueba de vida comparada contra la foto de la INE. **Sin OTP** |
| Hospedaje | **Vercel (plan Pro)** para la aplicación + **Supabase (plan Pro)** para la base de datos, la autenticación del panel y los archivos privados (ver §8) |
| Costos / tecnología | Código abierto y lo menos costoso posible; sin pago por trámite |
| Monto de honorarios | Lo captura el asesor **al generar el enlace**; la cantidad en letra es automática; queda bloqueado |
| Tabla de honorarios | Un retiro de **$30,000 o más paga $9,000** |
| Aceptación | Casilla de aceptación + **video de aceptación** (el cliente lee el monto) |
| Ciudad del contrato | Fija: Guadalajara, Jalisco |
| Contraseña de AFORE | **Opcional**: el asesor puede registrarla al autollenar; el documento solo muestra un **estado** (✔ registrada / — pendiente), nunca el valor (ver §9) |
| CURP y NSS en el panel | Visibles, con botón de **copiar** (ver §3) |
| Cláusulas legales | Parámetros en un **JSON versionado** y modificable (ver §11) |
| Usuarios del panel | 5 asesores + 1 administrador, todos con MFA |
| Visibilidad | Todos los asesores ven todos los trámites (trazabilidad) |
| Cancelar / regenerar enlace | Cualquier asesor, con registro |
| Desmarcar "Pagado" | **Solo el administrador** |
| Plantilla de documentos | Plantillas fijas autollenadas (no PDFs arbitrarios) |
| Identidad visual | Paleta del manual de marca y tipografías de la marca (ver §10) |

## 3. Panel interno

**Columnas de la lista de trámites:** Folio · Cliente · CURP (con copiar) · NSS (con copiar) · Estado · **Creado por** (+ fecha) · **Modificado por** (+ fecha) · **Pagado** (sí/no, interruptor) · Acciones.

- **CURP y NSS se muestran completos** en la lista y en el detalle, cada uno con un botón de **copiar al portapapeles**. Cada copia queda registrada en la bitácora (usuario, trámite, campo, hora) sin añadir pasos al asesor. En la pantalla del firmante siguen enmascarados hasta que verifica su identidad.
- `creado_por` y `modificado_por` se llenan automáticamente con el usuario en sesión; no son editables.
- Cada cambio queda en `historial_cambios` (campo, valor anterior, valor nuevo, usuario, fecha).
- Los eventos del firmante o del sistema (abrió, firmó, expiró) aparecen en la línea de tiempo y no cuentan como modificación de un asesor.
- **Pagado:** booleano por ahora (falso por defecto) con `pagado_marcado_por` y `pagado_en`. Cualquier asesor puede marcarlo; **solo el administrador puede desmarcarlo**. Más adelante se agrega la lógica de pagos en una tabla `pago` sin romper lo construido.
- Las imágenes de INE y el video se abren solo en el detalle, con enlace temporal y registro de cada vista.
- Trámite firmado: datos y documentos bloqueados; solo se editan `pagado`, notas y seguimiento.

**Roles**

| Acción | Asesor | Administrador |
|---|---|---|
| Ver todos los trámites, filtrar por asesor | Sí | Sí |
| Crear solicitud, generar enlace, abrir WhatsApp | Sí | Sí |
| Cancelar / regenerar enlace | Sí, con registro | Sí |
| Marcar Pagado | Sí, con registro | Sí |
| **Desmarcar Pagado** | **No** | **Sí** |
| Revisión manual de INE/selfie | Sí | Sí |
| Ver / copiar contraseña de AFORE (si existe) | Sí, con registro | Sí |
| Usuarios, MFA, cuentas de pago, configuración legal, reportes | No | Sí |

Los usuarios se desactivan, no se borran. El admin crea las cuentas (sin registro abierto).

## 4. Flujo del firmante (móvil primero)

1. Abre el enlace; consentimiento y aviso de privacidad (casilla de datos sensibles).
2. **INE** frente y reverso: legibilidad en el dispositivo (enfoque, reflejos, bordes, luz, resolución) y en el servidor; OCR de nombre y CURP; cotejo contra los datos prellenados; vigencia.
3. ~~Selfie con prueba de vida~~ **Quitada el 15-dic-2026** para simplificar el proceso: la identidad se verifica solo con la INE.
4. **Datos adicionales:** **foto del comprobante de domicilio** (el domicilio no se escribe; la foto va como anexo del contrato), beneficiario y dos referencias (nombre completo y teléfono).
5. **Revisión de datos y documentos:** datos completos (ya verificada la identidad), visor de los dos PDF. Botón "Algo está mal" que pausa el trámite y avisa al asesor; el cliente no edita los datos prellenados.
6. **Aceptación de honorarios:** monto en número y letra, leyenda (§7), casilla y **video de ~10 segundos** diciendo: "Yo, {nombre}, acepto pagar ${monto} a IMSSPIRA".
7. **Firma única** (nombre escrito + trazo), aplicada a ambos documentos.
8. Comprobante con código de verificación y PDFs firmados.

Resultados de la verificación: aprobado · reintento (máx. 3) · **revisión manual** (bandeja en el panel). **La revisión manual no frena al cliente** (decisión 14-dic-2026): continúa y firma mientras el equipo revisa; si se rechaza la INE o la selfie, ese paso se le vuelve a pedir al final, con motivo. Enlace de un solo uso, vigencia de 72 h, cancelable.

Estados: `creada → enviada → abierta → ine_ok → rostro_ok → datos_confirmados → honorarios_aceptados → firmada`; laterales: `revision_manual`, `error_datos`, `expirada`, `cancelada`.

## 5. Campos de los documentos

Documentos: **Prestación de servicios profesionales de asesoría y gestión de trámites** y **Compromiso y honorarios**.

| Campo | Documento | Origen |
|---|---|---|
| Nombre | Ambos | Asesor (al crear) |
| CURP y NSS | Agregar a ambos (hoy no aparecen) | Asesor |
| Teléfono | Prestación | Asesor |
| AFORE | Compromiso | Asesor (catálogo) |
| Saldo (monto del retiro) | Compromiso | Asesor |
| Contraseña AFORE | Compromiso | Asesor (**opcional**). El PDF muestra solo el **estado**: ✔ Registrada / — Pendiente; nunca el valor |
| Honorarios en número y letra | Prestación (3 apariciones) y Compromiso | Asesor captura; letra automática; **fuente única** |
| Fecha (día, mes, año) | Prestación | Automática al firmar |
| Ciudad | Prestación | Fija: Guadalajara, Jalisco |
| Domicilio (foto del comprobante, como anexo), beneficiario, 2 referencias | Prestación | Firmante (paso 4) |
| Firma del cliente | Ambos | Firmante |
| Firma de IMSSPIRA | Ambos | Imagen de la firma del representante legal (la carga el admin) |
| Cláusulas con parámetros (interés, penalización, ley de datos, garantía) | Prestación | Se rellenan desde el JSON legal (§11) |

El Compromiso original es una imagen sin texto; hay que reconstruirlo como plantilla con el logo, la paleta y las tipografías de la marca (§10).

## 6. Honorarios

- **Tabla de honorarios** dentro del JSON de configuración (§11), con el contenido del Compromiso y rangos exactos (desde inclusive, hasta exclusive) para no dejar huecos con centavos. **Confirmado:** un retiro de $30,000 o más paga $9,000.
- El asesor captura el saldo y el sistema **propone** los honorarios; cambiarlos exige motivo o aprobación del admin.
- Cantidad en letra automática (`NUEVE MIL PESOS 00/100 M.N.`), con pruebas unitarias para centavos y casos especiales.
- Al generar el enlace el monto queda **bloqueado**. Para cambiarlo: cancelar y generar un enlace nuevo; el cliente vuelve a aceptar.
- **Cuentas de pago (uso interno):** catálogo de cuentas de IMSSPIRA (banco, CLABE, beneficiario) administrado por el admin. **No aparecen en el contrato ni en la leyenda de aceptación:** el documento dice que el pago se deposita "a la cuenta que IMSSPIRA proporcione a su nombre" (texto en el JSON legal, `pago_honorarios.cuenta_deposito`). Al **confirmar el pago**, quien lo registra captura fecha y monto y **elige de cuál cuenta del catálogo entró el dinero** (sin captura libre); el usuario que registra es el de la sesión. Un pago no se edita ni se borra: el admin lo anula con motivo.
- Evidencia de aceptación: monto, texto exacto, video, versión de la configuración legal, fecha, IP y dispositivo, con hash.

## 7. Leyenda de aceptación de honorarios

> **ACEPTACIÓN DE HONORARIOS**
>
> Yo, **{NOMBRE}**, con CURP **{CURP}**, acepto y me obligo a pagar a IMSSPIRA ASESORÍA Y GESTIÓN INTEGRAL, S.A. DE C.V. la cantidad de **${MONTO}** (**{MONTO EN LETRA} PESOS {CC}/100 M.N.**) por concepto de honorarios de asesoría y gestoría de mi trámite de retiro por desempleo.
>
> El pago lo realizaré en una sola exhibición el mismo día en que reciba mis recursos, en mi cuenta bancaria o en efectivo, y a más tardar el día hábil siguiente.
>
> {TEXTO DE DEPÓSITO, del JSON legal: *El pago de los honorarios se realizará mediante depósito a la cuenta que IMSSPIRA ASESORÍA Y GESTIÓN INTEGRAL, S.A. DE C.V. proporcione a su nombre.*} Solicitaré mi recibo por el pago realizado.
>
> Entiendo que el trámite ante el IMSS y la AFORE es gratuito, y que este pago corresponde exclusivamente a los servicios de asesoría y gestoría de IMSSPIRA.
>
> Si no cumplo el pago en el plazo señalado, IMSSPIRA se reserva el derecho de exigir la cantidad adeudada, con los intereses moratorios pactados en el contrato, y de ejercer las acciones legales para su cobro.
>
> ☐ **He leído y acepto pagar la cantidad indicada en los términos anteriores.**

La casilla inicia vacía y el botón de continuar se activa solo al marcarla. El monto se muestra grande, con número y letra juntos. El plazo y las referencias a intereses salen del JSON legal.

## 8. Arquitectura: Vercel + Supabase (código abierto y bajo costo)

**Principio:** la aplicación vive en Vercel y los datos en Supabase (PostgreSQL estándar, autenticación y almacenamiento); no se administra un servidor. Vercel es una plataforma **sin servidor**: no hay disco persistente, procesos de fondo ni Docker propio, así que se descartan NestJS, `pg-boss` y los archivos en disco de la v2.

**Plan y proyecto**
- **Vercel Plan Pro** (US$20 por usuario al mes). El plan Hobby es solo para uso personal no comercial y no se puede usar para este sistema.
- **Supabase Plan Pro** (US$25 al mes por organización). Incluye 8 GB de base de datos, 100 GB de archivos, autenticación (100,000 usuarios activos), respaldos diarios con 7 días de retención y US$10 de crédito de cómputo que cubre la instancia Micro. El plan gratuito no sirve para producción (se pausa tras una semana sin uso).
- **Proyecto de Vercel separado del sitio web actual** (mismo equipo, otro proyecto): secretos, despliegues y riesgos aislados. Dominio sugerido: un subdominio del sitio, por ejemplo `firmas.<tu-dominio>`.
- Los 6 usuarios del panel no necesitan cuenta de Vercel; solo quien despliega.
- Configurar un **límite de gasto** en Vercel para evitar cargos inesperados.

| Capa | Propuesta |
|---|---|
| Aplicación | **Next.js** (TypeScript): panel `/admin`, pantalla del firmante `/s/[token]`, y la API con Route Handlers y Server Actions. La lógica de negocio va en paquetes compartidos del monorepo (`packages/core`), organizada por módulos |
| Base de datos | **PostgreSQL de Supabase** + ORM (Prisma o Drizzle), conectado **solo desde el servidor** (Next.js) por el *pooler* de conexiones. La base de datos nunca se expone al navegador (ver seguridad de Supabase más abajo) |
| Archivos (INE, selfies, video, PDFs) | **Supabase Storage con buckets privados** y **URLs de subida firmadas**: el navegador sube directo, porque las funciones de Vercel aceptan cuerpos de máximo 4.5 MB y el video y las fotos grandes no deben pasar por ellas. Descargas solo con URLs firmadas de corta duración |
| Cifrado de campos | CURP, NSS y contraseña AFORE cifrados a nivel de aplicación (AES-256-GCM, cifrado por sobres); llave maestra en variables de entorno **marcadas como sensibles**; HMAC del CURP para búsquedas. Los archivos que sí pasan por el servidor (INE, selfie, PDFs) pueden cifrarse además a nivel de aplicación |
| Autenticación del panel | **Supabase Auth** (correo y contraseña; sin registro abierto: el admin crea las cuentas) con **MFA por TOTP obligatorio**, sesiones cortas y roles (`admin`, `asesor`) verificados siempre en el servidor. El **firmante no usa Supabase Auth**: entra con su token de enlace |
| PDF | `@react-pdf/renderer` (JavaScript puro, sin Chromium) para las plantillas con logo, paleta y tipografías (§10); el PDF final se renderiza al firmar, con la firma, el sello de evidencia y el código QR |
| Tareas programadas | **Vercel Cron** diario para expirar enlaces, aplicar la retención y borrar contraseñas de AFORE. Sin colas |
| Límite de intentos | Tabla en la base de datos (sin Redis) |
| Video | Grabación en el navegador (`MediaRecorder`), subida directa a Blob |
| Mensaje de WhatsApp | Interfaz `EnviadorDeEnlaces` con implementación **Manual**; la Cloud API de Meta queda como implementación futura |

**Servicio de visión (rostro, vida, INE, OCR)**

| Tarea | Herramienta (código abierto) | Licencia |
|---|---|---|
| Detección y comparación de rostros | OpenCV **YuNet** + **SFace** (modelos ONNX con `onnxruntime`) | MIT / Apache-2.0 |
| Detección de suplantación (foto de foto, pantalla) | **MiniFASNet** (Silent-Face-Anti-Spoofing) | Apache-2.0 |
| Reto activo de prueba de vida (girar, parpadear; orden aleatorio) | **MediaPipe** en el navegador | Apache-2.0 |
| Legibilidad de la INE | OpenCV (enfoque por varianza del Laplaciano, brillo, reflejos, recorte) | Apache-2.0 |
| OCR de nombre y CURP | **RapidOCR** (modelos de PaddleOCR en ONNX, ligero) o Tesseract | Apache-2.0 |
| QR / código de barras del reverso | `zxing-cpp` | Apache-2.0 |
| Validación del CURP y NSS | Reglas propias en `packages/core` (estructura y dígito verificador) | — |

**Dónde corre el servicio de visión (decisión por prueba técnica)**
- **Opción A (se intenta primero):** una **función Python dentro del mismo proyecto de Vercel**. Es viable porque el límite de paquete para Python es de 500 MB (250 MB en Node) y los modelos elegidos son pequeños. Se valida con un prototipo antes de construir lo demás: tamaño del paquete, tiempo de arranque y de respuesta con fotos reales de INE.
- **Opción B (plan de respaldo):** un contenedor FastAPI pequeño y **sin estado** en un host barato (del orden de US$5 a 20 al mes), llamado desde Vercel con un token firmado de corta duración. No guarda nada: recibe la imagen, devuelve el resultado.
- En ambos casos queda detrás de una interfaz (`ProveedorFacial`, `ProveedorOCR`), así que cambiar de opción o de proveedor no obliga a reescribir.

**Evitar:** los modelos preentrenados de InsightFace (`buffalo_l`, ArcFace) están publicados solo para investigación no comercial.

**Compromisos del enfoque**
- La prueba de vida de código abierto **no está certificada** como las comerciales. Mitigación: reto activo aleatorio + detección de suplantación + **revisión manual** en la zona gris + video de aceptación como evidencia adicional. Se registran los puntajes desde el primer día para ajustar umbrales con datos reales.
- El OCR de INE desgastadas o con reflejos falla más; por eso la revisión manual y las reglas del CURP (que detectan errores de lectura).
- Los límites de la plataforma (tamaño de paquete, 4.5 MB por petición, duración de funciones) condicionan el diseño; los uploads grandes siempre son directos al almacenamiento con URLs firmadas.
- **Seguridad de Supabase (obligatoria):** activar RLS en todas las tablas sin políticas (denegar por defecto) y no exponer el esquema por la API automática; todo acceso a datos pasa por el servidor con conexión directa a Postgres. La llave de servicio (`service_role`) vive solo en variables de entorno del servidor, nunca en el navegador. Buckets siempre privados. Usar el cliente de Supabase en el navegador con la llave pública sobre estas tablas sería un riesgo grave para datos tan sensibles.
- **Dependencia de Supabase:** la autenticación y el almacenamiento quedan acoplados a Supabase. Se aíslan detrás de interfaces (`AlmacenArchivos`, módulo de sesión) para poder migrar; la base de datos es PostgreSQL estándar.
- La llave maestra en variables de entorno es suficiente para el MVP; si el negocio crece, se migra a un servicio de gestión de llaves (KMS).
- **Ubicación de los datos:** las funciones de Vercel corren por defecto en Washington, D.C. (`iad1`) y la región se puede cambiar. El proyecto de Supabase se crea en **una sola región**, donde quedan la base de datos, la autenticación y los archivos; no encontré una región en México (hay varias de Estados Unidos y São Paulo), y cambiarla después implica migrar el proyecto. Conviene que Vercel y Supabase estén en regiones cercanas. Hay que **elegir regiones y confirmar con el abogado** si se exige que los datos estén en México. El aviso de privacidad ya contempla tratamiento por encargados dentro y fuera del país; conviene revisar y aceptar los acuerdos de tratamiento de datos de cada proveedor.

**Seguridad de datos:** CURP, NSS y contraseña AFORE cifrados a nivel de campo; tokens de enlace guardados como hash SHA-256; bitácora de auditoría solo de inserción con cadena de hashes; retención configurable (el aviso indica 5 años para acciones legales y destrucción de biométricos cumplida la finalidad).

**Tablas principales:** `usuario_panel` (enlazada a los usuarios de Supabase Auth), `firmante`, `solicitud`, `token_enlace`, `documento` (varios por solicitud; guarda la versión del JSON legal usada), `honorario`, `cuenta_pago`, `secreto_cliente` (contraseña AFORE, cifrada aparte), `verificacion_ine`, `verificacion_facial`, `revision_manual`, `confirmacion_datos` (snapshot + hash), `aceptacion_honorarios` (texto, monto, video, cuenta), `firma`, `evidencia`, `historial_cambios`, `auditoria`, `intento_acceso`.

## 9. Contraseña de AFORE

Opcional. El asesor puede registrarla al crear la solicitud; si no la tiene, se deja vacía y puede agregarla después.

- **En el documento:** solo el estado: **✔ Registrada** o **— Pendiente**. El valor nunca aparece en ningún PDF ni en la pantalla del firmante.
- **En el sistema:** se guarda cifrada en `secreto_cliente`, con llave distinta a la de los demás datos, fuera de listados y búsquedas. Se ve con un botón "Mostrar" y se copia con "Copiar"; cada acción queda registrada.
- **Borrado:** configurable en el JSON (`dias_retencion_tras_cierre`); por defecto se elimina al cerrar el trámite, con una tarea diaria de Vercel Cron.
- **Aviso de privacidad:** hay que agregarla a los datos que se recaban y a las finalidades.
- **Riesgo:** una filtración expondría el acceso a la cuenta de retiro del cliente, y los términos de las AFORE suelen prohibir compartir credenciales. Validarlo con el abogado (§12).

## 10. Identidad visual

Eslogan: "Seguridad Social a tu Favor". Archivos de marca recibidos (guardados en el espacio de trabajo): logo sobre fondo blanco (`logo_blanco.png`, recortado), logo sobre fondo azul, verde, negro y gris, isotipo (el símbolo solo) sobre azul, y banners con el motivo geométrico de la marca.

**Paleta oficial (valores del manual de marca; se usan tal cual en la interfaz y en los PDFs)**

| Color | Valor digital | Uso en el sistema | Otros datos del manual |
|---|---|---|---|
| **Azul marino** | **#0F1B4C** (RGB 15 27 76) | Encabezados, barra del panel, botones primarios, títulos de los PDFs | CMYK 100 91 40 44 · Pantone 2768 C |
| **Verde** | **#518F22** (RGB 81 143 34) | Acentos, estados correctos (✔), barra de progreso, botón secundario | CMYK 84 14 100 3 · Pantone P 149-8 C |
| **Gris** | **#858585** (RGB 133 133 133) | Eslogan, líneas, detalles decorativos | CMYK 47 37 37 18 · Pantone P 179-9 C |
| **Blanco** | **#FFFFFF** | Fondos, texto sobre azul | CMYK 0 0 0 0 · Pantone 000 C |
| **Negro** | **#000000** | Texto de los documentos | CMYK 91 79 62 97 · Pantone Process Black |

Nota: los archivos del logo (imágenes) usan un verde algo más brillante (~#009100) que el HEX del manual. Es normal: el logo conserva su arte original y la interfaz usa los valores del manual. Se definen como tokens de diseño (variables CSS y constantes para los PDFs) en un solo lugar para cambiarlos fácilmente.

**Reglas de contraste (accesibilidad)**
- Texto blanco sobre azul #0F1B4C: ~16:1, excelente; es la combinación por defecto para botones primarios y encabezados.
- Texto blanco sobre verde #518F22: ~4.0:1, por debajo de 4.5:1 para texto pequeño. Usarlo solo con texto grande o en negrita; para botones primarios usar azul. Texto verde sobre blanco: mismo criterio (títulos o acentos grandes, no párrafos).
- Gris #858585 sobre blanco: ~3.7:1. No usarlo para texto pequeño; reservarlo para el eslogan, líneas y detalles decorativos. Para texto secundario legible, un gris más oscuro.

**Tipografías del manual**

| Uso | Fuente del manual | En el sistema |
|---|---|---|
| Logotipo | "Dustries" (logotipo) | Solo dentro de los archivos del logo; no se usa en textos |
| Textos y eslogan | **Myriad Pro** | Texto de la interfaz y de los documentos. *Fuente comercial de Adobe:* confirmar que la licencia cubra web y PDFs; si no, usar **Source Sans 3** (libre, licencia OFL), la sustitución más cercana |
| Títulos | **Revans** | Títulos de la interfaz y de los PDFs, **si se tiene licencia y los archivos de la fuente** (se necesitan en formato TTF/OTF para incrustarla en los PDF) |
| Secundarias | Vantely ("Personal use"), Magnolia Script | **No se usan** en el sistema: Vantely tiene licencia solo para uso personal, y la fuente decorativa resta legibilidad en contratos |

**Cómo se aplica**
- **Encabezado de PDFs:** logo sobre fondo blanco (versión oficial) con una línea fina en verde o gris; títulos en azul; cuerpo en negro. El Compromiso original usa verde para títulos y recuadros; se puede conservar como estilo del documento.
- **Panel interno:** barra superior o lateral azul con el logo sobre azul; acentos verdes; botones primarios azules.
- **Pantalla del firmante (móvil):** fondo claro, encabezado azul con el logo, barra de progreso verde, botones primarios azules con texto grande.
- **Favicon e ícono de la app:** el isotipo sobre azul.
- **Pantalla de acceso y comprobante:** se puede usar el motivo geométrico de los banners (pentágonos verdes con línea gris) como decoración discreta. Las fotografías de los banners son de campañas y no se usan en el sistema.

## 11. Configuración legal en JSON (modificable)

Los valores que el abogado debe definir viven en `config/legal.json`, validado con un esquema (zod) al iniciar. Los textos de las cláusulas se generan desde plantillas que leen esos valores. Mientras algún valor requerido sea `null`, el documento muestra "[por definir]" con marca de agua **BORRADOR** y el sistema **no permite generar enlaces en producción**.

```json
{
  "version": "2026-11-19-borrador",
  "vigente_desde": "2026-11-19",
  "revisado_por_abogado": false,
  "empresa": {
    "razon_social": "IMSSPIRA ASESORÍA Y GESTIÓN INTEGRAL, S.A. DE C.V.",
    "ciudad": "Guadalajara",
    "estado": "Jalisco"
  },
  "pago_honorarios": {
    "momento": "mismo_dia_de_recepcion",
    "plazo_maximo_dias_habiles": 1,
    "cuenta_deposito": { "texto": "El pago de los honorarios se realizará mediante depósito a la cuenta que IMSSPIRA ASESORÍA Y GESTIÓN INTEGRAL, S.A. DE C.V. proporcione a su nombre." }
  },
  "interes_moratorio": {
    "aplica": true,
    "tasa_porcentaje": 10,
    "periodicidad": "diaria",
    "tope_porcentaje_anual": null
  },
  "penalizacion_cancelacion": {
    "aplica": true,
    "tipo": "monto_fijo",
    "valor": 3000
  },
  "proteccion_datos": {
    "ley": "Ley Federal de Protección de Datos Personales en Posesión de los Particulares"
  },
  "garantia_cobro": {
    "usa_pagare": true,
    "texto_ejecucion": "Al aceptar mediante mi firma digital, se genera a mi cargo un pagaré por la cantidad de honorarios pactada, y reconozco que dicha firma digital tiene plena validez para obligarme en sus términos."
  },
  "contrasena_afore": {
    "capturar": true,
    "dias_retencion_tras_cierre": 0
  },
  "tabla_honorarios": [
    { "desde": 30000, "hasta": null,  "honorarios": 9000 },
    { "desde": 25000, "hasta": 30000, "honorarios": 8000 },
    { "desde": 20000, "hasta": 25000, "honorarios": 7000 },
    { "desde": 15000, "hasta": 20000, "honorarios": 6000 },
    { "desde": 10000, "hasta": 15000, "honorarios": 5000 },
    { "desde": 0,     "hasta": 10000, "honorarios": 4000 }
  ]
}
```

Reglas:
- **Versionado:** cada cambio genera una versión nueva. Al generar un enlace se **congela la versión** usada; cada documento firmado guarda su número de versión y un hash, de modo que un contrato firmado siempre se pueda reproducir tal como lo vio el cliente.
- Los cambios aplican solo a enlaces nuevos; los ya generados no cambian.
- Más adelante se puede agregar un editor en el panel del administrador, con aprobación y bitácora, sin cambiar el formato.

## 12. Pendientes para el abogado

1. **Interés moratorio de 10% diario (cláusula segunda):** el negocio decidió (9-dic-2026) mantener **10% diario** → `interes_moratorio`. Riesgo de usura: el abogado debe validarlo y definir el **tope anual** (`tope_porcentaje_anual`, aún `null`).
2. **Cláusula tercera:** cita una ley estatal de sujetos obligados; corresponde la ley federal de particulares. Verificar los artículos citados en el aviso contra la versión vigente → parámetro `proteccion_datos.ley`.
3. **"Ejecución y embargo" y pagaré:** el negocio decidió (9-dic-2026) que **el pagaré se genera al aceptar con la firma digital** y que la leyenda lo dice → `garantia_cobro` (texto propuesto, por revisar). El abogado debe confirmar que la firma digital basta para un pagaré (los títulos de crédito tienen requisitos formales) y qué elementos debe llevar el documento.
4. **Penalización por cancelación** (cláusulas primera y sexta.4): el negocio decidió (9-dic-2026) un **monto fijo de $1,500** (el 22-dic-2026 el abogado lo subió a **$3,000**) → `penalizacion_cancelacion`; por validar.
5. **Aviso de privacidad:** incluir datos de terceros (beneficiario y referencias) y la contraseña de AFORE; unificar fecha (archivo dice 09/11/2026, texto 11/11/2026); alinear con el video de aceptación y la retención.
6. **Contraseña de AFORE:** confirmar que guardarla no contraviene los términos de las AFORE ni la normativa, y definir su retención.
7. **Valor probatorio** de firma + biometría + video; evaluar sello de tiempo (NOM-151) si se requiere.
8. **Ubicación de los datos y proveedores:** los datos se tratarán en servicios de Vercel y Supabase (en la región que se elija; por ejemplo, Estados Unidos). Confirmar si es aceptable, si hay que elegir otra región o si se exige que estén en México; revisar los acuerdos de tratamiento de datos de cada proveedor.

## 13. Decisiones abiertas

- Región de Supabase (base de datos, autenticación y archivos) y de las funciones de Vercel (§8, §12.8).
- Dónde corre el servicio de visión: Opción A o B, según el prototipo (§8).
- Umbrales de verificación facial y de OCR: se ajustan con datos reales durante las primeras semanas.
- **Marca:** archivos y licencias de las fuentes Myriad Pro y Revans, o usar Source Sans 3 para todo (§10).

## 14. Plan de construcción

0. **Prototipo de visión (1 o 2 días):** función Python con YuNet + SFace + MiniFASNet + RapidOCR en Vercel; medir tamaño, arranque y precisión con fotos reales de INE. Decide Opción A o B.
1. Monorepo, `CLAUDE.md`, proyecto de Vercel y de Supabase (región, RLS y buckets privados), cifrado, autenticación del panel con MFA, esquema del JSON legal y tokens de diseño de la marca (§10).
2. Panel: crear solicitud (con contraseña AFORE opcional), cuentas de pago, generar enlace y botón de WhatsApp, columnas de trazabilidad, CURP/NSS con copiar, permisos de Pagado.
3. Plantillas de los dos documentos con autollenado, cantidad en letra, cláusulas desde el JSON, logo y tipografías.
4. Pantalla del firmante: INE, datos adicionales, revisión.
5. Selfie con prueba de vida y comparación facial; revisión manual.
6. Aceptación de honorarios con video y firma única; PDF sellado con constancia.
7. Reportes por asesor, respaldos, monitoreo y endurecimiento de seguridad.
