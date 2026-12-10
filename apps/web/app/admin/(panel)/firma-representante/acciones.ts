"use server";
import { revalidatePath } from "next/cache";
import sharp from "sharp";
import { almacen } from "@/lib/almacen";
import { registrarAuditoria } from "@/lib/auditoria";
import { bd } from "@/lib/bd";
import { RUTA_FIRMA_REPRESENTANTE } from "@/lib/firmado-util";
import { requerirSesion } from "@/lib/sesion";

export interface EstadoFirmaRep { error?: string; ok?: string }

/** Carga la imagen de la firma del representante legal. Se normaliza a PNG de máximo 600×240 (los PDF la incrustan tal cual). */
export async function subirFirmaRepresentante(_: EstadoFirmaRep, datos: FormData): Promise<EstadoFirmaRep> {
  const sesion = await requerirSesion({ rol: "admin" });
  const archivo = datos.get("firma");
  if (!(archivo instanceof File) || archivo.size === 0) return { error: "Elige una imagen." };
  if (archivo.size > 900_000) return { error: "La imagen es muy pesada (máximo 900 KB)." };

  let png: Buffer;
  try {
    const meta = await sharp(Buffer.from(await archivo.arrayBuffer())).metadata();
    if (!meta.format || !["png", "jpeg", "webp"].includes(meta.format)) return { error: "Usa una imagen PNG, JPG o WebP." };
    png = await sharp(Buffer.from(await archivo.arrayBuffer())).rotate().resize(600, 240, { fit: "inside", withoutEnlargement: true }).png().toBuffer();
  } catch {
    return { error: "No se pudo leer la imagen." };
  }
  await almacen.subir("configuracion", RUTA_FIRMA_REPRESENTANTE, png, "image/png", true);
  await registrarAuditoria(bd(), { usuarioId: sesion.id, accion: "firma_representante_actualizada", detalle: { bytes: png.byteLength } });
  revalidatePath("/admin/firma-representante");
  return { ok: "Firma actualizada. Aparecerá en los documentos que se firmen desde ahora." };
}
