import "server-only";
import { and, count, desc, eq, inArray, isNull, sql } from "drizzle-orm";
import { cotejoIne, solicitud, tokenEnlace, verificacionIne } from "@imsspira/db";
import { bd } from "./bd";

/**
 * La verificación de la INE NO frena al cliente: la revisión del equipo ocurre en paralelo. Si se rechaza, ese paso se le
 * vuelve a pedir AL FINAL. (El reconocimiento facial / selfie se quitó el 15-dic-2026: ya no forma parte del proceso.)
 */

export type EstadoIne = "no_realizada" | "aprobada_auto" | "aprobada_manual" | "en_revision" | "en_reintento" | "rechazada_manual";

export async function estadoIdentidad(solicitudId: string): Promise<{ ine: EstadoIne }> {
  const [c] = await bd().select({ resultado: cotejoIne.resultado, proveedor: cotejoIne.proveedor }).from(cotejoIne)
    .where(eq(cotejoIne.solicitudId, solicitudId)).orderBy(desc(cotejoIne.creadoEn)).limit(1);
  const manual = c?.proveedor === "revision_manual";
  const ine: EstadoIne = !c ? "no_realizada"
    : c.resultado === "aprobado" ? (manual ? "aprobada_manual" : "aprobada_auto")
    : c.resultado === "revision_manual" ? "en_revision"
    : manual ? "rechazada_manual" : "en_reintento";
  return { ine };
}

/** Qué se le debe volver a pedir al cliente: faltan las fotos vigentes de la INE. */
export async function faltantesIdentidad(solicitudId: string): Promise<{ ine: boolean }> {
  const [img] = await bd().select({ n: count() }).from(verificacionIne)
    .where(and(eq(verificacionIne.solicitudId, solicitudId), isNull(verificacionIne.reemplazadaEn)));
  return { ine: (img?.n ?? 0) < 2 };
}

/** Lo mismo para varios trámites con UNA consulta agrupada (no una por trámite: eso satura el pool de conexiones). */
export async function faltantesIdentidadLote(ids: string[]): Promise<Map<string, { ine: boolean }>> {
  const salida = new Map<string, { ine: boolean }>();
  if (!ids.length) return salida;
  const imgs = await bd().select({ id: verificacionIne.solicitudId, n: count() }).from(verificacionIne)
    .where(and(inArray(verificacionIne.solicitudId, ids), isNull(verificacionIne.reemplazadaEn))).groupBy(verificacionIne.solicitudId);
  const nImgs = new Map(imgs.map((r) => [r.id, r.n]));
  for (const id of ids) salida.set(id, { ine: (nImgs.get(id) ?? 0) < 2 });
  return salida;
}

/** Una vez firmado, el enlace se cierra solo cuando ya no falta repetir nada (hasta entonces sigue sirviendo para eso). */
export async function cerrarEnlaceSiCompleto(solicitudId: string, tokenId: string): Promise<void> {
  const [s] = await bd().select({ estado: solicitud.estado }).from(solicitud).where(eq(solicitud.id, solicitudId));
  if (s?.estado !== "firmada") return;
  if ((await faltantesIdentidad(solicitudId)).ine) return;
  await bd().update(tokenEnlace).set({ usadoEn: new Date() }).where(and(eq(tokenEnlace.id, tokenId), isNull(tokenEnlace.usadoEn)));
}

/**
 * Condición SQL: la INE de este trámite espera revisión de una persona (el último cotejo fue "revision_manual" y todavía
 * nadie lo resolvió). También cuenta el estado antiguo `revision_manual`, de cuando esa revisión frenaba al cliente.
 */
export const ineEnRevision = sql<boolean>`(
  ${solicitud.estado} = 'revision_manual'
  or exists (
    select 1 from cotejo_ine c1
    where c1.solicitud_id = ${solicitud.id} and c1.resultado = 'revision_manual' and c1.proveedor <> 'revision_manual'
      and c1.creado_en = (select max(c2.creado_en) from cotejo_ine c2 where c2.solicitud_id = ${solicitud.id})
  )
)`;

export const TEXTO_INE: Record<EstadoIne, string> = {
  no_realizada: "no realizada", aprobada_auto: "verificada automáticamente", aprobada_manual: "aprobada por una persona del equipo",
  en_revision: "PENDIENTE de revisión por una persona del equipo", en_reintento: "en reintento", rechazada_manual: "rechazada: se pidió repetirla",
};
