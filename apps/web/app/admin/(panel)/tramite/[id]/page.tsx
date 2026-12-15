import Link from "next/link";
import { notFound } from "next/navigation";
import { desc, eq } from "drizzle-orm";
import { z } from "zod";
import { aceptacionHonorarios, auditoria, documentoFirmado, firma, solicitud, usuarioPanel } from "@imsspira/db";
import { formatearCodigo, formatoMoneda } from "@imsspira/core";
import { almacen } from "@/lib/almacen";
import { registrarAuditoria } from "@/lib/auditoria";
import { bd } from "@/lib/bd";
import { ETIQUETA_ACCION, ETIQUETA_ESTADO, fechaHora, fechaHoraLarga } from "@/lib/etiquetas";
import { requerirSesion } from "@/lib/sesion";
import { marcarPrueba } from "../../acciones";

export const metadata = { title: "Detalle del trámite" };
export const dynamic = "force-dynamic";

const ETIQUETA_DOC = { prestacion: "Contrato de prestación de servicios", compromiso: "Compromiso y honorarios", constancia: "Constancia de firma" } as const;

export default async function Detalle({ params }: { params: Promise<{ id: string }> }) {
  const sesion = await requerirSesion();
  const ok = z.string().uuid().safeParse((await params).id);
  if (!ok.success) notFound();
  const db = bd();
  const [s] = await db.select().from(solicitud).where(eq(solicitud.id, ok.data));
  if (!s) notFound();

  const [[f], [ac], docs, eventos] = await Promise.all([
    db.select().from(firma).where(eq(firma.solicitudId, s.id)),
    db.select().from(aceptacionHonorarios).where(eq(aceptacionHonorarios.solicitudId, s.id)),
    db.select().from(documentoFirmado).where(eq(documentoFirmado.solicitudId, s.id)),
    db.select({ id: auditoria.id, accion: auditoria.accion, cuando: auditoria.creadoEn, quien: usuarioPanel.nombre })
      .from(auditoria).leftJoin(usuarioPanel, eq(usuarioPanel.id, auditoria.usuarioId))
      .where(eq(auditoria.solicitudId, s.id)).orderBy(desc(auditoria.id)).limit(200),
  ]);

  // El video se abre solo aquí, con enlace temporal, y cada vista queda en la bitácora (spec §3).
  let urlVideo: string | null = null;
  if (ac) {
    urlVideo = await almacen.urlLectura("videos", ac.rutaVideo, 300);
    await registrarAuditoria(db, { usuarioId: sesion.id, accion: "video_visto", solicitudId: s.id });
  }

  return (
    <>
      <Link href="/admin" className="text-sm underline">← Volver a trámites</Link>
      <h1 className="mt-2 text-2xl font-bold">{s.folio} · {s.nombre}{s.esPrueba && <span className="ml-2 rounded bg-amber-100 px-2 py-0.5 align-middle text-sm font-semibold text-amber-900">PRUEBA</span>}</h1>
      <p className="text-sm text-gris">Estado: <strong>{ETIQUETA_ESTADO[s.estado] ?? s.estado}</strong></p>

      <section className="mt-4 rounded-lg border border-gris/40 p-4">
        <h2 className="font-semibold">Resumen</h2>
        <dl className="mt-2 grid gap-x-6 gap-y-1 text-sm sm:grid-cols-[auto_1fr]">
          <dt className="text-gris">Teléfono</dt><dd>{s.telefono}</dd>
          <dt className="text-gris">AFORE</dt><dd>{s.afore}</dd>
          <dt className="text-gris">Saldo</dt><dd>{formatoMoneda(s.saldoCentavos)}</dd>
          <dt className="text-gris">Honorarios</dt><dd>{formatoMoneda(s.honorariosCentavos)}</dd>
          <dt className="text-gris">Pagado</dt><dd>{s.pagado ? "Sí" : "No"}</dd>
        </dl>
        <form action={marcarPrueba.bind(null, s.id, !s.esPrueba)} className="mt-3">
          <button className="rounded border border-gris px-3 py-1 text-sm">{s.esPrueba ? "Quitar la marca de prueba" : "Marcar como trámite de prueba"}</button>
          <span className="ml-2 text-xs text-gris">Los de prueba se ocultan de la lista y no bloquean un CURP repetido.</span>
        </form>
        <p className="mt-3 text-sm"><Link href={`/admin/revision/${s.id}`} className="font-semibold underline">Ver INE y comprobante de domicilio →</Link></p>
      </section>

      {f && (
        <section className="mt-4 rounded-lg border border-green-700 p-4">
          <h2 className="font-semibold">✔ Documentos firmados</h2>
          <p className="mt-1 text-sm">Firmó <strong>{f.nombreEscrito}</strong> el {fechaHoraLarga(f.firmadoEn)}. Código de verificación: <strong className="font-mono">{formatearCodigo(f.codigoVerificacion)}</strong></p>
          <ul className="mt-3 grid gap-2 sm:grid-cols-3">
            {(["prestacion", "compromiso", "constancia"] as const).filter((t) => docs.some((d) => d.tipo === t)).map((t) => (
              <li key={t}><a href={`/admin/documentos/${s.id}/${t}`} target="_blank" rel="noopener noreferrer"
                className="block rounded border-2 border-azul px-3 py-2 text-center text-sm font-semibold text-azul">{ETIQUETA_DOC[t]}<span className="block text-xs font-normal text-gris">Abrir PDF</span></a></li>
            ))}
          </ul>
        </section>
      )}

      {ac && urlVideo && (
        <section className="mt-4 rounded-lg border border-gris/40 p-4">
          <h2 className="font-semibold">Aceptación de honorarios</h2>
          <p className="mt-1 text-sm">{formatoMoneda(ac.montoCentavos)} · {fechaHoraLarga(ac.aceptadoEn)} · video de {Math.round((ac.videoDuracionMs ?? 0) / 1000)} s</p>
          <p className="mt-1 text-sm text-gris">Frase que debía decir: “{ac.fraseVideo}”</p>
          <video src={urlVideo} controls playsInline className="mt-3 w-full max-w-sm rounded bg-black" />
          <p className="mt-1 break-all font-mono text-[10px] text-gris">SHA-256 del video: {ac.videoSha256}</p>
        </section>
      )}

      <section className="mt-4 rounded-lg border border-gris/40 p-4">
        <h2 className="font-semibold">Línea de tiempo</h2>
        <ol className="mt-2 space-y-1 text-sm">
          {eventos.map((ev) => (
            <li key={ev.id} className="flex flex-wrap gap-x-2">
              <span className="w-36 shrink-0 text-gris">{fechaHora(ev.cuando)}</span>
              <span>{ETIQUETA_ACCION[ev.accion] ?? ev.accion}</span>
              <span className="text-gris">· {ev.quien ?? "cliente / sistema"}</span>
            </li>
          ))}
          {eventos.length === 0 && <li className="text-gris">Sin eventos.</li>}
        </ol>
      </section>
    </>
  );
}
