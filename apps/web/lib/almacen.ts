import "server-only";
import { createClient } from "@supabase/supabase-js";
import type { AlmacenArchivos, BucketPrivado } from "@imsspira/core";

/** Supabase Storage con la llave de servicio (solo servidor). Los buckets son siempre privados. */
function cliente() {
  const url = process.env.SUPABASE_URL;
  const llave = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !llave) throw new Error("Faltan SUPABASE_URL o SUPABASE_SERVICE_ROLE_KEY");
  return createClient(url, llave, { auth: { persistSession: false, autoRefreshToken: false } });
}

export const almacen: AlmacenArchivos = {
  async urlSubida(bucket, ruta) {
    const { data, error } = await cliente().storage.from(bucket).createSignedUploadUrl(ruta);
    if (error || !data) throw new Error(`No se pudo crear la URL de subida: ${error?.message ?? "sin datos"}`);
    return { url: data.signedUrl };
  },

  async info(bucket, ruta) {
    const { data, error } = await cliente().storage.from(bucket).info(ruta);
    if (error || !data) return null;
    const d = data as unknown as { size?: number; contentType?: string };
    return typeof d.size === "number" && d.contentType ? { bytes: d.size, mime: d.contentType } : null;
  },

  async descargar(bucket, ruta) {
    const { data, error } = await cliente().storage.from(bucket).download(ruta);
    if (error || !data) return null;
    return new Uint8Array(await data.arrayBuffer());
  },

  async subir(bucket, ruta, contenido, mime, sobrescribir = false) {
    const { error } = await cliente().storage.from(bucket).upload(ruta, contenido, { contentType: mime, upsert: sobrescribir });
    if (error) throw new Error(`No se pudo guardar el archivo: ${error.message}`);
  },

  async borrar(bucket, rutas) {
    await cliente().storage.from(bucket).remove(rutas);
  },

  async urlLectura(bucket: BucketPrivado, ruta, segundos) {
    const { data, error } = await cliente().storage.from(bucket).createSignedUrl(ruta, segundos);
    if (error || !data) throw new Error("No se pudo crear la URL de lectura");
    return data.signedUrl;
  },
};
