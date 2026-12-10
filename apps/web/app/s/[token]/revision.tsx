"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { confirmarDocumentos, reportarProblema } from "./acciones";
import { FormularioDatos, type ValoresDatos } from "./datos";

const boton = "min-h-12 w-full rounded-lg px-4 py-3 text-center text-lg font-semibold disabled:opacity-50";

const DOCS = [
  { tipo: "prestacion", etiqueta: "Contrato de prestación de servicios" },
  { tipo: "compromiso", etiqueta: "Compromiso y honorarios" },
] as const;

export function RevisionDocumentos({ token, hash, datos, comprobanteSubido }: { token: string; hash: string; datos: ValoresDatos | null; comprobanteSubido: boolean }) {
  const router = useRouter();
  const [vistos, setVistos] = useState<Record<string, boolean>>({});
  const [modo, setModo] = useState<"normal" | "corregir" | "problema">("normal");
  const [mensaje, setMensaje] = useState("");
  const [error, setError] = useState<string>();
  const [cargando, setCargando] = useState(false);
  const todosVistos = DOCS.every((d) => vistos[d.tipo]);

  async function confirmar() {
    setCargando(true);
    setError(undefined);
    const r = await confirmarDocumentos(token, hash);
    if (r.error) { setError(r.error); setCargando(false); return; }
    router.refresh();
  }
  async function reportar() {
    setCargando(true);
    setError(undefined);
    const r = await reportarProblema(token, mensaje);
    if (r.error) { setError(r.error); setCargando(false); return; }
    router.refresh();
  }

  if (modo === "corregir") {
    return (
      <section>
        <h1 className="text-2xl font-bold">Corregir mis datos</h1>
        <div className="mt-4"><FormularioDatos token={token} inicial={datos} comprobanteSubido={comprobanteSubido} alCancelar={() => setModo("normal")} /></div>
      </section>
    );
  }

  return (
    <section>
      <h1 className="text-2xl font-bold">Revisa tus documentos</h1>
      <p className="mt-2 text-sm">Abre cada documento y léelo completo. Cuando hayas abierto los dos podrás confirmar.</p>

      <div className="mt-4 grid gap-3">
        {DOCS.map((d) => (
          <a
            key={d.tipo} href={`/s/${token}/documento/${d.tipo}`} target="_blank" rel="noopener noreferrer"
            onClick={() => setVistos((v) => ({ ...v, [d.tipo]: true }))}
            className={`${boton} border-2 border-azul text-azul`}
          >
            {vistos[d.tipo] ? "✔ " : ""}{d.etiqueta}
            <span className="block text-xs font-normal text-gris">Abrir PDF</span>
          </a>
        ))}
      </div>

      {error && <p role="alert" className="mt-4 text-sm text-red-700">{error}</p>}

      {modo === "problema" ? (
        <div className="mt-5 grid gap-3 rounded-lg border border-gris/40 p-4">
          <label className="text-sm font-semibold">¿Qué está mal?
            <textarea value={mensaje} onChange={(e) => setMensaje(e.target.value)} rows={4} maxLength={1000}
              className="mt-1 w-full rounded-lg border border-gris px-3 py-3 text-base font-normal" />
          </label>
          <p className="text-xs text-gris">Tu trámite quedará en pausa y tu asesor te contactará.</p>
          <button onClick={reportar} disabled={cargando || mensaje.trim().length < 5} className={`${boton} bg-azul text-white`}>
            {cargando ? "Enviando…" : "Enviar a mi asesor"}
          </button>
          <button onClick={() => setModo("normal")} className={`${boton} text-azul underline`}>Volver</button>
        </div>
      ) : (
        <div className="mt-5 grid gap-3">
          <button onClick={confirmar} disabled={!todosVistos || cargando} className={`${boton} bg-verde text-white`}>
            {cargando ? "Confirmando…" : "Todo está correcto"}
          </button>
          {!todosVistos && <p className="text-center text-xs text-gris">Abre los dos documentos para poder confirmar.</p>}
          <button onClick={() => setModo("corregir")} className={`${boton} border-2 border-azul text-azul`}>Corregir domicilio, beneficiario o referencias</button>
          <button onClick={() => setModo("problema")} className={`${boton} text-red-700 underline`}>Algo está mal</button>
        </div>
      )}
    </section>
  );
}
