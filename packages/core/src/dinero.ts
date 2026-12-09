// Dinero siempre en centavos (enteros). Nunca flotantes.

const UNIDADES = [
  "", "UN", "DOS", "TRES", "CUATRO", "CINCO", "SEIS", "SIETE", "OCHO", "NUEVE",
  "DIEZ", "ONCE", "DOCE", "TRECE", "CATORCE", "QUINCE", "DIECISÉIS",
  "DIECISIETE", "DIECIOCHO", "DIECINUEVE", "VEINTE", "VEINTIÚN", "VEINTIDÓS",
  "VEINTITRÉS", "VEINTICUATRO", "VEINTICINCO", "VEINTISÉIS", "VEINTISIETE",
  "VEINTIOCHO", "VEINTINUEVE",
];
const DECENAS = ["", "", "", "TREINTA", "CUARENTA", "CINCUENTA", "SESENTA", "SETENTA", "OCHENTA", "NOVENTA"];
const CENTENAS = [
  "", "CIENTO", "DOSCIENTOS", "TRESCIENTOS", "CUATROCIENTOS", "QUINIENTOS",
  "SEISCIENTOS", "SETECIENTOS", "OCHOCIENTOS", "NOVECIENTOS",
];

/** Convierte 0..999 a palabras (con "UN" para apócope). */
function menorDeMil(n: number): string {
  if (n === 0) return "";
  if (n === 100) return "CIEN";
  const partes: string[] = [];
  const c = Math.floor(n / 100);
  const resto = n % 100;
  if (c > 0) partes.push(CENTENAS[c]!);
  if (resto > 0) {
    if (resto < 30) {
      partes.push(UNIDADES[resto]!);
    } else {
      const d = Math.floor(resto / 10);
      const u = resto % 10;
      partes.push(u === 0 ? DECENAS[d]! : `${DECENAS[d]!} Y ${UNIDADES[u]!}`);
    }
  }
  return partes.join(" ");
}

/** Enteros 0..999,999,999,999 a palabras en mayúsculas. */
export function enteroALetra(n: number): string {
  if (!Number.isInteger(n) || n < 0 || n > 999_999_999_999) {
    throw new RangeError("Número fuera de rango");
  }
  if (n === 0) return "CERO";

  const millones = Math.floor(n / 1_000_000);
  const miles = Math.floor((n % 1_000_000) / 1000);
  const unidades = n % 1000;
  const partes: string[] = [];

  if (millones > 0) {
    if (millones === 1) partes.push("UN MILLÓN");
    else partes.push(`${enteroALetra(millones)} MILLONES`);
  }
  if (miles > 0) {
    partes.push(miles === 1 ? "MIL" : `${menorDeMil(miles)} MIL`);
  }
  if (unidades > 0) partes.push(menorDeMil(unidades));

  return partes.join(" ");
}

/**
 * Cantidad en letra al estilo de documentos mexicanos.
 * 900000 centavos -> "NUEVE MIL PESOS 00/100 M.N."
 */
export function centavosALetra(centavos: number): string {
  if (!Number.isInteger(centavos) || centavos < 0) {
    throw new RangeError("Los centavos deben ser un entero no negativo");
  }
  const pesos = Math.floor(centavos / 100);
  const cc = String(centavos % 100).padStart(2, "0");

  let palabras = enteroALetra(pesos);
  // "UN MILLÓN DE PESOS", "DOS MILLONES DE PESOS" (terminan en millón/millones)
  const terminaEnMillon = pesos >= 1_000_000 && pesos % 1_000_000 === 0;
  const sufijo = pesos === 1 ? "PESO" : terminaEnMillon ? "DE PESOS" : "PESOS";
  // Apócope: "UN" ante PESO ya viene de enteroALetra(1) = "UN"
  palabras = `${palabras} ${sufijo}`;
  return `${palabras} ${cc}/100 M.N.`;
}

export function pesosACentavos(pesos: number): number {
  return Math.round(pesos * 100);
}

export function formatoMoneda(centavos: number): string {
  const pesos = Math.floor(centavos / 100);
  const cc = String(centavos % 100).padStart(2, "0");
  return `$${pesos.toLocaleString("en-US")}.${cc}`;
}

/**
 * Convierte texto capturado ("30,000", "$1,234.5", "1234.50") a centavos enteros, sin pasar por flotantes.
 * Devuelve null si no es un monto válido (negativos, más de 2 decimales, letras).
 */
export function textoACentavos(texto: string): number | null {
  const limpio = texto.trim().replace(/^\$/, "").replace(/,/g, "");
  const m = /^(\d{1,12})(?:\.(\d{1,2}))?$/.exec(limpio);
  if (!m) return null;
  const centavos = Number(m[1]) * 100 + Number((m[2] ?? "").padEnd(2, "0") || "0");
  return Number.isSafeInteger(centavos) ? centavos : null;
}
