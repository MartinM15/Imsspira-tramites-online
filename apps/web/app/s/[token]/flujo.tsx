"use client";
import { useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { MENSAJE_CALIDAD } from "@imsspira/core/src/calidad-imagen";
import { MENSAJE_INE } from "@imsspira/core/src/lectura-ine";
import { prepararImagen, type ImagenPreparada } from "@/lib/imagen-cliente";
import { aceptarConsentimiento, confirmarSubidaIne, prepararSubidaIne, verificarIne } from "./acciones";
import { FormularioDatos, type ValoresDatos } from "./datos";

export type Paso = "consentimiento" | "ine" | "datos" | "proximos" | "revision" | "pausa";

const ETAPAS = ["Consentimiento", "INE", "Selfie", "Datos", "Revisión", "Honorarios", "Firma"];
const ETAPA_DE: Record<Paso, number> = { consentimiento: 0, ine: 1, datos: 3, proximos: 4, revision: 1, pausa: 1 };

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
  token: string; paso: Paso; nombre: string; textoConsentimiento: string; ineSubida: { frente: boolean; reverso: boolean };
  datos: ValoresDatos | null;
}) {
  return (
    <>
      <Progreso actual={ETAPA_DE[p.paso]} />
      <p className="mt-1 text-xs text-gris sm:hidden">Paso {ETAPA_DE[p.paso] + 1} de {ETAPAS.length}: {ETAPAS[ETAPA_DE[p.paso]]}</p>
      <div className="mt-5">
        {p.paso === "consentimiento" && <Consentimiento token={p.token} nombre={p.nombre} texto={p.textoConsentimiento} />}
        {p.paso === "ine" && <SubidaIne token={p.token} inicial={p.ineSubida} />}
        {p.paso === "datos" && (
          <section>
            <h1 className="text-2xl font-bold">Tus datos</h1>
            <p className="mb-4 mt-2 text-sm">Necesitamos un domicilio para notificaciones, un beneficiario y dos referencias.</p>
            <FormularioDatos token={p.token} inicial={null} />
          </section>
        )}
        {p.paso === "proximos" && <Proximos token={p.token} datos={p.datos} />}
        {p.paso === "revision" && (
          <Aviso titulo="Tu identificación está en revisión">
            Tu asesor revisará tus documentos y te avisará para continuar. No necesitas hacer nada más por ahora.
          </Aviso>
        )}
        {p.paso === "pausa" && (
          <Aviso titulo="Tu trámite está en pausa">Tu asesor se pondrá en contacto contigo para revisar tus datos.</Aviso>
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

function Consentimiento({ token, nombre, texto }: { token: string; nombre: string; texto: string }) {
  const router = useRouter();
  const [acepta, setAcepta] = useState(false);
  const [cargando, setCargando] = useState(false);
  const [error, setError] = useState<string>();

  async function continuar() {
    setCargando(true);
    setError(undefined);
    const r = await aceptarConsentimiento(token, acepta);
    if (r.error) { setError(r.error); setCargando(false); return; }
    router.refresh();
  }

  return (
    <section>
      <h1 className="text-2xl font-bold">Hola, {nombre.trim().split(/\s+/)[0]}</h1>
      <p className="mt-2">Vamos a verificar tu identidad y a preparar tus documentos para firmarlos. Te tomará unos minutos.</p>
      <label className="mt-5 flex items-start gap-3 rounded-lg border border-gris/40 p-4">
        <input type="checkbox" checked={acepta} onChange={(e) => setAcepta(e.target.checked)} className="mt-1 h-6 w-6 shrink-0" />
        <span className="text-sm">{texto}</span>
      </label>
      {error && <p role="alert" className="mt-3 text-sm text-red-700">{error}</p>}
      <button onClick={continuar} disabled={!acepta || cargando} className={`${botonVerde} mt-5`}>
        {cargando ? "Un momento…" : "Continuar"}
      </button>
    </section>
  );
}

type Lado = "frente" | "reverso";

function SubidaIne({ token, inicial }: { token: string; inicial: { frente: boolean; reverso: boolean } }) {
  const router = useRouter();
  const [subida, setSubida] = useState(inicial);
  const [verificando, setVerificando] = useState(false);
  const [error, setError] = useState<string>();
  const [aviso, setAviso] = useState<string>();
  const [claveReinicio, setClaveReinicio] = useState(0); // fuerza a las tarjetas a reiniciarse tras un reintento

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
      <p className="mt-2 text-sm">Toma una foto del <strong>frente</strong> y otra del <strong>reverso</strong>. Usa buena luz, sin reflejos, y que se vea completa.</p>
      <div className="mt-4 grid gap-4">
        {(["frente", "reverso"] as const).map((lado) => (
          <TarjetaIne key={`${lado}-${claveReinicio}`} lado={lado} token={token} yaSubida={subida[lado]}
            alSubir={() => setSubida((s) => ({ ...s, [lado]: true }))} />
        ))}
      </div>
      {aviso && <p role="alert" className="mt-4 rounded border border-amber-400 bg-amber-50 p-3 text-sm text-amber-900">{aviso}</p>}
      {error && <p role="alert" className="mt-4 text-sm text-red-700">{error}</p>}
      <button onClick={continuar} disabled={!subida.frente || !subida.reverso || verificando} className={`${botonVerde} mt-5`}>
        {verificando ? "Verificando…" : "Continuar"}
      </button>
    </section>
  );
}

type Estado = "reposo" | "procesando" | "decidir" | "subiendo" | "lista" | "error";

function TarjetaIne({ lado, token, yaSubida, alSubir }: { lado: Lado; token: string; yaSubida: boolean; alSubir: () => void }) {
  const entrada = useRef<HTMLInputElement>(null);
  const [estado, setEstado] = useState<Estado>(yaSubida ? "lista" : "reposo");
  const [img, setImg] = useState<ImagenPreparada>();
  const [error, setError] = useState<string>();
  const etiqueta = lado === "frente" ? "Frente de la INE" : "Reverso de la INE";

  async function alElegir(ev: React.ChangeEvent<HTMLInputElement>) {
    const archivo = ev.target.files?.[0];
    ev.target.value = ""; // permite elegir de nuevo el mismo archivo
    if (!archivo) return;
    setError(undefined);
    setEstado("procesando");
    try {
      const prep = await prepararImagen(archivo);
      setImg(prep);
      if (prep.motivos.length) setEstado("decidir"); // advierte, pero la persona decide: los umbrales son provisionales
      else await subir(prep);
    } catch {
      setError("No se pudo procesar la foto. Intenta con otra.");
      setEstado("error");
    }
  }

  async function subir(prep: ImagenPreparada) {
    setEstado("subiendo");
    setError(undefined);
    try {
      const pre = await prepararSubidaIne(token, lado);
      if (pre.error || !pre.url || !pre.ruta) throw new Error(pre.error ?? "No se pudo preparar la subida.");

      const r = await fetch(pre.url, {
        method: "PUT",
        headers: { "content-type": "image/jpeg", "cache-control": "max-age=3600", "x-upsert": "false" },
        body: prep.blob,
      });
      if (!r.ok) throw new Error("No se pudo subir la foto. Revisa tu conexión.");

      const conf = await confirmarSubidaIne(token, lado, pre.ruta, prep.nitidez, prep.brillo);
      if (conf.error) throw new Error(conf.error);
      setEstado("lista");
      alSubir();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Ocurrió un error.");
      setEstado("error");
    }
  }

  const ocupado = estado === "procesando" || estado === "subiendo";
  return (
    <div className="rounded-lg border border-gris/40 p-4">
      <div className="flex items-center justify-between">
        <h2 className="font-semibold">{etiqueta}</h2>
        {estado === "lista" && <span className="text-sm font-semibold text-green-800">✔ Lista</span>}
      </div>

      {img && estado !== "reposo" && (
        // eslint-disable-next-line @next/next/no-img-element -- miniatura local (blob:), no pasa por el servidor
        <img src={img.vista} alt={`Vista previa: ${etiqueta}`} className="mt-3 max-h-48 w-full rounded object-contain" />
      )}
      {estado === "lista" && !img && <p className="mt-3 text-sm text-gris">Ya subiste esta foto. Puedes continuar o volver a tomarla.</p>}

      {estado === "decidir" && img && (
        <div role="alert" className="mt-3 rounded border border-amber-400 bg-amber-50 p-3 text-sm text-amber-900">
          <ul className="list-disc pl-5">{img.motivos.map((m) => <li key={m}>{MENSAJE_CALIDAD[m]}</li>)}</ul>
          <div className="mt-3 grid gap-2">
            <button onClick={() => entrada.current?.click()} className={botonLinea}>Volver a tomarla</button>
            <button onClick={() => subir(img)} className="min-h-12 w-full rounded-lg px-4 py-3 underline">Usar esta foto de todos modos</button>
          </div>
        </div>
      )}
      {error && <p role="alert" className="mt-3 text-sm text-red-700">{error}</p>}
      {ocupado && <p role="status" className="mt-3 text-sm text-gris">{estado === "procesando" ? "Revisando la foto…" : "Subiendo…"}</p>}

      {estado !== "decidir" && (
        <>
          <input ref={entrada} type="file" accept="image/*" capture="environment" onChange={alElegir} className="sr-only" aria-label={etiqueta} />
          <button onClick={() => entrada.current?.click()} disabled={ocupado} className={`${estado === "lista" ? botonLinea : botonVerde} mt-3`}>
            {estado === "lista" ? "Volver a tomar" : "Tomar foto"}
          </button>
        </>
      )}
      {estado === "decidir" && <input ref={entrada} type="file" accept="image/*" capture="environment" onChange={alElegir} className="sr-only" aria-label={etiqueta} />}
    </div>
  );
}

function Proximos({ token, datos }: { token: string; datos: ValoresDatos | null }) {
  const [editando, setEditando] = useState(false);
  const faltan = ["Revisión de tus documentos", "Aceptación de honorarios", "Firma"];
  if (editando) {
    return (
      <section>
        <h1 className="text-2xl font-bold">Corregir mis datos</h1>
        <div className="mt-4"><FormularioDatos token={token} inicial={datos} alCancelar={() => setEditando(false)} /></div>
      </section>
    );
  }
  return (
    <section>
      <h1 className="text-2xl font-bold">✔ Datos recibidos</h1>
      <p className="mt-2 text-sm">Ya tenemos tu identificación y tus datos. Los siguientes pasos se están terminando de preparar:</p>
      <ul className="mt-3 list-disc pl-5 text-sm text-gris">{faltan.map((f) => <li key={f}>{f}</li>)}</ul>
      <p className="mt-4 text-sm">Tu asesor te avisará cuando puedas continuar.</p>
      <button onClick={() => setEditando(true)} className={`${botonLinea} mt-5`}>Corregir mis datos</button>
    </section>
  );
}
