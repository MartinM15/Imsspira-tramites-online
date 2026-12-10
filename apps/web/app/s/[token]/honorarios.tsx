"use client";
import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { aceptarHonorarios, prepararSubidaVideo } from "./acciones";

const boton = "min-h-12 w-full rounded-lg px-4 py-3 text-center text-lg font-semibold disabled:opacity-50";
const MIN_MS = 4000;
const MAX_MS = 15000;
const PERMITIDOS = ["video/webm", "video/mp4", "video/quicktime"];

export interface DatosAceptacion { titulo: string; parrafos: string[]; casilla: string; frase: string; hash: string; monto: string }

type Fase = "leer" | "grabando" | "revisar" | "subiendo";

/** Duración de un archivo de video leyendo sus metadatos (para el respaldo con la cámara nativa). */
function duracionDe(archivo: Blob): Promise<number> {
  return new Promise((ok, mal) => {
    const v = document.createElement("video");
    const url = URL.createObjectURL(archivo);
    v.preload = "metadata";
    v.onloadedmetadata = () => { URL.revokeObjectURL(url); Number.isFinite(v.duration) ? ok(Math.round(v.duration * 1000)) : mal(new Error("duración")); };
    v.onerror = () => { URL.revokeObjectURL(url); mal(new Error("lectura")); };
    v.src = url;
  });
}

export function AceptacionHonorarios({ token, a }: { token: string; a: DatosAceptacion }) {
  const router = useRouter();
  const [acepta, setAcepta] = useState(false);
  const [fase, setFase] = useState<Fase>("leer");
  const [error, setError] = useState<string>();
  const [segundos, setSegundos] = useState(0);
  const [video, setVideo] = useState<{ blob: Blob; mime: string; ms: number; vista: string }>();
  const [sinGrabadora, setSinGrabadora] = useState(false);

  const vivo = useRef<HTMLVideoElement>(null);
  const flujo = useRef<MediaStream | null>(null);
  const grabadora = useRef<MediaRecorder | null>(null);
  const reloj = useRef<ReturnType<typeof setInterval> | null>(null);
  const inicio = useRef(0);
  const entradaNativa = useRef<HTMLInputElement>(null);

  const soportado = typeof window !== "undefined" && Boolean(navigator.mediaDevices?.getUserMedia) && typeof MediaRecorder !== "undefined";
  useEffect(() => () => { flujo.current?.getTracks().forEach((t) => t.stop()); if (reloj.current) clearInterval(reloj.current); }, []);

  function liberar() {
    flujo.current?.getTracks().forEach((t) => t.stop());
    flujo.current = null;
    if (reloj.current) { clearInterval(reloj.current); reloj.current = null; }
  }

  async function empezar() {
    setError(undefined);
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: "user", width: { ideal: 640 }, height: { ideal: 480 } }, audio: true });
      flujo.current = stream;
      if (vivo.current) { vivo.current.srcObject = stream; await vivo.current.play().catch(() => {}); }
      const mimeElegido = ["video/webm;codecs=vp8,opus", "video/webm", "video/mp4"].find((m) => MediaRecorder.isTypeSupported(m));
      const rec = new MediaRecorder(stream, { mimeType: mimeElegido, videoBitsPerSecond: 1_000_000, audioBitsPerSecond: 64_000 });
      const trozos: Blob[] = [];
      rec.ondataavailable = (ev) => { if (ev.data.size) trozos.push(ev.data); };
      rec.onstop = () => {
        const ms = Date.now() - inicio.current;
        const mime = (rec.mimeType || mimeElegido || "video/webm").split(";")[0]!;
        const blob = new Blob(trozos, { type: mime });
        liberar();
        if (ms < MIN_MS) { setError(`El video es muy corto. Debe durar al menos ${MIN_MS / 1000} segundos.`); setFase("leer"); return; }
        setVideo({ blob, mime, ms, vista: URL.createObjectURL(blob) });
        setFase("revisar");
      };
      grabadora.current = rec;
      inicio.current = Date.now();
      setSegundos(0);
      rec.start(1000);
      setFase("grabando");
      reloj.current = setInterval(() => {
        const t = Date.now() - inicio.current;
        setSegundos(Math.floor(t / 1000));
        if (t >= MAX_MS) detener();
      }, 250);
    } catch {
      liberar();
      setSinGrabadora(true);
      setError("No pudimos usar tu cámara y micrófono. Permite el acceso en tu navegador, o graba con la cámara de tu celular.");
    }
  }

  function detener() {
    if (grabadora.current && grabadora.current.state !== "inactive") grabadora.current.stop();
  }

  async function alElegirNativo(ev: React.ChangeEvent<HTMLInputElement>) {
    const archivo = ev.target.files?.[0];
    ev.target.value = "";
    if (!archivo) return;
    setError(undefined);
    try {
      const mime = archivo.type.split(";")[0]!;
      if (!PERMITIDOS.includes(mime)) throw new Error("Formato de video no admitido.");
      const ms = await duracionDe(archivo);
      if (ms < MIN_MS) throw new Error(`El video es muy corto. Debe durar al menos ${MIN_MS / 1000} segundos.`);
      if (ms > 30_000) throw new Error("El video es muy largo. Graba solo la frase (unos 10 segundos).");
      setVideo({ blob: archivo, mime, ms, vista: URL.createObjectURL(archivo) });
      setFase("revisar");
    } catch (e) {
      setError(e instanceof Error ? e.message : "No se pudo leer el video.");
    }
  }

  async function enviar() {
    if (!video) return;
    setFase("subiendo");
    setError(undefined);
    try {
      const pre = await prepararSubidaVideo(token, video.mime);
      if (pre.error || !pre.url || !pre.ruta) throw new Error(pre.error ?? "No se pudo preparar la subida.");
      const r = await fetch(pre.url, { method: "PUT", headers: { "content-type": video.mime, "cache-control": "max-age=3600", "x-upsert": "false" }, body: video.blob });
      if (!r.ok) throw new Error("No se pudo subir el video. Revisa tu conexión.");
      const res = await aceptarHonorarios(token, { ruta: pre.ruta, mime: video.mime, duracionMs: video.ms, casilla: acepta, hashTexto: a.hash });
      if (res.error) throw new Error(res.error);
      router.refresh();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Ocurrió un error.");
      setFase("revisar");
    }
  }

  return (
    <section>
      <h1 className="text-2xl font-bold">{a.titulo.charAt(0) + a.titulo.slice(1).toLowerCase()}</h1>
      <p className="mt-3 rounded-lg bg-azul px-4 py-5 text-center text-white">
        <span className="block text-sm opacity-80">Honorarios a pagar</span>
        <span className="block text-4xl font-bold">{a.monto}</span>
      </p>

      <div className="mt-4 grid gap-3 text-sm">{a.parrafos.map((p, i) => <p key={i}>{p}</p>)}</div>

      <label className="mt-5 flex items-start gap-3 rounded-lg border border-gris/40 p-4">
        <input type="checkbox" checked={acepta} disabled={fase !== "leer"} onChange={(e) => setAcepta(e.target.checked)} className="mt-1 h-6 w-6 shrink-0" />
        <span className="text-sm font-semibold">{a.casilla}</span>
      </label>

      {acepta && (
        <div className="mt-5 rounded-lg border-2 border-azul p-4">
          <h2 className="font-bold">Graba un video corto</h2>
          <p className="mt-1 text-sm">Cuando empiece a grabar, di en voz alta, mirando a la cámara:</p>
          <p className="my-3 rounded bg-gris/10 p-3 text-center text-lg font-semibold">“{a.frase}”</p>

          {/* El visor se mantiene montado para poder conectar la cámara antes de mostrarlo. */}
          <video ref={vivo} muted playsInline className={`mx-auto aspect-[4/3] w-full max-w-xs -scale-x-100 rounded bg-black ${fase === "grabando" ? "" : "hidden"}`} />
          {fase === "grabando" && <p role="status" className="mt-2 text-center font-semibold text-red-700">● Grabando… {segundos}s</p>}

          {fase === "revisar" && video && (
            <>
              <video src={video.vista} controls playsInline className="mx-auto aspect-[4/3] w-full max-w-xs rounded bg-black" />
              <p className="mt-1 text-center text-xs text-gris">Revisa que se vea y se escuche bien.</p>
            </>
          )}

          {error && <p role="alert" className="mt-3 text-sm text-red-700">{error}</p>}

          <div className="mt-4 grid gap-3">
            {fase === "leer" && soportado && !sinGrabadora && <button onClick={empezar} className={`${boton} bg-verde text-white`}>Empezar a grabar</button>}
            {fase === "leer" && (!soportado || sinGrabadora) && (
              <button onClick={() => entradaNativa.current?.click()} className={`${boton} bg-verde text-white`}>Grabar con la cámara del celular</button>
            )}
            {fase === "grabando" && <button onClick={detener} className={`${boton} bg-red-700 text-white`}>Terminé de decir la frase</button>}
            {fase === "revisar" && (
              <>
                <button onClick={enviar} className={`${boton} bg-verde text-white`}>Aceptar y continuar</button>
                <button onClick={() => { setVideo(undefined); setFase("leer"); }} className={`${boton} border-2 border-azul text-azul`}>Volver a grabar</button>
              </>
            )}
            {fase === "subiendo" && <p role="status" className="text-center text-sm text-gris">Subiendo tu video…</p>}
          </div>
          <input ref={entradaNativa} type="file" accept="video/*" capture="user" onChange={alElegirNativo} className="sr-only" aria-label="Grabar video" />
        </div>
      )}
    </section>
  );
}
