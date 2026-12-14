"use server";
import { and, eq, isNull } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { cotejoIne, historialCambios, solicitud, verificacionFacial, verificacionIne } from "@imsspira/db";
import { registrarAuditoria } from "@/lib/auditoria";
import { ineEnRevision } from "@/lib/identidad";
import { bd } from "@/lib/bd";
import { requerirSesion } from "@/lib/sesion";

/** Una persona del panel confirma que la INE corresponde al cliente. La decisión queda a su nombre. El cliente no estaba esperando. */
export async function aprobarIdentidad(datos: FormData): Promise<void> {
  const sesion = await requerirSesion();
  const id = z.string().uuid().parse(datos.get("id"));

  await bd().transaction(async (tx) => {
    const [s] = await tx.select({ estado: solicitud.estado, pendiente: ineEnRevision }).from(solicitud).where(eq(solicitud.id, id)).for("update");
    if (!s || !s.pendiente) return; // otra persona ya lo resolvió
    await tx.insert(cotejoIne).values({ solicitudId: id, resultado: "aprobado", proveedor: "revision_manual" });
    if (s.estado === "revision_manual") { // estado antiguo: el trámite estaba detenido en esta revisión
      await tx.update(solicitud).set({ estado: "ine_ok", modificadoPor: sesion.id, modificadoEn: new Date() }).where(eq(solicitud.id, id));
      await tx.insert(historialCambios).values({ solicitudId: id, campo: "estado", valorAnterior: "revision_manual", valorNuevo: "ine_ok", usuarioId: sesion.id });
    }
    await registrarAuditoria(tx, { usuarioId: sesion.id, accion: "ine_aprobada_manual", solicitudId: id });
  });
  revalidatePath("/admin/revision");
  revalidatePath("/admin");
  redirect("/admin/revision");
}

/**
 * La INE no es válida o no se ve bien: se descartan las fotos y se le vuelve a pedir al cliente. Exige motivo (se le muestra).
 * Si el cliente ya avanzó o ya firmó, el paso se le pide AL FINAL con el mismo enlace o con uno nuevo.
 */
export async function pedirNuevasFotos(datos: FormData): Promise<void> {
  const sesion = await requerirSesion();
  const id = z.string().uuid().parse(datos.get("id"));
  const motivo = String(datos.get("motivo") ?? "").trim();
  if (motivo.length < 5) redirect(`/admin/revision/${id}?error=motivo`);

  await bd().transaction(async (tx) => {
    const [s] = await tx.select({ estado: solicitud.estado, pendiente: ineEnRevision }).from(solicitud).where(eq(solicitud.id, id)).for("update");
    if (!s || !s.pendiente) return;
    const ahora = new Date();
    await tx.update(verificacionIne).set({ reemplazadaEn: ahora })
      .where(and(eq(verificacionIne.solicitudId, id), isNull(verificacionIne.reemplazadaEn)));
    await tx.insert(cotejoIne).values({ solicitudId: id, resultado: "rechazado", proveedor: "revision_manual", motivo: motivo.slice(0, 300) });
    if (s.estado === "revision_manual") { // estado antiguo: se devuelve al paso de la INE
      await tx.update(solicitud).set({ estado: "abierta", modificadoPor: sesion.id, modificadoEn: ahora }).where(eq(solicitud.id, id));
      await tx.insert(historialCambios).values({ solicitudId: id, campo: "estado", valorAnterior: "revision_manual", valorNuevo: "abierta", usuarioId: sesion.id });
    }
    await registrarAuditoria(tx, { usuarioId: sesion.id, accion: "ine_rechazada_manual", solicitudId: id, detalle: { motivo: motivo.slice(0, 300) } });
  });
  revalidatePath("/admin/revision");
  revalidatePath("/admin");
  redirect("/admin/revision");
}

/** Una persona confirma, viendo el video, que la selfie es del titular de la INE y que cumplió el reto (no es una foto ni un video previo). */
export async function aprobarRostro(datos: FormData): Promise<void> {
  const sesion = await requerirSesion();
  const id = z.string().uuid().parse(datos.get("id"));
  await bd().transaction(async (tx) => {
    const [v] = await tx.select({ id: verificacionFacial.id }).from(verificacionFacial)
      .where(and(eq(verificacionFacial.solicitudId, id), isNull(verificacionFacial.reemplazadaEn), eq(verificacionFacial.estado, "pendiente"))).for("update");
    if (!v) return; // otra persona ya lo resolvió
    await tx.update(verificacionFacial).set({ estado: "aprobada", revisadoPor: sesion.id, revisadoEn: new Date() }).where(eq(verificacionFacial.id, v.id));
    await registrarAuditoria(tx, { usuarioId: sesion.id, accion: "rostro_aprobado", solicitudId: id });
  });
  revalidatePath("/admin/revision");
  redirect(`/admin/revision/${id}?ok=rostro`);
}

/** El video no cumple el reto, el rostro no coincide o no se ve bien: se descarta y el cliente repite la selfie. Exige motivo (se le muestra). */
export async function rechazarRostro(datos: FormData): Promise<void> {
  const sesion = await requerirSesion();
  const id = z.string().uuid().parse(datos.get("id"));
  const motivo = String(datos.get("motivo") ?? "").trim();
  if (motivo.length < 5) redirect(`/admin/revision/${id}?error=motivo_rostro`);
  await bd().transaction(async (tx) => {
    const [v] = await tx.select({ id: verificacionFacial.id }).from(verificacionFacial)
      .where(and(eq(verificacionFacial.solicitudId, id), isNull(verificacionFacial.reemplazadaEn), eq(verificacionFacial.estado, "pendiente"))).for("update");
    if (!v) return;
    const ahora = new Date();
    await tx.update(verificacionFacial).set({ estado: "rechazada", revisadoPor: sesion.id, revisadoEn: ahora, motivo: motivo.slice(0, 300), reemplazadaEn: ahora }).where(eq(verificacionFacial.id, v.id));
    await registrarAuditoria(tx, { usuarioId: sesion.id, accion: "rostro_rechazado", solicitudId: id, detalle: { motivo: motivo.slice(0, 300) } });
  });
  revalidatePath("/admin/revision");
  redirect("/admin/revision");
}
