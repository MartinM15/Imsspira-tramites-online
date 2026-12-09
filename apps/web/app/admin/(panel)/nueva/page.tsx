import { asc, eq } from "drizzle-orm";
import { AFORES, formatoMoneda } from "@imsspira/core";
import { cuentaPago } from "@imsspira/db";
import { bd } from "@/lib/bd";
import { configLegal } from "@/lib/legal";
import { requerirSesion } from "@/lib/sesion";
import { FormularioSolicitud } from "./formulario";

export const metadata = { title: "Nueva solicitud" };

export default async function Nueva() {
  await requerirSesion();
  const cuentas = await bd().select({ id: cuentaPago.id, banco: cuentaPago.banco, clabe: cuentaPago.clabe, beneficiario: cuentaPago.beneficiario })
    .from(cuentaPago).where(eq(cuentaPago.activa, true)).orderBy(asc(cuentaPago.banco));
  const tabla = configLegal.tabla_honorarios.map((t) =>
    t.hasta === null ? `desde ${formatoMoneda(t.desde * 100)}: ${formatoMoneda(t.honorarios * 100)}` : `${formatoMoneda(t.desde * 100)} a menos de ${formatoMoneda(t.hasta * 100)}: ${formatoMoneda(t.honorarios * 100)}`,
  );
  return (
    <>
      <h1 className="text-2xl font-bold">Nueva solicitud</h1>
      {cuentas.length === 0 ? (
        <p role="alert" className="mt-4 text-red-700">No hay cuentas de pago activas. Pide al administrador que registre una en «Cuentas de pago».</p>
      ) : (
        <FormularioSolicitud afores={[...AFORES]} cuentas={cuentas} tabla={tabla} />
      )}
    </>
  );
}
