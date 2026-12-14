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
  // IMPORTANTE: con el pooler de Supabase, si se lanzan MÁS consultas simultáneas que `max`, el pool se BLOQUEA (la página se
// cuelga hasta el statement_timeout de 2 min). Medido: max 5 con 5 consultas → ok; con 6 u 8 → colgado; max 10 con 6 → ok.
// Regla: ninguna ruta debe lanzar (Promise.all) más de ~8 consultas a la vez, contando las tareas en segundo plano.
const cliente = postgres(url, { prepare: false, max: 12, idle_timeout: 20, connect_timeout: 15 });
  return Object.assign(drizzle(cliente, { schema }), { cerrar: () => cliente.end() });
}

export type Bd = ReturnType<typeof crearBd>;
