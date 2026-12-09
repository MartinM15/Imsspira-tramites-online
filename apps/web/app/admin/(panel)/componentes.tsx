"use client";
import { useState, useTransition } from "react";
import { alternarCuentaPago, alternarPagado, registrarCopia } from "./acciones";

export function ValorCopiable({ solicitudId, campo, valor }: { solicitudId: string; campo: "curp" | "nss"; valor: string }) {
  const [copiado, setCopiado] = useState(false);
  async function copiar() {
    try {
      await navigator.clipboard.writeText(valor);
      setCopiado(true);
      setTimeout(() => setCopiado(false), 1500);
    } catch {
      return; // sin permiso de portapapeles no hubo copia: no se registra
    }
    void registrarCopia(solicitudId, campo);
  }
  return (
    <span className="inline-flex items-center gap-2">
      <span className="font-mono text-xs">{valor}</span>
      <button type="button" onClick={copiar} aria-label={`Copiar ${campo.toUpperCase()}`} className="rounded border border-gris/50 px-1.5 py-0.5 text-xs">
        {copiado ? "✔" : "Copiar"}
      </button>
    </span>
  );
}

export function InterruptorPagado({ id, pagado, puedeDesmarcar }: { id: string; pagado: boolean; puedeDesmarcar: boolean }) {
  const [pendiente, empezar] = useTransition();
  const [error, setError] = useState<string>();
  const bloqueado = pagado && !puedeDesmarcar;
  return (
    <span className="inline-flex flex-col">
      <label className="inline-flex items-center gap-2">
        <input
          type="checkbox" checked={pagado} disabled={pendiente || bloqueado}
          title={bloqueado ? "Solo el administrador puede desmarcar" : undefined}
          onChange={(e) => empezar(async () => setError((await alternarPagado(id, e.target.checked)).error))}
        />
        {pagado ? "Sí" : "No"}
      </label>
      {error && <span role="alert" className="text-xs text-red-700">{error}</span>}
    </span>
  );
}

export function InterruptorCuenta({ id, activa }: { id: string; activa: boolean }) {
  const [pendiente, empezar] = useTransition();
  return (
    <button
      type="button" disabled={pendiente}
      onClick={() => empezar(() => alternarCuentaPago(id, !activa))}
      className="rounded border border-azul px-2 py-1 text-xs font-semibold disabled:opacity-60"
    >
      {activa ? "Desactivar" : "Activar"}
    </button>
  );
}
