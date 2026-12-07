import { createCipheriv, createDecipheriv, createHmac, hkdfSync, randomBytes } from "node:crypto";

/**
 * Cifrado de campos a nivel de aplicación (AES-256-GCM, cifrado por sobres).
 *
 * - `APP_MASTER_KEY` (32 bytes, base64) nunca cifra datos directamente: de ella se derivan,
 *   con HKDF, llaves distintas por propósito ("datos", "secretos", "busqueda").
 * - Cada valor usa su propia llave de datos (DEK) aleatoria, cifrada ("envuelta") con la llave del propósito.
 * - El contexto (p. ej. "firmante:<id>:curp") se autentica como AAD: un valor copiado a otro
 *   registro o campo no descifra.
 *
 * Formato: `v1.<DEK envuelta>.<iv>.<tag>.<texto cifrado>` (cada parte en base64url; la DEK envuelta
 * es iv‖tag‖llave). La versión permite rotar el formato o la llave en el futuro.
 */

export type Proposito = "datos" | "secretos";

const VERSION = "v1";
const LLAVE_BYTES = 32;
const IV_BYTES = 12;
const TAG_BYTES = 16;

export class ErrorCifrado extends Error {
  constructor(mensaje: string) {
    super(mensaje);
    this.name = "ErrorCifrado";
  }
}

export function generarLlaveMaestra(): string {
  return randomBytes(LLAVE_BYTES).toString("base64");
}

function leerMaestra(maestraBase64: string | undefined): Buffer {
  if (!maestraBase64) throw new ErrorCifrado("Falta APP_MASTER_KEY");
  const llave = Buffer.from(maestraBase64, "base64");
  if (llave.length !== LLAVE_BYTES) {
    throw new ErrorCifrado("APP_MASTER_KEY debe ser de 32 bytes en base64");
  }
  return llave;
}

function derivar(maestra: Buffer, info: string): Buffer {
  return Buffer.from(hkdfSync("sha256", maestra, Buffer.alloc(0), `imsspira:${info}`, LLAVE_BYTES));
}

function aes(llave: Buffer, iv: Buffer, aad: Buffer, entrada: Buffer, modo: "cifrar"): { salida: Buffer; tag: Buffer };
function aes(llave: Buffer, iv: Buffer, aad: Buffer, entrada: Buffer, modo: "descifrar", tag: Buffer): Buffer;
function aes(llave: Buffer, iv: Buffer, aad: Buffer, entrada: Buffer, modo: string, tag?: Buffer): unknown {
  if (modo === "cifrar") {
    const c = createCipheriv("aes-256-gcm", llave, iv);
    c.setAAD(aad);
    const salida = Buffer.concat([c.update(entrada), c.final()]);
    return { salida, tag: c.getAuthTag() };
  }
  const d = createDecipheriv("aes-256-gcm", llave, iv);
  d.setAAD(aad);
  d.setAuthTag(tag!);
  return Buffer.concat([d.update(entrada), d.final()]);
}

export interface Cifrador {
  cifrar(texto: string, proposito: Proposito, contexto: string): string;
  descifrar(valor: string, proposito: Proposito, contexto: string): string;
  /** HMAC determinista del CURP (normalizado) para buscar sin descifrar. Hex. */
  huellaCurp(curp: string): string;
}

export function crearCifrador(maestraBase64: string | undefined = process.env.APP_MASTER_KEY): Cifrador {
  const maestra = leerMaestra(maestraBase64);
  const llaves: Record<Proposito, Buffer> = {
    datos: derivar(maestra, "datos"),
    secretos: derivar(maestra, "secretos"),
  };
  const llaveBusqueda = derivar(maestra, "busqueda");

  return {
    cifrar(texto, proposito, contexto) {
      const aad = Buffer.from(`${proposito}|${contexto}`, "utf8");
      const dek = randomBytes(LLAVE_BYTES);

      const ivDek = randomBytes(IV_BYTES);
      const envuelta = aes(llaves[proposito], ivDek, aad, dek, "cifrar");

      const iv = randomBytes(IV_BYTES);
      const dato = aes(dek, iv, aad, Buffer.from(texto, "utf8"), "cifrar");

      const dekEnvuelta = Buffer.concat([ivDek, envuelta.tag, envuelta.salida]);
      return [
        VERSION,
        dekEnvuelta.toString("base64url"),
        iv.toString("base64url"),
        dato.tag.toString("base64url"),
        dato.salida.toString("base64url"),
      ].join(".");
    },

    descifrar(valor, proposito, contexto) {
      const partes = valor.split(".");
      if (partes.length !== 5 || partes[0] !== VERSION) throw new ErrorCifrado("Formato de valor cifrado no reconocido");
      const [, dekB64, ivB64, tagB64, ctB64] = partes as [string, string, string, string, string];
      const aad = Buffer.from(`${proposito}|${contexto}`, "utf8");
      try {
        const dekEnvuelta = Buffer.from(dekB64, "base64url");
        const ivDek = dekEnvuelta.subarray(0, IV_BYTES);
        const tagDek = dekEnvuelta.subarray(IV_BYTES, IV_BYTES + TAG_BYTES);
        const dekCifrada = dekEnvuelta.subarray(IV_BYTES + TAG_BYTES);
        const dek = aes(llaves[proposito], ivDek, aad, dekCifrada, "descifrar", tagDek);

        const plano = aes(
          dek,
          Buffer.from(ivB64, "base64url"),
          aad,
          Buffer.from(ctB64, "base64url"),
          "descifrar",
          Buffer.from(tagB64, "base64url"),
        );
        return plano.toString("utf8");
      } catch {
        // Mensaje genérico: no revelar si falló la llave, el contexto o la integridad.
        throw new ErrorCifrado("No se pudo descifrar el valor");
      }
    },

    huellaCurp(curp) {
      return createHmac("sha256", llaveBusqueda).update(curp.trim().toUpperCase()).digest("hex");
    },
  };
}
