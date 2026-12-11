// Descarga los modelos faciales de OpenCV Zoo, verifica su huella SHA-256 y los sube al bucket privado "modelos".
// Repetible: no sube de nuevo los que ya están. Uso: node --env-file=apps/web/.env.local packages/db/scripts/subir-modelos.mjs
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { createClient } from "@supabase/supabase-js";

// Se lee del mismo archivo que usa la app, para que no puedan desincronizarse.
const fuente = readFileSync(new URL("../../../apps/web/lib/modelos-rostro-datos.ts", import.meta.url), "utf8");
const modelos = [...fuente.matchAll(/archivo: "([^"]+)",\s+sha256: "([0-9a-f]{64})",\s+origen: "([^"]+)"/g)].map((m) => ({ archivo: m[1], sha256: m[2], origen: m[3] }));
if (modelos.length !== 2) throw new Error("No se pudieron leer los modelos de modelos-rostro-datos.ts");

const sb = createClient(process.env.SUPABASE_URL, process.env.SUPABASE_SERVICE_ROLE_KEY, { auth: { persistSession: false } });
for (const m of modelos) {
  const existe = await sb.storage.from("modelos").exists(m.archivo);
  if (existe.data) { console.log("ya está:", m.archivo); continue; }
  const r = await fetch(m.origen, { redirect: "follow" });
  if (!r.ok) throw new Error(`No se pudo descargar ${m.archivo}: ${r.status}`);
  const bytes = Buffer.from(await r.arrayBuffer());
  const h = createHash("sha256").update(bytes).digest("hex");
  if (h !== m.sha256) throw new Error(`¡Huella distinta para ${m.archivo}! esperada ${m.sha256}, recibida ${h}. No se sube.`);
  const { error } = await sb.storage.from("modelos").upload(m.archivo, bytes, { contentType: "application/octet-stream", upsert: false });
  if (error) throw error;
  console.log("subido:", m.archivo, `(${(bytes.length / 1048576).toFixed(1)} MB, huella verificada)`);
}
