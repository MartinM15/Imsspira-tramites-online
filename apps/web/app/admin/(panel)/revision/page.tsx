import Link from "next/link";
import { and, asc, eq, isNull, ne } from "drizzle-orm";
import { solicitud, verificacionFacial } from "@imsspira/db";
import { bd } from "@/lib/bd";
import { ineEnRevision } from "@/lib/identidad";
import { fechaHora } from "@/lib/etiquetas";
import { requerirSesion } from "@/lib/sesion";

export const metadata = { title: "Revisión manual" };
export const dynamic = "force-dynamic";

export default async function Bandeja() {
  await requerirSesion();
  const [filas, rostros] = await Promise.all([
    bd().select({ id: solicitud.id, folio: solicitud.folio, nombre: solicitud.nombre, desde: solicitud.creadoEn })
      .from(solicitud).where(and(ineEnRevision, ne(solicitud.estado, "cancelada"), eq(solicitud.esPrueba, false))).orderBy(asc(solicitud.creadoEn)),
    bd().select({ id: solicitud.id, folio: solicitud.folio, nombre: solicitud.nombre, desde: verificacionFacial.creadoEn })
      .from(verificacionFacial).innerJoin(solicitud, eq(solicitud.id, verificacionFacial.solicitudId))
      .where(and(eq(verificacionFacial.estado, "pendiente"), isNull(verificacionFacial.reemplazadaEn), eq(solicitud.esPrueba, false))).orderBy(asc(verificacionFacial.creadoEn)),
  ]);

  return (
    <>
      <h1 className="text-2xl font-bold">Revisión manual</h1>
      <h2 className="mt-4 text-lg font-bold">Verificación facial pendiente <span className="text-sm font-normal text-gris">({rostros.length})</span></h2>
      <p className="mt-1 text-sm text-gris">Selfie y video del reto de prueba de vida. El cliente <strong>no está esperando</strong>: sigue su proceso. Si rechazas, se le vuelve a pedir ese paso al final.</p>
      <div className="mt-2 overflow-x-auto">
        <table className="w-full min-w-[32rem] border-collapse text-left text-sm">
          <thead><tr className="border-b-2 border-azul">{["Folio", "Cliente", "Enviada", ""].map((h) => <th key={h} className="px-2 py-2 font-semibold">{h}</th>)}</tr></thead>
          <tbody>
            {rostros.map((f) => (
              <tr key={f.id} className="border-b border-gris/30">
                <td className="px-2 py-2 font-mono">{f.folio}</td><td className="px-2 py-2">{f.nombre}</td><td className="px-2 py-2">{fechaHora(f.desde)}</td>
                <td className="px-2 py-2"><Link href={`/admin/revision/${f.id}`} className="rounded bg-azul px-3 py-1 font-semibold text-white">Revisar rostro</Link></td>
              </tr>
            ))}
            {rostros.length === 0 && <tr><td colSpan={4} className="px-2 py-6 text-center text-gris">No hay verificaciones faciales pendientes.</td></tr>}
          </tbody>
        </table>
      </div>

      <h2 className="mt-8 text-lg font-bold">INE sin validar <span className="text-sm font-normal text-gris">({filas.length})</span></h2>
      <p className="mt-1 text-sm text-gris">Trámites cuya INE no se pudo validar automáticamente. El cliente <strong>no está esperando</strong>. Compara la credencial con los datos capturados.</p>
      <div className="mt-4 overflow-x-auto">
        <table className="w-full min-w-[32rem] border-collapse text-left text-sm">
          <thead><tr className="border-b-2 border-azul">{["Folio", "Cliente", "Creado", ""].map((h) => <th key={h} className="px-2 py-2 font-semibold">{h}</th>)}</tr></thead>
          <tbody>
            {filas.map((f) => (
              <tr key={f.id} className="border-b border-gris/30">
                <td className="px-2 py-2 font-mono">{f.folio}</td>
                <td className="px-2 py-2">{f.nombre}</td>
                <td className="px-2 py-2">{fechaHora(f.desde)}</td>
                <td className="px-2 py-2"><Link href={`/admin/revision/${f.id}`} className="rounded bg-azul px-3 py-1 font-semibold text-white">Revisar</Link></td>
              </tr>
            ))}
            {filas.length === 0 && <tr><td colSpan={4} className="px-2 py-8 text-center text-gris">No hay trámites pendientes de revisión.</td></tr>}
          </tbody>
        </table>
      </div>
    </>
  );
}
