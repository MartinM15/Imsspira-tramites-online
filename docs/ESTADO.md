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
6. Prototipo de visión: requiere fotos de INE y selfies de prueba autorizadas.
7. Reportes, respaldos, endurecimiento.

## Abierto
- Región de Supabase (hoy us-west-2) y de funciones de Vercel; confirmar con abogado la ubicación de datos. Desactivar la Data API en Supabase antes de producción.
- Valores legales en `null` (interés, penalización, pagaré): los define el abogado; hasta entonces el sistema bloquea enlaces en producción.
- Fuentes de marca: Myriad Pro / Revans (licencia) o Source Sans 3.
- Subir el repo a GitHub (privado) y conectar con Vercel.
