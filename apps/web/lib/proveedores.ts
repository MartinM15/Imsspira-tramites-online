import "server-only";
import { normalizarCurp, type LecturaIne, type ProveedorOCR } from "@imsspira/core";
import { entorno, permitirBorrador } from "./entorno";

/**
 * Lector de INE. Hoy NO hay proveedor real (OCR pendiente, spec §8): sin él, todo cotejo pasa a revisión manual.
 *
 * Para poder probar el flujo completo existe un lector SIMULADO, que solo se activa con VISION_SIMULADA y únicamente
 * en desarrollo o con el interruptor de pruebas. Nunca se activa en producción "real". Valores:
 *   "aprobado" (o "1")  → devuelve exactamente los datos capturados por el asesor
 *   "revision_manual"   → devuelve el nombre con errores
 *   "rechazado"         → devuelve datos distintos
 */
export function proveedorOcr(prellenado: { nombre: string; curp: string }): ProveedorOCR | null {
  const modo = process.env.VISION_SIMULADA;
  const permitido = entorno() === "desarrollo" || permitirBorrador();
  if (!modo || !permitido) return null;

  const lectura = (): LecturaIne => {
    switch (modo) {
      case "revision_manual":
        return { nombre: prellenado.nombre.replace(/[aeiou]/gi, "").slice(0, 14), curp: normalizarCurp(prellenado.curp), confianza: 0.5 };
      case "rechazado":
        return { nombre: "PERSONA DISTINTA DE PRUEBA", curp: "XEXX010101HNEXXXA4", confianza: 0.9 };
      default:
        return { nombre: prellenado.nombre, curp: normalizarCurp(prellenado.curp), confianza: 1 };
    }
  };
  return { nombre: "simulado", leerIne: async () => lectura() };
}
