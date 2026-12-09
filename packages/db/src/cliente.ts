import { drizzle } from "drizzle-orm/postgres-js";
import postgres from "postgres";
import * as schema from "./schema";

/**
 * Cliente de BD para el servidor. Usa el pooler en modo transacción (DATABASE_URL, puerto 6543),
 * que no admite sentencias preparadas: de ahí `prepare: false`.
 * Nunca importar desde código de navegador (regla 1: la BD no se expone al cliente).
 */
export function crearBd(url: string | undefined = process.env.DATABASE_URL) {
  if (!url) throw new Error("Falta DATABASE_URL");
  const cliente = postgres(url, { prepare: false, max: 5, idle_timeout: 20 });
  return Object.assign(drizzle(cliente, { schema }), { cerrar: () => cliente.end() });
}

export type Bd = ReturnType<typeof crearBd>;
