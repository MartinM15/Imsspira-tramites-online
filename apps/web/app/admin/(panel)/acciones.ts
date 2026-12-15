"use server";
import { randomUUID } from "node:crypto";
import { and, eq, isNull, notInArray } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import {
  AFORES, clabeValida, curpValida, enlaceWhatsApp, expiraEn, generarToken, hashToken, honorariosParaSaldo,
  esBorrador, normalizarCurp, nssValido, puedeGenerarEnlaces, textoACentavos,
} from "@imsspira/core";
import { cuentaPago, historialCambios, pago, secretoCliente, solicitud, tokenEnlace } from "@imsspira/db";
import { bd } from "@/lib/bd";
import { registrarAuditoria } from "@/lib/auditoria";
import { aBytes, contextoCampo, cifradorApp } from "@/lib/cifrado";
import { entorno, fechaMx, permitirBorrador, urlBase } from "@/lib/entorno";
import { configLegal } from "@/lib/legal";
import { faltantesIdentidad } from "@/lib/identidad";
import { requerirSesion } from "@/lib/sesion";

export interface EstadoFormulario {
  errores?: Record<string, string>;
  error?: string;
  valores?: Record<string, string>; // se devuelven para no perder lo capturado (nunca la contraseña de AFORE)
  ok?: string;
}

const texto = (datos: FormData, k: string) => String(datos.get(k) ?? "").trim();

/* ───────────── Cuentas de pago (solo admin) ───────────── */

export async function crearCuentaPago(_: EstadoFormulario, datos: FormData): Promise<EstadoFormulario> {
  const sesion = await requerirSesion({ rol: "admin" });
  const valores = { banco: texto(datos, "banco"), clabe: texto(datos, "clabe"), beneficiario: texto(datos, "beneficiario") };
  const errores: Record<string, string> = {};
  if (valores.banco.length < 2) errores.banco = "Escribe el banco.";
  if (!clabeValida(valores.clabe)) errores.clabe = "CLABE inválida: son 18 dígitos y el último es de control.";
  if (valores.beneficiario.length < 3) errores.beneficiario = "Escribe el beneficiario.";
  if (Object.keys(errores).length) return { errores, valores };

  const clabe = valores.clabe.replace(/\D/g, "");
  await bd().transaction(async (tx) => {
    const [c] = await tx.insert(cuentaPago).values({ banco: valores.banco, clabe, beneficiario: valores.beneficiario }).returning({ id: cuentaPago.id });
    await registrarAuditoria(tx, { usuarioId: sesion.id, accion: "cuenta_pago_creada", detalle: { cuentaId: c!.id, banco: valores.banco } });
  });
  revalidatePath("/admin/cuentas");
  return { ok: "Cuenta agregada." };
}

export async function alternarCuentaPago(cuentaId: string, activa: boolean) {
  const sesion = await requerirSesion({ rol: "admin" });
  z.string().uuid().parse(cuentaId);
  await bd().transaction(async (tx) => {
    await tx.update(cuentaPago).set({ activa }).where(eq(cuentaPago.id, cuentaId));
    await registrarAuditoria(tx, { usuarioId: sesion.id, accion: activa ? "cuenta_pago_activada" : "cuenta_pago_desactivada", detalle: { cuentaId } });
  });
  revalidatePath("/admin/cuentas");
}

/* ───────────── Crear solicitud ───────────── */

export async function crearSolicitud(_: EstadoFormulario, datos: FormData): Promise<EstadoFormulario> {
  const sesion = await requerirSesion();
  const valores = {
    nombre: texto(datos, "nombre"), telefono: texto(datos, "telefono"), curp: texto(datos, "curp"), nss: texto(datos, "nss"),
    afore: texto(datos, "afore"), saldo: texto(datos, "saldo"),
    esPrueba: datos.get("esPrueba") ? "1" : "",
    cambiarHonorarios: datos.get("cambiarHonorarios") ? "1" : "", honorarios: texto(datos, "honorarios"), motivo: texto(datos, "motivo"),
  };
  const contrasenaAfore = String(datos.get("contrasenaAfore") ?? ""); // sin trim: es una contraseña
  const errores: Record<string, string> = {};

  if (valores.nombre.length < 3 || valores.nombre.length > 120) errores.nombre = "Escribe el nombre completo.";

  let tel = valores.telefono.replace(/\D/g, "");
  if (tel.length === 12 && tel.startsWith("52")) tel = tel.slice(2);
  if (!/^\d{10}$/.test(tel)) errores.telefono = "Teléfono de 10 dígitos.";

  const curp = normalizarCurp(valores.curp);
  if (!curpValida(curp)) errores.curp = "CURP inválida (18 caracteres con dígito verificador).";

  const nss = valores.nss.replace(/\D/g, "");
  if (!nssValido(nss)) errores.nss = "NSS inválido (11 dígitos con dígito verificador).";

  if (!(AFORES as readonly string[]).includes(valores.afore)) errores.afore = "Elige una AFORE.";

  const saldo = textoACentavos(valores.saldo);
  if (saldo === null || saldo <= 0) errores.saldo = "Monto inválido. Ejemplo: 45,000.00";

  if (contrasenaAfore.length > 200) errores.contrasenaAfore = "Demasiado larga.";

  // Honorarios: la tabla del JSON legal propone; cambiarlos exige motivo (spec §6).
  let honorarios = 0;
  let motivo: string | null = null;
  if (saldo !== null && saldo > 0) {
    const propuesto = honorariosParaSaldo(configLegal, saldo);
    honorarios = propuesto;
    if (valores.cambiarHonorarios) {
      const manual = textoACentavos(valores.honorarios);
      if (manual === null || manual <= 0) errores.honorarios = "Monto de honorarios inválido.";
      else if (manual !== propuesto) {
        if (valores.motivo.length < 5) errores.motivo = "Explica el motivo del cambio.";
        honorarios = manual;
        motivo = valores.motivo;
      }
    }
  }
  if (Object.keys(errores).length) return { errores, valores };

  const db = bd();
  const cifrador = cifradorApp();
  const curpHmac = cifrador.huellaCurp(curp);

  // Los trámites de prueba no cuentan para el duplicado (ni los bloquea uno existente de prueba): así se puede probar con los mismos datos.
  const esPrueba = valores.esPrueba === "1";
  const [duplicada] = esPrueba ? [] : await db.select({ folio: solicitud.folio }).from(solicitud)
    .where(and(eq(solicitud.curpHmac, curpHmac), eq(solicitud.esPrueba, false), notInArray(solicitud.estado, ["cancelada", "expirada"]))).limit(1);
  if (duplicada) return { errores: { curp: `Ya existe un trámite activo con este CURP (${duplicada.folio}).` }, valores };

  const id = randomUUID();
  let folio = "";
  await db.transaction(async (tx) => {
    const [fila] = await tx.insert(solicitud).values({
      id,
      nombre: valores.nombre,
      telefono: tel,
      curpCifrado: aBytes(cifrador.cifrar(curp, "datos", contextoCampo(id, "curp"))),
      curpHmac,
      nssCifrado: aBytes(cifrador.cifrar(nss, "datos", contextoCampo(id, "nss"))),
      afore: valores.afore,
      saldoCentavos: saldo!,
      honorariosCentavos: honorarios,
      honorariosMotivoCambio: motivo,
      esPrueba,
      configLegalVersion: configLegal.version,
      creadoPor: sesion.id,
      modificadoPor: sesion.id,
    }).returning({ folio: solicitud.folio });
    folio = fila!.folio;

    if (contrasenaAfore) {
      await tx.insert(secretoCliente).values({
        solicitudId: id,
        aforePasswordCifrado: aBytes(cifrador.cifrar(contrasenaAfore, "secretos", contextoCampo(id, "afore"))),
        actualizadoPor: sesion.id,
      });
    }
    await registrarAuditoria(tx, {
      usuarioId: sesion.id, accion: "solicitud_creada", solicitudId: id,
      // Sin CURP, NSS ni contraseña: solo hechos no sensibles.
      detalle: { folio, esPrueba, honorariosCambiados: motivo !== null, conContrasenaAfore: Boolean(contrasenaAfore) },
    });
  });

  revalidatePath("/admin");
  return { ok: `Solicitud ${folio} creada${esPrueba ? " (de prueba: en la lista aparece al activar «Mostrar pruebas»)" : ""}.`, valores: { folio, esPrueba: esPrueba ? "1" : "" } };
}

/** Marca o desmarca un trámite como de prueba (se oculta de la lista y no bloquea CURP repetidos). Queda en la auditoría. */
export async function marcarPrueba(solicitudId: string, valor: boolean): Promise<void> {
  const sesion = await requerirSesion();
  z.string().uuid().parse(solicitudId);
  await bd().transaction(async (tx) => {
    await tx.update(solicitud).set({ esPrueba: valor }).where(eq(solicitud.id, solicitudId));
    await registrarAuditoria(tx, { usuarioId: sesion.id, accion: valor ? "marcado_prueba" : "desmarcado_prueba", solicitudId });
  });
  revalidatePath("/admin");
  revalidatePath(`/admin/tramite/${solicitudId}`);
}

/* ───────────── Acciones sobre la lista ───────────── */

export interface ResultadoSimple { error?: string; ok?: boolean }

const FECHA = /^\d{4}-\d{2}-\d{2}$/;
function fechaValida(f: string) {
  return FECHA.test(f) && new Date(`${f}T00:00:00Z`).toISOString().startsWith(f);
}

/** Confirmar pago: cualquier usuario del panel. Quien lo registra es siempre el usuario en sesión. */
export async function confirmarPago(solicitudId: string, fechaPago: string, montoTexto: string, cuentaId: string): Promise<ResultadoSimple> {
  const sesion = await requerirSesion();
  z.string().uuid().parse(solicitudId);
  if (!z.string().uuid().safeParse(cuentaId).success) return { error: "Elige la cuenta donde se recibió el pago." };

  const monto = textoACentavos(montoTexto);
  if (monto === null || monto <= 0) return { error: "Monto inválido. Ejemplo: 9,000.00" };
  if (!fechaValida(fechaPago)) return { error: "Fecha de pago inválida." };
  if (fechaPago > fechaMx()) return { error: "La fecha de pago no puede ser futura." };

  const resultado = await bd().transaction(async (tx): Promise<ResultadoSimple> => {
    const [s] = await tx.select({ pagado: solicitud.pagado, estado: solicitud.estado, creadoEn: solicitud.creadoEn })
      .from(solicitud).where(eq(solicitud.id, solicitudId)).for("update");
    if (!s) return { error: "Trámite no encontrado." };
    if (s.estado === "cancelada") return { error: "El trámite está cancelado." };
    if (s.pagado) return { error: "Este trámite ya tiene un pago registrado." };
    if (fechaPago < fechaMx(s.creadoEn)) return { error: "La fecha de pago es anterior a la creación del trámite." };

    const [cuenta] = await tx.select({ id: cuentaPago.id }).from(cuentaPago)
      .where(and(eq(cuentaPago.id, cuentaId), eq(cuentaPago.activa, true))).limit(1);
    if (!cuenta) return { error: "Esa cuenta ya no está activa. Elige otra." };

    const ahora = new Date();
    const [p] = await tx.insert(pago).values({ solicitudId, fechaPago, montoCentavos: monto, cuentaPagoId: cuenta.id, registradoPor: sesion.id }).returning({ id: pago.id });
    await tx.update(solicitud).set({
      pagado: true, pagadoMarcadoPor: sesion.id, pagadoEn: ahora, modificadoPor: sesion.id, modificadoEn: ahora,
    }).where(eq(solicitud.id, solicitudId));
    await tx.insert(historialCambios).values({ solicitudId, campo: "pagado", valorAnterior: "false", valorNuevo: "true", usuarioId: sesion.id });
    await registrarAuditoria(tx, {
      usuarioId: sesion.id, accion: "pago_confirmado", solicitudId, detalle: { pagoId: p!.id, montoCentavos: monto, fechaPago, cuentaId: cuenta.id },
    });
    return { ok: true };
  });
  revalidatePath("/admin");
  return resultado;
}

/** Anular un pago: solo admin, con motivo (spec §3: solo el admin desmarca Pagado). */
export async function anularPago(solicitudId: string, motivo: string): Promise<ResultadoSimple> {
  const sesion = await requerirSesion({ rol: "admin" });
  z.string().uuid().parse(solicitudId);
  const m = motivo.trim();
  if (m.length < 5) return { error: "Explica el motivo (mínimo 5 caracteres)." };

  const resultado = await bd().transaction(async (tx): Promise<ResultadoSimple> => {
    await tx.select({ id: solicitud.id }).from(solicitud).where(eq(solicitud.id, solicitudId)).for("update");
    const [p] = await tx.select({ id: pago.id }).from(pago).where(and(eq(pago.solicitudId, solicitudId), isNull(pago.anuladoEn)));
    if (!p) return { error: "No hay un pago vigente que anular." };

    const ahora = new Date();
    await tx.update(pago).set({ anuladoEn: ahora, anuladoPor: sesion.id, motivoAnulacion: m }).where(eq(pago.id, p.id));
    await tx.update(solicitud).set({
      pagado: false, pagadoMarcadoPor: null, pagadoEn: null, modificadoPor: sesion.id, modificadoEn: ahora,
    }).where(eq(solicitud.id, solicitudId));
    await tx.insert(historialCambios).values({ solicitudId, campo: "pagado", valorAnterior: "true", valorNuevo: "false", usuarioId: sesion.id });
    await registrarAuditoria(tx, { usuarioId: sesion.id, accion: "pago_anulado", solicitudId, detalle: { pagoId: p.id, motivo: m } });
    return { ok: true };
  });
  revalidatePath("/admin");
  return resultado;
}

/* ───────────── Enlace del firmante ───────────── */

export interface EnlaceGenerado { error?: string; url?: string; whatsapp?: string; tokenId?: string; expiraEn?: string }

/**
 * Genera el enlace de firma (72 h). Cancela el anterior si lo había: solo hay uno activo por solicitud.
 * Al generarlo quedan bloqueados los honorarios (trigger de la BD) y se congela la versión legal.
 * El token se devuelve UNA vez: en la BD solo queda su hash.
 */
export async function generarEnlace(solicitudId: string): Promise<EnlaceGenerado> {
  const sesion = await requerirSesion();
  z.string().uuid().parse(solicitudId);
  if (!puedeGenerarEnlaces(configLegal, entorno(), { permitirBorrador: permitirBorrador() })) {
    return { error: "La configuración legal está en borrador: en producción no se pueden generar enlaces hasta que el abogado la apruebe." };
  }
  let base: string;
  try {
    base = urlBase();
  } catch {
    return { error: "Falta configurar APP_URL en el servidor (variable de entorno con la dirección pública, ej. https://tu-app.vercel.app)." };
  }
  const token = generarToken();
  const ahora = new Date();
  const expira = expiraEn(ahora);

  let r: EnlaceGenerado;
  try {
    r = await bd().transaction(async (tx): Promise<EnlaceGenerado> => {
      const [s] = await tx.select({ estado: solicitud.estado, nombre: solicitud.nombre, telefono: solicitud.telefono })
        .from(solicitud).where(eq(solicitud.id, solicitudId)).for("update");
      if (!s) return { error: "Trámite no encontrado." };
      if (s.estado === "cancelada") return { error: "Este trámite está cancelado." };
    // Un trámite firmado solo admite un enlace nuevo para REPETIR la INE que el equipo rechazó.
    if (s.estado === "firmada") {
      const falta = await faltantesIdentidad(solicitudId);
      if (!falta.ine) return { error: "Este trámite ya está firmado y no falta repetir ningún paso." };
    }
  
      // Cancela el enlace previo sin usar (vigente o vencido: sigue ocupando el índice de "un solo activo")
      const previos = await tx.update(tokenEnlace)
        .set({ canceladoEn: ahora, canceladoPor: sesion.id })
        .where(and(eq(tokenEnlace.solicitudId, solicitudId), isNull(tokenEnlace.usadoEn), isNull(tokenEnlace.canceladoEn)))
        .returning({ id: tokenEnlace.id });
  
      const [t] = await tx.insert(tokenEnlace).values({
        solicitudId, tokenHash: hashToken(token), creadoPor: sesion.id, creadoEn: ahora, expiraEn: expira,
      }).returning({ id: tokenEnlace.id });
  
      await tx.update(solicitud).set({ configLegalVersion: configLegal.version, modificadoPor: sesion.id, modificadoEn: ahora })
        .where(eq(solicitud.id, solicitudId));
      await registrarAuditoria(tx, {
        usuarioId: sesion.id, accion: "enlace_generado", solicitudId,
        detalle: { tokenId: t!.id, expira: expira.toISOString(), reemplazaEnlaces: previos.length, configLegal: configLegal.version,
          modoPrueba: entorno() === "produccion" && esBorrador(configLegal) }, // nunca el token
      });
  
      const url = `${base}/s/${token}`;
      const nombre = s.nombre.trim().split(/\s+/)[0] ?? "";
      const mensaje = `Hola ${nombre}, ¡felicidades por ser parte de IMSSPIRA y gracias por confiar en nosotros! 🎉\n\nTe compartimos tu enlace seguro para firmar tus documentos (vigente 72 horas):\n${url}`;
      return { url, whatsapp: enlaceWhatsApp(s.telefono, mensaje), tokenId: t!.id, expiraEn: expira.toISOString() };
    });
  } catch (e) {
    // El detalle queda en el registro del servidor (nunca el token); el usuario ve un mensaje claro en la ventana.
    console.error("generarEnlace falló:", e instanceof Error ? e.message : e);
    return { error: "No se pudo generar el enlace. Revisa el registro del servidor en Vercel." };
  }
  revalidatePath("/admin");
  return r;
}

/** Se llama al abrir WhatsApp: deja constancia de quién lo envió y pasa el trámite a "enviada". */
export async function registrarEnvio(tokenId: string): Promise<void> {
  const sesion = await requerirSesion();
  z.string().uuid().parse(tokenId);
  await bd().transaction(async (tx) => {
    const [t] = await tx.update(tokenEnlace).set({ enviadoEn: new Date(), enviadoPor: sesion.id })
      .where(and(eq(tokenEnlace.id, tokenId), isNull(tokenEnlace.enviadoEn), isNull(tokenEnlace.canceladoEn)))
      .returning({ solicitudId: tokenEnlace.solicitudId });
    if (!t) return;
    await tx.update(solicitud).set({ estado: "enviada" }).where(and(eq(solicitud.id, t.solicitudId), eq(solicitud.estado, "creada")));
    await registrarAuditoria(tx, { usuarioId: sesion.id, accion: "enlace_enviado_whatsapp", solicitudId: t.solicitudId, detalle: { tokenId } });
  });
  revalidatePath("/admin");
}

/** Cada copia de CURP/NSS queda en la bitácora (regla 9). El valor ya está en pantalla; aquí solo se registra. */
export async function registrarCopia(solicitudId: string, campo: "curp" | "nss"): Promise<void> {
  const sesion = await requerirSesion();
  z.string().uuid().parse(solicitudId);
  if (campo !== "curp" && campo !== "nss") return;
  const [existe] = await bd().select({ id: solicitud.id }).from(solicitud).where(eq(solicitud.id, solicitudId)).limit(1);
  if (!existe) return;
  await registrarAuditoria(bd(), { usuarioId: sesion.id, accion: "dato_copiado", solicitudId, detalle: { campo } });
}


/** Reanuda un trámite pausado por "Algo está mal" una vez atendido el reporte. Queda a nombre de quien lo reanuda. */
export async function reanudarTramite(datos: FormData): Promise<void> {
  const sesion = await requerirSesion();
  const id = z.string().uuid().parse(datos.get("id"));
  await bd().transaction(async (tx) => {
    const [s] = await tx.select({ estado: solicitud.estado }).from(solicitud).where(eq(solicitud.id, id)).for("update");
    if (!s || s.estado !== "error_datos") return;
    const ahora = new Date();
    await tx.update(solicitud).set({ estado: "ine_ok", modificadoPor: sesion.id, modificadoEn: ahora }).where(eq(solicitud.id, id));
    await tx.insert(historialCambios).values({ solicitudId: id, campo: "estado", valorAnterior: "error_datos", valorNuevo: "ine_ok", usuarioId: sesion.id });
    await registrarAuditoria(tx, { usuarioId: sesion.id, accion: "tramite_reanudado", solicitudId: id });
  });
  revalidatePath("/admin");
}
