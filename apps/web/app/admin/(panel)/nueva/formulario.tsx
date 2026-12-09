"use client";
import Link from "next/link";
import { useActionState, useState } from "react";
import { crearSolicitud, type EstadoFormulario } from "../acciones";

interface Props {
  afores: string[];
  cuentas: { id: string; banco: string; clabe: string; beneficiario: string }[];
  tabla: string[];
}

export function FormularioSolicitud({ afores, cuentas, tabla }: Props) {
  const [e, accion, enviando] = useActionState<EstadoFormulario, FormData>(crearSolicitud, {});
  const [cambiar, setCambiar] = useState(false);
  const v = e.valores ?? {};
  const campo = "mt-1 w-full rounded border border-gris px-3 py-2";
  const err = (k: string) => e.errores?.[k] && <span role="alert" className="block text-xs text-red-700">{e.errores[k]}</span>;

  return (
    <form action={accion} className="mt-4 grid max-w-2xl gap-4" autoComplete="off">
      {e.ok && (
        <p role="status" className="rounded border border-green-700 bg-green-50 px-4 py-2 text-green-900">
          {e.ok} <Link href="/admin" className="font-semibold underline">Ver trámites</Link>
        </p>
      )}
      <label className="text-sm font-semibold">Nombre completo
        <input name="nombre" defaultValue={e.ok ? "" : v.nombre} required className={campo} />{err("nombre")}
      </label>
      <label className="text-sm font-semibold">Teléfono (10 dígitos)
        <input name="telefono" defaultValue={e.ok ? "" : v.telefono} inputMode="tel" required className={campo} />{err("telefono")}
      </label>
      <div className="grid gap-4 sm:grid-cols-2">
        <label className="text-sm font-semibold">CURP
          <input name="curp" defaultValue={e.ok ? "" : v.curp} maxLength={18} required className={`${campo} font-mono uppercase`} />{err("curp")}
        </label>
        <label className="text-sm font-semibold">NSS (11 dígitos)
          <input name="nss" defaultValue={e.ok ? "" : v.nss} inputMode="numeric" required className={`${campo} font-mono`} />{err("nss")}
        </label>
      </div>
      <div className="grid gap-4 sm:grid-cols-2">
        <label className="text-sm font-semibold">AFORE
          <select name="afore" defaultValue={e.ok ? "" : v.afore ?? ""} required className={campo}>
            <option value="" disabled>Elige…</option>
            {afores.map((a) => <option key={a}>{a}</option>)}
          </select>{err("afore")}
        </label>
        <label className="text-sm font-semibold">Saldo (monto del retiro, MXN)
          <input name="saldo" defaultValue={e.ok ? "" : v.saldo} inputMode="decimal" placeholder="45,000.00" required className={campo} />{err("saldo")}
        </label>
      </div>

      <fieldset className="rounded border border-gris/40 p-4">
        <legend className="px-1 text-sm font-semibold">Honorarios</legend>
        <p className="text-sm text-gris">Se calculan solos según el saldo: {tabla.join(" · ")}.</p>
        <label className="mt-2 flex items-center gap-2 text-sm">
          <input type="checkbox" name="cambiarHonorarios" checked={cambiar} onChange={(ev) => setCambiar(ev.target.checked)} />
          Cambiar el monto propuesto
        </label>
        {cambiar && (
          <div className="mt-3 grid gap-4 sm:grid-cols-2">
            <label className="text-sm font-semibold">Honorarios (MXN)
              <input name="honorarios" defaultValue={v.honorarios} inputMode="decimal" className={campo} />{err("honorarios")}
            </label>
            <label className="text-sm font-semibold">Motivo del cambio
              <input name="motivo" defaultValue={v.motivo} className={campo} />{err("motivo")}
            </label>
          </div>
        )}
        <p className="mt-2 text-xs text-gris">Al generar el enlace los honorarios quedan bloqueados.</p>
      </fieldset>

      <label className="text-sm font-semibold">Cuenta de pago
        <select name="cuentaPagoId" defaultValue={e.ok ? "" : v.cuentaPagoId ?? ""} required className={campo}>
          <option value="" disabled>Elige…</option>
          {cuentas.map((c) => <option key={c.id} value={c.id}>{c.banco} · {c.clabe.slice(-4).padStart(c.clabe.length, "•")} · {c.beneficiario}</option>)}
        </select>{err("cuentaPagoId")}
      </label>

      <label className="text-sm font-semibold">Contraseña de AFORE <span className="font-normal text-gris">(opcional)</span>
        <input name="contrasenaAfore" type="password" autoComplete="new-password" className={campo} />{err("contrasenaAfore")}
        <span className="block text-xs font-normal text-gris">Se guarda cifrada. Nunca aparece en documentos ni listados.</span>
      </label>

      <button disabled={enviando} className="w-fit rounded bg-verde px-6 py-2 text-lg font-semibold text-white disabled:opacity-60">
        {enviando ? "Guardando…" : "Crear solicitud"}
      </button>
    </form>
  );
}
