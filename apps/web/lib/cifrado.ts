import "server-only";
import { crearCifrador, type Cifrador } from "@imsspira/core";

let cifrador: Cifrador | undefined;
export const cifradorApp = (): Cifrador => (cifrador ??= crearCifrador());

/** Contexto autenticado por registro y campo: un valor copiado a otra fila no se descifra. */
export const contextoCampo = (solicitudId: string, campo: "curp" | "nss" | "afore") => `solicitud:${solicitudId}:${campo}`;

export const aBytes = (texto: string) => Buffer.from(texto, "utf8");
export const deBytes = (b: Buffer) => b.toString("utf8");
