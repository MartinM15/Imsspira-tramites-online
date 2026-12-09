// Validación automática de la INE (spec §4, paso 2): ¿los datos que capturó el asesor se LEEN en la credencial?
// Es pura (sin I/O): recibe el texto que devolvió el OCR y los datos esperados. Así se prueba a fondo sin imágenes
// y sirve igual con cualquier proveedor de OCR (Tesseract hoy, RapidOCR u otro mañana).
//
// En vez de "extraer y comparar" se BUSCA lo esperado dentro del texto: el CURP esperado ya tiene dígito verificador
// válido (se valida al crear la solicitud), así que encontrarlo casi exacto en la foto es una señal muy fuerte,
// y se toleran las confusiones típicas del OCR (O↔0, I↔1, S↔5, B↔8...).
import { levenshtein, normalizarCurp } from "./identidad";

export type MotivoIne = "ilegible" | "curp_no_legible" | "nombre_no_legible" | "vencida";

export const MENSAJE_INE: Record<MotivoIne, string> = {
  ilegible: "La foto no se lee con claridad.",
  curp_no_legible: "No pudimos leer tu CURP en la foto.",
  nombre_no_legible: "No pudimos leer tu nombre en la foto.",
  vencida: "Tu INE aparece como vencida.",
};

export interface AnalisisIne {
  curp: { estado: "exacta" | "aproximada" | "no_encontrada"; distancia: number | null };
  /** Proporción (0–1) de las palabras del nombre esperado que se encontraron en el texto. */
  nombre: { coincidencia: number };
  vigencia: { anio: number | null; vencida: boolean };
  /** Hay suficiente texto como para evaluar algo. */
  textoUtil: boolean;
}

export interface DecisionIne {
  resultado: "aprobado" | "revision_manual" | "rechazado";
  motivos: MotivoIne[];
}

/** UMBRALES PROVISIONALES: se ajustan con fotos reales. */
export const UMBRALES_INE = {
  caracteresMinimos: 80,
  curpDistanciaAprobada: 1,
  curpDistanciaRevision: 2,
  nombreAprobado: 0.75,
  nombreRevision: 0.5,
  similitudPalabra: 0.8,
} as const;

const PARTICULAS = new Set(["DE", "DEL", "LA", "LAS", "LOS", "Y", "MC", "MAC", "VAN", "VON"]);

/** Mayúsculas, sin acentos, solo letras y dígitos separados por un espacio. */
export function normalizarTextoOcr(t: string): string {
  return t.normalize("NFD").replace(/[̀-ͯ]/g, "").toUpperCase().replace(/[^A-Z0-9]+/g, " ").trim();
}

function buscarCurp(compacto: string, esperada: string): { estado: AnalisisIne["curp"]["estado"]; distancia: number | null } {
  let mejor = Infinity;
  for (const largo of [esperada.length - 1, esperada.length, esperada.length + 1]) {
    for (let i = 0; i + largo <= compacto.length; i++) {
      const d = levenshtein(compacto.slice(i, i + largo), esperada);
      if (d < mejor) mejor = d;
      if (mejor === 0) return { estado: "exacta", distancia: 0 };
    }
  }
  if (mejor <= UMBRALES_INE.curpDistanciaRevision) return { estado: "aproximada", distancia: mejor };
  return { estado: "no_encontrada", distancia: Number.isFinite(mejor) ? mejor : null };
}

function coincidenciaNombre(palabrasTexto: string[], nombre: string): number {
  const esperadas = normalizarTextoOcr(nombre).split(" ").filter((p) => p.length >= 2 && !PARTICULAS.has(p));
  if (!esperadas.length) return 0;
  let halladas = 0;
  for (const p of esperadas) {
    const ok = palabrasTexto.some((t) => {
      if (p.length <= 3) return t === p; // palabras cortas: exactas (el OCR confundiría demasiado)
      const sim = 1 - levenshtein(t, p) / Math.max(t.length, p.length);
      return sim >= UMBRALES_INE.similitudPalabra;
    });
    if (ok) halladas++;
  }
  return halladas / esperadas.length;
}

/** Año de "VIGENCIA". Tolera O/0 e I/1 dentro del año. null si no se encuentra. */
function leerVigencia(texto: string): number | null {
  const m = /VIGENCIA\s*([0-9OIL]{4})\b/.exec(texto);
  if (!m) return null;
  const anio = Number(m[1]!.replace(/[OD]/g, "0").replace(/[IL]/g, "1"));
  return anio >= 2000 && anio <= 2100 ? anio : null;
}

export function analizarTextoIne(
  texto: string,
  esperado: { nombre: string; curp: string },
  ahora = new Date(),
): AnalisisIne {
  const norm = normalizarTextoOcr(texto);
  const compacto = norm.replace(/ /g, "");
  const palabras = norm.split(" ").filter(Boolean);
  const anio = leerVigencia(norm);
  // La INE es válida hasta el 31 de diciembre de su año de vigencia.
  return {
    curp: buscarCurp(compacto, normalizarCurp(esperado.curp)),
    nombre: { coincidencia: coincidenciaNombre(palabras, esperado.nombre) },
    vigencia: { anio, vencida: anio !== null && anio < ahora.getFullYear() },
    textoUtil: compacto.length >= UMBRALES_INE.caracteresMinimos,
  };
}

export function decidirCotejoIne(a: AnalisisIne): DecisionIne {
  if (!a.textoUtil) return { resultado: "rechazado", motivos: ["ilegible"] };

  const motivos: MotivoIne[] = [];
  const curpOk = a.curp.estado === "exacta" || (a.curp.estado === "aproximada" && (a.curp.distancia ?? 9) <= UMBRALES_INE.curpDistanciaAprobada);
  const nombreOk = a.nombre.coincidencia >= UMBRALES_INE.nombreAprobado;
  if (!curpOk) motivos.push("curp_no_legible");
  if (!nombreOk) motivos.push("nombre_no_legible");
  if (a.vigencia.vencida) motivos.push("vencida");

  if (a.vigencia.vencida) return { resultado: "rechazado", motivos };
  if (curpOk && nombreOk) return { resultado: "aprobado", motivos: [] };

  const algoCoincide = a.curp.estado !== "no_encontrada" || a.nombre.coincidencia >= UMBRALES_INE.nombreRevision;
  return { resultado: algoCoincide ? "revision_manual" : "rechazado", motivos };
}
