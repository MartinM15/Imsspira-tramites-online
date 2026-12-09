"use server";
import { and, eq, isNull } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { cotejoIne, historialCambios, solicitud, verificacionIne } from "@imsspira/db";
import { registrarAuditoria } from "@/lib/auditoria";
import { bd } from "@/lib/bd";
import { requerirSesion } from "@/lib/sesion";

/** Una persona del panel confirma que la INE corresponde al cliente. La decisión queda a su nombre. */
export async function aprobarIdentidad(datos: FormData): Promise<void> {
  const sesion = await requerirSesion();
  const id = z.string().uuid().parse(datos.get("id"));

  await bd().transaction(async (tx) => {
    const [s] = await tx.select({ estado: solicitud.estado }).from(solicitud).where(eq(solicitud.id, id)).for("update");
    if (!s || s.estado !== "revision_manual") return; // otra persona ya lo resolvió
    const ahora = new Date();
    await tx.insert(cotejoIne).values({ solicitudId: id, resultado: "aprobado", proveedor: "revision_manual" });
    await tx.update(solicitud).set({ estado: "ine_ok", modificadoPor: sesion.id, modificadoEn: ahora }).where(eq(solicitud.id, id));
    await tx.insert(historialCambios).values({ solicitudId: id, campo: "estado", valorAnterior: "revision_manual", valorNuevo: "ine_ok", usuarioId: sesion.id });
    await registrarAuditoria(tx, { usuarioId: sesion.id, accion: "ine_aprobada_manual", solicitudId: id });
  });
  revalidatePath("/admin/revision");
  revalidatePath("/admin");
  redirect("/admin/revision");
}

/** La INE no es válida o no se ve bien: se descartan las fotos y el firmante vuelve a subirlas. Exige motivo. */
export async function pedirNuevasFotos(datos: FormData): Promise<void> {
  const sesion = await requerirSesion();
  const id = z.string().uuid().parse(datos.get("id"));
  const motivo = String(datos.get("motivo") ?? "").trim();
  if (motivo.length < 5) redirect(`/admin/revision/${id}?error=motivo`);

  await bd().transaction(async (tx) => {
    const [s] = await tx.select({ estado: solicitud.estado }).from(solicitud).where(eq(solicitud.id, id)).for("update");
    if (!s || s.estado !== "revision_manual") return;
    const ahora = new Date();
    await tx.update(verificacionIne).set({ reemplazadaEn: ahora })
      .where(and(eq(verificacionIne.solicitudId, id), isNull(verificacionIne.reemplazadaEn)));
    await tx.insert(cotejoIne).values({ solicitudId: id, resultado: "rechazado", proveedor: "revision_manual" });
    await tx.update(solicitud).set({ estado: "abierta", modificadoPor: sesion.id, modificadoEn: ahora }).where(eq(solicitud.id, id));
    await tx.insert(historialCambios).values({ solicitudId: id, campo: "estado", valorAnterior: "revision_manual", valorNuevo: "abierta", usuarioId: sesion.id });
    await registrarAuditoria(tx, { usuarioId: sesion.id, accion: "ine_rechazada_manual", solicitudId: id, detalle: { motivo } });
  });
  revalidatePath("/admin/revision");
  revalidatePath("/admin");
  redirect("/admin/revision");
}
