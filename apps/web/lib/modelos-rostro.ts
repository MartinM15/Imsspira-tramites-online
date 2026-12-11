import "server-only";
import { createHash } from "node:crypto";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { almacen } from "./almacen";
import { MODELOS_ROSTRO } from "./modelos-rostro-datos";
import type { FuenteModelos } from "./rostro-onnx";

const sha256 = (b: Uint8Array) => createHash("sha256").update(b).digest("hex");

/**
 * Los modelos viven en el bucket privado "modelos" (no engordan el despliegue). Se bajan una vez por instancia a /tmp y
 * SIEMPRE se verifica su huella: si alguien cambiara el archivo del bucket, no se usaría.
 */
async function cargar(m: { archivo: string; sha256: string }): Promise<Uint8Array> {
  const dir = join(tmpdir(), "imsspira-modelos");
  const ruta = join(dir, m.archivo);
  try {
    const local = await readFile(ruta);
    if (sha256(local) === m.sha256) return local;
  } catch { /* no está en caché */ }
  const bytes = await almacen.descargar("modelos", m.archivo);
  if (!bytes) throw new Error(`Falta el modelo ${m.archivo} en el bucket "modelos" (corre packages/db/scripts/subir-modelos.mjs)`);
  if (sha256(bytes) !== m.sha256) throw new Error(`La huella del modelo ${m.archivo} no coincide: no se usa`);
  await mkdir(dir, { recursive: true });
  await writeFile(ruta, bytes).catch(() => {});
  return bytes;
}

export const fuenteModelos: FuenteModelos = {
  yunet: () => cargar(MODELOS_ROSTRO.yunet),
  sface: () => cargar(MODELOS_ROSTRO.sface),
};
