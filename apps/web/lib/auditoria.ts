import "server-only";
import { auditoria } from "@imsspira/db";
import type { Bd } from "@imsspira/db";

type Ejecutor = Pick<Bd, "insert">;

/** Inserta en la bitácora (solo inserción; el hash encadenado lo calcula la BD). Nunca incluir CURP, NSS ni contraseñas en `detalle`. */
export async function registrarAuditoria(
  ejecutor: Ejecutor,
  e: { usuarioId: string | null; accion: string; solicitudId?: string; detalle?: Record<string, unknown> },
) {
  await ejecutor.insert(auditoria).values({
    usuarioId: e.usuarioId, // null = acción del firmante o del sistema
    accion: e.accion,
    solicitudId: e.solicitudId ?? null,
    detalle: e.detalle ?? {},
  });
}
