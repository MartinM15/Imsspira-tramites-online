"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { ENTIDADES_MX } from "@imsspira/core/src/catalogos";
import { confirmarSubidaComprobante, guardarDatosAdicionales, prepararSubidaComprobante } from "./acciones";
import { TarjetaFoto } from "./foto";

export type ValoresDatos = Record<string, string>;

const boton = "min-h-12 w-full rounded-lg px-4 py-3 text-lg font-semibold disabled:opacity-60";

export function FormularioDatos({ token, inicial, comprobanteSubido, alCancelar }: { token: string; inicial: ValoresDatos | null; comprobanteSubido: boolean; alCancelar?: () => void }) {
  const router = useRouter();
  const [v, setV] = useState<ValoresDatos>(inicial ?? {});
  const [errores, setErrores] = useState<Record<string, string>>({});
  const [error, setError] = useState<string>();
  const [enviando, setEnviando] = useState(false);
  const [comprobante, setComprobante] = useState(comprobanteSubido);

  const campo = (k: string, etiqueta: string, o: { tipo?: string; auto?: string; modo?: "numeric" | "tel"; max?: number; opcional?: boolean; ayuda?: string } = {}) => (
    <label className="block text-sm font-semibold">
      {etiqueta}{o.opcional && <span className="font-normal text-gris"> (opcional)</span>}
      <input
        name={k} type={o.tipo ?? "text"} autoComplete={o.auto ?? "off"} inputMode={o.modo} maxLength={o.max ?? 200}
        value={v[k] ?? ""} onChange={(e) => setV((x) => ({ ...x, [k]: e.target.value }))}
        aria-invalid={Boolean(errores[k])} aria-describedby={errores[k] ? `err-${k}` : undefined}
        className={`mt-1 w-full rounded-lg border px-3 py-3 text-base font-normal ${errores[k] ? "border-red-700" : "border-gris"}`}
      />
      {o.ayuda && !errores[k] && <span className="block text-xs font-normal text-gris">{o.ayuda}</span>}
      {errores[k] && <span id={`err-${k}`} role="alert" className="block text-xs font-normal text-red-700">{errores[k]}</span>}
    </label>
  );

  async function enviar(ev: React.FormEvent) {
    ev.preventDefault();
    setEnviando(true);
    setError(undefined);
    setErrores({});
    const r = await guardarDatosAdicionales(token, v);
    if (r.errores || r.error) {
      setErrores(r.errores ?? {});
      setError(r.error);
      setEnviando(false);
      const primero = Object.keys(r.errores ?? {})[0];
      if (primero) document.getElementsByName(primero)[0]?.focus();
      return;
    }
    router.refresh();
    setEnviando(false);
    alCancelar?.();
  }

  const bloque = "grid gap-4 rounded-lg border border-gris/40 p-4";
  return (
    <form onSubmit={enviar} noValidate className="grid gap-5">
      <fieldset className={bloque}>
        <legend className="px-1 font-bold">Domicilio para notificaciones</legend>
        {campo("calle", "Calle", { auto: "address-line1" })}
        <div className="grid grid-cols-2 gap-4">
          {campo("numExterior", "Núm. exterior", { max: 20 })}
          {campo("numInterior", "Núm. interior", { max: 20, opcional: true })}
        </div>
        {campo("colonia", "Colonia")}
        <div className="grid grid-cols-2 gap-4">
          {campo("codigoPostal", "Código postal", { modo: "numeric", auto: "postal-code", max: 5 })}
          {campo("municipio", "Municipio o alcaldía", { auto: "address-level2" })}
        </div>
        <label className="block text-sm font-semibold">
          Estado
          <select name="entidad" value={v.entidad ?? ""} onChange={(e) => setV((x) => ({ ...x, entidad: e.target.value }))}
            aria-invalid={Boolean(errores.entidad)} className={`mt-1 w-full rounded-lg border bg-white px-3 py-3 text-base font-normal ${errores.entidad ? "border-red-700" : "border-gris"}`}>
            <option value="">Elige…</option>
            {ENTIDADES_MX.map((x) => <option key={x}>{x}</option>)}
          </select>
          {errores.entidad && <span role="alert" className="block text-xs font-normal text-red-700">{errores.entidad}</span>}
        </label>
        <TarjetaFoto
          etiqueta="Foto de tu comprobante de domicilio" yaSubida={comprobante} alSubir={() => setComprobante(true)}
          preparar={() => prepararSubidaComprobante(token)}
          confirmar={(ruta, nitidez, brillo) => confirmarSubidaComprobante(token, ruta, nitidez, brillo)}
        />
        <p className="-mt-2 text-xs text-gris">Recibo de luz, agua, teléfono o estado de cuenta, con tu nombre y domicilio, de los últimos 3 meses.</p>
      </fieldset>

      <fieldset className={bloque}>
        <legend className="px-1 font-bold">Beneficiario</legend>
        {campo("beneficiarioNombre", "Nombre completo", { auto: "off" })}
        {campo("beneficiarioParentesco", "Parentesco", { max: 40, ayuda: "Ejemplo: esposa, hijo, madre." })}
      </fieldset>

      {(["1", "2"] as const).map((n) => (
        <fieldset key={n} className={bloque}>
          <legend className="px-1 font-bold">Referencia {n}</legend>
          {campo(`ref${n}Nombre`, "Nombre completo")}
          {campo(`ref${n}Telefono`, "Teléfono", { tipo: "tel", modo: "tel", max: 20 })}
        </fieldset>
      ))}
      <p className="text-xs text-gris">Las referencias deben ser dos personas distintas, con teléfonos distintos al tuyo.</p>

      {error && <p role="alert" className="text-sm text-red-700">{error}</p>}
      {!comprobante && <p className="text-center text-xs text-gris">Sube la foto de tu comprobante de domicilio para continuar.</p>}
      <button disabled={enviando || !comprobante} className={`${boton} bg-verde text-white`}>{enviando ? "Guardando…" : "Guardar y continuar"}</button>
      {alCancelar && <button type="button" onClick={alCancelar} className={`${boton} border-2 border-azul text-azul`}>Cancelar</button>}
    </form>
  );
}
