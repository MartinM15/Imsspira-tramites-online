"use client";
import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { firmar } from "./acciones";

const boton = "min-h-12 w-full rounded-lg px-4 py-3 text-center text-lg font-semibold disabled:opacity-50";
type Punto = [number, number];

export function FirmaFinal({ token }: { token: string }) {
  const router = useRouter();
  const lienzo = useRef<HTMLCanvasElement>(null);
  const lineas = useRef<Punto[][]>([]);
  const dibujando = useRef(false);
  const [nombre, setNombre] = useState("");
  const [hayTrazo, setHayTrazo] = useState(false);
  const [error, setError] = useState<string>();
  const [enviando, setEnviando] = useState(false);

  // Ajusta la resolución del lienzo a la pantalla (nítido en celulares de alta densidad).
  useEffect(() => {
    const c = lienzo.current;
    if (!c) return;
    const ajustar = () => {
      const r = c.getBoundingClientRect();
      const dpr = window.devicePixelRatio || 1;
      c.width = Math.round(r.width * dpr);
      c.height = Math.round(r.height * dpr);
      const ctx = c.getContext("2d")!;
      ctx.scale(dpr, dpr);
      ctx.lineWidth = 2.5;
      ctx.lineCap = "round";
      ctx.lineJoin = "round";
      ctx.strokeStyle = "#0F1B4C";
      lineas.current = []; // al girar la pantalla se pierde el dibujo: es lo más simple y evita deformarlo
      setHayTrazo(false);
    };
    ajustar();
    window.addEventListener("resize", ajustar);
    return () => window.removeEventListener("resize", ajustar);
  }, []);

  const punto = (ev: React.PointerEvent): Punto => {
    const r = lienzo.current!.getBoundingClientRect();
    return [Math.min(1, Math.max(0, (ev.clientX - r.left) / r.width)), Math.min(1, Math.max(0, (ev.clientY - r.top) / r.height))];
  };
  const pintar = (a: Punto, b: Punto) => {
    const c = lienzo.current!;
    const r = c.getBoundingClientRect();
    const ctx = c.getContext("2d")!;
    ctx.beginPath();
    ctx.moveTo(a[0] * r.width, a[1] * r.height);
    ctx.lineTo(b[0] * r.width, b[1] * r.height);
    ctx.stroke();
  };

  function abajo(ev: React.PointerEvent<HTMLCanvasElement>) {
    ev.currentTarget.setPointerCapture(ev.pointerId);
    dibujando.current = true;
    const p = punto(ev);
    lineas.current.push([p]);
    pintar(p, [p[0] + 0.0005, p[1]]); // un toque deja un punto
  }
  function mover(ev: React.PointerEvent<HTMLCanvasElement>) {
    if (!dibujando.current) return;
    const linea = lineas.current[lineas.current.length - 1]!;
    const p = punto(ev);
    const ult = linea[linea.length - 1]!;
    if (Math.hypot(p[0] - ult[0], p[1] - ult[1]) < 0.004) return; // descarta puntos casi idénticos
    linea.push(p);
    pintar(ult, p);
    setHayTrazo(true);
  }
  const arriba = () => { dibujando.current = false; };

  function borrar() {
    const c = lienzo.current!;
    c.getContext("2d")!.clearRect(0, 0, c.width, c.height);
    lineas.current = [];
    setHayTrazo(false);
    setError(undefined);
  }

  async function enviar() {
    setEnviando(true);
    setError(undefined);
    const r = await firmar(token, { nombreEscrito: nombre, trazo: lineas.current });
    if (r.error) {
      setError(r.error);
      setEnviando(false);
      // Si el trámite ya quedó firmado (doble toque), la pantalla se actualiza sola.
      if (r.reiniciar || /ya no es válido/.test(r.error)) router.refresh();
      return;
    }
    router.refresh();
  }

  return (
    <section>
      <h1 className="text-2xl font-bold">Firma tus documentos</h1>
      <p className="mt-2 text-sm">Con una sola firma aceptas el <strong>contrato de prestación de servicios</strong> y el <strong>compromiso y honorarios</strong>.</p>

      <label className="mt-5 block text-sm font-semibold">Escribe tu nombre completo
        <input value={nombre} onChange={(e) => setNombre(e.target.value)} autoComplete="off" maxLength={120}
          className="mt-1 w-full rounded-lg border border-gris px-3 py-3 text-base font-normal" placeholder="Tal como aparece en tu INE" />
      </label>

      <p className="mt-4 text-sm font-semibold">Dibuja tu firma con el dedo</p>
      <canvas
        ref={lienzo} onPointerDown={abajo} onPointerMove={mover} onPointerUp={arriba} onPointerCancel={arriba}
        aria-label="Área para dibujar tu firma"
        className="mt-1 h-44 w-full touch-none rounded-lg border-2 border-dashed border-azul bg-white"
      />
      <button type="button" onClick={borrar} disabled={!hayTrazo || enviando} className="mt-2 text-sm underline disabled:opacity-40">Borrar y volver a firmar</button>

      {error && <p role="alert" className="mt-3 text-sm text-red-700">{error}</p>}
      <button onClick={enviar} disabled={enviando || !hayTrazo || nombre.trim().length < 5} className={`${boton} mt-5 bg-verde text-white`}>
        {enviando ? "Firmando y generando tus documentos…" : "Firmar"}
      </button>
      {enviando && <p role="status" className="mt-2 text-center text-xs text-gris">Esto puede tardar unos segundos. No cierres esta pantalla.</p>}
    </section>
  );
}
