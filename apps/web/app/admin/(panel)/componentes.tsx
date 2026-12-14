"use client";
import { useEffect, useRef, useState, useTransition } from "react";
import {
  alternarCuentaPago, anularPago, confirmarPago, generarEnlace, registrarCopia, registrarEnvio, type EnlaceGenerado,
} from "./acciones";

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

function Dialogo({ abierto, onCerrar, titulo, children }: { abierto: boolean; onCerrar: () => void; titulo: string; children: React.ReactNode }) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const d = ref.current;
    if (!d) return;
    if (abierto && !d.open) d.showModal();
    if (!abierto && d.open) d.close();
  }, [abierto]);
  return (
    <dialog ref={ref} onClose={onCerrar} className="m-auto w-[min(30rem,92vw)] rounded-lg p-6 text-azul backdrop:bg-black/40">
      <h2 className="text-lg font-bold">{titulo}</h2>
      {abierto && <div className="mt-3">{children}</div>}
    </dialog>
  );
}

const campo = "mt-1 w-full rounded border border-gris px-3 py-2 text-sm";
const botonPrimario = "rounded bg-verde px-4 py-2 font-semibold text-white disabled:opacity-60";
const botonSecundario = "rounded border border-azul px-4 py-2 font-semibold disabled:opacity-60";

export interface PagoVigente { fecha: string; monto: string; registradoPor: string; cuenta: string }
export interface CuentaOpcion { id: string; etiqueta: string }

/** Columna Pagado: "Confirmar pago" pide fecha y monto; quien registra es el usuario en sesión. Anular: solo admin. */
export function CeldaPago(p: {
  id: string; pago: PagoVigente | null; esAdmin: boolean; usuario: string; hoy: string; montoSugerido: string; honorarios: string; cancelada: boolean;
  cuentas: CuentaOpcion[];
}) {
  const [modo, setModo] = useState<"confirmar" | "anular" | null>(null);
  const [error, setError] = useState<string>();
  const [pendiente, empezar] = useTransition();
  const cerrar = () => { setModo(null); setError(undefined); };

  function enviar(ev: React.FormEvent<HTMLFormElement>) {
    ev.preventDefault();
    const f = new FormData(ev.currentTarget);
    empezar(async () => {
      const r = modo === "confirmar"
        ? await confirmarPago(p.id, String(f.get("fecha")), String(f.get("monto")), String(f.get("cuenta") ?? ""))
        : await anularPago(p.id, String(f.get("motivo")));
      if (r.error) setError(r.error);
      else cerrar();
    });
  }

  return (
    <div>
      {p.pago ? (
        <div className="text-xs">
          <span className="font-semibold text-green-800">✔ Pagado</span>
          <div>{p.pago.fecha} · {p.pago.monto}</div>
          <div>Cuenta: {p.pago.cuenta}</div>
          <div className="text-gris">Registró: {p.pago.registradoPor}</div>
          {p.esAdmin && <button type="button" onClick={() => setModo("anular")} className="mt-1 underline">Anular pago</button>}
        </div>
      ) : (
        <button type="button" disabled={p.cancelada} onClick={() => setModo("confirmar")} className="rounded border border-azul px-2 py-1 text-xs font-semibold disabled:opacity-40">
          Confirmar pago
        </button>
      )}

      <Dialogo abierto={modo !== null} onCerrar={cerrar} titulo={modo === "anular" ? "Anular pago" : "Confirmar pago"}>
        <form onSubmit={enviar} className="grid gap-3">
          {modo === "confirmar" ? (
            <>
              <label className="text-sm font-semibold">Fecha de pago
                <input type="date" name="fecha" defaultValue={p.hoy} max={p.hoy} required className={campo} />
              </label>
              <label className="text-sm font-semibold">Monto pagado (MXN)
                <input name="monto" defaultValue={p.montoSugerido} inputMode="decimal" required className={campo} />
                <span className="block text-xs font-normal text-gris">Honorarios del trámite: {p.honorarios}</span>
              </label>
              <label className="text-sm font-semibold">Cuenta donde se recibió el pago
                <select name="cuenta" defaultValue="" required className={campo}>
                  <option value="" disabled>Elige una cuenta…</option>
                  {p.cuentas.map((c) => <option key={c.id} value={c.id}>{c.etiqueta}</option>)}
                </select>
                {p.cuentas.length === 0 && (
                  <span role="alert" className="block text-xs font-normal text-red-700">No hay cuentas activas. El administrador debe registrar una en «Cuentas de pago».</span>
                )}
              </label>
              <p className="text-sm"><span className="font-semibold">Registra el pago:</span> {p.usuario}</p>
            </>
          ) : (
            <label className="text-sm font-semibold">Motivo de la anulación
              <input name="motivo" required minLength={5} className={campo} />
              <span className="block text-xs font-normal text-gris">Queda registrado con tu nombre. El pago anulado no se borra.</span>
            </label>
          )}
          {error && <p role="alert" className="text-sm text-red-700">{error}</p>}
          <div className="flex justify-end gap-2">
            <button type="button" onClick={cerrar} className={botonSecundario}>Cancelar</button>
            <button disabled={pendiente || (modo === "confirmar" && p.cuentas.length === 0)} className={botonPrimario}>{pendiente ? "Guardando…" : modo === "anular" ? "Anular pago" : "Confirmar pago"}</button>
          </div>
        </form>
      </Dialogo>
    </div>
  );
}

export type EstadoEnlaceUI = "sin_enlace" | "valido" | "expirado" | "usado" | "cancelado";
const TEXTO_ENLACE: Record<EstadoEnlaceUI, string> = {
  sin_enlace: "Sin enlace", valido: "Enlace vigente", expirado: "Enlace vencido", usado: "Enlace usado", cancelado: "Enlace cancelado",
};

/** Genera (o regenera) el enlace de firma. El enlace se muestra una sola vez: en la BD solo queda su hash. */
export function AccionesEnlace(p: { id: string; estado: EstadoEnlaceUI; expira: string | null; puedeGenerar: boolean; repetir?: string | null }) {
  const [abierto, setAbierto] = useState(false);
  const [r, setR] = useState<EnlaceGenerado>();
  const [copiado, setCopiado] = useState(false);
  const [pendiente, empezar] = useTransition();
  const regenera = p.estado === "valido" || p.estado === "expirado";
  const cerrar = () => { setAbierto(false); setR(undefined); setCopiado(false); };

  async function copiar(url: string) {
    try { await navigator.clipboard.writeText(url); setCopiado(true); } catch { /* el usuario puede copiarlo a mano */ }
  }

  return (
    <div className="text-xs">
      <div className="font-semibold">{TEXTO_ENLACE[p.estado]}</div>
      {p.estado === "valido" && p.expira && <div className="text-gris">hasta {p.expira}</div>}
      {p.repetir && <div className="mt-1 max-w-48 rounded bg-amber-50 p-1.5 text-amber-900">Falta repetir: {p.repetir}</div>}
      {p.puedeGenerar && (p.estado !== "usado" || p.repetir) && (
        <button type="button" onClick={() => setAbierto(true)} className="mt-1 rounded border border-azul px-2 py-1 font-semibold">
          {p.repetir ? "Enviar enlace para repetirlo" : regenera ? "Regenerar enlace" : "Generar enlace"}
        </button>
      )}

      <Dialogo abierto={abierto} onCerrar={cerrar} titulo={r?.url ? "Enlace listo" : regenera ? "Regenerar enlace" : "Generar enlace"}>
        {!r?.url ? (
          <div className="grid gap-3 text-sm">
            <p>El enlace dura <strong>72 horas</strong> y es de un solo uso.</p>
            <p>Al generarlo, los <strong>honorarios quedan bloqueados</strong>: para cambiarlos habrá que cancelar y crear una solicitud nueva.</p>
            {regenera && <p className="text-amber-900">El enlace anterior dejará de funcionar.</p>}
            {r?.error && <p role="alert" className="text-red-700">{r.error}</p>}
            <div className="flex justify-end gap-2">
              <button type="button" onClick={cerrar} className={botonSecundario}>Cancelar</button>
              <button type="button" disabled={pendiente} onClick={() => empezar(async () => setR(await generarEnlace(p.id)))} className={botonPrimario}>
                {pendiente ? "Generando…" : "Generar"}
              </button>
            </div>
          </div>
        ) : (
          <div className="grid gap-3 text-sm">
            <p className="rounded border border-amber-400 bg-amber-50 px-3 py-2 text-amber-900">
              Cópialo ahora: <strong>por seguridad no se vuelve a mostrar</strong>. Si lo pierdes, regenera el enlace.
            </p>
            <input readOnly value={r.url} onFocus={(e) => e.currentTarget.select()} className={`${campo} font-mono text-xs`} aria-label="Enlace de firma" />
            <div className="flex flex-wrap justify-end gap-2">
              <button type="button" onClick={() => copiar(r.url!)} className={botonSecundario}>{copiado ? "✔ Copiado" : "Copiar enlace"}</button>
              <a
                href={r.whatsapp} target="_blank" rel="noopener noreferrer"
                onClick={() => { if (r.tokenId) void registrarEnvio(r.tokenId); }}
                className={`${botonPrimario} inline-block`}
              >
                Abrir WhatsApp
              </a>
              <button type="button" onClick={cerrar} className={botonSecundario}>Cerrar</button>
            </div>
          </div>
        )}
      </Dialogo>
    </div>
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
