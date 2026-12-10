import "server-only";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { join } from "node:path";
import sharp from "sharp";
import { createWorker, type Worker } from "tesseract.js";
import type { ProveedorOCR } from "@imsspira/core";

/**
 * OCR de INE con Tesseract (código abierto, español), corriendo en el propio servidor: la imagen no sale a ningún tercero.
 * Los datos del idioma viajan dentro del despliegue (ver outputFileTracingIncludes en next.config.ts).
 *
 * - El lector (worker) se REUTILIZA mientras la instancia siga caliente: crearlo carga el motor y el modelo de idioma.
 * - Las lecturas van en serie (un worker procesa de una en una).
 * - Tope de tiempo: si el motor se cuelga, se descarta el worker y se falla pronto; el trámite pasa a revisión manual.
 */
const LIMITE_MS = 25_000;

let worker: Promise<Worker> | null = null;
let cola: Promise<unknown> = Promise.resolve();

function rutaIdioma(): string {
  const req = createRequire(join(process.cwd(), "package.json"));
  return join(req.resolve("@tesseract.js-data/spa/package.json"), "..", "4.0.0_best_int");
}

function obtenerWorker(): Promise<Worker> {
  worker ??= createWorker("spa", 1, { langPath: rutaIdioma(), gzip: true, cachePath: join(tmpdir(), "tess-cache") }).catch((e) => {
    worker = null;
    throw e;
  });
  return worker;
}

async function descartarWorker() {
  const w = worker;
  worker = null;
  const real = await w?.catch(() => null);
  await real?.terminate().catch(() => {});
}

export const ocrTesseract: ProveedorOCR = {
  nombre: "tesseract",
  async leerTexto({ frente }) {
    const intentar = async () => {
      const t0 = Date.now();
      // Escala de grises + contraste + nitidez: mejora la lectura sobre fondos con guilloches.
      const imagen = await sharp(Buffer.from(frente)).rotate().resize({ width: 1600, withoutEnlargement: true }).grayscale().normalise().sharpen().png().toBuffer();
      const t1 = Date.now();
      const frio = !worker;
      const w = await obtenerWorker();
      const t2 = Date.now();
      const { data } = await w.recognize(imagen);
      console.log(JSON.stringify({ evento: "ocr_tesseract", ms_preproceso: t1 - t0, ms_inicio_motor: t2 - t1, motor_en_frio: frio, ms_lectura: Date.now() - t2 }));
      return data.text.trim() ? { texto: data.text, confianza: data.confidence / 100 } : null;
    };

    // Un solo reintento si el motor falla (no si se agota el tiempo: ya habría esperado demasiado).
    const conReintento = async () => {
      try { return await intentar(); } catch (e) { console.error("OCR falló, reintentando:", e instanceof Error ? e.message : e); await descartarWorker(); return await intentar(); }
    };
    const turno = cola.then(conReintento, conReintento);
    cola = turno.catch(() => {});

    let reloj: ReturnType<typeof setTimeout> | undefined;
    const limite = new Promise<never>((_, mal) => { reloj = setTimeout(() => mal(new Error("ocr_tiempo_agotado")), LIMITE_MS); });
    try {
      return await Promise.race([turno, limite]);
    } catch (e) {
      await descartarWorker(); // un motor colgado no debe bloquear las siguientes lecturas
      throw e;
    } finally {
      clearTimeout(reloj);
    }
  },
};
