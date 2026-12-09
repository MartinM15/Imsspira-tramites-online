// Solo navegador. Reduce y re-codifica la foto (quita EXIF/ubicación, acelera la subida) y mide su calidad.
// Se importa el módulo de calidad por su ruta directa: el índice de @imsspira/core usa node:crypto y no debe llegar al cliente.
import { evaluarCalidadImagen, medirImagen, type MotivoCalidad } from "@imsspira/core/src/calidad-imagen";

export interface ImagenPreparada {
  blob: Blob;
  vista: string; // URL local para mostrar la miniatura (nada se pide al servidor)
  nitidez: number;
  brillo: number;
  ancho: number;
  alto: number;
  motivos: MotivoCalidad[];
}

const LADO_MAX = 1600;
const LADO_MEDIDA = 640;

function lienzo(w: number, h: number) {
  const c = document.createElement("canvas");
  c.width = w;
  c.height = h;
  const ctx = c.getContext("2d", { willReadFrequently: true });
  if (!ctx) throw new Error("Tu navegador no puede procesar la imagen.");
  return { c, ctx };
}

export async function prepararImagen(archivo: File): Promise<ImagenPreparada> {
  const bmp = await createImageBitmap(archivo, { imageOrientation: "from-image" });
  try {
    const k = Math.min(1, LADO_MAX / Math.max(bmp.width, bmp.height));
    const ancho = Math.round(bmp.width * k);
    const alto = Math.round(bmp.height * k);
    const { c, ctx } = lienzo(ancho, alto);
    ctx.drawImage(bmp, 0, 0, ancho, alto);

    const blob = await new Promise<Blob>((ok, mal) => c.toBlob((b) => (b ? ok(b) : mal(new Error("No se pudo procesar la imagen."))), "image/jpeg", 0.85));

    const km = Math.min(1, LADO_MEDIDA / Math.max(ancho, alto));
    const mw = Math.max(3, Math.round(ancho * km));
    const mh = Math.max(3, Math.round(alto * km));
    const { c: cm, ctx: cmx } = lienzo(mw, mh);
    cmx.drawImage(c, 0, 0, mw, mh);
    const { nitidez, brillo } = medirImagen(cmx.getImageData(0, 0, mw, mh).data, mw, mh);

    const { motivos } = evaluarCalidadImagen({ nitidez, brillo, ancho, alto });
    return { blob, vista: URL.createObjectURL(blob), nitidez, brillo, ancho, alto, motivos };
  } finally {
    bmp.close();
  }
}
