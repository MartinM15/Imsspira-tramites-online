// Calidad de la foto de la INE medida en el dispositivo (spec §4, paso 2). Funciones puras y sin dependencias:
// también se importan desde el navegador (por eso este archivo no usa node:crypto ni nada del servidor).

export interface MetricasImagen {
  /** Varianza del Laplaciano sobre la imagen en grises (más alto = más nítida). */
  nitidez: number;
  /** Luminancia media 0–255. */
  brillo: number;
  ancho: number;
  alto: number;
}

/** UMBRALES PROVISIONALES: se ajustan con fotos reales (se guardan las métricas de cada captura para eso). */
export const UMBRALES_IMAGEN = { nitidezMin: 40, brilloMin: 55, brilloMax: 215, ladoMayorMinPx: 1000 } as const;

export type MotivoCalidad = "borrosa" | "oscura" | "sobreexpuesta" | "baja_resolucion";

export const MENSAJE_CALIDAD: Record<MotivoCalidad, string> = {
  borrosa: "La foto salió borrosa. Apoya el celular, deja que enfoque y vuelve a tomarla.",
  oscura: "La foto está muy oscura. Busca más luz, sin sombras sobre el documento.",
  sobreexpuesta: "Hay demasiado brillo o reflejos. Evita el flash y la luz directa sobre el documento.",
  baja_resolucion: "La foto es muy pequeña. Acércate para que el documento ocupe casi todo el cuadro.",
};

export function evaluarCalidadImagen(m: MetricasImagen, u = UMBRALES_IMAGEN): { ok: boolean; motivos: MotivoCalidad[] } {
  const motivos: MotivoCalidad[] = [];
  if (m.nitidez < u.nitidezMin) motivos.push("borrosa");
  if (m.brillo < u.brilloMin) motivos.push("oscura");
  if (m.brillo > u.brilloMax) motivos.push("sobreexpuesta");
  if (Math.max(m.ancho, m.alto) < u.ladoMayorMinPx) motivos.push("baja_resolucion");
  return { ok: motivos.length === 0, motivos };
}

/**
 * Métricas a partir de píxeles RGBA (de un canvas). `gris` se calcula aquí para que la prueba no dependa del navegador.
 * Laplaciano 3×3 [0 1 0; 1 -4 1; 0 1 0]; devuelve su varianza.
 */
export function medirImagen(rgba: Uint8ClampedArray | Uint8Array, ancho: number, alto: number): { nitidez: number; brillo: number } {
  const n = ancho * alto;
  const gris = new Float32Array(n);
  let suma = 0;
  for (let i = 0; i < n; i++) {
    const g = 0.299 * rgba[i * 4]! + 0.587 * rgba[i * 4 + 1]! + 0.114 * rgba[i * 4 + 2]!;
    gris[i] = g;
    suma += g;
  }
  const brillo = n ? suma / n : 0;
  if (ancho < 3 || alto < 3) return { nitidez: 0, brillo };

  let s = 0;
  let s2 = 0;
  let c = 0;
  for (let y = 1; y < alto - 1; y++) {
    for (let x = 1; x < ancho - 1; x++) {
      const i = y * ancho + x;
      const l = gris[i - 1]! + gris[i + 1]! + gris[i - ancho]! + gris[i + ancho]! - 4 * gris[i]!;
      s += l;
      s2 += l * l;
      c++;
    }
  }
  const media = s / c;
  return { nitidez: s2 / c - media * media, brillo };
}

/** Proporción de una credencial (ID-1: 85.6 × 54 mm). */
export const PROPORCION_CREDENCIAL = 85.6 / 54;

/**
 * Marco horizontal de credencial dentro de una pantalla completa de `ancho × alto` píxeles CSS. Reserva espacio arriba para
 * el título y abajo para los botones (menos si la pantalla es baja, p. ej. un celular pequeño girado: entonces los botones
 * van compactos en una sola fila). Llena lo posible del área libre, centrado, siempre con la forma de una credencial.
 * Sirve con el celular vertical u horizontal (en horizontal la credencial se ve más grande).
 */
export function calcularMarcoCredencial(ancho: number, alto: number) {
  const compacto = alto < 520;
  const reservadoArriba = compacto ? 44 : 64;
  const reservadoAbajo = compacto ? 84 : 150;
  const libre = Math.max(80, alto - reservadoArriba - reservadoAbajo);
  const w = Math.min(ancho * 0.92, libre * 0.94 * PROPORCION_CREDENCIAL);
  const h = w / PROPORCION_CREDENCIAL;
  return { ancho: w, alto: h, izquierda: (ancho - w) / 2, arriba: reservadoArriba + (libre - h) / 2, compacto, reservadoArriba, reservadoAbajo };
}
