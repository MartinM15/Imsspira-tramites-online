"use client";
import { useActionState } from "react";
import { crearCuentaPago, type EstadoFormulario } from "../acciones";

export function FormularioCuenta() {
  const [e, accion, enviando] = useActionState<EstadoFormulario, FormData>(crearCuentaPago, {});
  const campo = "mt-1 w-full rounded border border-gris px-3 py-2";
  return (
    <form action={accion} className="mt-3 grid max-w-xl gap-4">
      <label className="text-sm font-semibold">Banco
        <input name="banco" defaultValue={e.valores?.banco} required className={campo} />
        {e.errores?.banco && <span role="alert" className="block text-xs text-red-700">{e.errores.banco}</span>}
      </label>
      <label className="text-sm font-semibold">CLABE (18 dígitos)
        <input name="clabe" defaultValue={e.valores?.clabe} inputMode="numeric" required className={`${campo} font-mono`} />
        {e.errores?.clabe && <span role="alert" className="block text-xs text-red-700">{e.errores.clabe}</span>}
      </label>
      <label className="text-sm font-semibold">Beneficiario
        <input name="beneficiario" defaultValue={e.valores?.beneficiario} required className={campo} />
        {e.errores?.beneficiario && <span role="alert" className="block text-xs text-red-700">{e.errores.beneficiario}</span>}
      </label>
      {e.ok && <p role="status" className="text-sm text-verde-oscuro text-green-800">{e.ok}</p>}
      <button disabled={enviando} className="w-fit rounded bg-azul px-4 py-2 font-semibold text-white disabled:opacity-60">
        {enviando ? "Guardando…" : "Agregar cuenta"}
      </button>
    </form>
  );
}
