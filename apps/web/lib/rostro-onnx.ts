// Ejecuta YuNet (detección) y SFace (vector del rostro) con onnxruntime-web en el propio servidor (WASM, sin binarios
// nativos: cabe en Vercel). Las imágenes no salen a ningún tercero. La matemática vive en @imsspira/core (probada).
import * as ort from "onnxruntime-web";
import sharp from "sharp";
import {
  alinearRostro, caraPrincipal, decodificarYuNet, ENTRADA_YUNET, nms, reescalarCara, similitudCoseno, type Cara,
} from "@imsspira/core";

ort.env.wasm.numThreads = 1;
ort.env.logLevel = "error";

export interface FuenteModelos {
  yunet(): Promise<Uint8Array>;
  sface(): Promise<Uint8Array>;
}

let sesiones: Promise<{ yunet: ort.InferenceSession; sface: ort.InferenceSession }> | null = null;

/** Las sesiones se crean una vez por instancia (cargar SFace son ~38 MB). */
function obtener(fuente: FuenteModelos) {
  sesiones ??= (async () => {
    const opciones = { executionProviders: ["wasm"], logSeverityLevel: 4 as const };
    const [y, s] = await Promise.all([fuente.yunet(), fuente.sface()]);
    return { yunet: await ort.InferenceSession.create(y, opciones), sface: await ort.InferenceSession.create(s, opciones) };
  })().catch((e) => { sesiones = null; throw e; });
  return sesiones;
}

const LADO_MAX = 2000;

async function aRgb(imagen: Uint8Array) {
  const { data, info } = await sharp(Buffer.from(imagen)).rotate().resize({ width: LADO_MAX, height: LADO_MAX, fit: "inside", withoutEnlargement: true })
    .removeAlpha().raw().toBuffer({ resolveWithObject: true });
  return { rgb: data as Uint8Array, ancho: info.width, alto: info.height };
}

export interface Rostro { cara: Cara; vector: Float32Array; ancho: number; alto: number }

/** Detecta el rostro principal y calcula su vector. null si no hay ninguno claro. */
export async function rostroDe(imagen: Uint8Array, fuente: FuenteModelos): Promise<Rostro | null> {
  const { yunet, sface } = await obtener(fuente);
  const { rgb, ancho, alto } = await aRgb(imagen);

  // Detección: la imagen se ajusta a 640×640 conservando proporciones (arriba a la izquierda, resto en negro).
  const k = Math.min(ENTRADA_YUNET / ancho, ENTRADA_YUNET / alto);
  const nw = Math.max(1, Math.round(ancho * k)), nh = Math.max(1, Math.round(alto * k));
  const caja = await sharp(Buffer.from(rgb), { raw: { width: ancho, height: alto, channels: 3 } })
    .resize(nw, nh, { fit: "fill" }).extend({ right: ENTRADA_YUNET - nw, bottom: ENTRADA_YUNET - nh, background: "#000000" }).raw().toBuffer();
  const plano = ENTRADA_YUNET * ENTRADA_YUNET;
  const entrada = new Float32Array(3 * plano);
  for (let i = 0; i < plano; i++) { // YuNet espera BGR, 0–255, planar
    entrada[i] = caja[i * 3 + 2]!; entrada[plano + i] = caja[i * 3 + 1]!; entrada[2 * plano + i] = caja[i * 3]!;
  }
  const salidas = await yunet.run({ [yunet.inputNames[0]!]: new ort.Tensor("float32", entrada, [1, 3, ENTRADA_YUNET, ENTRADA_YUNET]) });
  const cara = caraPrincipal(nms(decodificarYuNet(salidas as never)).map((c) => reescalarCara(c, nw / ancho)));
  if (!cara) return null;

  const tensor = alinearRostro(rgb, ancho, alto, cara.puntos);
  const r = await sface.run({ [sface.inputNames[0]!]: new ort.Tensor("float32", tensor, [1, 3, 112, 112]) });
  return { cara, vector: Float32Array.from(r[sface.outputNames[0]!]!.data as Float32Array), ancho, alto };
}

export type ResultadoComparacion =
  | { ok: true; similitud: number; selfie: Cara; ine: Cara }
  | { ok: false; motivo: "sin_rostro_selfie" | "sin_rostro_ine" };

export async function compararRostros(selfie: Uint8Array, ine: Uint8Array, fuente: FuenteModelos): Promise<ResultadoComparacion> {
  const a = await rostroDe(selfie, fuente);
  if (!a) return { ok: false, motivo: "sin_rostro_selfie" };
  const b = await rostroDe(ine, fuente);
  if (!b) return { ok: false, motivo: "sin_rostro_ine" };
  return { ok: true, similitud: Math.round(similitudCoseno(a.vector, b.vector) * 1000) / 1000, selfie: a.cara, ine: b.cara };
}
