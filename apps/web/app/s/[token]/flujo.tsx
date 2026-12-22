"use client";
import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { MENSAJE_INE } from "@imsspira/core/src/lectura-ine";
import { aceptarConsentimiento, confirmarSubidaIne, prepararSubidaIne, verificarIne } from "./acciones";
import { FormularioDatos, type ValoresDatos } from "./datos";
import { EjemploIne } from "./camara-guia";
import { TarjetaFoto } from "./foto";
import { RevisionDocumentos } from "./revision";
import { AceptacionHonorarios, type DatosAceptacion } from "./honorarios";
import { FirmaFinal } from "./firma";

export type Paso = "consentimiento" | "ine" | "datos" | "documentos" | "honorarios" | "firma" | "revision" | "pausa";

const ETAPAS = ["Consentimiento", "INE", "Datos", "Revisión", "Honorarios", "Firma"];
const ETAPA_DE: Record<Paso, number> = { consentimiento: 0, ine: 1, datos: 2, documentos: 3, honorarios: 4, firma: 5, revision: 1, pausa: 1 };

const boton = "min-h-12 w-full rounded-lg px-4 py-3 text-lg font-semibold disabled:opacity-60";
const botonVerde = `${boton} bg-verde text-white`;
const botonLinea = `${boton} border-2 border-azul text-azul`;

function Progreso({ actual }: { actual: number }) {
  return (
    <ol className="mt-4 flex gap-1" aria-label="Avance">
      {ETAPAS.map((n, i) => (
        <li key={n} className="flex-1" aria-current={i === actual ? "step" : undefined}>
          <div className={`h-1.5 rounded ${i < actual ? "bg-verde" : i === actual ? "bg-azul" : "bg-gris/30"}`} />
          <span className={`mt-1 hidden text-[10px] sm:block ${i === actual ? "font-bold" : "text-gris"}`}>{n}</span>
        </li>
      ))}
    </ol>
  );
}

export function Flujo(p: {
  token: string; paso: Paso; nombre: string; textoConsentimiento: string; textoTerminos: string; ineSubida: { frente: boolean; reverso: boolean };
  datos: ValoresDatos | null; hashDocumentos: string | null; comprobanteSubido: boolean; aceptacion: DatosAceptacion | null; motivoIne: string | null;
}) {
  return (
    <>
      <Progreso actual={ETAPA_DE[p.paso]} />
      <p className="mt-1 text-xs text-gris sm:hidden">Paso {ETAPA_DE[p.paso] + 1} de {ETAPAS.length}: {ETAPAS[ETAPA_DE[p.paso]]}</p>
      <div className="mt-5 text-justify hyphens-auto">
        {p.paso === "consentimiento" && <Consentimiento token={p.token} nombre={p.nombre} texto={p.textoConsentimiento} textoTerminos={p.textoTerminos} />}
        {p.paso === "ine" && <SubidaIne token={p.token} inicial={p.ineSubida} motivoRechazo={p.motivoIne} />}
        {p.paso === "datos" && (
          <section>
            <h1 className="text-2xl font-bold">Tus datos</h1>
            <p className="mb-4 mt-2 text-sm">Necesitamos un domicilio para notificaciones, un beneficiario y dos referencias.</p>
            <FormularioDatos token={p.token} inicial={null} comprobanteSubido={p.comprobanteSubido} />
          </section>
        )}
        {p.paso === "documentos" && p.hashDocumentos && <RevisionDocumentos token={p.token} hash={p.hashDocumentos} datos={p.datos} comprobanteSubido={p.comprobanteSubido} />}
        {p.paso === "honorarios" && p.aceptacion && <AceptacionHonorarios token={p.token} a={p.aceptacion} />}
        {p.paso === "firma" && <FirmaFinal token={p.token} />}
        {p.paso === "revision" && (
          <Aviso titulo="Tu identificación está en revisión">
            Tu asesor revisará tus documentos y te avisará para continuar. No necesitas hacer nada más por ahora.
          </Aviso>
        )}
        {p.paso === "pausa" && (
          <Aviso titulo="Tu trámite está en pausa">Recibimos tu aviso. Tu asesor se pondrá en contacto contigo para revisar tus datos.</Aviso>
        )}
      </div>
    </>
  );
}

function Aviso({ titulo, children }: { titulo: string; children: React.ReactNode }) {
  return (
    <section className="rounded-lg border border-gris/40 bg-gris/10 p-4">
      <h2 className="text-lg font-bold">{titulo}</h2>
      <p className="mt-2 text-sm">{children}</p>
    </section>
  );
}

function Consentimiento({ token, nombre, texto, textoTerminos }: { token: string; nombre: string; texto: string; textoTerminos: string }) {
  const router = useRouter();
  const [acepta, setAcepta] = useState(false);
  const [aceptaTerminos, setAceptaTerminos] = useState(false);
  const [cargando, setCargando] = useState(false);
  const [error, setError] = useState<string>();

  async function continuar() {
    setCargando(true);
    setError(undefined);
    const r = await aceptarConsentimiento(token, acepta, aceptaTerminos);
    if (r.error) { setError(r.error); setCargando(false); return; }
    router.refresh();
  }

  return (
    <section>
      <h1 className="text-2xl font-bold">Hola, {nombre.trim().split(/\s+/)[0]}</h1>
      <p className="mt-2">Vamos a verificar tu identidad y a preparar tus documentos para firmarlos. Te tomará unos minutos.</p>
      <div className="mt-5 rounded-lg border border-gris/40 p-4">
        <label className="flex items-start gap-3">
          <input type="checkbox" checked={acepta} onChange={(e) => setAcepta(e.target.checked)} className="mt-1 h-6 w-6 shrink-0" />
          <span className="text-sm">{texto}</span>
        </label>
        <a href="/aviso-de-privacidad" target="_blank" rel="noopener noreferrer" className="mt-2 block pl-9 text-sm font-semibold text-azul underline">
          Leer el Aviso de Privacidad
        </a>
      </div>
      <div className="mt-3 rounded-lg border border-gris/40 p-4">
        <label className="flex items-start gap-3">
          <input type="checkbox" checked={aceptaTerminos} onChange={(e) => setAceptaTerminos(e.target.checked)} className="mt-1 h-6 w-6 shrink-0" />
          <span className="text-sm">{textoTerminos}</span>
        </label>
        <a href="/terminos-y-condiciones" target="_blank" rel="noopener noreferrer" className="mt-2 block pl-9 text-sm font-semibold text-azul underline">
          Leer los Términos y Condiciones de uso
        </a>
      </div>
      {error && <p role="alert" className="mt-3 text-sm text-red-700">{error}</p>}
      <button onClick={continuar} disabled={!acepta || !aceptaTerminos || cargando} className={`${botonVerde} mt-5`}>
        {cargando ? "Un momento…" : "Continuar"}
      </button>
    </section>
  );
}

function SubidaIne({ token, inicial, motivoRechazo }: { token: string; inicial: { frente: boolean; reverso: boolean }; motivoRechazo: string | null }) {
  const router = useRouter();
  const [subida, setSubida] = useState(inicial);
  const [verificando, setVerificando] = useState(false);
  const [error, setError] = useState<string>();
  const [aviso, setAviso] = useState<string>();
  const [claveReinicio, setClaveReinicio] = useState(0); // fuerza a las tarjetas a reiniciarse tras un reintento
  const [seg, setSeg] = useState(0);
  useEffect(() => {
    if (!verificando) { setSeg(0); return; }
    const inicio = Date.now();
    const t = setInterval(() => setSeg(Math.floor((Date.now() - inicio) / 1000)), 500);
    return () => clearInterval(t);
  }, [verificando]);

  async function continuar() {
    setVerificando(true);
    setError(undefined);
    setAviso(undefined);
    const r = await verificarIne(token);
    if (r.error) { setError(r.error); setVerificando(false); return; }
    if (r.resultado === "reintento") {
      const que = (r.motivos ?? []).map((m) => MENSAJE_INE[m]).join(" ");
      setAviso(`${que || "No pudimos validar tu INE."} Vuelve a tomar las fotos con buena luz, sin reflejos y con la credencial completa. Te quedan ${r.intentosRestantes} intento(s).`);
      setSubida({ frente: false, reverso: false });
      setClaveReinicio((k) => k + 1);
      setVerificando(false);
      return;
    }
    router.refresh();
  }

  return (
    <section>
      <h1 className="text-2xl font-bold">Tu INE</h1>
      {motivoRechazo && (
        <p role="alert" className="mt-3 rounded border border-amber-400 bg-amber-50 p-3 text-sm text-amber-900">
          Tu asesor pidió repetir las fotos de tu INE: «{motivoRechazo}»
        </p>
      )}
      <p className="mt-2 text-sm">Toma una foto del <strong>frente</strong> y otra del <strong>reverso</strong>. La cámara te mostrará un <strong>recuadro</strong>: acomoda ahí tu credencial.</p>
      <div className="mt-4"><EjemploIne /></div>
      <div className="mt-4 grid gap-4">
        {(["frente", "reverso"] as const).map((lado) => (
          <TarjetaFoto
            key={`${lado}-${claveReinicio}`} etiqueta={lado === "frente" ? "Frente de la INE" : "Reverso de la INE"} yaSubida={subida[lado]}
            alSubir={() => setSubida((s) => ({ ...s, [lado]: true }))}
            guia={{ titulo: lado === "frente" ? "FRENTE" : "REVERSO" }}
            preparar={() => prepararSubidaIne(token, lado)}
            confirmar={(ruta, nitidez, brillo) => confirmarSubidaIne(token, lado, ruta, nitidez, brillo)}
          />
        ))}
      </div>
      {aviso && <p role="alert" className="mt-4 rounded border border-amber-400 bg-amber-50 p-3 text-sm text-amber-900">{aviso}</p>}
      {error && <p role="alert" className="mt-4 text-sm text-red-700">{error}</p>}
      <button onClick={continuar} disabled={!subida.frente || !subida.reverso || verificando} className={`${botonVerde} mt-5`}>
        {verificando ? `Verificando tu INE… ${seg}s` : "Continuar"}
      </button>
      {verificando && (
        <p role="status" className="mt-2 text-center text-xs text-gris">
          Estamos leyendo tu credencial. Normalmente toma pocos segundos{seg > 12 ? "; esta vez está tardando más, no cierres la pantalla" : ""}.
        </p>
      )}
    </section>
  );
}
