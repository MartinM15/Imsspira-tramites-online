"use client";
import { useEffect, useRef, useState } from "react";

/** Proporción de una credencial (ID-1: 85.6 × 54 mm). El marco guía tiene la misma forma para que la INE lo llene. */
const PROPORCION = 85.6 / 54;
const MARGEN = 0.04; // se recorta un poco por fuera del marco para no cortar las orillas
const LADO_MAX = 1800;

/**
 * Cámara trasera dentro de la propia página, con un marco del tamaño de una credencial encima. Al disparar se recorta
 * automáticamente la zona del marco (la foto sale ya encuadrada). Si la cámara no se puede usar, avisa para que el
 * llamador ofrezca la cámara nativa del celular.
 */
export function CamaraGuia(p: { titulo: string; alCapturar: (archivo: File) => void; alCancelar: () => void; alFallar: () => void }) {
  const contenedor = useRef<HTMLDivElement>(null);
  const marco = useRef<HTMLDivElement>(null);
  const video = useRef<HTMLVideoElement>(null);
  const flujo = useRef<MediaStream | null>(null);
  const [lista, setLista] = useState(false);

  useEffect(() => {
    let vivo = true;
    (async () => {
      try {
        const s = await navigator.mediaDevices.getUserMedia({ video: { facingMode: { ideal: "environment" }, width: { ideal: 1920 }, height: { ideal: 1080 } }, audio: false });
        if (!vivo) { s.getTracks().forEach((t) => t.stop()); return; }
        flujo.current = s;
        if (video.current) { video.current.srcObject = s; await video.current.play().catch(() => {}); }
        setLista(true);
      } catch {
        if (vivo) p.alFallar();
      }
    })();
    return () => { vivo = false; flujo.current?.getTracks().forEach((t) => t.stop()); flujo.current = null; };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- se inicia una sola vez
  }, []);

  async function disparar() {
    const v = video.current, c = contenedor.current, m = marco.current;
    if (!v || !c || !m || !v.videoWidth) return;
    // El video llena el contenedor con "cover": se traduce el marco (en pantalla) a coordenadas del fotograma original.
    const rc = c.getBoundingClientRect(), rm = m.getBoundingClientRect();
    const k = Math.max(rc.width / v.videoWidth, rc.height / v.videoHeight);
    const ox = (rc.width - v.videoWidth * k) / 2, oy = (rc.height - v.videoHeight * k) / 2;
    const pad = rm.width * MARGEN;
    let sx = (rm.left - rc.left - pad - ox) / k, sy = (rm.top - rc.top - pad - oy) / k;
    let sw = (rm.width + 2 * pad) / k, sh = (rm.height + 2 * pad) / k;
    sx = Math.max(0, sx); sy = Math.max(0, sy);
    sw = Math.min(v.videoWidth - sx, sw); sh = Math.min(v.videoHeight - sy, sh);
    const escala = Math.min(1, LADO_MAX / Math.max(sw, sh));
    const lienzo = document.createElement("canvas");
    lienzo.width = Math.round(sw * escala);
    lienzo.height = Math.round(sh * escala);
    lienzo.getContext("2d")!.drawImage(v, sx, sy, sw, sh, 0, 0, lienzo.width, lienzo.height);
    const blob = await new Promise<Blob | null>((ok) => lienzo.toBlob(ok, "image/jpeg", 0.93));
    if (!blob) return;
    flujo.current?.getTracks().forEach((t) => t.stop());
    p.alCapturar(new File([blob], "ine.jpg", { type: "image/jpeg" }));
  }

  const esquina = "absolute h-6 w-6 border-verde";
  return (
    <div>
      <div ref={contenedor} className="relative mx-auto aspect-[3/4] w-full max-w-sm overflow-hidden rounded-lg bg-black">
        <video ref={video} muted playsInline className="h-full w-full object-cover" aria-label="Vista de la cámara" />
        {/* Marco guía: oscurece lo de afuera para que se vea claro dónde va la credencial */}
        <div
          ref={marco}
          className="absolute left-[4%] right-[4%] top-1/2 -translate-y-1/2 rounded-xl border-2 border-white/90 shadow-[0_0_0_9999px_rgba(0,0,0,0.6)]"
          style={{ aspectRatio: String(PROPORCION) }}
          aria-hidden="true"
        >
          <span className={`${esquina} -left-0.5 -top-0.5 rounded-tl-xl border-l-4 border-t-4`} />
          <span className={`${esquina} -right-0.5 -top-0.5 rounded-tr-xl border-r-4 border-t-4`} />
          <span className={`${esquina} -bottom-0.5 -left-0.5 rounded-bl-xl border-b-4 border-l-4`} />
          <span className={`${esquina} -bottom-0.5 -right-0.5 rounded-br-xl border-b-4 border-r-4`} />
          <span className="absolute inset-x-0 top-1/2 -translate-y-1/2 text-center text-sm font-semibold tracking-wide text-white/70">{p.titulo}</span>
        </div>
        <p className="absolute inset-x-0 top-3 px-4 text-center text-sm font-semibold text-white drop-shadow">
          Acomoda tu INE dentro del recuadro
        </p>
        <p className="absolute inset-x-0 bottom-3 px-4 text-center text-xs text-white drop-shadow">
          Que se vean las 4 esquinas · sin reflejos · letras nítidas
        </p>
      </div>
      <div className="mt-3 grid gap-2">
        <button type="button" onClick={disparar} disabled={!lista} className="min-h-14 w-full rounded-lg bg-verde px-4 py-3 text-lg font-semibold text-white disabled:opacity-50">
          {lista ? "Tomar foto" : "Abriendo la cámara…"}
        </button>
        <button type="button" onClick={p.alCancelar} className="min-h-12 w-full rounded-lg border-2 border-azul px-4 py-3 font-semibold text-azul">Cancelar</button>
        <button type="button" onClick={p.alFallar} className="min-h-10 text-sm underline">Mejor usar la cámara de mi celular</button>
      </div>
    </div>
  );
}

/** Ilustración de cómo debe quedar la credencial en la foto, con los consejos que más importan. */
export function EjemploIne() {
  return (
    <div className="rounded-lg border border-gris/40 p-4">
      <h2 className="font-semibold">Así debe quedar tu INE</h2>
      <div className="mt-3 flex items-center gap-4">
        <svg viewBox="0 0 200 150" className="w-36 shrink-0" role="img" aria-label="Ejemplo: la credencial llena el recuadro, completa y derecha">
          <rect x="2" y="2" width="196" height="146" rx="10" fill="#111" opacity="0.85" />
          <rect x="14" y="30" width="172" height="90" rx="8" fill="#f3efe6" stroke="#fff" strokeWidth="2" />
          {[[14, 30, 1, 1], [186, 30, -1, 1], [14, 120, 1, -1], [186, 120, -1, -1]].map(([x, y, dx, dy], i) => (
            <path key={i} d={`M${x! + dx! * 14} ${y} L${x} ${y} L${x} ${y! + dy! * 14}`} stroke="#518F22" strokeWidth="4" fill="none" strokeLinecap="round" />
          ))}
          <rect x="24" y="44" width="40" height="52" rx="3" fill="#b9a487" />
          <rect x="74" y="46" width="90" height="6" rx="2" fill="#8a1f3c" />
          <rect x="74" y="60" width="70" height="4" rx="2" fill="#555" />
          <rect x="74" y="70" width="80" height="4" rx="2" fill="#555" />
          <rect x="74" y="80" width="60" height="4" rx="2" fill="#555" />
          <rect x="74" y="92" width="90" height="4" rx="2" fill="#555" />
          <rect x="74" y="102" width="50" height="4" rx="2" fill="#555" />
        </svg>
        <ul className="space-y-1.5 text-sm">
          <li>✔ Sobre una superficie <strong>plana y oscura</strong>.</li>
          <li>✔ <strong>Completa</strong>: las 4 esquinas dentro del recuadro.</li>
          <li>✔ <strong>Derecha</strong>, sin inclinarla.</li>
          <li>✔ <strong>Sin flash</strong> ni reflejos; buena luz.</li>
        </ul>
      </div>
    </div>
  );
}
