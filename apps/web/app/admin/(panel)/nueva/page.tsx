import { AFORES, formatoMoneda } from "@imsspira/core";
import { configLegal } from "@/lib/legal";
import { requerirSesion } from "@/lib/sesion";
import { FormularioSolicitud } from "./formulario";

export const metadata = { title: "Nueva solicitud" };

export default async function Nueva() {
  await requerirSesion();
  const tabla = configLegal.tabla_honorarios.map((t) =>
    t.hasta === null ? `desde ${formatoMoneda(t.desde * 100)}: ${formatoMoneda(t.honorarios * 100)}` : `${formatoMoneda(t.desde * 100)} a menos de ${formatoMoneda(t.hasta * 100)}: ${formatoMoneda(t.honorarios * 100)}`,
  );
  return (
    <>
      <h1 className="text-2xl font-bold">Nueva solicitud</h1>
      <FormularioSolicitud afores={[...AFORES]} tabla={tabla} />
    </>
  );
}
