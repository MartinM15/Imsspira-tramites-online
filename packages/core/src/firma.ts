// Firma electrónica sencilla (spec §4, paso 7): nombre escrito + trazo. Funciones puras, sin dependencias de servidor
// salvo el generador del código de verificación.
import { randomBytes } from "node:crypto";
import { similitudNombre } from "./identidad";

/** Trazo: lista de líneas; cada línea, una lista de puntos [x, y] normalizados entre 0 y 1. */
export type Trazo = [number, number][][];

export const LIMITES_TRAZO = { lineasMax: 40, puntosMax: 8000, puntosMin: 12, extensionMin: 0.12 } as const;

export function validarTrazo(t: unknown): { ok: true; trazo: Trazo } | { ok: false; error: string } {
  if (!Array.isArray(t) || t.length === 0) return { ok: false, error: "Dibuja tu firma." };
  if (t.length > LIMITES_TRAZO.lineasMax) return { ok: false, error: "La firma tiene demasiados trazos." };
  let puntos = 0;
  let minX = 1, maxX = 0, minY = 1, maxY = 0;
  const limpio: Trazo = [];
  for (const linea of t) {
    if (!Array.isArray(linea)) return { ok: false, error: "Firma inválida." };
    const nueva: [number, number][] = [];
    for (const p of linea) {
      if (!Array.isArray(p) || p.length !== 2) return { ok: false, error: "Firma inválida." };
      const [x, y] = p as [unknown, unknown];
      if (typeof x !== "number" || typeof y !== "number" || !Number.isFinite(x) || !Number.isFinite(y) || x < 0 || x > 1 || y < 0 || y > 1) {
        return { ok: false, error: "Firma inválida." };
      }
      nueva.push([Math.round(x * 1000) / 1000, Math.round(y * 1000) / 1000]);
      minX = Math.min(minX, x); maxX = Math.max(maxX, x); minY = Math.min(minY, y); maxY = Math.max(maxY, y);
      if (++puntos > LIMITES_TRAZO.puntosMax) return { ok: false, error: "La firma es demasiado detallada." };
    }
    if (nueva.length) limpio.push(nueva);
  }
  if (puntos < LIMITES_TRAZO.puntosMin || Math.max(maxX - minX, maxY - minY) < LIMITES_TRAZO.extensionMin) {
    return { ok: false, error: "La firma es muy corta. Dibújala completa." };
  }
  return { ok: true, trazo: limpio };
}

/** Trazo → path de SVG (para el PDF y la vista previa). */
export function trazoAPath(t: Trazo, ancho: number, alto: number): string {
  return t
    .map((linea) => linea.map(([x, y], i) => `${i === 0 ? "M" : "L"}${(x * ancho).toFixed(1)} ${(y * alto).toFixed(1)}`).join(" "))
    .join(" ");
}

/** El nombre escrito debe corresponder al del trámite (tolera acentos y un par de erratas). */
export function nombreFirmaValido(escrito: string, esperado: string, umbral = 0.8): boolean {
  const e = escrito.trim();
  return e.length >= 5 && similitudNombre(e, esperado) >= umbral;
}

const ALFABETO_CODIGO = "23456789ABCDEFGHJKLMNPQRSTUVWXYZ"; // sin 0/O/1/I/L: se dicta y se lee sin confusión
export const LARGO_CODIGO = 10;

export function generarCodigoVerificacion(): string {
  const b = randomBytes(LARGO_CODIGO);
  return Array.from(b, (x) => ALFABETO_CODIGO[x % ALFABETO_CODIGO.length]).join("");
}
export const formatearCodigo = (c: string) => `${c.slice(0, 5)}-${c.slice(5)}`;
/** Acepta "abcde-fghjk", minúsculas y espacios. null si no tiene la forma de un código. */
export function normalizarCodigo(c: string): string | null {
  const n = c.toUpperCase().replace(/[\s-]/g, "");
  return new RegExp(`^[${ALFABETO_CODIGO}]{${LARGO_CODIGO}}$`).test(n) ? n : null;
}
