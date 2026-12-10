import { and, eq } from "drizzle-orm";
import { z } from "zod";
import { documentoFirmado } from "@imsspira/db";
import { almacen } from "@/lib/almacen";
import { registrarAuditoria } from "@/lib/auditoria";
import { bd } from "@/lib/bd";
import { requerirSesion } from "@/lib/sesion";

export const dynamic = "force-dynamic";

/** Descarga de un documento firmado para el personal del panel. Cada descarga queda en la bitácora. */
export async function GET(_: Request, { params }: { params: Promise<{ id: string; tipo: string }> }) {
  const sesion = await requerirSesion();
  const { id, tipo } = await params;
  const okId = z.string().uuid().safeParse(id);
  if (!okId.success || (tipo !== "prestacion" && tipo !== "compromiso" && tipo !== "constancia")) return new Response("No encontrado", { status: 404 });

  const [doc] = await bd().select().from(documentoFirmado).where(and(eq(documentoFirmado.solicitudId, okId.data), eq(documentoFirmado.tipo, tipo)));
  if (!doc) return new Response("No encontrado", { status: 404 });

  await registrarAuditoria(bd(), { usuarioId: sesion.id, accion: "documento_firmado_descargado", solicitudId: okId.data, detalle: { tipo } });
  const url = await almacen.urlLectura("documentos", doc.ruta, 120);
  return Response.redirect(url, 302);
}
