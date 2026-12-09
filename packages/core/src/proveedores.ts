// Interfaces que aíslan lo que puede cambiar de proveedor (spec §8): visión y archivos.

export interface LecturaIne {
  nombre: string;
  curp: string;
  /** 0–1 */
  confianza: number;
}

export interface ProveedorOCR {
  /** Identifica quién hizo la lectura; se guarda con cada cotejo. "simulado" solo existe en pruebas. */
  readonly nombre: string;
  leerIne(imagenes: { frente: Uint8Array; reverso: Uint8Array }): Promise<LecturaIne | null>;
}

export type BucketPrivado = "ine" | "selfies" | "videos" | "documentos";

export interface AlmacenArchivos {
  /** URL de subida directa y de corta vida: el navegador sube sin pasar por el servidor. */
  urlSubida(bucket: BucketPrivado, ruta: string): Promise<{ url: string }>;
  /** Metadatos del objeto, o null si no existe. */
  info(bucket: BucketPrivado, ruta: string): Promise<{ bytes: number; mime: string } | null>;
  descargar(bucket: BucketPrivado, ruta: string): Promise<Uint8Array | null>;
  /** URL temporal de lectura (para el visor del panel). */
  urlLectura(bucket: BucketPrivado, ruta: string, segundos: number): Promise<string>;
}
