"use client";
import { useRef, useState } from "react";
import { MENSAJE_CALIDAD } from "@imsspira/core/src/calidad-imagen";
import { prepararImagen, type ImagenPreparada } from "@/lib/imagen-cliente";
import type { RespuestaFirmante } from "./acciones";
import { CamaraGuia } from "./camara-guia";

const boton = "min-h-12 w-full rounded-lg px-4 py-3 text-lg font-semibold disabled:opacity-60";
const botonVerde = `${boton} bg-verde text-white`;
const botonLinea = `${boton} border-2 border-azul text-azul`;

type Estado = "reposo" | "camara" | "procesando" | "decidir" | "subiendo" | "lista" | "error";

/**
 * Captura una foto con la cámara, la reduce y mide su calidad en el dispositivo, y la sube directo a Storage con una
 * URL firmada. Sirve para cualquier documento: cada uso define cómo pedir la URL y cómo confirmar la subida.
 */
export function TarjetaFoto(p: {
  etiqueta: string;
  yaSubida: boolean;
  alSubir: () => void;
  preparar: () => Promise<RespuestaFirmante>;
  confirmar: (ruta: string, nitidez: number, brillo: number) => Promise<RespuestaFirmante>;
  /** Con guía: la foto se toma con una cámara dentro de la página y un marco encima (INE). Sin guía: cámara nativa. */
  guia?: { titulo: string };
}) {
  const entrada = useRef<HTMLInputElement>(null);
  const [estado, setEstado] = useState<Estado>(p.yaSubida ? "lista" : "reposo");
  const [img, setImg] = useState<ImagenPreparada>();
  const [error, setError] = useState<string>();

  const camaraDisponible = typeof window !== "undefined" && Boolean(navigator.mediaDevices?.getUserMedia);

  /** Abre la cámara con el marco guía si existe y se puede; si no, la cámara nativa del celular. */
  function tomar() {
    if (p.guia && camaraDisponible) setEstado("camara");
    else entrada.current?.click();
  }

  async function alElegir(ev: React.ChangeEvent<HTMLInputElement>) {
    const archivo = ev.target.files?.[0];
    ev.target.value = ""; // permite elegir de nuevo el mismo archivo
    if (archivo) await procesar(archivo);
  }

  async function procesar(archivo: File) {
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
      const pre = await p.preparar();
      if (pre.error || !pre.url || !pre.ruta) throw new Error(pre.error ?? "No se pudo preparar la subida.");
      const r = await fetch(pre.url, {
        method: "PUT",
        headers: { "content-type": "image/jpeg", "cache-control": "max-age=3600", "x-upsert": "false" },
        body: prep.blob,
      });
      if (!r.ok) throw new Error("No se pudo subir la foto. Revisa tu conexión.");
      const conf = await p.confirmar(pre.ruta, prep.nitidez, prep.brillo);
      if (conf.error) throw new Error(conf.error);
      setEstado("lista");
      p.alSubir();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Ocurrió un error.");
      setEstado("error");
    }
  }

  const entradaNativa = () => (
    <input ref={entrada} type="file" accept="image/*" capture="environment" onChange={alElegir} className="sr-only" aria-label={p.etiqueta} />
  );
  const ocupado = estado === "procesando" || estado === "subiendo";
  if (estado === "camara" && p.guia) {
    return (
      <div className="rounded-lg border border-gris/40 p-4">
        <h2 className="mb-3 font-semibold">{p.etiqueta}</h2>
        <CamaraGuia
          titulo={p.guia.titulo}
          alCapturar={(f) => { void procesar(f); }}
          alCancelar={() => setEstado(p.yaSubida ? "lista" : "reposo")}
          alFallar={() => { setEstado(p.yaSubida ? "lista" : "reposo"); entrada.current?.click(); }}
        />
        {entradaNativa()}
      </div>
    );
  }
  const entradaOculta = entradaNativa();
  return (
    <div className="rounded-lg border border-gris/40 p-4">
      <div className="flex items-center justify-between">
        <h2 className="font-semibold">{p.etiqueta}</h2>
        {estado === "lista" && <span className="text-sm font-semibold text-green-800">✔ Lista</span>}
      </div>

      {img && estado !== "reposo" && (
        // eslint-disable-next-line @next/next/no-img-element -- miniatura local (blob:), no pasa por el servidor
        <img src={img.vista} alt={`Vista previa: ${p.etiqueta}`} className="mt-3 max-h-48 w-full rounded object-contain" />
      )}
      {estado === "lista" && !img && <p className="mt-3 text-sm text-gris">Ya subiste esta foto. Puedes continuar o volver a tomarla.</p>}

      {estado === "decidir" && img && (
        <div role="alert" className="mt-3 rounded border border-amber-400 bg-amber-50 p-3 text-sm text-amber-900">
          <ul className="list-disc pl-5">{img.motivos.map((m) => <li key={m}>{MENSAJE_CALIDAD[m]}</li>)}</ul>
          <div className="mt-3 grid gap-2">
            <button type="button" onClick={tomar} className={botonLinea}>Volver a tomarla</button>
            <button type="button" onClick={() => subir(img)} className="min-h-12 w-full rounded-lg px-4 py-3 underline">Usar esta foto de todos modos</button>
          </div>
        </div>
      )}
      {error && <p role="alert" className="mt-3 text-sm text-red-700">{error}</p>}
      {ocupado && <p role="status" className="mt-3 text-sm text-gris">{estado === "procesando" ? "Revisando la foto…" : "Subiendo…"}</p>}

      {entradaOculta}
      {estado !== "decidir" && (
        <button type="button" onClick={tomar} disabled={ocupado} className={`${estado === "lista" ? botonLinea : botonVerde} mt-3`}>
          {estado === "lista" ? "Volver a tomar" : "Tomar foto"}
        </button>
      )}
    </div>
  );
}
