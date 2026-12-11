import "server-only";
import { and, eq, isNull } from "drizzle-orm";
import { verificacionFacial, verificacionIne } from "@imsspira/db";
import { almacen } from "./almacen";
import { bd } from "./bd";
import { fuenteModelos } from "./modelos-rostro";

const LIMITE_MS = 40_000;

/**
 * Compara la selfie con la foto del frente de la INE y guarda la similitud. Es una AYUDA para quien revisa: aquí no se
 * aprueba ni se rechaza a nadie. Se ejecuta en segundo plano (after) para no hacer esperar al cliente.
 */
export async function procesarComparacion(verificacionId: string): Promise<void> {
  const t0 = Date.now();
  type Resultado = "lista" | "sin_rostro_selfie" | "sin_rostro_ine" | "sin_lectura" | "error";
  let comparacion: Resultado = "error";
  let similitud: number | null = null;
  try {
    const [v] = await bd().select({ solicitudId: verificacionFacial.solicitudId, rutaFoto: verificacionFacial.rutaFoto })
      .from(verificacionFacial).where(eq(verificacionFacial.id, verificacionId));
    if (!v) throw new Error("verificación no encontrada");
    const [ine] = await bd().select({ ruta: verificacionIne.ruta }).from(verificacionIne)
      .where(and(eq(verificacionIne.solicitudId, v.solicitudId), eq(verificacionIne.lado, "frente"), isNull(verificacionIne.reemplazadaEn)));
    const [selfie, fotoIne] = await Promise.all([almacen.descargar("selfies", v.rutaFoto), ine ? almacen.descargar("ine", ine.ruta) : null]);
    if (!selfie || !fotoIne) {
      comparacion = "sin_lectura";
    } else {
      const { compararRostros } = await import("./rostro-onnx"); // onnxruntime-web pesa: solo se carga aquí
      let reloj: ReturnType<typeof setTimeout> | undefined;
      const limite = new Promise<never>((_, mal) => { reloj = setTimeout(() => mal(new Error("comparacion_tiempo_agotado")), LIMITE_MS); });
      try {
        const r = await Promise.race([compararRostros(selfie, fotoIne, fuenteModelos), limite]);
        if (r.ok) { comparacion = "lista"; similitud = r.similitud; } else comparacion = r.motivo;
      } finally { clearTimeout(reloj); }
    }
  } catch (err) {
    console.error("Comparación facial falló:", err instanceof Error ? err.message : err);
    comparacion = "error";
  }
  const ms = Date.now() - t0;
  await bd().update(verificacionFacial).set({ comparacion, similitud, msComparacion: ms, proveedor: "yunet+sface" }).where(eq(verificacionFacial.id, verificacionId));
  console.log(JSON.stringify({ evento: "comparacion_facial", comparacion, ms_total: ms })); // sin similitud ni datos personales
}
