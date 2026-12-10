# Estado del proyecto (actualizado 9-dic-2026)

Para retomar el trabajo en otra herramienta (por ejemplo Claude Code en VS Code): leer primero `CLAUDE.md`, luego `docs/especificacion-sistema-firmas.md` (v3.3, fuente de verdad) y este archivo.

## Hecho
- Monorepo con workspaces (`packages/core`, `packages/db`, `apps/web` vacío).
- `packages/core` (44 pruebas): cantidad en letra, honorarios por tabla ($30,000+ → $9,000), validación CURP/NSS, cotejo de INE, tokens (hash SHA-256, 72 h), enlace wa.me, tokens de marca, esquema zod de `config/legal.json`.
- `supabase/migrations/0001_inicial.sql` (11 pruebas con PGlite): tablas, RLS sin políticas, auditoría de solo inserción con hashes encadenados, bloqueo de honorarios y de trámites firmados, un enlace activo por solicitud.

- `apps/web`: Next.js 16 + Tailwind 4 con rutas `/admin` y `/s/[token]` vacías, cabeceras de seguridad y marca. `GET /api/salud` comprueba la conexión a la BD.
- `packages/core/src/cifrado.ts`: AES-256-GCM por sobres, llaves por propósito (`datos`, `secretos`), contexto autenticado y HMAC del CURP.
- Supabase conectado (región us-west-2). Migraciones 0001 y 0002 aplicadas (0002 quita permisos a `anon`/`authenticated`). Buckets privados: `ine`, `selfies`, `videos`, `documentos`.
- `packages/db`: esquema Drizzle (`src/schema.ts`, espejo de la migración), cliente de servidor y scripts en `scripts/` (`migrar`, `inspeccionar`, `verificar-seguridad`, `crear-buckets`). Se corren con `node --env-file=apps/web/.env.local packages/db/scripts/<script>.mjs`.
- Acceso al panel funcionando (probado 9-dic-2026): Supabase Auth con correo y contraseña, MFA TOTP obligatorio (aal2), rol verificado en servidor (`apps/web/lib/sesion.ts`), `proxy.ts` solo como comprobación rápida. Usuarios nuevos: `packages/db/scripts/crear-usuario.mjs`.
- Panel (9-dic-2026): cuentas de pago (admin), nueva solicitud (cifrado, honorarios por tabla, motivo si se cambian), lista con filtros y copiar CURP/NSS con registro.
- Pago: tabla `pago` (migraciones 0003 y 0004). "Confirmar pago" pide fecha, monto y la cuenta del catálogo donde entró el dinero; quien registra es el usuario en sesión. Las cuentas son de uso interno: el contrato no las muestra, solo dice que se deposita "a la cuenta que IMSSPIRA proporcione a su nombre" (`pago_honorarios.cuenta_deposito` en el JSON legal). Un pago no se edita ni se borra: el admin lo anula con motivo.
- Enlace del firmante: generar/regenerar (72 h, un solo uso, solo se guarda el hash), honorarios bloqueados al generarlo, botón de WhatsApp que registra el envío. `/s/[token]` valida el enlace pero aún no tiene el flujo de firma. Requiere `APP_URL`.
- Flujo del firmante, etapa 1 (10-dic-2026): `/s/[token]` con consentimiento (texto en el JSON legal) y subida de INE frente/reverso desde la cámara, con compresión, medición de nitidez/brillo en el dispositivo y subida directa a Storage por URL firmada. Migración 0005 (`consentimiento`, `verificacion_ine`, `cotejo_ine`). Cada acción valida el token y limita intentos.
- Lectura de INE (10-dic-2026): **OCR real con Tesseract** (español, en el propio servidor; la imagen no sale a terceros). Busca el CURP y el nombre capturados dentro del texto de la INE y tolera errores típicos (O/0, acentos, espacios): CURP exacto o a 1 error + nombre ≥75% → aprobado; algo se lee → revisión manual; no coincide / ilegible / vencida → reintento (3 máx., luego revisión manual). Lógica pura y probada en `packages/core/src/lectura-ine.ts`. Probado de punta a punta con una INE sintética (~2 s). **Umbrales provisionales: faltan fotos reales de INE para calibrar.** Si el OCR falla o no hay lector, el trámite va a revisión manual. `VISION_SIMULADA` (solo pruebas) sigue disponible.
- Bandeja de revisión manual en el panel (`/admin/revision`): fotos de la INE por URL temporal (cada vista queda en la bitácora), datos capturados, verificaciones automáticas, y aprobar / pedir nuevas fotos con motivo.
- Datos adicionales (10-dic-2026, migración 0006): el firmante captura domicilio, beneficiario y dos referencias tras la INE. Validación en `packages/core/src/datos-adicionales.ts` (CP, teléfonos, referencias distintas y distintas del cliente), repetida en el servidor; se puede corregir hasta firmar. **Orden decidido:** primero llegar a la firma (documentos PDF → honorarios con video → firma y comprobante) y después insertar la selfie con prueba de vida entre la INE y los datos; mientras tanto `rostro_ok` no se usa y el firmante pasa de `ine_ok` a los datos.
- Documentos PDF y revisión (10-dic-2026, migración 0007): los dos documentos (Contrato de prestación y Compromiso) se generan en servidor con `@react-pdf/renderer` a partir de un modelo puro (`packages/core/src/documentos.ts`) y plantillas de `config/legal.json` (`documentos.*`, marcadores `{{...}}` validados; cláusulas condicionales para interés, penalización y pagaré; numeración automática). Sin cuentas bancarias; la contraseña de AFORE solo como estado. Marca de agua BORRADOR mientras la configuración lo sea o haya "[por definir]". El firmante abre ambos PDF (`/s/[token]/documento/[tipo]`), y "Todo está correcto" guarda la huella SHA-256 del contenido exacto (`confirmacion_datos`); "Algo está mal" pausa el trámite (`error_datos`) con su mensaje (`observacion_firmante`) y el asesor lo ve en la lista y puede reanudarlo. **El texto de las cláusulas es un borrador redactado sin tener el contrato original: el abogado debe reemplazarlo en el JSON.**
- Ajuste de datos adicionales (10-dic-2026, migración 0008): se agrega la **foto del comprobante de domicilio** (obligatoria; bucket privado `comprobantes`, misma captura y subida directa que la INE) y se dejan de recabar el teléfono del beneficiario y la dirección de las referencias (solo nombre completo y teléfono). El asesor ve el comprobante en `/admin/revision/[id]`. Pendiente: enlace desde la lista para trámites que no están en revisión manual (vista de detalle del trámite) y, opcionalmente, validar por OCR que el nombre del comprobante coincida.

## Decisiones vigentes
- Vercel Pro (app) + Supabase Pro (Postgres, Auth con MFA, Storage privado). Cuentas actuales: planes gratuitos; subir a Pro antes de producción.
- La BD solo se usa desde el servidor; el firmante entra con token, no con Supabase Auth.
- Envío de enlaces manual por WhatsApp (`wa.me`). Sin OTP.
- Visión con modelos de licencia libre (YuNet, SFace, MiniFASNet, RapidOCR). Evitar InsightFace.
- Solo el admin puede desmarcar "Pagado": se aplica en la aplicación (la BD no conoce al actor).

## Pendiente (en orden)
1. Proyecto de Vercel separado del sitio web, con las variables de entorno como Sensitive.
2. Panel en `apps/web`: lista de trámites con columnas (§3), catálogo de cuentas de pago (admin), crear solicitud, generar enlace, botón WhatsApp. Falta límite de intentos propio (`intento_acceso`).
4. Plantillas PDF con marca (§10), cláusulas desde el JSON legal.
5. Pantalla del firmante (INE, datos, revisión, honorarios con video, firma única).
5. Siguiente del firmante (en el orden elegido): aceptación de honorarios con casilla y video, firma única, PDF final sellado con comprobante y código de verificación; luego la selfie con prueba de vida entre la INE y los datos. Además: vista previa de documentos y edición de la solicitud desde el panel (hoy, si el error está en los datos prellenados, hay que cancelar y crear otra); firma del representante legal (imagen cargada por el admin). Antes (anterior): selfie con prueba de vida, datos adicionales, revisión, honorarios con video, firma. Bandeja de revisión manual y visor de INE en el panel (con registro de cada vista).
6. Prototipo de visión: requiere fotos de INE y selfies de prueba autorizadas.
7. Reportes, respaldos, endurecimiento.

## Abierto
- Región de Supabase (hoy us-west-2) y de funciones de Vercel; confirmar con abogado la ubicación de datos. Desactivar la Data API en Supabase antes de producción.
- Abogado: validar el texto de depósito sin cuenta explícita en el contrato (`cuenta_deposito`) y la leyenda de aceptación (§7).
- Valores legales cargados el 9-dic-2026 por decisión del negocio (interés 10% diario, penalización $1,500 fija, pagaré con firma digital); falta el **tope anual del interés** y la revisión del abogado (`revisado_por_abogado: false`). Hasta entonces el sistema bloquea enlaces en producción. Falta además construir el documento del pagaré.
- Fuentes de marca: Myriad Pro / Revans (licencia) o Source Sans 3.
- Subir el repo a GitHub (privado) y conectar con Vercel.
