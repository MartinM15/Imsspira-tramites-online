"use client";
import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { prepararImagen } from "@/lib/imagen-cliente";
import { confirmarSelfie, iniciarSelfie, prepararSubidaSelfie } from "./acciones";

const boton = "min-h-12 w-full rounded-lg px-4 py-3 text-center text-lg font-semibold disabled:opacity-50";
const CUENTA_MS = 3000;
const FOTO_EN_MS = 1500; // la foto se toma mirando de frente, antes de las acciones
const TOTAL_MS = 12_000;
const MIME_PREFERIDOS = ["video/webm;codecs=vp8,opus", "video/webm", "video/mp4"];

type Fase = "intro" | "preparando" | "cuenta" | "grabando" | "subiendo";
interface Reto { id: string; acciones: string[]; codigo: string }

/** Lo que debe hacer la persona en cada momento de la grabación (el reto es distinto en cada intento). */
function instruccionEn(ms: number, r: Reto): string {
  if (ms < 2500) return "Mira de frente a la cámara";
  if (ms < 5500) return r.acciones[0]!;
  if (ms < 8500) return r.acciones[1]!;
  return `Di en voz alta: ${r.codigo.split("").join(" ")}`;
}

export function Selfie({ token, motivoRechazo }: { token: string; motivoRechazo: string | null }) {
  const router = useRouter();
  const [fase, setFase] = useState<Fase>("intro");
  const [error, setError] = useState<string>();
  const [reto, setReto] = useState<Reto>();
  const [ms, setMs] = useState(0);
  const [cuenta, setCuenta] = useState(3);

  const vivo = useRef<HTMLVideoElement>(null);
  const flujo = useRef<MediaStream | null>(null);
  const reloj = useRef<ReturnType<typeof setInterval> | null>(null);

  const soportado = typeof window !== "undefined" && Boolean(navigator.mediaDevices?.getUserMedia) && typeof MediaRecorder !== "undefined";
  const liberar = () => {
    flujo.current?.getTracks().forEach((t) => t.stop());
    flujo.current = null;
    if (reloj.current) { clearInterval(reloj.current); reloj.current = null; }
  };
  useEffect(() => liberar, []);

  async function empezar() {
    setError(undefined);
    setFase("preparando");
    const r = await iniciarSelfie(token);
    if (r.error || !r.reto) { setError(r.error ?? "No se pudo iniciar."); setFase("intro"); return; }
    setReto(r.reto);

    let stream: MediaStream;
    try {
      stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: "user", width: { ideal: 720 }, height: { ideal: 960 } }, audio: true });
    } catch {
      setError("No pudimos usar tu cámara y micrófono. Permite el acceso en tu navegador y vuelve a intentarlo.");
      setFase("intro");
      return;
    }
    flujo.current = stream;
    if (vivo.current) { vivo.current.srcObject = stream; await vivo.current.play().catch(() => {}); }

    // Cuenta regresiva para que la persona se acomode y lea las instrucciones
    setFase("cuenta");
    for (let i = 3; i > 0; i--) { setCuenta(i); await new Promise((ok) => setTimeout(ok, CUENTA_MS / 3)); }
    grabar(stream, r.reto);
  }

  function grabar(stream: MediaStream, r: Reto) {
    const mimeElegido = MIME_PREFERIDOS.find((m) => MediaRecorder.isTypeSupported(m));
    const rec = new MediaRecorder(stream, { mimeType: mimeElegido, videoBitsPerSecond: 1_200_000, audioBitsPerSecond: 64_000 });
    const trozos: Blob[] = [];
    let foto: Blob | null = null;
    let tomandoFoto = false;
    rec.ondataavailable = (ev) => { if (ev.data.size) trozos.push(ev.data); };
    rec.onstop = () => {
      liberar();
      const mime = (rec.mimeType || mimeElegido || "video/webm").split(";")[0]!;
      void subir(r, foto, new Blob(trozos, { type: mime }), mime, Date.now() - inicio);
    };
    const inicio = Date.now();
    rec.start(1000);
    setFase("grabando");
    reloj.current = setInterval(() => {
      const t = Date.now() - inicio;
      setMs(t);
      if (t >= FOTO_EN_MS && !foto && !tomandoFoto) { tomandoFoto = true; void capturar().then((b) => { foto = b; }); }
      if (t >= TOTAL_MS && rec.state !== "inactive") rec.stop();
    }, 100);
  }

  /** Fotograma de frente tomado del propio video. Se reduce y se mide su calidad como cualquier otra foto. */
  async function capturar(): Promise<Blob | null> {
    const v = vivo.current;
    if (!v || !v.videoWidth) return null;
    const k = Math.min(1, 960 / v.videoWidth);
    const c = document.createElement("canvas");
    c.width = Math.round(v.videoWidth * k);
    c.height = Math.round(v.videoHeight * k);
    c.getContext("2d")!.drawImage(v, 0, 0, c.width, c.height);
    const crudo = await new Promise<Blob | null>((ok) => c.toBlob(ok, "image/jpeg", 0.92));
    if (!crudo) return null;
    const prep = await prepararImagen(new File([crudo], "selfie.jpg", { type: "image/jpeg" })).catch(() => null);
    if (prep && prep.motivos.some((m) => m === "oscura" || m === "sobreexpuesta" || m === "borrosa")) return null; // baja_resolucion no aplica a un selfie
    return prep ? prep.blob : crudo;
  }

  async function subir(r: Reto, foto: Blob | null, video: Blob, mime: string, duracion: number) {
    setFase("subiendo");
    if (!foto) {
      setError("No pudimos tomar una foto clara de tu rostro (poca luz o imagen movida). Busca más luz, mantén el celular firme y vuelve a intentarlo.");
      setFase("intro");
      return;
    }
    try {
      for (const [tipo, blob, tipoMime] of [["foto", foto, "image/jpeg"], ["video", video, mime]] as const) {
        const pre = await prepararSubidaSelfie(token, r.id, tipo, tipoMime);
        if (pre.error || !pre.url) throw new Error(pre.error ?? "No se pudo preparar la subida.");
        const res = await fetch(pre.url, { method: "PUT", headers: { "content-type": tipoMime, "cache-control": "max-age=3600", "x-upsert": "false" }, body: blob });
        if (!res.ok) throw new Error("No se pudo subir. Revisa tu conexión.");
      }
      const fin = await confirmarSelfie(token, { retoId: r.id, mimeVideo: mime, duracionMs: duracion });
      if (fin.error) throw new Error(fin.error);
      router.refresh();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Ocurrió un error.");
      setFase("intro");
    }
  }

  const grabando = fase === "grabando";
  return (
    <section>
      <h1 className="text-2xl font-bold">Verifica que eres tú</h1>
      <p className="mt-2 text-sm">Grabaremos un video corto de tu rostro. Te iremos indicando qué hacer: sigue las instrucciones tal como aparecen.</p>

      {motivoRechazo && (
        <p role="alert" className="mt-3 rounded border border-amber-400 bg-amber-50 p-3 text-sm text-amber-900">
          Tu asesor pidió repetir la selfie: «{motivoRechazo}»
        </p>
      )}

      {(fase === "intro" || fase === "preparando") && (
        <ul className="mt-4 list-disc space-y-1 pl-5 text-sm">
          <li>Busca un lugar con <strong>buena luz</strong> de frente, sin contraluz.</li>
          <li>Quítate lentes oscuros y gorra, y deja tu rostro completo a la vista.</li>
          <li>Sostén el celular firme, a la altura de tus ojos.</li>
          <li>Te pediremos mover la cabeza y decir un <strong>código en voz alta</strong>: necesitas micrófono.</li>
        </ul>
      )}

      <div className={`relative mx-auto mt-4 aspect-[3/4] w-full max-w-xs overflow-hidden rounded-lg bg-black ${fase === "cuenta" || grabando ? "" : "hidden"}`}>
        <video ref={vivo} muted playsInline className="h-full w-full -scale-x-100 object-cover" />
        {fase === "cuenta" && (
          <div className="absolute inset-0 flex flex-col items-center justify-center bg-black/50 text-white">
            <span className="text-7xl font-bold" aria-live="assertive">{cuenta}</span>
            <span className="mt-2 text-sm">Acomódate y prepárate</span>
          </div>
        )}
        {grabando && reto && (
          <>
            <div className="absolute inset-x-0 top-0 h-1.5 bg-white/30"><div className="h-full bg-red-600" style={{ width: `${Math.min(100, (ms / TOTAL_MS) * 100)}%` }} /></div>
            <p role="status" aria-live="assertive" className="absolute inset-x-0 bottom-0 bg-black/70 px-3 py-4 text-center text-xl font-bold text-white">
              {instruccionEn(ms, reto)}
            </p>
          </>
        )}
      </div>

      {error && <p role="alert" className="mt-3 text-sm text-red-700">{error}</p>}
      {fase === "subiendo" && <p role="status" className="mt-4 text-center text-sm text-gris">Subiendo tu video… no cierres esta pantalla.</p>}
      {grabando && <p className="mt-2 text-center text-xs text-gris">● Grabando</p>}

      {(fase === "intro" || fase === "preparando") && (
        soportado ? (
          <button onClick={empezar} disabled={fase === "preparando"} className={`${boton} mt-5 bg-verde text-white`}>
            {fase === "preparando" ? "Preparando…" : error ? "Intentar de nuevo" : "Empezar"}
          </button>
        ) : (
          <p role="alert" className="mt-4 rounded border border-amber-400 bg-amber-50 p-3 text-sm text-amber-900">
            Tu navegador no permite grabar video desde esta página. Abre este mismo enlace en Chrome o Safari actualizados.
          </p>
        )
      )}
    </section>
  );
}

/** El cliente ya hizo todo; falta que una persona del equipo apruebe la verificación. Se actualiza sola. */
export function EsperaRostro() {
  const router = useRouter();
  useEffect(() => {
    const t = setInterval(() => router.refresh(), 15_000);
    return () => clearInterval(t);
  }, [router]);
  return (
    <section>
      <h1 className="text-2xl font-bold">Último paso: tu asesor confirma tu identidad</h1>
      <p className="mt-2 text-sm">Ya tenemos todo para tu firma. Una persona de nuestro equipo está revisando tu video; en cuanto lo apruebe podrás firmar.</p>
      <p role="status" className="mt-4 rounded-lg bg-gris/10 p-3 text-center text-sm text-gris">Esta pantalla se actualiza sola. Puedes dejarla abierta.</p>
      <button onClick={() => router.refresh()} className={`${boton} mt-4 border-2 border-azul text-azul`}>Actualizar ahora</button>
    </section>
  );
}
