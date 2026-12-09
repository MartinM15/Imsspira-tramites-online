import { desc } from "drizzle-orm";
import { cuentaPago } from "@imsspira/db";
import { bd } from "@/lib/bd";
import { requerirSesion } from "@/lib/sesion";
import { InterruptorCuenta } from "../componentes";
import { FormularioCuenta } from "./formulario";

export const metadata = { title: "Cuentas de pago" };

export default async function Cuentas() {
  await requerirSesion({ rol: "admin" });
  const cuentas = await bd().select().from(cuentaPago).orderBy(desc(cuentaPago.activa), desc(cuentaPago.creadoEn));
  return (
    <>
      <h1 className="text-2xl font-bold">Cuentas de pago</h1>
      <p className="mt-1 text-sm text-gris">Cuentas oficiales de IMSSPIRA. El asesor solo elige una; el cliente la ve en el documento.</p>
      <div className="mt-4 overflow-x-auto">
        <table className="w-full min-w-[36rem] border-collapse text-left text-sm">
          <thead><tr className="border-b-2 border-azul">{["Banco", "CLABE", "Beneficiario", "Estado", ""].map((h) => <th key={h} className="px-2 py-2 font-semibold">{h}</th>)}</tr></thead>
          <tbody>
            {cuentas.map((c) => (
              <tr key={c.id} className="border-b border-gris/30">
                <td className="px-2 py-2">{c.banco}</td>
                <td className="px-2 py-2 font-mono">{c.clabe}</td>
                <td className="px-2 py-2">{c.beneficiario}</td>
                <td className="px-2 py-2">{c.activa ? "Activa" : "Inactiva"}</td>
                <td className="px-2 py-2"><InterruptorCuenta id={c.id} activa={c.activa} /></td>
              </tr>
            ))}
            {cuentas.length === 0 && <tr><td colSpan={5} className="px-2 py-8 text-center text-gris">Aún no hay cuentas. Agrega la primera.</td></tr>}
          </tbody>
        </table>
      </div>
      <h2 className="mt-8 text-lg font-bold">Agregar cuenta</h2>
      <FormularioCuenta />
    </>
  );
}
