import { createHash } from "node:crypto";

// Funciones ligeras compartidas por las acciones del firmante y el generador de PDF (que sí es pesado: react-pdf, qrcode).
export const RUTA_FIRMA_REPRESENTANTE = "firma-representante.png";
export const sha256 = (b: Uint8Array) => createHash("sha256").update(b).digest("hex");
export const rutaFirmado = (solicitudId: string, tipo: "prestacion" | "compromiso" | "constancia") => `${solicitudId}/firmado/${tipo}.pdf`;
