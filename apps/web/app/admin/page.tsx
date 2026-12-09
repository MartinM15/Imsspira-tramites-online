import { requerirSesion } from "@/lib/sesion";
import { cerrarSesion } from "./acciones";

export const metadata = { title: "Panel" };

export default async function Panel() {
  const sesion = await requerirSesion();
  return (
    <>
      <div className="flex items-center justify-between gap-4">
        <h1 className="text-2xl font-bold">Trámites</h1>
        <form action={cerrarSesion} className="flex items-center gap-3 text-sm">
          <span className="text-gris">{sesion.nombre} · {sesion.rol}</span>
          <button className="rounded border border-azul px-3 py-1 font-semibold">Salir</button>
        </form>
      </div>
      <p className="mt-2 text-gris">Pendiente: lista de trámites, crear solicitud y generar enlace.</p>
    </>
  );
}
