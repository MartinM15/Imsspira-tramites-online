import "server-only";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { join } from "node:path";
import sharp from "sharp";
import { createWorker } from "tesseract.js";
import type { ProveedorOCR } from "@imsspira/core";

/**
 * OCR de INE con Tesseract (código abierto, español), corriendo en el propio servidor: la imagen no sale a ningún tercero.
 * Los datos del idioma viajan dentro del despliegue (ver outputFileTracingIncludes en next.config.ts).
 * Es un motor modesto con fotos difíciles (reflejos, hologramas): por eso todo lo dudoso va a revisión manual.
 */
function rutaIdioma(): string {
  const req = createRequire(join(process.cwd(), "package.json"));
  return join(req.resolve("@tesseract.js-data/spa/package.json"), "..", "4.0.0_best_int");
}

export const ocrTesseract: ProveedorOCR = {
  nombre: "tesseract",
  async leerTexto({ frente }) {
    // Escala de grises + contraste + nitidez: mejora la lectura sobre fondos con guilloches.
    const imagen = await sharp(Buffer.from(frente)).rotate().grayscale().normalise().sharpen().png().toBuffer();
    const worker = await createWorker("spa", 1, { langPath: rutaIdioma(), gzip: true, cachePath: join(tmpdir(), "tess-cache") });
    try {
      const { data } = await worker.recognize(imagen);
      return data.text.trim() ? { texto: data.text, confianza: data.confidence / 100 } : null;
    } finally {
      await worker.terminate();
    }
  },
};
