"use server";
import { randomUUID } from "node:crypto";
import { headers } from "next/headers";
import { and, count, eq, inArray, isNull } from "drizzle-orm";
import { cotejarIne, hashToken, normalizarCurp, similitudNombre } from "@imsspira/core";
import { cotejoIne, consentimiento, solicitud, verificacionIne } from "@imsspira/db";
import { almacen } from "@/lib/almacen";
import { registrarAuditoria } from "@/lib/auditoria";
import { bd } from "@/lib/bd";
import { cifradorApp, contextoCampo, deBytes } from "@/lib/cifrado";
import { enlaceVigente, excedeLimite } from "@/lib/firmante";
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

  const proveedor = proveedorOcr(prellenado);
  let lectura = null;
  if (proveedor) {
    const vacio = new Uint8Array();
    const [a, b] = proveedor.nombre === "simulado"
      ? [vacio, vacio]
      : await Promise.all([almacen.descargar("ine", frente.ruta), almacen.descargar("ine", reverso.ruta)]);
    if (!a || !b) return { error: "No se pudieron leer las imágenes. Vuelve a subirlas." };
    lectura = await proveedor.leerIne({ frente: a, reverso: b });
  }

  const [{ previos } = { previos: 0 }] = await db.select({ previos: count() }).from(cotejoIne).where(eq(cotejoIne.solicitudId, e.solicitudId));
  const intento = previos + 1;

  let resultado = lectura ? cotejarIne(prellenado, lectura) : "revision_manual"; // sin lector real, una persona decide
  if (resultado === "rechazado" && intento >= MAX_INTENTOS) resultado = "revision_manual";

  await db.transaction(async (tx) => {
    await tx.insert(cotejoIne).values({
      solicitudId: e.solicitudId, resultado,
      similitudNombre: lectura ? similitudNombre(prellenado.nombre, lectura.nombre) : null,
      curpCoincide: lectura ? normalizarCurp(prellenado.curp) === normalizarCurp(lectura.curp) : null,
      proveedor: proveedor?.nombre ?? "ninguno",
    });
    if (resultado === "aprobado" || resultado === "revision_manual") {
      await tx.update(solicitud).set({ estado: resultado === "aprobado" ? "ine_ok" : "revision_manual" })
        .where(and(eq(solicitud.id, e.solicitudId), eq(solicitud.estado, "abierta")));
    }
    await registrarAuditoria(tx, {
      usuarioId: null, accion: "ine_cotejada", solicitudId: e.solicitudId,
      detalle: { resultado, intento, proveedor: proveedor?.nombre ?? "ninguno" }, // sin nombre ni CURP leídos
    });
  });

  if (resultado === "rechazado") return { ok: true, resultado: "reintento", intentosRestantes: MAX_INTENTOS - intento };
  return { ok: true, resultado };
}
