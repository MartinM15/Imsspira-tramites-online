"use server";
import { randomUUID } from "node:crypto";
import { headers } from "next/headers";
import { and, count, eq, inArray, isNull } from "drizzle-orm";
import {
  analizarTextoIne, CAMPOS_DATOS_ADICIONALES, decidirCotejoIne, hashToken, validarDatosAdicionales, type MotivoIne, type TextoLeido,
} from "@imsspira/core";
import {
  comprobanteDomicilio, confirmacionDatos, cotejoIne, consentimiento, datosAdicionales, observacionFirmante, solicitud, verificacionIne,
} from "@imsspira/db";
import { almacen } from "@/lib/almacen";
import { registrarAuditoria } from "@/lib/auditoria";
import { bd } from "@/lib/bd";
import { cifradorApp, contextoCampo, deBytes } from "@/lib/cifrado";
import { enlaceVigente, excedeLimite } from "@/lib/firmante";
import { documentosDelTramite } from "@/lib/documentos-datos";
import { configLegal } from "@/lib/legal";
import { proveedorOcr } from "@/lib/proveedores";

// El firmante no tiene sesión: cada acción valida el token (hash, vigencia) y aplica límite de intentos.
// Estas acciones son endpoints públicos: nunca confiar en nada que no se haya vuelto a verificar aquí.

export interface RespuestaFirmante {
  error?: string;
  ok?: boolean;
  url?: string;
  ruta?: string;
  resultado?: "aprobado" | "revision_manual" | "reintento";
  intentosRestantes?: number;
  /** Qué no se pudo leer (para orientar al firmante sin revelar los datos esperados). */
  motivos?: MotivoIne[];
  /** Errores por campo (formulario de datos adicionales). */
  errores?: Record<string, string>;
}

const ENLACE_INVALIDO = "Este enlace ya no es válido. Pide uno nuevo a tu asesor.";
const DEMASIADOS = "Demasiados intentos. Espera unos minutos e inténtalo de nuevo.";
const RE_RUTA = /^[0-9a-f-]{36}\/ine-(frente|reverso)-[0-9a-f-]{36}\.jpg$/;
const MIN_BYTES = 10_000;
const MAX_BYTES = 10 * 1024 * 1024;

const claveLimite = (token: string) => hashToken(token);

async function datosPeticion() {
  const h = await headers();
  const ip = h.get("x-forwarded-for")?.split(",")[0]?.trim() ?? h.get("x-real-ip") ?? null;
  return { ip, userAgent: h.get("user-agent")?.slice(0, 300) ?? null };
}

/** Paso 1. El consentimiento se registra por POST (no al abrir el enlace: las vistas previas de WhatsApp lo abren). */
export async function aceptarConsentimiento(token: string, acepta: boolean): Promise<RespuestaFirmante> {
  const e = await enlaceVigente(token);
  if (!e) return { error: ENLACE_INVALIDO };
  if (await excedeLimite(claveLimite(token), "firmante_consent", 10, 60)) return { error: DEMASIADOS };
  if (!acepta) return { error: "Para continuar debes aceptar el tratamiento de tus datos." };
  if (e.estado !== "creada" && e.estado !== "enviada") return { ok: true }; // ya aceptado

  const { ip, userAgent } = await datosPeticion();
  await bd().transaction(async (tx) => {
    await tx.insert(consentimiento).values({
      solicitudId: e.solicitudId, tokenId: e.tokenId, configLegalVersion: configLegal.version,
      aceptaDatosSensibles: true, ip, userAgent,
    }).onConflictDoNothing();
    await tx.update(solicitud).set({ estado: "abierta" })
      .where(and(eq(solicitud.id, e.solicitudId), inArray(solicitud.estado, ["creada", "enviada"])));
    await registrarAuditoria(tx, {
      usuarioId: null, accion: "consentimiento_aceptado", solicitudId: e.solicitudId,
      detalle: { tokenId: e.tokenId, configLegal: configLegal.version },
    });
  });
  return { ok: true };
}

/** Paso 2a: URL firmada para que el navegador suba la imagen directo a Storage. La ruta la decide el servidor. */
export async function prepararSubidaIne(token: string, lado: "frente" | "reverso"): Promise<RespuestaFirmante> {
  const e = await enlaceVigente(token);
  if (!e || e.estado !== "abierta") return { error: ENLACE_INVALIDO };
  if (lado !== "frente" && lado !== "reverso") return { error: "Lado inválido." };
  if (await excedeLimite(claveLimite(token), "firmante_subida", 12, 60)) return { error: DEMASIADOS };

  const ruta = `${e.solicitudId}/ine-${lado}-${randomUUID()}.jpg`;
  try {
    const { url } = await almacen.urlSubida("ine", ruta);
    return { url, ruta };
  } catch (err) {
    console.error("prepararSubidaIne falló:", err instanceof Error ? err.message : err);
    return { error: "No se pudo preparar la subida. Inténtalo de nuevo." };
  }
}

/** Paso 2b: tras subir, el servidor verifica que el archivo exista y sea una imagen razonable antes de registrarlo. */
export async function confirmarSubidaIne(
  token: string, lado: "frente" | "reverso", ruta: string, nitidez: number, brillo: number,
): Promise<RespuestaFirmante> {
  const e = await enlaceVigente(token);
  if (!e || e.estado !== "abierta") return { error: ENLACE_INVALIDO };
  if (!RE_RUTA.test(ruta) || !ruta.startsWith(`${e.solicitudId}/ine-${lado}-`)) return { error: "Archivo inválido." };

  const info = await almacen.info("ine", ruta);
  if (!info) return { error: "No encontramos la imagen subida. Inténtalo de nuevo." };
  if (info.mime !== "image/jpeg" || info.bytes < MIN_BYTES || info.bytes > MAX_BYTES) return { error: "La imagen no es válida. Vuelve a tomarla." };

  const num = (n: number, max: number) => (Number.isFinite(n) && n >= 0 && n <= max ? n : null);
  await bd().transaction(async (tx) => {
    await tx.update(verificacionIne).set({ reemplazadaEn: new Date() })
      .where(and(eq(verificacionIne.solicitudId, e.solicitudId), eq(verificacionIne.lado, lado), isNull(verificacionIne.reemplazadaEn)));
    await tx.insert(verificacionIne).values({
      solicitudId: e.solicitudId, lado, ruta, bytes: info.bytes, mime: info.mime, nitidez: num(nitidez, 1e9), brillo: num(brillo, 255),
    });
    await registrarAuditoria(tx, { usuarioId: null, accion: "ine_subida", solicitudId: e.solicitudId, detalle: { lado, bytes: info.bytes } });
  });
  return { ok: true };
}

const MAX_INTENTOS = 3;

/** Paso 2c: cotejo de la INE contra los datos del asesor. Aprobado → ine_ok; dudoso o sin proveedor → revisión manual. */
export async function verificarIne(token: string): Promise<RespuestaFirmante> {
  const e = await enlaceVigente(token);
  if (!e || e.estado !== "abierta") return { error: ENLACE_INVALIDO };
  if (await excedeLimite(claveLimite(token), "firmante_verificar", 8, 60)) return { error: DEMASIADOS };

  const db = bd();
  const imagenes = await db.select({ lado: verificacionIne.lado, ruta: verificacionIne.ruta }).from(verificacionIne)
    .where(and(eq(verificacionIne.solicitudId, e.solicitudId), isNull(verificacionIne.reemplazadaEn)));
  const frente = imagenes.find((i) => i.lado === "frente");
  const reverso = imagenes.find((i) => i.lado === "reverso");
  if (!frente || !reverso) return { error: "Falta subir el frente o el reverso de tu INE." };

  const [s] = await db.select({ nombre: solicitud.nombre, curp: solicitud.curpCifrado }).from(solicitud).where(eq(solicitud.id, e.solicitudId));
  if (!s) return { error: ENLACE_INVALIDO };
  const curp = cifradorApp().descifrar(deBytes(s.curp), "datos", contextoCampo(e.solicitudId, "curp"));
  const prellenado = { nombre: s.nombre, curp };

  // 1) Lectura. Si no hay lector o falla, no se bloquea al cliente: una persona lo revisa.
  const proveedor = proveedorOcr(prellenado);
  let proveedorUsado = proveedor?.nombre ?? "ninguno";
  let lectura: TextoLeido | null = null;
  if (proveedor) {
    try {
      const bytes = proveedor.nombre === "simulado" ? new Uint8Array() : await almacen.descargar("ine", frente.ruta);
      if (!bytes) return { error: "No se pudo leer la imagen. Vuelve a subirla." };
      lectura = await proveedor.leerTexto({ frente: bytes });
    } catch (err) {
      console.error("OCR falló:", err instanceof Error ? err.message : err);
      proveedorUsado = `${proveedor.nombre}_error`;
    }
  }

  // 2) Análisis: ¿se leen el CURP y el nombre capturados? ¿la INE está vigente?
  const analisis = lectura ? analizarTextoIne(lectura.texto, prellenado) : null;
  const decision = analisis ? decidirCotejoIne(analisis) : { resultado: "revision_manual" as const, motivos: [] as MotivoIne[] };

  const [{ previos } = { previos: 0 }] = await db.select({ previos: count() }).from(cotejoIne).where(eq(cotejoIne.solicitudId, e.solicitudId));
  const intento = previos + 1;
  let resultado = decision.resultado;
  if (resultado === "rechazado" && intento >= MAX_INTENTOS) resultado = "revision_manual";

  await db.transaction(async (tx) => {
    await tx.insert(cotejoIne).values({
      solicitudId: e.solicitudId, resultado,
      similitudNombre: analisis ? Math.round(analisis.nombre.coincidencia * 1000) / 1000 : null,
      curpCoincide: analisis ? analisis.curp.estado !== "no_encontrada" && (analisis.curp.distancia ?? 9) <= 1 : null,
      proveedor: proveedorUsado,
    });
    if (resultado === "aprobado" || resultado === "revision_manual") {
      await tx.update(solicitud).set({ estado: resultado === "aprobado" ? "ine_ok" : "revision_manual" })
        .where(and(eq(solicitud.id, e.solicitudId), eq(solicitud.estado, "abierta")));
    }
    await registrarAuditoria(tx, {
      usuarioId: null, accion: "ine_cotejada", solicitudId: e.solicitudId,
      // Sin el texto leído, el nombre ni el CURP: solo el veredicto y por qué.
      detalle: { resultado, intento, proveedor: proveedorUsado, motivos: decision.motivos, confianzaOcr: lectura ? Math.round(lectura.confianza * 100) / 100 : null },
    });
  });

  if (resultado === "rechazado") return { ok: true, resultado: "reintento", intentosRestantes: MAX_INTENTOS - intento, motivos: decision.motivos };
  return { ok: true, resultado };
}

/**
 * Paso 4: domicilio, beneficiario y dos referencias. Se puede corregir mientras el trámite no avance más allá
 * de la verificación de identidad. Cada campo se valida en el servidor (la validación del navegador no cuenta).
 */
export async function guardarDatosAdicionales(token: string, entrada: Record<string, string>): Promise<RespuestaFirmante> {
  const e = await enlaceVigente(token);
  if (!e || (e.estado !== "ine_ok" && e.estado !== "rostro_ok")) return { error: ENLACE_INVALIDO };
  if (await excedeLimite(claveLimite(token), "firmante_datos", 30, 60)) return { error: DEMASIADOS };

  // Solo los campos esperados, y solo como texto: lo demás se ignora.
  const limpio: Record<string, string> = {};
  for (const k of CAMPOS_DATOS_ADICIONALES) limpio[k] = typeof entrada?.[k] === "string" ? entrada[k]!.slice(0, 300) : "";

  const [s] = await bd().select({ telefono: solicitud.telefono }).from(solicitud).where(eq(solicitud.id, e.solicitudId));
  if (!s) return { error: ENLACE_INVALIDO };

  const [foto] = await bd().select({ id: comprobanteDomicilio.id }).from(comprobanteDomicilio)
    .where(and(eq(comprobanteDomicilio.solicitudId, e.solicitudId), isNull(comprobanteDomicilio.reemplazadaEn)));
  if (!foto) return { error: "Sube la foto de tu comprobante de domicilio para continuar." };

  const { datos, errores } = validarDatosAdicionales(limpio, { telefonoCliente: s.telefono });
  if (!datos) return { errores, error: "Revisa los campos marcados." };

  const valores = { ...datos, solicitudId: e.solicitudId };
  await bd().transaction(async (tx) => {
    const previo = await tx.select({ id: datosAdicionales.solicitudId }).from(datosAdicionales).where(eq(datosAdicionales.solicitudId, e.solicitudId));
    await tx.insert(datosAdicionales).values(valores)
      .onConflictDoUpdate({ target: datosAdicionales.solicitudId, set: { ...datos, actualizadoEn: new Date() } });
    await registrarAuditoria(tx, {
      usuarioId: null, accion: previo.length ? "datos_adicionales_corregidos" : "datos_adicionales_capturados", solicitudId: e.solicitudId,
      detalle: { tokenId: e.tokenId }, // sin los datos capturados
    });
  });
  return { ok: true };
}

const REVISABLE = ["ine_ok", "rostro_ok"] as const;

/**
 * Paso 5: el firmante confirma los documentos que vio. Se guarda la huella del contenido exacto. Si los datos
 * cambiaron desde que los abrió (`hashVisto` ya no coincide), se le pide revisarlos de nuevo.
 */
export async function confirmarDocumentos(token: string, hashVisto: string): Promise<RespuestaFirmante> {
  const e = await enlaceVigente(token);
  if (!e || !(REVISABLE as readonly string[]).includes(e.estado)) return { error: ENLACE_INVALIDO };
  if (await excedeLimite(claveLimite(token), "firmante_confirmar", 10, 60)) return { error: DEMASIADOS };

  const d = await documentosDelTramite(e.solicitudId);
  if (!d) return { error: "Faltan tus datos adicionales." };
  if (d.hash !== hashVisto) return { error: "Tus documentos cambiaron. Vuelve a abrirlos y revísalos antes de confirmar." };

  const { ip, userAgent } = await datosPeticion();
  await bd().transaction(async (tx) => {
    await tx.insert(confirmacionDatos).values({
      solicitudId: e.solicitudId, tokenId: e.tokenId, documentosHash: d.hash, configLegalVersion: configLegal.version, ip, userAgent,
    }).onConflictDoNothing();
    await tx.update(solicitud).set({ estado: "datos_confirmados" })
      .where(and(eq(solicitud.id, e.solicitudId), inArray(solicitud.estado, [...REVISABLE])));
    await registrarAuditoria(tx, {
      usuarioId: null, accion: "documentos_confirmados", solicitudId: e.solicitudId,
      detalle: { tokenId: e.tokenId, documentosHash: d.hash, configLegal: configLegal.version },
    });
  });
  return { ok: true };
}

/** "Algo está mal": pausa el trámite y deja el mensaje al asesor. El firmante no edita los datos prellenados. */
export async function reportarProblema(token: string, mensaje: string): Promise<RespuestaFirmante> {
  const e = await enlaceVigente(token);
  if (!e || !(REVISABLE as readonly string[]).includes(e.estado)) return { error: ENLACE_INVALIDO };
  if (await excedeLimite(claveLimite(token), "firmante_reporte", 5, 60)) return { error: DEMASIADOS };
  const texto = String(mensaje ?? "").trim();
  if (texto.length < 5) return { error: "Cuéntanos qué está mal (mínimo 5 caracteres)." };

  const { ip } = await datosPeticion();
  await bd().transaction(async (tx) => {
    await tx.insert(observacionFirmante).values({ solicitudId: e.solicitudId, tokenId: e.tokenId, mensaje: texto.slice(0, 1000), ip });
    await tx.update(solicitud).set({ estado: "error_datos" })
      .where(and(eq(solicitud.id, e.solicitudId), inArray(solicitud.estado, [...REVISABLE])));
    await registrarAuditoria(tx, { usuarioId: null, accion: "problema_reportado", solicitudId: e.solicitudId, detalle: { tokenId: e.tokenId } }); // el mensaje va en observacion_firmante
  });
  return { ok: true };
}

const RE_RUTA_COMPROBANTE = /^[0-9a-f-]{36}\/comprobante-[0-9a-f-]{36}\.jpg$/;

/** Foto del comprobante de domicilio, paso 4: misma mecánica que la INE (URL firmada y subida directa). */
export async function prepararSubidaComprobante(token: string): Promise<RespuestaFirmante> {
  const e = await enlaceVigente(token);
  if (!e || !(REVISABLE as readonly string[]).includes(e.estado)) return { error: ENLACE_INVALIDO };
  if (await excedeLimite(claveLimite(token), "firmante_subida", 12, 60)) return { error: DEMASIADOS };
  const ruta = `${e.solicitudId}/comprobante-${randomUUID()}.jpg`;
  try {
    const { url } = await almacen.urlSubida("comprobantes", ruta);
    return { url, ruta };
  } catch (err) {
    console.error("prepararSubidaComprobante falló:", err instanceof Error ? err.message : err);
    return { error: "No se pudo preparar la subida. Inténtalo de nuevo." };
  }
}

export async function confirmarSubidaComprobante(token: string, ruta: string, nitidez: number, brillo: number): Promise<RespuestaFirmante> {
  const e = await enlaceVigente(token);
  if (!e || !(REVISABLE as readonly string[]).includes(e.estado)) return { error: ENLACE_INVALIDO };
  if (!RE_RUTA_COMPROBANTE.test(ruta) || !ruta.startsWith(`${e.solicitudId}/comprobante-`)) return { error: "Archivo inválido." };

  const info = await almacen.info("comprobantes", ruta);
  if (!info) return { error: "No encontramos la imagen subida. Inténtalo de nuevo." };
  if (info.mime !== "image/jpeg" || info.bytes < MIN_BYTES || info.bytes > MAX_BYTES) return { error: "La imagen no es válida. Vuelve a tomarla." };

  const num = (n: number, max: number) => (Number.isFinite(n) && n >= 0 && n <= max ? n : null);
  await bd().transaction(async (tx) => {
    await tx.update(comprobanteDomicilio).set({ reemplazadaEn: new Date() })
      .where(and(eq(comprobanteDomicilio.solicitudId, e.solicitudId), isNull(comprobanteDomicilio.reemplazadaEn)));
    await tx.insert(comprobanteDomicilio).values({
      solicitudId: e.solicitudId, ruta, bytes: info.bytes, mime: info.mime, nitidez: num(nitidez, 1e9), brillo: num(brillo, 255),
    });
    await registrarAuditoria(tx, { usuarioId: null, accion: "comprobante_subido", solicitudId: e.solicitudId, detalle: { bytes: info.bytes } });
  });
  return { ok: true };
}
