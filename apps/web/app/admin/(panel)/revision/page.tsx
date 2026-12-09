import Link from "next/link";
import { asc, eq } from "drizzle-orm";
import { solicitud } from "@imsspira/db";
import { bd } from "@/lib/bd";
import { fechaHora } from "@/lib/etiquetas";
import { requerirSesion } from "@/lib/sesion";

export const metadata = { title: "Revisión manual" };
export const dynamic = "force-dynamic";

export default async function Bandeja() {
  await requerirSesion();
  const filas = await bd()
    .select({ id: solicitud.id, folio: solicitud.folio, nombre: solicitud.nombre, desde: solicitud.creadoEn })
    .from(solicitud).where(eq(solicitud.estado, "revision_manual")).orderBy(asc(solicitud.creadoEn));

  return (
    <>
      <h1 className="text-2xl font-bold">Revisión manual</h1>
      <p className="mt-1 text-sm text-gris">Trámites cuya INE no se pudo validar automáticamente. Compara la credencial con los datos capturados.</p>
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
