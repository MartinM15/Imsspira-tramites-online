"use client";
import { useState } from "react";

/** Calcula la huella del PDF en el propio navegador (el archivo no se sube a ningún lado) y la compara con las registradas. */
export function VerificadorArchivo({ huellas }: { huellas: { etiqueta: string; sha256: string }[] }) {
  const [resultado, setResultado] = useState<{ ok: boolean; texto: string }>();

  async function alElegir(ev: React.ChangeEvent<HTMLInputElement>) {
    const archivo = ev.target.files?.[0];
    if (!archivo) return;
    const digest = await crypto.subtle.digest("SHA-256", await archivo.arrayBuffer());
    const hex = Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, "0")).join("");
    const coincide = huellas.find((h) => h.sha256 === hex);
    setResultado(coincide
      ? { ok: true, texto: `Auténtico: coincide con «${coincide.etiqueta}». No ha sido modificado.` }
      : { ok: false, texto: "NO coincide con ningún documento registrado. El archivo fue modificado o no es el documento original." });
  }

  return (
    <section className="mt-8 rounded-lg border-2 border-azul p-4">
      <h2 className="font-bold">Comprueba tu PDF</h2>
      <p className="mt-1 text-sm">Elige el archivo. Se analiza en tu dispositivo y no se envía a ninguna parte.</p>
      <input type="file" accept="application/pdf" onChange={alElegir} className="mt-3 block w-full text-sm" aria-label="Elegir PDF a verificar" />
      {resultado && (
        <p role="status" className={`mt-3 rounded p-3 text-sm font-semibold ${resultado.ok ? "bg-green-50 text-green-900" : "bg-red-50 text-red-800"}`}>
          {resultado.ok ? "✔ " : "✖ "}{resultado.texto}
        </p>
      )}
    </section>
  );
}
