# Imsspira · Sistema de firma de documentos

Fuente de verdad: `docs/especificacion-sistema-firmas.md` (v3.3). Estado y pendientes en `docs/ESTADO.md`. Si algo aquí contradice la especificación, gana la especificación; si el código la contradice, se actualiza la especificación en el mismo cambio.

## Qué es
Los clientes reciben un enlace único (WhatsApp, envío manual), verifican identidad (INE + selfie con prueba de vida), confirman datos, aceptan honorarios (casilla + video) y firman dos documentos con una sola firma. Panel interno para 5 asesores + 1 admin. ~100 trámites/mes.

## Arquitectura
- Next.js (TypeScript) en Vercel Pro: panel `/admin`, firmante `/s/[token]`.
- Supabase Pro: PostgreSQL (solo desde el servidor), Auth con MFA para el panel, Storage con buckets privados.
- `packages/core`: lógica de negocio pura, sin dependencias de framework ni de red. Todo lo que se pueda probar sin I/O vive aquí.
- Visión (rostro, vida, INE, OCR) detrás de interfaces `ProveedorFacial` y `ProveedorOCR`.
- Archivos detrás de `AlmacenArchivos`; envío de enlaces detrás de `EnviadorDeEnlaces` (hoy: Manual por `wa.me`).

## Reglas que no se rompen
1. **Nunca** exponer la base de datos al navegador. RLS activado sin políticas; llave `service_role` solo en el servidor.
2. CURP, NSS y contraseña de AFORE se cifran a nivel de aplicación (AES-256-GCM). La contraseña de AFORE **nunca** aparece en PDFs, logs ni listados; solo su estado.
3. Tokens de enlace: guardar solo el hash SHA-256; un solo uso; 72 h.
4. Parámetros legales solo desde `config/legal.json` (validado con zod). Si falta un valor requerido: "[por definir]", marca BORRADOR y bloquear enlaces en producción.
5. Dinero: enteros en centavos, nunca flotantes.
6. Los honorarios se bloquean al generar el enlace.
7. No usar modelos de InsightFace (licencia no comercial). Usar YuNet, SFace, MiniFASNet, RapidOCR.
8. Archivos grandes: subida directa con URL firmada, no por funciones de Vercel (límite 4.5 MB).
9. Auditoría de solo inserción; copiar CURP/NSS/AFORE se registra.
10. Marca: azul #0F1B4C, verde #518F22, gris #858585. Texto blanco sobre verde solo en tamaño grande. Tokens en `packages/core/src/marca.ts`.

## Comandos
- `npm install` · `npm test` · `npm run typecheck`

## Estilo
- Español en textos de usuario, comentarios y nombres del dominio; inglés en infraestructura.
- Cada regla de negocio lleva pruebas unitarias en `packages/core/test`.
- Cambios legales: solo el JSON, nunca texto de cláusulas escrito a mano en componentes.
- **Conexiones a la BD:** con el pooler de Supabase, lanzar más consultas simultáneas que el pool (`max` en `packages/db/src/cliente.ts`) lo bloquea y la página se cuelga hasta el timeout. Máximo ~8 consultas a la vez por ruta (contando tareas en segundo plano); para listas usa consultas agrupadas, nunca una por fila dentro de `Promise.all`.
