import Image from "next/image";
import { esBorrador } from "@imsspira/core";
import { configLegal } from "@/lib/legal";

interface Documento {
  titulo: string;
  encabezado: string[];
  secciones: { titulo: string; bloques: string[] }[];
}

type Bloque = { tipo: "p"; texto: string } | { tipo: "li"; textos: string[] } | { tipo: "tabla"; filas: string[][] };

/** Agrupa los bloques del JSON: «- » = viñeta, «| a | b» = fila de tabla; las consecutivas se juntan. */
function agrupar(bloques: string[]): Bloque[] {
  const salida: Bloque[] = [];
  for (const b of bloques) {
    const ultimo = salida[salida.length - 1];
    if (b.startsWith("- ")) {
      if (ultimo?.tipo === "li") ultimo.textos.push(b.slice(2));
      else salida.push({ tipo: "li", textos: [b.slice(2)] });
    } else if (b.startsWith("| ")) {
      const fila = b.slice(2).split(" | ");
      if (ultimo?.tipo === "tabla") ultimo.filas.push(fila);
      else salida.push({ tipo: "tabla", filas: [fila] });
    } else salida.push({ tipo: "p", texto: b });
  }
  return salida;
}

/** Página pública de un documento legal (aviso de privacidad, términos). El texto sale solo de config/legal.json. */
export function DocumentoPublico({ doc }: { doc: Documento }) {
  return (
    <main className="mx-auto max-w-3xl p-6 text-justify hyphens-auto">
      {esBorrador(configLegal) && (
        <p role="status" className="mb-4 rounded border border-amber-400 bg-amber-50 px-3 py-2 text-sm text-amber-900">
          <strong>Versión de prueba:</strong> los textos legales están en revisión.
        </p>
      )}
      <Image src="/brand/logo_fondo_azul.jpg" alt="Imsspira" width={240} height={80} priority className="h-14 w-auto rounded" />
      <h1 className="mt-6 text-center text-2xl font-bold text-azul">{doc.titulo}</h1>
      <div className="mt-2 text-center text-sm text-gris">{doc.encabezado.map((l) => <p key={l}>{l}</p>)}</div>
      {doc.secciones.map((s) => (
        <section key={s.titulo} className="mt-6">
          <h2 className="text-lg font-bold text-azul">{s.titulo}</h2>
          <div className="mt-2 grid gap-2 text-sm leading-relaxed">
            {agrupar(s.bloques).map((b, i) =>
              b.tipo === "li" ? (
                <ul key={i} className="list-disc space-y-1 pl-6">{b.textos.map((t) => <li key={t}>{t}</li>)}</ul>
              ) : b.tipo === "tabla" ? (
                <div key={i} className="overflow-x-auto">
                  <table className="w-full border-collapse text-left text-sm">
                    <tbody>
                      {b.filas.map((f, j) => (
                        <tr key={j} className={j === 0 ? "bg-azul font-bold text-white" : "border-b border-gris/30"}>
                          {f.map((c, k) => <td key={k} className="px-3 py-1.5">{c}</td>)}
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              ) : (
                <p key={i}>{b.texto}</p>
              ),
            )}
          </div>
        </section>
      ))}
      <p className="mt-8 text-center text-sm font-semibold text-azul">IMSSPIRA, Seguridad Social a tu Favor.</p>
    </main>
  );
}
