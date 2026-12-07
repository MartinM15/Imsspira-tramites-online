# Estado del proyecto (actualizado 24-nov-2026)

Para retomar el trabajo en otra herramienta (por ejemplo Claude Code en VS Code): leer primero `CLAUDE.md`, luego `docs/especificacion-sistema-firmas.md` (v3.3, fuente de verdad) y este archivo.

## Hecho
- Monorepo con workspaces (`packages/core`, `packages/db`, `apps/web` vacío).
- `packages/core` (44 pruebas): cantidad en letra, honorarios por tabla ($30,000+ → $9,000), validación CURP/NSS, cotejo de INE, tokens (hash SHA-256, 72 h), enlace wa.me, tokens de marca, esquema zod de `config/legal.json`.
- `supabase/migrations/0001_inicial.sql` (11 pruebas con PGlite): tablas, RLS sin políticas, auditoría de solo inserción con hashes encadenados, bloqueo de honorarios y de trámites firmados, un enlace activo por solicitud.

## Decisiones vigentes
- Vercel Pro (app) + Supabase Pro (Postgres, Auth con MFA, Storage privado). Cuentas actuales: planes gratuitos; subir a Pro antes de producción.
- La BD solo se usa desde el servidor; el firmante entra con token, no con Supabase Auth.
- Envío de enlaces manual por WhatsApp (`wa.me`). Sin OTP.
- Visión con modelos de licencia libre (YuNet, SFace, MiniFASNet, RapidOCR). Evitar InsightFace.
- Solo el admin puede desmarcar "Pagado": se aplica en la aplicación (la BD no conoce al actor).

## Pendiente (en orden)
1. Crear proyecto de Supabase (elegir región; no hay en México) y proyecto de Vercel separado del sitio web.
2. App Next.js en `apps/web`: acceso al panel con MFA TOTP, roles, lista de trámites con columnas (§3), crear solicitud, generar enlace, botón WhatsApp.
3. Cifrado de campos (AES-256-GCM) en `packages/core`, con `APP_MASTER_KEY`.
4. Plantillas PDF con marca (§10), cláusulas desde el JSON legal.
5. Pantalla del firmante (INE, datos, revisión, honorarios con video, firma única).
6. Prototipo de visión: requiere fotos de INE y selfies de prueba autorizadas.
7. Reportes, respaldos, endurecimiento.

## Abierto
- Región de Supabase y de funciones de Vercel; confirmar con abogado la ubicación de datos.
- Valores legales en `null` (interés, penalización, pagaré): los define el abogado; hasta entonces el sistema bloquea enlaces en producción.
- Fuentes de marca: Myriad Pro / Revans (licencia) o Source Sans 3.
- Subir el repo a GitHub (privado) y conectar con Vercel.
