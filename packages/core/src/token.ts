import { createHash, randomBytes, timingSafeEqual } from "node:crypto";

export const VIGENCIA_ENLACE_HORAS = 72;

/** Token opaco de 256 bits. Se entrega al cliente en el enlace; en la BD solo se guarda su hash. */
export function generarToken(): string {
  return randomBytes(32).toString("base64url");
}

export function hashToken(token: string): string {
  return createHash("sha256").update(token).digest("hex");
}

export function hashCoincide(token: string, hashGuardado: string): boolean {
  const a = Buffer.from(hashToken(token), "hex");
  const b = Buffer.from(hashGuardado, "hex");
  return a.length === b.length && timingSafeEqual(a, b);
}

export function expiraEn(creado: Date, horas = VIGENCIA_ENLACE_HORAS): Date {
  return new Date(creado.getTime() + horas * 3600_000);
}

export type EstadoEnlace = "valido" | "expirado" | "usado" | "cancelado";

export function estadoEnlace(
  e: { expira: Date; usadoEn: Date | null; canceladoEn: Date | null },
  ahora = new Date(),
): EstadoEnlace {
  if (e.canceladoEn) return "cancelado";
  if (e.usadoEn) return "usado";
  if (ahora >= e.expira) return "expirado";
  return "valido";
}

export function enlaceWhatsApp(telefonoMx10: string, mensaje: string): string {
  const digitos = telefonoMx10.replace(/\D/g, "");
  const con52 = digitos.length === 10 ? `52${digitos}` : digitos;
  return `https://wa.me/${con52}?text=${encodeURIComponent(mensaje)}`;
}
