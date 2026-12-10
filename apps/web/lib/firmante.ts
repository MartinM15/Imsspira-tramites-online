import "server-only";
import { and, count, eq, gt } from "drizzle-orm";
import { estadoEnlace, hashToken, type EstadoEnlace } from "@imsspira/core";
import { intentoAcceso, solicitud, tokenEnlace } from "@imsspira/db";
import { bd } from "./bd";

export interface EnlaceFirmante {
  tokenId: string;
  solicitudId: string;
  nombre: string;
  estado: (typeof solicitud.estado.enumValues)[number];
  estadoEnlace: EstadoEnlace;
  expira: Date;
}

/** Busca el enlace por el hash de su token (nunca se guarda ni se registra el token). null si no existe o tiene forma inválida. */
export async function resolverEnlace(token: string): Promise<EnlaceFirmante | null> {
  if (!/^[A-Za-z0-9_-]{43}$/.test(token)) return null; // 256 bits en base64url
  const [f] = await bd()
    .select({
      tokenId: tokenEnlace.id, solicitudId: solicitud.id, nombre: solicitud.nombre, estado: solicitud.estado,
      expira: tokenEnlace.expiraEn, usadoEn: tokenEnlace.usadoEn, canceladoEn: tokenEnlace.canceladoEn,
    })
    .from(tokenEnlace)
    .innerJoin(solicitud, eq(solicitud.id, tokenEnlace.solicitudId))
    .where(eq(tokenEnlace.tokenHash, hashToken(token)))
    .limit(1);
  if (!f) return null;
  return {
    tokenId: f.tokenId, solicitudId: f.solicitudId, nombre: f.nombre, estado: f.estado,
    estadoEnlace: estadoEnlace({ expira: f.expira, usadoEn: f.usadoEn, canceladoEn: f.canceladoEn }),
    expira: f.expira,
  };
}

/** Enlace utilizable: existe y está vigente. Si no, null. */
export async function enlaceVigente(token: string): Promise<EnlaceFirmante | null> {
  const e = await resolverEnlace(token);
  return e && e.estadoEnlace === "valido" ? e : null;
}

/**
 * Límite de intentos por clave (tabla intento_acceso, sin Redis). Registra el intento y dice si se excedió.
 * La clave es un hash del enlace o de la IP, nunca el token.
 */
export async function excedeLimite(clave: string, tipo: string, max: number, ventanaMin: number): Promise<boolean> {
  const desde = new Date(Date.now() - ventanaMin * 60_000);
  const [{ n } = { n: 0 }] = await bd().select({ n: count() }).from(intentoAcceso)
    .where(and(eq(intentoAcceso.clave, clave), eq(intentoAcceso.tipo, tipo), gt(intentoAcceso.creadoEn, desde)));
  if (n >= max) return true;
  await bd().insert(intentoAcceso).values({ clave, tipo });
  return false;
}
