import "server-only";
import { eq } from "drizzle-orm";
import { analizarTextoIne, type AnalisisIne } from "@imsspira/core";
import { lecturaIne, solicitud } from "@imsspira/db";
import { almacen } from "./almacen";
import { bd } from "./bd";
import { cifradorApp, contextoCampo, deBytes } from "./cifrado";
import { proveedorOcr } from "./proveedores";

export type LecturaGuardada = typeof lecturaIne.$inferSelect;

export const leerLectura = async (ruta: string): Promise<LecturaGuardada | null> =>
  (await bd().select().from(lecturaIne).where(eq(lecturaIne.ruta, ruta)).limit(1))[0] ?? null;

/** Marca la imagen como "en proceso". true si esta llamada la creó (y por tanto le toca procesarla). */
export async function iniciarLectura(solicitudId: string, ruta: string): Promise<boolean> {
  const r = await bd().insert(lecturaIne).values({ solicitudId, ruta }).onConflictDoNothing().returning({ id: lecturaIne.id });
  return r.length > 0;
}

/**
 * Lee el frente de la INE y guarda SOLO el análisis (cuánto coinciden CURP y nombre), nunca el texto de la credencial.
 * Si no hay lector o falla, la fila queda "lista" sin análisis: el cotejo lo mandará a revisión manual.
 */
export async function procesarLectura(solicitudId: string, ruta: string): Promise<void> {
  const t0 = Date.now();
  let estado: "lista" | "error" = "lista";
  let proveedorUsado = "ninguno";
  let analisis: AnalisisIne | null = null;
  let confianza: number | null = null;
  let msDescarga = 0;
  try {
    const [s] = await bd().select({ nombre: solicitud.nombre, curp: solicitud.curpCifrado }).from(solicitud).where(eq(solicitud.id, solicitudId));
    if (!s) throw new Error("solicitud no encontrada");
    const prellenado = { nombre: s.nombre, curp: cifradorApp().descifrar(deBytes(s.curp), "datos", contextoCampo(solicitudId, "curp")) };
    const proveedor = proveedorOcr(prellenado);
    if (proveedor) {
      proveedorUsado = proveedor.nombre;
      try {
        const t1 = Date.now();
        const bytes = proveedor.nombre === "simulado" ? new Uint8Array() : await almacen.descargar("ine", ruta);
        msDescarga = Date.now() - t1;
        if (!bytes) throw new Error("no se pudo descargar la imagen");
        const lectura = await proveedor.leerTexto({ frente: bytes });
        if (lectura) { analisis = analizarTextoIne(lectura.texto, prellenado); confianza = Math.round(lectura.confianza * 100) / 100; }
      } catch (err) {
        console.error("Lectura de INE falló:", err instanceof Error ? err.message : err);
        proveedorUsado = `${proveedor.nombre}_${err instanceof Error && err.message === "ocr_tiempo_agotado" ? "tiempo" : "error"}`;
      }
    }
  } catch (err) {
    console.error("procesarLectura falló:", err instanceof Error ? err.message : err);
    estado = "error";
  }
  const ms = Date.now() - t0;
  await bd().update(lecturaIne).set({ estado, proveedor: proveedorUsado, analisis, confianza, msTotal: ms, terminadoEn: new Date() }).where(eq(lecturaIne.ruta, ruta));
  console.log(JSON.stringify({ evento: "ine_lectura", proveedor: proveedorUsado, estado, ms_descarga: msDescarga, ms_total: ms }));
}

/** Espera (sondeando la BD) a que termine una lectura en proceso. Devuelve la fila, que puede seguir "procesando" si se agotó el tiempo. */
export async function esperarLectura(ruta: string, maxMs: number): Promise<LecturaGuardada | null> {
  const limite = Date.now() + maxMs;
  let fila = await leerLectura(ruta);
  while (fila && fila.estado === "procesando" && Date.now() < limite) {
    await new Promise((r) => setTimeout(r, 500));
    fila = await leerLectura(ruta);
  }
  return fila;
}
