// Crea (si faltan) los buckets PRIVADOS de Supabase Storage. Repetible: no toca los que ya existen.
// Uso: node --env-file=apps/web/.env.local packages/db/scripts/crear-buckets.mjs
const base = process.env.SUPABASE_URL;
const llave = process.env.SUPABASE_SERVICE_ROLE_KEY;
if (!base || !llave) throw new Error("Faltan SUPABASE_URL o SUPABASE_SERVICE_ROLE_KEY");

const MB = 1024 * 1024;
const BUCKETS = [
  { id: "ine", limite: 10 * MB, tipos: ["image/jpeg", "image/png", "image/webp"] },
  { id: "selfies", limite: 10 * MB, tipos: ["image/jpeg", "image/png", "image/webp"] },
  { id: "videos", limite: 50 * MB, tipos: ["video/webm", "video/mp4", "video/quicktime"] }, // 50 MB = tope del plan gratuito
  { id: "documentos", limite: 20 * MB, tipos: ["application/pdf"] },
  { id: "modelos", limite: 50 * MB, tipos: ["application/octet-stream"] }, // modelos de reconocimiento facial
  { id: "configuracion", limite: 2 * MB, tipos: ["image/png"] }, // firma del representante legal
  { id: "comprobantes", limite: 10 * MB, tipos: ["image/jpeg", "image/png", "image/webp"] }, // comprobante de domicilio
];

const h = { Authorization: `Bearer ${llave}`, apikey: llave, "Content-Type": "application/json" };
const existentes = await (await fetch(`${base}/storage/v1/bucket`, { headers: h })).json();
if (!Array.isArray(existentes)) throw new Error("No se pudo listar buckets: " + JSON.stringify(existentes));
const por = new Map(existentes.map((b) => [b.id, b]));

for (const b of BUCKETS) {
  if (por.has(b.id)) {
    const e = por.get(b.id);
    const mismos = e.file_size_limit === b.limite && [...(e.allowed_mime_types ?? [])].sort().join() === [...b.tipos].sort().join();
    if (!mismos) {
      const u = await fetch(`${base}/storage/v1/bucket/${b.id}`, {
        method: "PUT", headers: h, body: JSON.stringify({ public: false, file_size_limit: b.limite, allowed_mime_types: b.tipos }),
      });
      console.log(u.ok ? "actualizado:" : `ERROR ${u.status}:`, b.id, u.ok ? "(tipos y límite al día)" : await u.text());
    } else console.log("ya existe:", b.id, e.public ? "⚠ PÚBLICO" : "(privado)");
    continue;
  }
  const r = await fetch(`${base}/storage/v1/bucket`, {
    method: "POST", headers: h,
    body: JSON.stringify({ id: b.id, name: b.id, public: false, file_size_limit: b.limite, allowed_mime_types: b.tipos }),
  });
  console.log(r.ok ? "creado:" : `ERROR ${r.status}:`, b.id, r.ok ? "(privado)" : await r.text());
}
const final = await (await fetch(`${base}/storage/v1/bucket`, { headers: h })).json();
const publicos = final.filter((b) => b.public).map((b) => b.id);
console.log(publicos.length ? "⚠ Buckets públicos: " + publicos.join(", ") : "Todos los buckets son privados.");
