// Solo lectura: políticas RLS y permisos de anon/authenticated sobre public.
import postgres from "postgres";
const sql = postgres(process.env.DIRECT_URL, { max: 1, prepare: false });
try {
  const [{ n }] = await sql`select count(*)::int n from pg_policies where schemaname='public'`;
  console.log("Políticas en public:", n);
  const g = await sql`select grantee, count(distinct table_name)::int tablas, string_agg(distinct privilege_type, ',') privilegios from information_schema.role_table_grants where table_schema='public' and grantee in ('anon','authenticated') group by grantee`;
  console.table(g);
  const sinRls = await sql`select relname from pg_class c join pg_namespace n on n.oid=c.relnamespace where n.nspname='public' and relkind='r' and not relrowsecurity`;
  console.log("Tablas sin RLS:", sinRls.length ? sinRls.map((r) => r.relname).join(", ") : "ninguna");
} finally { await sql.end(); }
