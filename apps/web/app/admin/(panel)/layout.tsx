import Link from "next/link";
import { and, count, eq, isNull, ne } from "drizzle-orm";
import { esBorrador, valoresPendientes } from "@imsspira/core";
import { solicitud, verificacionFacial } from "@imsspira/db";
import { bd } from "@/lib/bd";
import { ineEnRevision } from "@/lib/identidad";
import { entorno, permitirBorrador } from "@/lib/entorno";
import { configLegal } from "@/lib/legal";
import { requerirSesion } from "@/lib/sesion";
import { cerrarSesion } from "../acciones";

export default async function PanelLayout({ children }: { children: React.ReactNode }) {
  const sesion = await requerirSesion();
  const borrador = esBorrador(configLegal);
  const [[ine = { n: 0 }], [rostros = { n: 0 }]] = await Promise.all([
    bd().select({ n: count() }).from(solicitud).where(and(ineEnRevision, ne(solicitud.estado, "cancelada"), eq(solicitud.esPrueba, false))),
    bd().select({ n: count() }).from(verificacionFacial).innerJoin(solicitud, eq(solicitud.id, verificacionFacial.solicitudId))
      .where(and(eq(verificacionFacial.estado, "pendiente"), isNull(verificacionFacial.reemplazadaEn), eq(solicitud.esPrueba, false))),
  ]);
  const pendientes = ine.n + rostros.n;
  return (
    <>
      <nav className="-mx-6 -mt-6 mb-6 flex flex-wrap items-center gap-x-6 gap-y-2 border-b border-gris/30 bg-white px-6 py-3 text-sm font-semibold">
        <Link href="/admin" className="hover:underline">Trámites</Link>
        <Link href="/admin/nueva" className="hover:underline">Nueva solicitud</Link>
        <Link href="/admin/revision" className="hover:underline">
          Revisión manual{pendientes > 0 && <span className="ml-1 rounded-full bg-red-700 px-2 py-0.5 text-xs text-white">{pendientes}</span>}
        </Link>
        {sesion.rol === "admin" && <Link href="/admin/cuentas" className="hover:underline">Cuentas de pago</Link>}
        {sesion.rol === "admin" && <Link href="/admin/firma-representante" className="hover:underline">Firma del representante</Link>}
        <form action={cerrarSesion} className="ml-auto flex items-center gap-3 font-normal">
          <span className="text-gris">{sesion.nombre} · {sesion.rol}</span>
          <button className="rounded border border-azul px-3 py-1 font-semibold">Salir</button>
        </form>
      </nav>
      {borrador && (
        <p role="status" className="mb-6 rounded border border-amber-400 bg-amber-50 px-4 py-2 text-sm text-amber-900">
          <strong>BORRADOR:</strong> la configuración legal no está aprobada
          {valoresPendientes(configLegal).length > 0 && ` (pendientes: ${valoresPendientes(configLegal).join(", ")})`}.
          {entorno() === "produccion" && permitirBorrador()
            ? <> <strong>MODO PRUEBA:</strong> los enlaces están habilitados en producción con la configuración en borrador. No lo uses con clientes reales.</>
            : "En producción no se podrán generar enlaces hasta que el abogado la apruebe."}
        </p>
      )}
      {children}
    </>
  );
}
