"use server";
import { randomUUID } from "node:crypto";
import { and, eq, notInArray } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import {
  AFORES, curpValida, honorariosParaSaldo, normalizarCurp, nssValido, textoACentavos, clabeValida,
} from "@imsspira/core";
import { cuentaPago, historialCambios, secretoCliente, solicitud } from "@imsspira/db";
import { bd } from "@/lib/bd";
import { registrarAuditoria } from "@/lib/auditoria";
import { aBytes, contextoCampo, cifradorApp } from "@/lib/cifrado";
import { configLegal } from "@/lib/legal";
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
    afore: texto(datos, "afore"), saldo: texto(datos, "saldo"), cuentaPagoId: texto(datos, "cuentaPagoId"),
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

  if (!z.string().uuid().safeParse(valores.cuentaPagoId).success) errores.cuentaPagoId = "Elige la cuenta de pago.";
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

  const [cuenta] = await db.select({ id: cuentaPago.id }).from(cuentaPago)
    .where(and(eq(cuentaPago.id, valores.cuentaPagoId), eq(cuentaPago.activa, true))).limit(1);
  if (!cuenta) return { errores: { cuentaPagoId: "Esa cuenta ya no está activa." }, valores };

  const [duplicada] = await db.select({ folio: solicitud.folio }).from(solicitud)
    .where(and(eq(solicitud.curpHmac, curpHmac), notInArray(solicitud.estado, ["cancelada", "expirada"]))).limit(1);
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
      cuentaPagoId: cuenta.id,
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
      detalle: { folio, honorariosCambiados: motivo !== null, conContrasenaAfore: Boolean(contrasenaAfore) },
    });
  });

  revalidatePath("/admin");
  return { ok: `Solicitud ${folio} creada.`, valores: { folio } };
}

/* ───────────── Acciones sobre la lista ───────────── */

/** Marcar: cualquier usuario del panel. Desmarcar: solo admin (spec §3). */
export async function alternarPagado(solicitudId: string, nuevo: boolean): Promise<{ error?: string }> {
  const sesion = await requerirSesion();
  z.string().uuid().parse(solicitudId);
  if (!nuevo && sesion.rol !== "admin") return { error: "Solo el administrador puede desmarcar Pagado." };

  const resultado = await bd().transaction(async (tx) => {
    const [actual] = await tx.select({ pagado: solicitud.pagado }).from(solicitud).where(eq(solicitud.id, solicitudId)).for("update");
    if (!actual) return { error: "Trámite no encontrado." };
    if (actual.pagado === nuevo) return {};
    const ahora = new Date();
    await tx.update(solicitud).set({
      pagado: nuevo,
      pagadoMarcadoPor: nuevo ? sesion.id : null,
      pagadoEn: nuevo ? ahora : null,
      modificadoPor: sesion.id,
      modificadoEn: ahora,
    }).where(eq(solicitud.id, solicitudId));
    await tx.insert(historialCambios).values({
      solicitudId, campo: "pagado", valorAnterior: String(actual.pagado), valorNuevo: String(nuevo), usuarioId: sesion.id,
    });
    await registrarAuditoria(tx, { usuarioId: sesion.id, accion: nuevo ? "pagado_marcado" : "pagado_desmarcado", solicitudId });
    return {};
  });
  revalidatePath("/admin");
  return resultado;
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

