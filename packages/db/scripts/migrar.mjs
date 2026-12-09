// Aplica supabase/migrations/*.sql en orden, cada una en una transacción, y las registra
// en la tabla _migraciones (con RLS, como todas). Uso: node --env-file=apps/web/.env.local packages/db/scripts/migrar.mjs
import postgres from "postgres";
import { readdirSync, readFileSync } from "node:fs";

const url = process.env.DIRECT_URL;
if (!url) throw new Error("Falta DIRECT_URL");
const dir = new URL("../../../supabase/migrations/", import.meta.url);
const sql = postgres(url, { max: 1, prepare: false, onnotice: () => {} });

try {
  await sql`create table if not exists _migraciones (nombre text primary key, aplicada_en timestamptz not null default now())`;
  await sql`alter table _migraciones enable row level security`;
  const hechas = new Set((await sql`select nombre from _migraciones`).map((r) => r.nombre));
  for (const f of readdirSync(dir).filter((n) => n.endsWith(".sql")).sort()) {
    if (hechas.has(f)) { console.log("ya aplicada:", f); continue; }
    await sql.begin(async (tx) => {
      await tx.unsafe(readFileSync(new URL(f, dir), "utf8"));
      await tx`insert into _migraciones (nombre) values (${f})`;
    });
    console.log("aplicada:", f);
  }
} finally {
  await sql.end();
}
