import "server-only";

/** En Vercel, solo "production" cuenta como producción (preview y development no bloquean enlaces). */
export function entorno(): "produccion" | "desarrollo" {
  const v = process.env.VERCEL_ENV;
  if (v) return v === "production" ? "produccion" : "desarrollo";
  return process.env.NODE_ENV === "production" ? "produccion" : "desarrollo";
}

/** URL pública para armar enlaces. Fija por variable de entorno: nunca se deriva de la petición. */
export function urlBase(): string {
  const u = process.env.APP_URL?.trim().replace(/\/+$/, "");
  if (!u || !/^https?:\/\/[^\s/]+$/.test(u)) throw new Error("APP_URL falta o no es válida (ej. https://firmas.imsspira.com)");
  return u;
}

const ZONA = "America/Mexico_City";
/** Fecha de hoy (o de `d`) en México, formato YYYY-MM-DD. */
export const fechaMx = (d = new Date()) => new Intl.DateTimeFormat("en-CA", { timeZone: ZONA }).format(d);

/**
 * Interruptor de PRUEBAS: permite generar enlaces en producción con la configuración legal en borrador.
 * Debe estar apagado (variable ausente) antes de usar el sistema con clientes reales.
 */
export const permitirBorrador = () => process.env.PERMITIR_ENLACES_BORRADOR === "1";
