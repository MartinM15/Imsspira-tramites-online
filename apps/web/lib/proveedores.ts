import "server-only";
import type { ProveedorOCR } from "@imsspira/core";
import { entorno, permitirBorrador } from "./entorno";

/** Texto con la forma del frente de una INE, para el lector simulado. */
function textoIneSimulado(nombre: string, curp: string, vigencia = 2030) {
  return `INSTITUTO NACIONAL ELECTORAL CREDENCIAL PARA VOTAR NOMBRE ${nombre}
DOMICILIO C CALLE FALSA 123 COL CENTRO 44100 GUADALAJARA JAL
CLAVE DE ELECTOR ABCDEF93011314H100 CURP ${curp} AÑO DE REGISTRO 2012 01 VIGENCIA ${vigencia}`;
}

/**
 * Lector simulado, SOLO para probar el flujo: se activa con VISION_SIMULADA y únicamente en desarrollo o con el
 * interruptor de pruebas. Devuelve texto (no un veredicto), así que pasa por la misma lógica de análisis que el real.
 *   "aprobado" (o "1")  → texto con los datos capturados
 *   "revision_manual"   → CURP con 2 errores de lectura
 *   "rechazado"         → datos de otra persona
 */
function simulado(modo: string, prellenado: { nombre: string; curp: string }): ProveedorOCR {
  return {
    nombre: "simulado",
    leerTexto: async () => {
      const { nombre, curp } = prellenado;
      const texto =
        modo === "revision_manual" ? textoIneSimulado(nombre, curp.slice(0, 14) + "XX" + curp.slice(16))
        : modo === "rechazado" ? textoIneSimulado("ROJAS HERNANDEZ ELENA", "ROHE850214MDFDRR09")
        : textoIneSimulado(nombre, curp);
      return { texto, confianza: 1 };
    },
  };
}

/** Tesseract y sharp pesan: se cargan solo cuando de verdad se lee una INE, no al arrancar cada acción del firmante. */
const tesseract: ProveedorOCR = {
  nombre: "tesseract",
  leerTexto: async (imagenes) => (await import("./ocr-tesseract")).ocrTesseract.leerTexto(imagenes),
};

/**
 * Elige el lector. Orden: simulado (si está habilitado) → Tesseract → ninguno (todo pasa a revisión manual).
 * OCR_PROVEEDOR=ninguno apaga el OCR real sin tocar código.
 */
export function proveedorOcr(prellenado: { nombre: string; curp: string }): ProveedorOCR | null {
  const modo = process.env.VISION_SIMULADA;
  if (modo && (entorno() === "desarrollo" || permitirBorrador())) return simulado(modo, prellenado);
  if (process.env.OCR_PROVEEDOR === "ninguno") return null;
  return tesseract;
}
