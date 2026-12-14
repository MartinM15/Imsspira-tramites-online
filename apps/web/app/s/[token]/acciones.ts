"use server";
import { createHash, randomUUID } from "node:crypto";
import { headers } from "next/headers";
import { after } from "next/server";
import { and, count, desc, eq, inArray, isNull } from "drizzle-orm";
import {
  ACCIONES_RETO, CAMPOS_DATOS_ADICIONALES, decidirCotejoIne, generarCodigoVerificacion, generarReto, hashToken, nombreFirmaValido,
  retoValido, validarDatosAdicionales, validarTrazo, type MotivoIne,
} from "@imsspira/core";
import {
  aceptacionHonorarios, comprobanteDomicilio, confirmacionDatos, cotejoIne, consentimiento, datosAdicionales, documentoFirmado, firma, historialCambios,
  observacionFirmante, retoFacial, solicitud, tokenEnlace, verificacionFacial, verificacionIne,
} from "@imsspira/db";
import { almacen } from "@/lib/almacen";
import { registrarAuditoria } from "@/lib/auditoria";
import { bd } from "@/lib/bd";
import { cifradorApp, contextoCampo, deBytes } from "@/lib/cifrado";
import { enlaceVigente, excedeLimite } from "@/lib/firmante";
import { procesarComparacion } from "@/lib/comparacion-facial";
import { documentosDelTramite } from "@/lib/documentos-datos";
import { cerrarEnlaceSiCompleto, estadoIdentidad, faltantesIdentidad, TEXTO_INE, TEXTO_ROSTRO } from "@/lib/identidad";
import { rutaFirmado, sha256 } from "@/lib/firmado-util";
import { configLegal } from "@/lib/legal";
import { esperarLectura, iniciarLectura, leerLectura, procesarLectura } from "@/lib/lectura-ine";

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
  /** Código de verificación (tras firmar). */
  codigo?: string;
  /** El trámite regresó a un paso anterior (el texto legal cambió): la pantalla debe recargarse. */
  reiniciar?: boolean;
  /** Reto de la selfie con prueba de vida. */
  reto?: { id: string; acciones: string[]; codigo: string };
}

const ENLACE_INVALIDO = "Este enlace ya no es válido. Pide uno nuevo a tu asesor.";
const DEMASIADOS = "Demasiados intentos. Espera unos minutos e inténtalo de nuevo.";
const RE_RUTA = /^[0-9a-f-]{36}\/ine-(frente|reverso)-[0-9a-f-]{36}\.jpg$/;
const MIN_BYTES = 10_000;
const MAX_BYTES = 10 * 1024 * 1024;

const claveLimite = (token: string) => hashToken(token);

/**
 * La INE se sube y verifica en su paso normal ("abierta") o al REPETIRla cuando el último resultado fue un rechazo (del
 * equipo o de un reintento), incluso si el cliente ya avanzó o ya firmó: las revisiones del equipo no frenan el proceso,
 * el paso se vuelve a pedir al final. Si el último resultado es aprobado o "en revisión", ya no se admiten más subidas.
 */
async function puedeTrabajarIne(e: { estado: string; solicitudId: string }): Promise<boolean> {
  if (e.estado === "abierta") return true;
  if (["creada", "enviada", "error_datos", "cancelada"].includes(e.estado)) return false;
  const { ine } = await estadoIdentidad(e.solicitudId);
  return ine === "rechazada_manual" || ine === "en_reintento" || ine === "no_realizada";
}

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
  if (!e || !(await puedeTrabajarIne(e))) return { error: ENLACE_INVALIDO };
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
  if (!e || !(await puedeTrabajarIne(e))) return { error: ENLACE_INVALIDO };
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

  // El frente trae el nombre y el CURP: se empieza a leer YA, mientras la persona toma la foto del reverso.
  if (lado === "frente" && (await iniciarLectura(e.solicitudId, ruta))) {
    after(() => procesarLectura(e.solicitudId, ruta).catch((err) => console.error("lectura anticipada falló:", err)));
  }
  return { ok: true };
}

const MAX_INTENTOS = 3;

/** Paso 2c: cotejo de la INE contra los datos del asesor. Aprobado → ine_ok; dudoso o sin proveedor → revisión manual. */
export async function verificarIne(token: string): Promise<RespuestaFirmante> {
  const e = await enlaceVigente(token);
  if (!e || !(await puedeTrabajarIne(e))) return { error: ENLACE_INVALIDO };
  if (await excedeLimite(claveLimite(token), "firmante_verificar", 8, 60)) return { error: DEMASIADOS };

  const t0 = Date.now();
  const db = bd();
  const imagenes = await db.select({ lado: verificacionIne.lado, ruta: verificacionIne.ruta }).from(verificacionIne)
    .where(and(eq(verificacionIne.solicitudId, e.solicitudId), isNull(verificacionIne.reemplazadaEn)));
  const frente = imagenes.find((i) => i.lado === "frente");
  const reverso = imagenes.find((i) => i.lado === "reverso");
  if (!frente || !reverso) return { error: "Falta subir el frente o el reverso de tu INE." };

  // 1) La lectura del frente normalmente ya terminó (se inició al subirlo). Si no existe, se hace aquí; si sigue en
  //    proceso, se espera un tope razonable y, si no llega, una persona lo revisa.
  let origen: "anticipada" | "espera" | "en_linea" = "anticipada";
  let fila = await leerLectura(frente.ruta);
  if (!fila) {
    origen = "en_linea";
    if (await iniciarLectura(e.solicitudId, frente.ruta)) await procesarLectura(e.solicitudId, frente.ruta);
    fila = await leerLectura(frente.ruta);
  } else if (fila.estado === "procesando") {
    origen = "espera";
    fila = await esperarLectura(frente.ruta, 25_000);
  }
  const lista = fila && fila.estado === "lista" ? fila : null;
  const analisis = lista?.analisis ?? null;
  const proveedorUsado = lista?.proveedor ?? (fila ? `${fila.proveedor ?? "ocr"}_tiempo` : "ninguno");
  const confianza = lista?.confianza ?? null;

  // 2) Veredicto sobre el análisis: ¿se leen el CURP y el nombre capturados? ¿la INE está vigente?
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
      // "En revisión" ya no frena al cliente: avanza igual y una persona del equipo confirma en paralelo.
      await tx.update(solicitud).set({ estado: "ine_ok" }).where(and(eq(solicitud.id, e.solicitudId), eq(solicitud.estado, "abierta")));
    }
    await registrarAuditoria(tx, {
      usuarioId: null, accion: "ine_cotejada", solicitudId: e.solicitudId,
      // Sin el texto leído, el nombre ni el CURP: solo el veredicto y por qué.
      detalle: { resultado, intento, proveedor: proveedorUsado, motivos: decision.motivos, confianzaOcr: confianza },
    });
  });

  await cerrarEnlaceSiCompleto(e.solicitudId, e.tokenId);
  console.log(JSON.stringify({ evento: "ine_verificar", origen, resultado, proveedor: proveedorUsado, ms_total: Date.now() - t0 }));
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

/** Regresa un trámite que estaba listo para firmar a un paso anterior, dejando constancia. Solo desde "honorarios_aceptados". */
async function reabrirPaso(solicitudId: string, a: "ine_ok" | "datos_confirmados", motivo: string): Promise<void> {
  await bd().transaction(async (tx) => {
    const [s] = await tx.select({ estado: solicitud.estado }).from(solicitud).where(eq(solicitud.id, solicitudId)).for("update");
    if (s?.estado !== "honorarios_aceptados") return;
    await tx.update(solicitud).set({ estado: a }).where(eq(solicitud.id, solicitudId));
    await tx.insert(historialCambios).values({ solicitudId, campo: "estado", valorAnterior: "honorarios_aceptados", valorNuevo: a, usuarioId: null });
    await registrarAuditoria(tx, { usuarioId: null, accion: "confirmacion_obsoleta", solicitudId, detalle: { regresaA: a, motivo } });
  });
}

/**
 * Paso 5: el firmante confirma los documentos que vio. Se guarda la huella del contenido exacto. Si los datos
 * cambiaron desde que los abrió (`hashVisto` ya no coincide), se le pide revisarlos de nuevo.
 */
export async function confirmarDocumentos(token: string, hashVisto: string): Promise<RespuestaFirmante> {
  const e = await enlaceVigente(token);
  if (!e || !(REVISABLE as readonly string[]).includes(e.estado)) return { error: ENLACE_INVALIDO };
  if (await excedeLimite(claveLimite(token), "firmante_confirmar", 20, 60)) return { error: DEMASIADOS };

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

/* ───────────── Paso 6: aceptación de honorarios con video ───────────── */

const MIMES_VIDEO = ["video/webm", "video/mp4", "video/quicktime"] as const;
const EXT_VIDEO: Record<string, string> = { "video/webm": "webm", "video/mp4": "mp4", "video/quicktime": "mov" };
const RE_RUTA_VIDEO = /^[0-9a-f-]{36}\/aceptacion-[0-9a-f-]{36}\.(webm|mp4|mov)$/;
const VIDEO_MIN_BYTES = 30_000;
const VIDEO_MAX_BYTES = 50 * 1024 * 1024;

export async function prepararSubidaVideo(token: string, mime: string): Promise<RespuestaFirmante> {
  const e = await enlaceVigente(token);
  if (!e || e.estado !== "datos_confirmados") return { error: ENLACE_INVALIDO };
  if (!(MIMES_VIDEO as readonly string[]).includes(mime)) return { error: "Tu navegador grabó el video en un formato no admitido." };
  if (await excedeLimite(claveLimite(token), "firmante_video", 15, 60)) return { error: DEMASIADOS };
  const ruta = `${e.solicitudId}/aceptacion-${randomUUID()}.${EXT_VIDEO[mime]}`;
  try {
    const { url } = await almacen.urlSubida("videos", ruta);
    return { url, ruta };
  } catch (err) {
    console.error("prepararSubidaVideo falló:", err instanceof Error ? err.message : err);
    return { error: "No se pudo preparar la subida. Inténtalo de nuevo." };
  }
}

/**
 * Registra la aceptación: casilla marcada, la huella del texto EXACTO que se le mostró y el video (con su huella SHA-256).
 * Si el monto o el texto cambiaron desde que los vio, se rechaza para que los lea de nuevo.
 */
export async function aceptarHonorarios(
  token: string, x: { ruta: string; mime: string; duracionMs: number; casilla: boolean; hashTexto: string },
): Promise<RespuestaFirmante> {
  const e = await enlaceVigente(token);
  if (!e || e.estado !== "datos_confirmados") return { error: ENLACE_INVALIDO };
  if (await excedeLimite(claveLimite(token), "firmante_aceptar", 15, 60)) return { error: DEMASIADOS };
  if (x.casilla !== true) return { error: "Marca la casilla para aceptar." };
  if (!RE_RUTA_VIDEO.test(x.ruta) || !x.ruta.startsWith(`${e.solicitudId}/aceptacion-`)) return { error: "Archivo inválido." };
  if (!(MIMES_VIDEO as readonly string[]).includes(x.mime)) return { error: "Formato de video no admitido." };
  const ms = Math.round(Number(x.duracionMs));
  if (!Number.isFinite(ms) || ms < 3000 || ms > 30_000) return { error: "El video debe durar entre 3 y 30 segundos." };

  const d = await documentosDelTramite(e.solicitudId);
  if (!d) return { error: "Faltan tus datos." };
  if (d.hashAceptacion !== x.hashTexto) return { error: "El monto o el texto cambiaron. Vuelve a leerlos antes de aceptar." };

  const info = await almacen.info("videos", x.ruta);
  if (!info || info.mime !== x.mime) return { error: "No encontramos el video subido. Inténtalo de nuevo." };
  if (info.bytes < VIDEO_MIN_BYTES || info.bytes > VIDEO_MAX_BYTES) return { error: "El video no es válido. Vuelve a grabarlo." };
  const bytes = await almacen.descargar("videos", x.ruta);
  if (!bytes) return { error: "No se pudo leer el video. Inténtalo de nuevo." };

  const { ip, userAgent } = await datosPeticion();
  await bd().transaction(async (tx) => {
    await tx.insert(aceptacionHonorarios).values({
      solicitudId: e.solicitudId, tokenId: e.tokenId, montoCentavos: d.honorarios.numero, textoHash: d.hashAceptacion,
      fraseVideo: d.aceptacion.fraseVideo, rutaVideo: x.ruta, videoBytes: info.bytes, videoMime: x.mime, videoSha256: sha256(bytes),
      videoDuracionMs: ms, configLegalVersion: configLegal.version, ip, userAgent,
    }).onConflictDoNothing();
    await tx.update(solicitud).set({ estado: "honorarios_aceptados" })
      .where(and(eq(solicitud.id, e.solicitudId), eq(solicitud.estado, "datos_confirmados")));
    await registrarAuditoria(tx, {
      usuarioId: null, accion: "honorarios_aceptados", solicitudId: e.solicitudId,
      detalle: { tokenId: e.tokenId, montoCentavos: d.honorarios.numero, textoHash: d.hashAceptacion, videoSha256: sha256(bytes) },
    });
  });
  return { ok: true };
}

/* ───────────── Paso 7: firma única y documentos finales ───────────── */

/**
 * Firma: valida el nombre escrito y el trazo, comprueba que los documentos no cambiaron desde que los confirmó, genera
 * los tres PDF finales, los guarda con su huella y deja el trámite en "firmada" con el enlace usado.
 */
export async function firmar(token: string, entrada: { nombreEscrito: string; trazo: unknown }): Promise<RespuestaFirmante> {
  const e = await enlaceVigente(token);
  if (!e || e.estado !== "honorarios_aceptados") return { error: ENLACE_INVALIDO };

  const nombreEscrito = String(entrada?.nombreEscrito ?? "").trim().replace(/\s+/g, " ");
  const t = validarTrazo(entrada?.trazo);
  if (!t.ok) return { error: t.error };

  const db = bd();
  const [s] = await db.select({ nombre: solicitud.nombre }).from(solicitud).where(eq(solicitud.id, e.solicitudId));
  if (!s) return { error: ENLACE_INVALIDO };
  if (!nombreFirmaValido(nombreEscrito, s.nombre)) return { error: "Escribe tu nombre completo, tal como aparece en tu INE." };

  // La verificación de identidad NO frena la firma: las revisiones del equipo van en paralelo y, si algo se rechaza,
  // el paso se le vuelve a pedir al cliente al final. Con FIRMA_ESPERA_VERIFICACION=1 se vuelve a exigir la aprobación antes de firmar.
  if (process.env.FIRMA_ESPERA_VERIFICACION === "1") {
    const [rostro] = await db.select({ estado: verificacionFacial.estado }).from(verificacionFacial)
      .where(and(eq(verificacionFacial.solicitudId, e.solicitudId), isNull(verificacionFacial.reemplazadaEn)));
    if (!rostro) return { error: "Falta tu selfie de verificación de identidad." };
    if (rostro.estado !== "aprobada") return { error: "Tu verificación de identidad todavía no está aprobada. Tu asesor la está revisando." };
  }
  const identidad = await estadoIdentidad(e.solicitudId);
  const faltan = await faltantesIdentidad(e.solicitudId);

  // La confirmación y la aceptación son evidencia del TRÁMITE: pueden haberse hecho en un enlace anterior (los enlaces se
  // regeneran al vencer). Se usa la más reciente, y se exige que coincida con el texto y los datos de AHORA.
  const [conf] = await db.select().from(confirmacionDatos).where(eq(confirmacionDatos.solicitudId, e.solicitudId)).orderBy(desc(confirmacionDatos.confirmadoEn)).limit(1);
  const [acept] = await db.select().from(aceptacionHonorarios).where(eq(aceptacionHonorarios.solicitudId, e.solicitudId)).orderBy(desc(aceptacionHonorarios.aceptadoEn)).limit(1);
  if (!conf || !acept) return { error: "Faltan pasos por completar." };
  const vista = await documentosDelTramite(e.solicitudId);
  if (!vista) return { error: "Faltan tus datos adicionales." };
  // Si el texto legal o los datos cambiaron después, se regresa al cliente justo al paso que debe repetir (en vez de dejarlo atorado).
  if (vista.hash !== conf.documentosHash) {
    await reabrirPaso(e.solicitudId, "ine_ok", "documentos_cambiaron");
    return { error: "El texto de tus documentos cambió desde que los confirmaste. Vuelve a revisarlos y confírmalos de nuevo.", reiniciar: true };
  }
  if (vista.hashAceptacion !== acept.textoHash) {
    await reabrirPaso(e.solicitudId, "datos_confirmados", "honorarios_cambiaron");
    return { error: "El monto o el texto de los honorarios cambió desde que los aceptaste. Vuelve a aceptarlos.", reiniciar: true };
  }

  // El límite de intentos solo cuenta los que llegan hasta aquí (generar y guardar los PDF, lo costoso): los intentos que
  // fallan por una validación (nombre, trazo, texto cambiado...) no deben dejar al cliente sin poder volver a intentarlo.
  if (await excedeLimite(claveLimite(token), "firmante_firmar", 10, 60)) return { error: DEMASIADOS };

  const { ip, userAgent } = await datosPeticion();
  const firmadoEn = new Date();
  const codigo = generarCodigoVerificacion();

  type Finales = Awaited<ReturnType<(typeof import("@/lib/firmado"))["generarDocumentosFirmados"]>>;
  let finales: Finales | undefined;
  const subidas: string[] = [];
  try {
    // react-pdf y qrcode pesan: solo se cargan al firmar, no al arrancar cada acción del firmante.
    const { generarDocumentosFirmados } = await import("@/lib/firmado");
    finales = await generarDocumentosFirmados({
      solicitudId: e.solicitudId, firmadoEn, codigo, nombreEscrito, trazo: t.trazo, aceptadoEn: acept.aceptadoEn,
      videoSha256: acept.videoSha256, ip, dispositivo: userAgent,
      identidad: { ine: TEXTO_INE[identidad.ine], rostro: TEXTO_ROSTRO[identidad.rostro] },
    });
    for (const doc of finales.documentos) {
      const ruta = rutaFirmado(e.solicitudId, doc.tipo);
      await almacen.subir("documentos", ruta, doc.pdf, "application/pdf");
      subidas.push(ruta);
    }
    await db.transaction(async (tx) => {
      const [actual] = await tx.select({ estado: solicitud.estado }).from(solicitud).where(eq(solicitud.id, e.solicitudId)).for("update");
      if (actual?.estado !== "honorarios_aceptados") throw new Error("estado_cambio");
      await tx.insert(firma).values({
        solicitudId: e.solicitudId, tokenId: e.tokenId, nombreEscrito, trazo: t.trazo, codigoVerificacion: codigo,
        documentosHash: conf.documentosHash, configLegalVersion: configLegal.version, firmadoEn, ip, userAgent,
      });
      for (const doc of finales!.documentos) {
        await tx.insert(documentoFirmado).values({
          solicitudId: e.solicitudId, tipo: doc.tipo, ruta: rutaFirmado(e.solicitudId, doc.tipo), sha256: doc.sha256, bytes: doc.pdf.byteLength,
        });
      }
      // El enlace se cierra al firmar, salvo que falte repetir la INE o la selfie: entonces sigue sirviendo para eso.
      if (!faltan.ine && !faltan.rostro) await tx.update(tokenEnlace).set({ usadoEn: firmadoEn }).where(eq(tokenEnlace.id, e.tokenId));
      await tx.update(solicitud).set({ estado: "firmada" }).where(eq(solicitud.id, e.solicitudId));
      await registrarAuditoria(tx, {
        usuarioId: null, accion: "documentos_firmados", solicitudId: e.solicitudId,
        detalle: { tokenId: e.tokenId, codigo, identidad, hashes: Object.fromEntries(finales!.documentos.map((doc) => [doc.tipo, doc.sha256])) },
      });
    });
  } catch (err) {
    // Si algo falló después de subir, se retiran los archivos para no dejar documentos sin registro.
    if (subidas.length) await almacen.borrar("documentos", subidas).catch(() => {});
    console.error("firmar falló:", err instanceof Error ? err.message : err);
    return { error: "No se pudo completar la firma. Inténtalo de nuevo; si persiste, avisa a tu asesor." };
  }
  return { ok: true, codigo };
}

/* ───────────── Selfie con prueba de vida ───────────── */

// La selfie se puede hacer en cualquier punto tras aprobar la INE (y antes de firmar). Se pide justo después de la INE;
// solo la FIRMA espera la aprobación, para no frenar al cliente mientras una persona revisa el video.
const ESTADOS_SELFIE = ["ine_ok", "rostro_ok", "revision_manual", "datos_confirmados", "honorarios_aceptados", "firmada"] as const;
const VIGENCIA_RETO_MIN = 15;
const EXT_VIDEO_SELFIE: Record<string, string> = { "video/webm": "webm", "video/mp4": "mp4", "video/quicktime": "mov" };

/** Entrega el reto: 2 acciones al azar y un código de 4 dígitos. Queda registrado para atar el video a este intento. */
export async function iniciarSelfie(token: string): Promise<RespuestaFirmante> {
  const e = await enlaceVigente(token);
  if (!e || !(ESTADOS_SELFIE as readonly string[]).includes(e.estado)) return { error: ENLACE_INVALIDO };
  if (await excedeLimite(claveLimite(token), "firmante_reto", 8, 60)) return { error: DEMASIADOS };
  const [aprobada] = await bd().select({ id: verificacionFacial.id }).from(verificacionFacial)
    .where(and(eq(verificacionFacial.solicitudId, e.solicitudId), isNull(verificacionFacial.reemplazadaEn), eq(verificacionFacial.estado, "aprobada")));
  if (aprobada) return { error: "Tu identidad ya fue verificada." };

  const r = generarReto();
  const [fila] = await bd().insert(retoFacial).values({
    solicitudId: e.solicitudId, tokenId: e.tokenId, acciones: r.acciones, codigo: r.codigo,
    expiraEn: new Date(Date.now() + VIGENCIA_RETO_MIN * 60_000),
  }).returning({ id: retoFacial.id });
  return { ok: true, reto: { id: fila!.id, acciones: r.acciones.map((a) => ACCIONES_RETO[a]), codigo: r.codigo } };
}

async function retoUtilizable(e: { solicitudId: string; tokenId: string }, retoId: string) {
  if (!/^[0-9a-f-]{36}$/.test(retoId)) return null;
  const [r] = await bd().select().from(retoFacial).where(and(eq(retoFacial.id, retoId), eq(retoFacial.solicitudId, e.solicitudId), eq(retoFacial.tokenId, e.tokenId)));
  if (!r || r.usadoEn || r.expiraEn.getTime() < Date.now() || !retoValido({ acciones: r.acciones, codigo: r.codigo })) return null;
  return r;
}

export async function prepararSubidaSelfie(token: string, retoId: string, tipo: "foto" | "video", mime = "image/jpeg"): Promise<RespuestaFirmante> {
  const e = await enlaceVigente(token);
  if (!e || !(ESTADOS_SELFIE as readonly string[]).includes(e.estado)) return { error: ENLACE_INVALIDO };
  if (!(await retoUtilizable(e, retoId))) return { error: "El reto venció. Vuelve a empezar la selfie." };
  if (await excedeLimite(claveLimite(token), "firmante_subida_selfie", 12, 60)) return { error: DEMASIADOS };
  try {
    if (tipo === "foto") {
      const ruta = `${e.solicitudId}/selfie-${retoId}.jpg`;
      return { url: (await almacen.urlSubida("selfies", ruta)).url, ruta };
    }
    if (!(mime in EXT_VIDEO_SELFIE)) return { error: "Formato de video no admitido." };
    const ruta = `${e.solicitudId}/reto-${retoId}.${EXT_VIDEO_SELFIE[mime]}`;
    return { url: (await almacen.urlSubida("videos", ruta)).url, ruta };
  } catch (err) {
    console.error("prepararSubidaSelfie falló:", err instanceof Error ? err.message : err);
    return { error: "No se pudo preparar la subida. Inténtalo de nuevo." };
  }
}

/** Registra la selfie y el video del reto, y lanza en segundo plano la comparación con la INE. Queda pendiente de revisión humana. */
export async function confirmarSelfie(token: string, x: { retoId: string; mimeVideo: string; duracionMs: number }): Promise<RespuestaFirmante> {
  const e = await enlaceVigente(token);
  if (!e || !(ESTADOS_SELFIE as readonly string[]).includes(e.estado)) return { error: ENLACE_INVALIDO };
  const reto = await retoUtilizable(e, x.retoId);
  if (!reto) return { error: "El reto venció. Vuelve a empezar la selfie." };
  if (!(x.mimeVideo in EXT_VIDEO_SELFIE)) return { error: "Formato de video no admitido." };
  const ms = Math.round(Number(x.duracionMs));
  if (!Number.isFinite(ms) || ms < 4000 || ms > 30_000) return { error: "El video debe durar entre 4 y 30 segundos." };

  const rutaFoto = `${e.solicitudId}/selfie-${reto.id}.jpg`;
  const rutaVideo = `${e.solicitudId}/reto-${reto.id}.${EXT_VIDEO_SELFIE[x.mimeVideo]}`;
  const [foto, video] = await Promise.all([almacen.info("selfies", rutaFoto), almacen.info("videos", rutaVideo)]);
  if (!foto || !video) return { error: "No encontramos tu selfie o tu video. Inténtalo de nuevo." };
  if (foto.mime !== "image/jpeg" || foto.bytes < 10_000 || foto.bytes > 10 * 1024 * 1024) return { error: "La foto no es válida. Vuelve a intentarlo." };
  if (video.mime !== x.mimeVideo || video.bytes < 30_000 || video.bytes > 50 * 1024 * 1024) return { error: "El video no es válido. Vuelve a intentarlo." };

  let id = "";
  try {
    await bd().transaction(async (tx) => {
      const [aprobada] = await tx.select({ id: verificacionFacial.id }).from(verificacionFacial)
        .where(and(eq(verificacionFacial.solicitudId, e.solicitudId), isNull(verificacionFacial.reemplazadaEn), eq(verificacionFacial.estado, "aprobada")));
      if (aprobada) throw new Error("ya_aprobada");
      await tx.update(verificacionFacial).set({ reemplazadaEn: new Date() })
        .where(and(eq(verificacionFacial.solicitudId, e.solicitudId), isNull(verificacionFacial.reemplazadaEn)));
      await tx.update(retoFacial).set({ usadoEn: new Date() }).where(eq(retoFacial.id, reto.id));
      const [v] = await tx.insert(verificacionFacial).values({
        solicitudId: e.solicitudId, retoId: reto.id, rutaFoto, fotoBytes: foto.bytes, rutaVideo, videoBytes: video.bytes, videoMime: x.mimeVideo, videoDuracionMs: ms,
      }).returning({ id: verificacionFacial.id });
      id = v!.id;
      await registrarAuditoria(tx, { usuarioId: null, accion: "selfie_subida", solicitudId: e.solicitudId, detalle: { retoId: reto.id, videoMs: ms } });
    });
  } catch (err) {
    if (err instanceof Error && err.message === "ya_aprobada") return { error: "Tu identidad ya fue verificada." };
    console.error("confirmarSelfie falló:", err instanceof Error ? err.message : err);
    return { error: "No se pudo guardar tu selfie. Inténtalo de nuevo." };
  }
  after(() => procesarComparacion(id).catch((err) => console.error("comparación anticipada falló:", err)));
  await cerrarEnlaceSiCompleto(e.solicitudId, e.tokenId);
  return { ok: true };
}
