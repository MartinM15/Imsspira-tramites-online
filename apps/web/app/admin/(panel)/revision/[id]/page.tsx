import Link from "next/link";
import { notFound } from "next/navigation";
import { and, desc, eq, isNull } from "drizzle-orm";
import { z } from "zod";
import { comprobanteDomicilio, cotejoIne, retoFacial, solicitud, verificacionFacial, verificacionIne } from "@imsspira/db";
import { almacen } from "@/lib/almacen";
import { registrarAuditoria } from "@/lib/auditoria";
import { bd } from "@/lib/bd";
import { cifradorApp, contextoCampo, deBytes } from "@/lib/cifrado";
import { ETIQUETA_ESTADO, fechaHora } from "@/lib/etiquetas";
import { estadoIdentidad } from "@/lib/identidad";
import { requerirSesion } from "@/lib/sesion";
import { ACCIONES_RETO, nivelCoincidencia } from "@imsspira/core";
import { aprobarIdentidad, aprobarRostro, pedirNuevasFotos, rechazarRostro } from "../acciones";

export const metadata = { title: "Revisar INE" };
export const dynamic = "force-dynamic";
const VIGENCIA_URL_SEG = 120;

export default async function Revisar({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ error?: string; ok?: string }> }) {
  const sesion = await requerirSesion();
  const { id: idCrudo } = await params;
  const sp = await searchParams;
  const { error } = sp;
  const id = z.string().uuid().safeParse(idCrudo);
  if (!id.success) notFound();

  const db = bd();
  const [s] = await db.select().from(solicitud).where(eq(solicitud.id, id.data));
  if (!s) notFound();

  const [imagenes, cotejos, [comprobante]] = await Promise.all([
    db.select({ lado: verificacionIne.lado, ruta: verificacionIne.ruta, nitidez: verificacionIne.nitidez, brillo: verificacionIne.brillo })
      .from(verificacionIne).where(and(eq(verificacionIne.solicitudId, s.id), isNull(verificacionIne.reemplazadaEn))),
    db.select().from(cotejoIne).where(eq(cotejoIne.solicitudId, s.id)).orderBy(desc(cotejoIne.creadoEn)),
    db.select({ ruta: comprobanteDomicilio.ruta }).from(comprobanteDomicilio)
      .where(and(eq(comprobanteDomicilio.solicitudId, s.id), isNull(comprobanteDomicilio.reemplazadaEn))),
  ]);
  // Verificación facial: selfie, video del reto y qué debía hacer la persona
  const [rostro] = await db.select().from(verificacionFacial)
    .where(and(eq(verificacionFacial.solicitudId, s.id), isNull(verificacionFacial.reemplazadaEn)));
  const [reto] = rostro ? await db.select().from(retoFacial).where(eq(retoFacial.id, rostro.retoId)) : [];
  const [urlSelfie, urlVideoReto] = rostro
    ? await Promise.all([almacen.urlLectura("selfies", rostro.rutaFoto, VIGENCIA_URL_SEG), almacen.urlLectura("videos", rostro.rutaVideo, 300)])
    : [null, null];
  if (rostro) await registrarAuditoria(db, { usuarioId: sesion.id, accion: "selfie_vista", solicitudId: s.id });
  const urlComprobante = comprobante ? await almacen.urlLectura("comprobantes", comprobante.ruta, VIGENCIA_URL_SEG) : null;

  // URL temporal por imagen; cada vista queda en la bitácora (spec §3: "registro de cada vista").
  const fotos = await Promise.all(
    imagenes.map(async (i) => ({ ...i, url: await almacen.urlLectura("ine", i.ruta, VIGENCIA_URL_SEG) })),
  );
  if (fotos.length) {
    await registrarAuditoria(db, { usuarioId: sesion.id, accion: "ine_vista", solicitudId: s.id, detalle: { lados: fotos.map((f) => f.lado) } });
  }
  if (urlComprobante) await registrarAuditoria(db, { usuarioId: sesion.id, accion: "comprobante_visto", solicitudId: s.id });

  const descifrar = (b: Buffer, c: "curp" | "nss") => {
    try { return cifradorApp().descifrar(deBytes(b), "datos", contextoCampo(s.id, c)); } catch { return "—"; }
  };
  const identidad = await estadoIdentidad(s.id);
  const pendiente = identidad.ine === "en_revision" || s.estado === "revision_manual";
  const lado = (l: string) => fotos.find((f) => f.lado === l);

  return (
    <>
      <Link href="/admin/revision" className="text-sm underline">← Volver a la bandeja</Link>
      <h1 className="mt-2 text-2xl font-bold">Revisar INE · {s.folio}</h1>
      <p className="text-sm text-gris">Estado: {ETIQUETA_ESTADO[s.estado] ?? s.estado}</p>

      <section className="mt-4 rounded-lg border border-gris/40 p-4">
        <h2 className="font-semibold">Datos capturados por el asesor</h2>
        <dl className="mt-2 grid gap-x-6 gap-y-1 text-sm sm:grid-cols-[auto_1fr]">
          <dt className="text-gris">Nombre</dt><dd className="font-semibold">{s.nombre}</dd>
          <dt className="text-gris">CURP</dt><dd className="font-mono font-semibold">{descifrar(s.curpCifrado, "curp")}</dd>
        </dl>
      </section>

      <div className="mt-4 grid gap-4 md:grid-cols-2">
        {(["frente", "reverso"] as const).map((l) => {
          const f = lado(l);
          return (
            <section key={l} className="rounded-lg border border-gris/40 p-3">
              <h2 className="font-semibold capitalize">{l}</h2>
              {f ? (
                <>
                  {/* eslint-disable-next-line @next/next/no-img-element -- URL firmada de corta vida a un bucket privado */}
                  <a href={f.url} target="_blank" rel="noopener noreferrer"><img src={f.url} alt={`INE, ${l}`} className="mt-2 w-full rounded border border-gris/30" /></a>
                  <p className="mt-1 text-xs text-gris">Nitidez {f.nitidez?.toFixed(0) ?? "—"} · brillo {f.brillo?.toFixed(0) ?? "—"} · clic para ampliar. El enlace de la imagen vence en {VIGENCIA_URL_SEG / 60} min.</p>
                </>
              ) : <p className="mt-2 text-sm text-gris">Sin imagen.</p>}
            </section>
          );
        })}
      </div>

      {rostro && urlSelfie && urlVideoReto && (
        <section className="mt-4 rounded-lg border-2 border-azul p-4">
          <h2 className="font-semibold">Verificación facial · {rostro.estado === "pendiente" ? "pendiente de tu decisión" : rostro.estado}</h2>
          {sp.ok === "rostro" && <p role="status" className="mt-2 rounded bg-green-50 p-2 text-sm text-green-900">Verificación facial aprobada.</p>}
          {reto && (
            <p className="mt-2 rounded bg-gris/10 p-3 text-sm">
              <strong>El reto de esta persona era:</strong> {(reto.acciones as string[]).map((a) => ACCIONES_RETO[a as keyof typeof ACCIONES_RETO] ?? a).join(" → ")} → decir en voz alta el código{" "}
              <strong className="font-mono text-base">{reto.codigo.split("").join(" ")}</strong>. Comprueba que lo haga en ese orden y que diga ese código.
            </p>
          )}
          <div className="mt-3 grid gap-4 md:grid-cols-2">
            <div>
              <h3 className="text-sm font-semibold">Selfie</h3>
              {/* eslint-disable-next-line @next/next/no-img-element -- URL firmada de corta vida a un bucket privado */}
              <a href={urlSelfie} target="_blank" rel="noopener noreferrer"><img src={urlSelfie} alt="Selfie" className="mt-1 max-h-80 rounded border border-gris/30" /></a>
            </div>
            <div>
              <h3 className="text-sm font-semibold">Video del reto ({Math.round((rostro.videoDuracionMs ?? 0) / 1000)} s)</h3>
              <video src={urlVideoReto} controls playsInline className="mt-1 max-h-80 rounded bg-black" />
            </div>
          </div>
          <p className="mt-3 text-sm">
            <strong>Comparación automática con la INE: </strong>
            {rostro.comparacion === "lista" && rostro.similitud !== null && (
              <>similitud <strong>{rostro.similitud.toFixed(2)}</strong> ({nivelCoincidencia(rostro.similitud)}). </>
            )}
            {rostro.comparacion === "procesando" && "calculando… recarga en unos segundos. "}
            {rostro.comparacion === "sin_rostro_selfie" && "no se detectó un rostro claro en la selfie. "}
            {rostro.comparacion === "sin_rostro_ine" && "no se detectó el rostro en la foto de la INE. "}
            {(rostro.comparacion === "sin_lectura" || rostro.comparacion === "error") && "no se pudo calcular. "}
            <span className="text-gris">Es solo una ayuda: las fotos de INE son pequeñas y viejas, por lo que una coincidencia media es normal. Decide tú viendo el video: si el rostro es claramente de otra persona, recházala aunque la similitud no sea tan baja.</span>
          </p>
          {rostro.estado === "pendiente" && (
            <div className="mt-4 grid gap-4 md:grid-cols-2">
              <form action={aprobarRostro} className="rounded-lg border border-green-700 p-3">
                <input type="hidden" name="id" value={s.id} />
                <p className="text-xs text-gris">Es la misma persona de la INE, hizo el reto y no es una foto ni un video previo. Queda a tu nombre.</p>
                <button className="mt-2 w-full rounded bg-verde px-4 py-2 font-semibold text-white">Aprobar verificación facial</button>
              </form>
              <form action={rechazarRostro} className="rounded-lg border border-red-700 p-3">
                <input type="hidden" name="id" value={s.id} />
                <label className="block text-xs text-gris">Motivo (se le muestra al cliente)
                  <input name="motivo" required minLength={5} className="mt-1 w-full rounded border border-gris px-3 py-2 text-sm text-azul" />
                </label>
                {sp.error === "motivo_rostro" && <p role="alert" className="mt-1 text-xs text-red-700">Escribe el motivo (mínimo 5 caracteres).</p>}
                <button className="mt-2 w-full rounded border-2 border-red-700 px-4 py-2 font-semibold text-red-700">Rechazar y pedir otra selfie</button>
              </form>
            </div>
          )}
        </section>
      )}

      {urlComprobante && (
        <section className="mt-4 rounded-lg border border-gris/40 p-3">
          <h2 className="font-semibold">Comprobante de domicilio</h2>
          {/* eslint-disable-next-line @next/next/no-img-element -- URL firmada de corta vida a un bucket privado */}
          <a href={urlComprobante} target="_blank" rel="noopener noreferrer"><img src={urlComprobante} alt="Comprobante de domicilio" className="mt-2 max-h-96 rounded border border-gris/30" /></a>
          <p className="mt-1 text-xs text-gris">Clic para ampliar. El enlace vence en {VIGENCIA_URL_SEG / 60} min.</p>
        </section>
      )}

      <section className="mt-4 rounded-lg border border-gris/40 p-4">
        <h2 className="font-semibold">Verificaciones automáticas</h2>
        <ul className="mt-2 space-y-1 text-sm">
          {cotejos.map((c) => (
            <li key={c.id}>
              {fechaHora(c.creadoEn)} · <strong>{c.resultado}</strong> · {c.proveedor}
              {c.similitudNombre !== null && <> · nombre {Math.round(c.similitudNombre * 100)}%</>}
              {c.curpCoincide !== null && <> · CURP {c.curpCoincide ? "coincide" : "no coincide"}</>}
            </li>
          ))}
          {cotejos.length === 0 && <li className="text-gris">Sin verificaciones.</li>}
        </ul>
      </section>

      {pendiente ? (
        <section className="mt-6 grid gap-4 md:grid-cols-2">
          <form action={aprobarIdentidad} className="rounded-lg border border-green-700 p-4">
            <input type="hidden" name="id" value={s.id} />
            <h2 className="font-semibold">La INE corresponde al cliente</h2>
            <p className="mt-1 text-xs text-gris">Compara el nombre y el CURP de la credencial con los datos capturados. Queda registrado a tu nombre.</p>
            <button className="mt-3 w-full rounded bg-verde px-4 py-2 font-semibold text-white">Aprobar identidad</button>
          </form>
          <form action={pedirNuevasFotos} className="rounded-lg border border-red-700 p-4">
            <input type="hidden" name="id" value={s.id} />
            <h2 className="font-semibold">Pedir nuevas fotos</h2>
            <label className="mt-1 block text-xs text-gris">Motivo (queda en la bitácora)
              <input name="motivo" required minLength={5} className="mt-1 w-full rounded border border-gris px-3 py-2 text-sm text-azul" />
            </label>
            {error === "motivo" && <p role="alert" className="mt-1 text-xs text-red-700">Escribe el motivo (mínimo 5 caracteres).</p>}
            <button className="mt-3 w-full rounded border-2 border-red-700 px-4 py-2 font-semibold text-red-700">Descartar y pedir nuevas fotos</button>
          </form>
        </section>
      ) : (
        <p className="mt-6 rounded border border-gris/40 bg-gris/10 p-3 text-sm">Este trámite ya no está pendiente de revisión.</p>
      )}
    </>
  );
}
