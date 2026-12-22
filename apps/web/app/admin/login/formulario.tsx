"use client";
import { useActionState, useState } from "react";
import { iniciarSesion, pedirCodigo, verificarCodigo, type Estado, type EstadoCodigo } from "../acciones";

const campo = "mt-1 w-full rounded border border-gris px-3 py-2";
const boton = "w-full rounded bg-azul px-4 py-2 font-semibold text-white disabled:opacity-60";

export function FormularioLogin() {
  const [modo, setModo] = useState<"clave" | "codigo">("clave");
  return (
    <>
      {modo === "clave" ? <PorContrasena /> : <PorCodigo />}
      <p className="mt-4 text-center text-sm">
        <button type="button" onClick={() => setModo(modo === "clave" ? "codigo" : "clave")} className="underline">
          {modo === "clave" ? "¿Olvidaste tu contraseña? Entra con un código enviado a tu correo" : "Volver a entrar con contraseña"}
        </button>
      </p>
    </>
  );
}

function PorContrasena() {
  const [estado, accion, enviando] = useActionState<Estado, FormData>(iniciarSesion, {});
  return (
    <form action={accion} className="mt-6 space-y-4">
      <label className="block text-sm font-semibold">
        Correo
        <input name="correo" type="email" autoComplete="username" required className={campo} />
      </label>
      <label className="block text-sm font-semibold">
        Contraseña
        <input name="contrasena" type="password" autoComplete="current-password" required className={campo} />
      </label>
      {estado.error && <p role="alert" className="text-sm text-red-700">{estado.error}</p>}
      <button disabled={enviando} className={boton}>{enviando ? "Entrando…" : "Entrar"}</button>
    </form>
  );
}

function PorCodigo() {
  const [pedido, pedir, pidiendo] = useActionState<EstadoCodigo, FormData>(pedirCodigo, {});
  const [verificado, verificar, verificando] = useActionState<EstadoCodigo, FormData>(verificarCodigo, {});
  const correo = verificado.enviadoA ?? pedido.enviadoA;

  if (!correo) {
    return (
      <form action={pedir} className="mt-6 space-y-4">
        <label className="block text-sm font-semibold">
          Correo
          <input name="correo" type="email" autoComplete="username" required className={campo} />
        </label>
        {pedido.error && <p role="alert" className="text-sm text-red-700">{pedido.error}</p>}
        <button disabled={pidiendo} className={boton}>{pidiendo ? "Enviando…" : "Enviarme un código"}</button>
      </form>
    );
  }
  return (
    <form action={verificar} className="mt-6 space-y-4">
      <p role="status" className="rounded border border-green-700 bg-green-50 px-3 py-2 text-sm text-green-900">
        Si <strong>{correo}</strong> tiene acceso al panel, te enviamos un código de un solo uso. Revisa también la carpeta de spam.
      </p>
      <input type="hidden" name="correo" value={correo} />
      <label className="block text-sm font-semibold">
        Código del correo
        <input name="codigo" inputMode="numeric" autoComplete="one-time-code" maxLength={10} required autoFocus
          className={`${campo} font-mono text-lg tracking-widest`} />
      </label>
      {verificado.error && <p role="alert" className="text-sm text-red-700">{verificado.error}</p>}
      <button disabled={verificando} className={boton}>{verificando ? "Verificando…" : "Entrar"}</button>
      <p className="text-xs text-gris">Después te pediremos el código de tu autenticador, como siempre.</p>
    </form>
  );
}
