import "server-only";
import { and, count, desc, eq, inArray, isNull, sql } from "drizzle-orm";
import { cotejoIne, tokenEnlace, solicitud, verificacionFacial, verificacionIne } from "@imsspira/db";
import { bd } from "./bd";

/**
 * La verificación de identidad (INE + selfie) NO frena al cliente: las revisiones del equipo ocurren en paralelo.
 * Si algo se rechaza, el paso se le vuelve a pedir AL FINAL. Aquí vive el estado de esas verificaciones.
 */

export type EstadoIne = "no_realizada" | "aprobada_auto" | "aprobada_manual" | "en_revision" | "en_reintento" | "rechazada_manual";
export type EstadoRostro = "no_realizada" | "pendiente" | "aprobada";

export async function estadoIdentidad(solicitudId: string): Promise<{ ine: EstadoIne; rostro: EstadoRostro }> {
  const db = bd();
  const [[c], [r]] = await Promise.all([
    db.select({ resultado: cotejoIne.resultado, proveedor: cotejoIne.proveedor }).from(cotejoIne)
      .where(eq(cotejoIne.solicitudId, solicitudId)).orderBy(desc(cotejoIne.creadoEn)).limit(1),
    db.select({ estado: verificacionFacial.estado }).from(verificacionFacial)
      .where(and(eq(verificacionFacial.solicitudId, solicitudId), isNull(verificacionFacial.reemplazadaEn))),
  ]);
  const manual = c?.proveedor === "revision_manual";
  const ine: EstadoIne = !c ? "no_realizada"
    : c.resultado === "aprobado" ? (manual ? "aprobada_manual" : "aprobada_auto")
    : c.resultado === "revision_manual" ? "en_revision"
    : manual ? "rechazada_manual" : "en_reintento";
  const rostro: EstadoRostro = !r ? "no_realizada" : r.estado === "aprobada" ? "aprobada" : "pendiente";
  return { ine, rostro };
}

/** Qué se le debe volver a pedir al cliente: faltan fotos de la INE vigentes, o no hay una selfie vigente. */
export async function faltantesIdentidad(solicitudId: string): Promise<{ ine: boolean; rostro: boolean }> {
  const db = bd();
  const [[img], [selfie]] = await Promise.all([
    db.select({ n: count() }).from(verificacionIne).where(and(eq(verificacionIne.solicitudId, solicitudId), isNull(verificacionIne.reemplazadaEn))),
    db.select({ n: count() }).from(verificacionFacial).where(and(eq(verificacionFacial.solicitudId, solicitudId), isNull(verificacionFacial.reemplazadaEn))),
  ]);
  return { ine: (img?.n ?? 0) < 2, rostro: (selfie?.n ?? 0) < 1 };
}

/** Lo mismo para varios trámites con DOS consultas agrupadas (no una por trámite: eso satura el pool de conexiones). */
export async function faltantesIdentidadLote(ids: string[]): Promise<Map<string, { ine: boolean; rostro: boolean }>> {
  const salida = new Map<string, { ine: boolean; rostro: boolean }>();
  if (!ids.length) return salida;
  const db = bd();
  const [imgs, selfies] = await Promise.all([
    db.select({ id: verificacionIne.solicitudId, n: count() }).from(verificacionIne)
      .where(and(inArray(verificacionIne.solicitudId, ids), isNull(verificacionIne.reemplazadaEn))).groupBy(verificacionIne.solicitudId),
    db.select({ id: verificacionFacial.solicitudId, n: count() }).from(verificacionFacial)
      .where(and(inArray(verificacionFacial.solicitudId, ids), isNull(verificacionFacial.reemplazadaEn))).groupBy(verificacionFacial.solicitudId),
  ]);
  const nImgs = new Map(imgs.map((r) => [r.id, r.n]));
  const nSelfies = new Map(selfies.map((r) => [r.id, r.n]));
  for (const id of ids) salida.set(id, { ine: (nImgs.get(id) ?? 0) < 2, rostro: (nSelfies.get(id) ?? 0) < 1 });
  return salida;
}

/** Una vez firmado, el enlace se cierra solo cuando ya no falta repetir nada (hasta entonces sigue sirviendo para eso). */
export async function cerrarEnlaceSiCompleto(solicitudId: string, tokenId: string): Promise<void> {
  const [s] = await bd().select({ estado: solicitud.estado }).from(solicitud).where(eq(solicitud.id, solicitudId));
  if (s?.estado !== "firmada") return;
  const f = await faltantesIdentidad(solicitudId);
  if (f.ine || f.rostro) return;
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
export const TEXTO_ROSTRO: Record<EstadoRostro, string> = {
  no_realizada: "no realizada", pendiente: "PENDIENTE de revisión por una persona del equipo", aprobada: "aprobada por una persona del equipo",
};
