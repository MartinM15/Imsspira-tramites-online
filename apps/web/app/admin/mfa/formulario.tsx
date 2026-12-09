"use client";
import { useActionState, useState, useTransition } from "react";
import { iniciarAltaMfa, verificarMfa, type Estado } from "../acciones";

export function FormularioMfa({ factorId }: { factorId?: string }) {
  const [alta, setAlta] = useState<Estado>({});
  const [generando, empezar] = useTransition();
  const [estado, accion, enviando] = useActionState<Estado, FormData>(verificarMfa, {});
  const id = factorId ?? alta.factorId;

  return (
    <div className="mt-6 space-y-4">
      {!id && (
        <button
          disabled={generando}
          onClick={() => empezar(async () => setAlta(await iniciarAltaMfa()))}
          className="w-full rounded bg-azul px-4 py-2 font-semibold text-white disabled:opacity-60"
        >
          {generando ? "Generando…" : "Configurar autenticador"}
        </button>
      )}
      {alta.error && <p role="alert" className="text-sm text-red-700">{alta.error}</p>}

      {alta.qr && (
        <div className="space-y-2">
          {/* eslint-disable-next-line @next/next/no-img-element -- SVG en data URI generado por Supabase */}
          <img src={alta.qr} alt="Código QR para tu aplicación de autenticación" className="mx-auto h-48 w-48" />
          <p className="text-center text-xs text-gris">
            ¿No puedes escanear? Clave manual: <span className="font-mono select-all">{alta.secreto}</span>
          </p>
        </div>
      )}

      {id && (
        <form action={accion} className="space-y-4">
          <input type="hidden" name="factorId" value={id} />
          <label className="block text-sm font-semibold">
            Código de 6 dígitos
            <input
              name="codigo" inputMode="numeric" autoComplete="one-time-code" pattern="\d{6}" maxLength={6} required autoFocus
              className="mt-1 w-full rounded border border-gris px-3 py-2 text-center text-xl tracking-widest"
            />
          </label>
          {estado.error && <p role="alert" className="text-sm text-red-700">{estado.error}</p>}
          <button disabled={enviando} className="w-full rounded bg-verde px-4 py-2 text-lg font-semibold text-white disabled:opacity-60">
            {enviando ? "Verificando…" : "Verificar"}
          </button>
        </form>
      )}
    </div>
  );
}
