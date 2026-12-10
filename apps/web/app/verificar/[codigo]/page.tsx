import { eq } from "drizzle-orm";
import { formatearCodigo, normalizarCodigo } from "@imsspira/core";
import { documentoFirmado, firma, solicitud } from "@imsspira/db";
import { bd } from "@/lib/bd";
import { fechaHoraLarga } from "@/lib/etiquetas";
import { VerificadorArchivo } from "./verificador";

export const metadata = { title: "Verificar documentos", robots: { index: false, follow: false } };
export const dynamic = "force-dynamic";

const ETIQUETA = { prestacion: "Contrato de prestación de servicios", compromiso: "Compromiso y honorarios", constancia: "Constancia de firma" } as const;

/** Página pública: no muestra datos personales, solo la fecha y las huellas para comprobar que un PDF es auténtico. */
export default async function Verificar({ params }: { params: Promise<{ codigo: string }> }) {
  const { codigo: crudo } = await params;
  const codigo = normalizarCodigo(decodeURIComponent(crudo));
  const [f] = codigo
    ? await bd().select({ id: firma.id, firmadoEn: firma.firmadoEn, folio: solicitud.folio, solicitudId: firma.solicitudId, version: firma.configLegalVersion })
        .from(firma).innerJoin(solicitud, eq(solicitud.id, firma.solicitudId)).where(eq(firma.codigoVerificacion, codigo))
    : [];

  if (!codigo || !f) {
    return (
      <main className="mx-auto max-w-md p-6">
        <h1 className="text-2xl font-bold">No encontramos ese código</h1>
        <p className="mt-2 text-sm">Revisa que esté completo (10 caracteres, por ejemplo ABCDE-FGHJK). Si el problema continúa, comunícate con tu asesor.</p>
      </main>
    );
  }
  const docs = await bd().select().from(documentoFirmado).where(eq(documentoFirmado.solicitudId, f.solicitudId));

  return (
    <main className="mx-auto max-w-lg p-6">
      <h1 className="text-2xl font-bold">✔ Documentos registrados</h1>
      <dl className="mt-4 grid gap-x-4 gap-y-1 text-sm sm:grid-cols-[auto_1fr]">
        <dt className="text-gris">Código</dt><dd className="font-mono font-semibold">{formatearCodigo(codigo)}</dd>
        <dt className="text-gris">Folio</dt><dd className="font-semibold">{f.folio}</dd>
        <dt className="text-gris">Firmados el</dt><dd className="font-semibold">{fechaHoraLarga(f.firmadoEn)}</dd>
        <dt className="text-gris">Versión legal</dt><dd>{f.version}</dd>
      </dl>
      <h2 className="mt-6 font-bold">Huellas SHA-256 registradas</h2>
      <ul className="mt-2 space-y-2 text-xs">
        {docs.map((d) => (
          <li key={d.id}><span className="font-semibold">{ETIQUETA[d.tipo]}</span><br /><span className="break-all font-mono text-gris">{d.sha256}</span></li>
        ))}
      </ul>
      <VerificadorArchivo huellas={docs.map((d) => ({ etiqueta: ETIQUETA[d.tipo], sha256: d.sha256 }))} />
    </main>
  );
}
