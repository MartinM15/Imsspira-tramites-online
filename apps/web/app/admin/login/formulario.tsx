"use client";
import { useActionState } from "react";
import { iniciarSesion, type Estado } from "../acciones";

export function FormularioLogin() {
  const [estado, accion, enviando] = useActionState<Estado, FormData>(iniciarSesion, {});
  return (
    <form action={accion} className="mt-6 space-y-4">
      <label className="block text-sm font-semibold">
        Correo
        <input name="correo" type="email" autoComplete="username" required className="mt-1 w-full rounded border border-gris px-3 py-2" />
      </label>
      <label className="block text-sm font-semibold">
        Contraseña
        <input name="contrasena" type="password" autoComplete="current-password" required className="mt-1 w-full rounded border border-gris px-3 py-2" />
      </label>
      {estado.error && <p role="alert" className="text-sm text-red-700">{estado.error}</p>}
      <button disabled={enviando} className="w-full rounded bg-azul px-4 py-2 font-semibold text-white disabled:opacity-60">
        {enviando ? "Entrando…" : "Entrar"}
      </button>
    </form>
  );
}
