import { almacen } from "@/lib/almacen";
import { RUTA_FIRMA_REPRESENTANTE } from "@/lib/firmado-util";
import { requerirSesion } from "@/lib/sesion";
import { FormularioFirmaRep } from "./formulario";

export const metadata = { title: "Firma del representante" };
export const dynamic = "force-dynamic";

export default async function FirmaRepresentante() {
  await requerirSesion({ rol: "admin" });
  const actual = await almacen.urlLectura("configuracion", RUTA_FIRMA_REPRESENTANTE, 120).then(async (u) => ((await fetch(u, { method: "HEAD" })).ok ? u : null)).catch(() => null);
  return (
    <>
      <h1 className="text-2xl font-bold">Firma del representante legal</h1>
      <p className="mt-1 text-sm text-gris">Esta imagen se imprime sobre «IMSSPIRA · Representante legal» en los documentos que se firmen desde ahora. Los ya firmados no cambian.</p>
      <div className="mt-4 rounded-lg border border-gris/40 bg-white p-4">
        <h2 className="text-sm font-semibold">Firma actual</h2>
        {actual
          // eslint-disable-next-line @next/next/no-img-element -- URL firmada temporal a un bucket privado
          ? <img src={actual} alt="Firma del representante legal" className="mt-2 max-h-24 rounded border border-gris/30 bg-white p-2" />
          : <p className="mt-2 text-sm text-gris">Aún no hay firma cargada: los documentos muestran la línea en blanco.</p>}
      </div>
      <h2 className="mt-6 text-lg font-bold">Cargar o reemplazar</h2>
      <p className="text-xs text-gris">Mejor un PNG con fondo transparente o blanco, máximo 900 KB.</p>
      <FormularioFirmaRep />
    </>
  );
}
