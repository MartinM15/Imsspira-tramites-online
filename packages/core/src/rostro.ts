// Comparación facial (spec §4 paso 3 y §8): detección con YuNet, alineación y vectores con SFace (OpenCV Zoo, licencias
// MIT y Apache-2.0; NO se usan modelos de InsightFace). Aquí solo hay matemática pura, sin dependencias de ONNX ni de
// imágenes, para poder probarla a fondo. La ejecución de los modelos vive en la app.
import { randomInt } from "node:crypto";

/* ───────────── Reto de prueba de vida ───────────── */

export const ACCIONES_RETO = {
  izquierda: "Gira lentamente la cabeza hacia tu izquierda",
  derecha: "Gira lentamente la cabeza hacia tu derecha",
  parpadear: "Parpadea dos veces",
  sonreir: "Sonríe",
  arriba: "Sube un poco la cabeza",
} as const;
export type AccionReto = keyof typeof ACCIONES_RETO;

export interface Reto {
  /** Dos acciones distintas, en orden aleatorio. */
  acciones: [AccionReto, AccionReto];
  /** Código de 4 dígitos que la persona dice en voz alta (un video grabado antes no puede incluirlo). */
  codigo: string;
}

export function generarReto(): Reto {
  const claves = Object.keys(ACCIONES_RETO) as AccionReto[];
  const a = claves[randomInt(claves.length)]!;
  let b = claves[randomInt(claves.length)]!;
  while (b === a) b = claves[randomInt(claves.length)]!;
  return { acciones: [a, b], codigo: String(randomInt(10000)).padStart(4, "0") };
}

export function retoValido(r: unknown): r is Reto {
  if (!r || typeof r !== "object") return false;
  const { acciones, codigo } = r as Reto;
  return (
    Array.isArray(acciones) && acciones.length === 2 && acciones[0] !== acciones[1] &&
    acciones.every((x) => x in ACCIONES_RETO) && typeof codigo === "string" && /^\d{4}$/.test(codigo)
  );
}

/* ───────────── Detección (YuNet) ───────────── */

export interface Cara {
  x: number; y: number; ancho: number; alto: number;
  puntaje: number;
  /** 5 puntos en este orden: ojo derecho, ojo izquierdo, nariz, comisura derecha, comisura izquierda (desde la vista de la imagen). */
  puntos: [number, number][];
}

type Salidas = Record<string, { data: ArrayLike<number> }>;
export const ENTRADA_YUNET = 640;

/** Decodifica las 12 salidas de YuNet (strides 8, 16 y 32) tal como lo hace OpenCV. Coordenadas en el espacio de 640×640. */
export function decodificarYuNet(s: Salidas, umbral = 0.6, lado = ENTRADA_YUNET): Cara[] {
  const caras: Cara[] = [];
  for (const stride of [8, 16, 32]) {
    const cols = lado / stride;
    const cls = s[`cls_${stride}`]!.data, obj = s[`obj_${stride}`]!.data, bbox = s[`bbox_${stride}`]!.data, kps = s[`kps_${stride}`]!.data;
    const n = cols * cols;
    for (let i = 0; i < n; i++) {
      const c = Math.min(1, Math.max(0, cls[i]!));
      const o = Math.min(1, Math.max(0, obj[i]!));
      const puntaje = Math.sqrt(c * o);
      if (puntaje < umbral) continue;
      const col = i % cols, fila = Math.floor(i / cols);
      const cx = (col + bbox[i * 4]!) * stride, cy = (fila + bbox[i * 4 + 1]!) * stride;
      const w = Math.exp(bbox[i * 4 + 2]!) * stride, h = Math.exp(bbox[i * 4 + 3]!) * stride;
      const puntos: [number, number][] = [];
      for (let k = 0; k < 5; k++) puntos.push([(kps[i * 10 + 2 * k]! + col) * stride, (kps[i * 10 + 2 * k + 1]! + fila) * stride]);
      caras.push({ x: cx - w / 2, y: cy - h / 2, ancho: w, alto: h, puntaje, puntos });
    }
  }
  return caras;
}

const iou = (a: Cara, b: Cara) => {
  const x1 = Math.max(a.x, b.x), y1 = Math.max(a.y, b.y);
  const x2 = Math.min(a.x + a.ancho, b.x + b.ancho), y2 = Math.min(a.y + a.alto, b.y + b.alto);
  const inter = Math.max(0, x2 - x1) * Math.max(0, y2 - y1);
  const union = a.ancho * a.alto + b.ancho * b.alto - inter;
  return union > 0 ? inter / union : 0;
};

/** Supresión de no máximos: se queda con la detección más segura de cada rostro. Devuelve de mayor a menor puntaje. */
export function nms(caras: Cara[], umbralIou = 0.3): Cara[] {
  const orden = [...caras].sort((a, b) => b.puntaje - a.puntaje);
  const salida: Cara[] = [];
  for (const c of orden) if (salida.every((s) => iou(s, c) < umbralIou)) salida.push(c);
  return salida;
}

/** Reescala una cara del espacio 640×640 al de la imagen original (la imagen se colocó arriba a la izquierda, con escala `k`). */
export function reescalarCara(c: Cara, k: number): Cara {
  return { x: c.x / k, y: c.y / k, ancho: c.ancho / k, alto: c.alto / k, puntaje: c.puntaje, puntos: c.puntos.map(([x, y]) => [x / k, y / k] as [number, number]) };
}

/** La cara principal: la de mayor tamaño entre las seguras (en una selfie es la persona; en la INE, la foto del titular). */
export function caraPrincipal(caras: Cara[]): Cara | null {
  if (!caras.length) return null;
  return [...caras].sort((a, b) => b.ancho * b.alto * b.puntaje - a.ancho * a.alto * a.puntaje)[0]!;
}

/* ───────────── Alineación (SFace) ───────────── */

/** Plantilla de 5 puntos en una imagen de 112×112 (la misma que usa OpenCV FaceRecognizerSF.alignCrop). */
export const PLANTILLA_112: [number, number][] = [
  [38.2946, 51.6963], [73.5318, 51.5014], [56.0252, 71.7366], [41.5493, 92.3655], [70.7299, 92.2041],
];
export const LADO_ROSTRO = 112;

/** Transformación de similitud (rotación + escala + traslación) por mínimos cuadrados: x' = a·x − b·y + tx ; y' = b·x + a·y + ty. */
export function transformacionSimilitud(origen: [number, number][], destino: [number, number][]) {
  const n = origen.length;
  const mx = origen.reduce((s, p) => s + p[0], 0) / n, my = origen.reduce((s, p) => s + p[1], 0) / n;
  const dx = destino.reduce((s, p) => s + p[0], 0) / n, dy = destino.reduce((s, p) => s + p[1], 0) / n;
  let num1 = 0, num2 = 0, den = 0;
  for (let i = 0; i < n; i++) {
    const sx = origen[i]![0] - mx, sy = origen[i]![1] - my, tx = destino[i]![0] - dx, ty = destino[i]![1] - dy;
    num1 += sx * tx + sy * ty;
    num2 += sx * ty - sy * tx;
    den += sx * sx + sy * sy;
  }
  const a = num1 / den, b = num2 / den;
  return { a, b, tx: dx - (a * mx - b * my), ty: dy - (b * mx + a * my) };
}

/**
 * Recorta y alinea el rostro a 112×112. `rgb` son los píxeles de la imagen original (3 bytes por píxel, filas de `ancho`).
 * Devuelve el tensor CHW en RGB, rango 0–255, listo para SFace. Muestreo bilineal por mapeo inverso.
 */
export function alinearRostro(rgb: Uint8Array | Uint8ClampedArray, ancho: number, alto: number, puntos: [number, number][]): Float32Array {
  const { a, b, tx, ty } = transformacionSimilitud(puntos, PLANTILLA_112);
  const den = a * a + b * b;
  const L = LADO_ROSTRO;
  const salida = new Float32Array(3 * L * L);
  const muestra = (x: number, y: number, c: number) => {
    const xi = Math.min(ancho - 1, Math.max(0, x)), yi = Math.min(alto - 1, Math.max(0, y));
    return rgb[(yi * ancho + xi) * 3 + c]!;
  };
  for (let v = 0; v < L; v++) {
    for (let u = 0; u < L; u++) {
      // inversa de la similitud: (u,v) → imagen original
      const px = (a * (u - tx) + b * (v - ty)) / den;
      const py = (-b * (u - tx) + a * (v - ty)) / den;
      const x0 = Math.floor(px), y0 = Math.floor(py), fx = px - x0, fy = py - y0;
      for (let c = 0; c < 3; c++) {
        const val =
          muestra(x0, y0, c) * (1 - fx) * (1 - fy) + muestra(x0 + 1, y0, c) * fx * (1 - fy) +
          muestra(x0, y0 + 1, c) * (1 - fx) * fy + muestra(x0 + 1, y0 + 1, c) * fx * fy;
        salida[c * L * L + v * L + u] = val;
      }
    }
  }
  return salida;
}

/* ───────────── Comparación ───────────── */

export function similitudCoseno(a: ArrayLike<number>, b: ArrayLike<number>): number {
  let p = 0, na = 0, nb = 0;
  for (let i = 0; i < a.length; i++) { p += a[i]! * b[i]!; na += a[i]! * a[i]!; nb += b[i]! * b[i]!; }
  return na && nb ? p / Math.sqrt(na * nb) : 0;
}

/** Umbral de OpenCV para "misma persona" con SFace y distancia coseno. */
export const UMBRAL_SFACE = 0.363;
export type NivelCoincidencia = "alta" | "media" | "baja";

/**
 * Orientación para quien revisa (NO es un veredicto): las fotos de INE son pequeñas, antiguas y de baja calidad, por
 * lo que una coincidencia "media" es normal. Los umbrales son provisionales y se calibran con fotos reales.
 */
export function nivelCoincidencia(sim: number): NivelCoincidencia {
  return sim >= 0.5 ? "alta" : sim >= UMBRAL_SFACE ? "media" : "baja";
}
