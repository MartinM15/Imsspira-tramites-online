// Interfaces que aíslan lo que puede cambiar de proveedor (spec §8): visión y archivos.

export interface TextoLeido {
  /** Texto completo que el OCR encontró en la imagen (sin interpretar). */
  texto: string;
  /** 0–1 */
  confianza: number;
}

export interface ProveedorOCR {
  /** Identifica quién hizo la lectura; se guarda con cada cotejo. "simulado" solo existe en pruebas. */
  readonly nombre: string;
  /** Lee el texto de la INE. El frente trae nombre, CURP y vigencia; null si no pudo leer nada. */
  leerTexto(imagenes: { frente: Uint8Array; reverso?: Uint8Array }): Promise<TextoLeido | null>;
}

export type BucketPrivado = "ine" | "selfies" | "videos" | "documentos" | "comprobantes" | "configuracion" | "modelos";

export interface AlmacenArchivos {
  /** URL de subida directa y de corta vida: el navegador sube sin pasar por el servidor. */
  urlSubida(bucket: BucketPrivado, ruta: string): Promise<{ url: string }>;
  /** Metadatos del objeto, o null si no existe. */
  info(bucket: BucketPrivado, ruta: string): Promise<{ bytes: number; mime: string } | null>;
  descargar(bucket: BucketPrivado, ruta: string): Promise<Uint8Array | null>;
  /** Guarda un archivo generado por el servidor. Falla si ya existe (los documentos firmados no se sobrescriben). */
  subir(bucket: BucketPrivado, ruta: string, contenido: Uint8Array, mime: string, sobrescribir?: boolean): Promise<void>;
  borrar(bucket: BucketPrivado, rutas: string[]): Promise<void>;
  /** URL temporal de lectura (para el visor del panel). */
  urlLectura(bucket: BucketPrivado, ruta: string, segundos: number): Promise<string>;
}
