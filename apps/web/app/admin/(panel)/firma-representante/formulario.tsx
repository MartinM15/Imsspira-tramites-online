"use client";
import { useActionState } from "react";
import { subirFirmaRepresentante, type EstadoFirmaRep } from "./acciones";

export function FormularioFirmaRep() {
  const [e, accion, enviando] = useActionState<EstadoFirmaRep, FormData>(subirFirmaRepresentante, {});
  return (
    <form action={accion} className="mt-3 grid max-w-md gap-3">
      <input type="file" name="firma" accept="image/png,image/jpeg,image/webp" required className="text-sm" aria-label="Imagen de la firma" />
      {e.error && <p role="alert" className="text-sm text-red-700">{e.error}</p>}
      {e.ok && <p role="status" className="text-sm text-green-800">{e.ok}</p>}
      <button disabled={enviando} className="w-fit rounded bg-azul px-4 py-2 font-semibold text-white disabled:opacity-60">{enviando ? "Subiendo…" : "Guardar firma"}</button>
    </form>
  );
}
