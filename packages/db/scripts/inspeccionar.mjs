// Solo lectura: comprueba la conexión y lista las tablas del esquema public.
import postgres from "postgres";
const url = process.env.DIRECT_URL;
if (!url) throw new Error("Falta DIRECT_URL (usa --env-file=apps/web/.env.local)");
const sql = postgres(url, { max: 1, prepare: false });
try {
  const [v] = await sql`select version() as v, current_database() as db`;
  console.log("Conectado:", v.db, "|", v.v.split(" on ")[0]);
  const t = await sql`select c.relname, c.relrowsecurity as rls from pg_class c join pg_namespace n on n.oid=c.relnamespace where n.nspname='public' and c.relkind='r' order by 1`;
  console.log("Tablas en public:", t.length ? t.map((r) => `${r.relname}${r.rls ? " (RLS)" : ""}`).join(", ") : "ninguna");
} finally {
  await sql.end();
}
