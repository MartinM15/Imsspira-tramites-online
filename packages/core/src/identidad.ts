// Validaciones estructurales de CURP y NSS (no consultan a RENAPO ni al IMSS).

const ALFABETO_CURP = "0123456789ABCDEFGHIJKLMNÑOPQRSTUVWXYZ";
const RE_CURP =
  /^[A-Z][AEIOUX][A-Z]{2}\d{2}(0[1-9]|1[0-2])(0[1-9]|[12]\d|3[01])[HMX](AS|BC|BS|CC|CL|CM|CS|CH|DF|DG|GT|GR|HG|JC|MC|MN|MS|NT|NL|OC|PL|QT|QR|SP|SL|SR|TC|TS|TL|VZ|YN|ZS|NE)[B-DF-HJ-NP-TV-Z]{3}[A-Z\d]\d$/;

export function normalizarCurp(curp: string): string {
  return curp.trim().toUpperCase();
}

export function digitoVerificadorCurp(curp17: string): number {
  let suma = 0;
  for (let i = 0; i < 17; i++) {
    const idx = ALFABETO_CURP.indexOf(curp17[i]!);
    if (idx < 0) return -1;
    suma += idx * (18 - i);
  }
  return (10 - (suma % 10)) % 10;
}

export function curpValida(entrada: string): boolean {
  const curp = normalizarCurp(entrada);
  if (!RE_CURP.test(curp)) return false;
  return digitoVerificadorCurp(curp.slice(0, 17)) === Number(curp[17]);
}

/** Luhn: el NSS (11 dígitos) lleva dígito verificador con este algoritmo. */
export function nssValido(entrada: string): boolean {
  const nss = entrada.replace(/\s|-/g, "");
  if (!/^\d{11}$/.test(nss)) return false;
  let suma = 0;
  for (let i = 0; i < 11; i++) {
    let d = Number(nss[10 - i]);
    if (i % 2 === 1) {
      d *= 2;
      if (d > 9) d -= 9;
    }
    suma += d;
  }
  return suma % 10 === 0;
}

/** Quita acentos, pasa a mayúsculas y colapsa espacios, para comparar nombres de la INE con el OCR. */
export function normalizarNombre(n: string): string {
  return n
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toUpperCase()
    .replace(/[^A-ZÑ\s]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

/** Distancia de Levenshtein, para tolerar errores de OCR. */
export function levenshtein(a: string, b: string): number {
  const dp = Array.from({ length: a.length + 1 }, (_, i) => [i, ...Array(b.length).fill(0)] as number[]);
  for (let j = 0; j <= b.length; j++) dp[0]![j] = j;
  for (let i = 1; i <= a.length; i++) {
    for (let j = 1; j <= b.length; j++) {
      dp[i]![j] = Math.min(
        dp[i - 1]![j]! + 1,
        dp[i]![j - 1]! + 1,
        dp[i - 1]![j - 1]! + (a[i - 1] === b[j - 1] ? 0 : 1),
      );
    }
  }
  return dp[a.length]![b.length]!;
}

/** Similitud 0..1 entre el nombre capturado y el leído por OCR. */
export function similitudNombre(capturado: string, leido: string): number {
  const a = normalizarNombre(capturado);
  const b = normalizarNombre(leido);
  if (!a && !b) return 1;
  const max = Math.max(a.length, b.length);
  return 1 - levenshtein(a, b) / max;
}

export type ResultadoCotejoIne = "aprobado" | "revision_manual" | "rechazado";

/** CURP debe coincidir exacto (tras normalizar); el nombre con tolerancia. Umbrales ajustables con datos reales. */
export function cotejarIne(
  prellenado: { nombre: string; curp: string },
  ocr: { nombre: string; curp: string },
  umbrales = { nombreAprobado: 0.92, nombreRevision: 0.8 },
): ResultadoCotejoIne {
  const curpIgual = normalizarCurp(prellenado.curp) === normalizarCurp(ocr.curp);
  const s = similitudNombre(prellenado.nombre, ocr.nombre);
  if (curpIgual && s >= umbrales.nombreAprobado) return "aprobado";
  if (s >= umbrales.nombreRevision || curpIgual) return "revision_manual";
  return "rechazado";
}
