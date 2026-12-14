import Link from "next/link";
import { aliasedTable, and, desc, eq, ilike, inArray, isNull, or, type SQL } from "drizzle-orm";
import { estadoEnlace, formatoMoneda, normalizarCurp } from "@imsspira/core";
import { cuentaPago, observacionFirmante, pago, solicitud, tokenEnlace, usuarioPanel, verificacionFacial } from "@imsspira/db";
import { bd } from "@/lib/bd";
import { cifradorApp, contextoCampo, deBytes } from "@/lib/cifrado";
import { fechaMx } from "@/lib/entorno";
import { faltantesIdentidadLote, ineEnRevision } from "@/lib/identidad";
import { ETIQUETA_ESTADO, fechaHora } from "@/lib/etiquetas";
import { requerirSesion } from "@/lib/sesion";
import { reanudarTramite } from "./acciones";
import { AccionesEnlace, CeldaPago, ValorCopiable, type EstadoEnlaceUI } from "./componentes";

export const metadata = { title: "Trámites" };
const LIMITE = 50;

function descifrar(valor: Buffer, id: string, campo: "curp" | "nss") {
  try {
    return cifradorApp().descifrar(deBytes(valor), "datos", contextoCampo(id, campo));
  } catch {
    return null; // llave incorrecta o dato alterado: se muestra "—", no se rompe la lista
  }
}

export default async function Lista({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const sesion = await requerirSesion();
  const { q = "", estado = "", asesor = "", pagado = "", pruebas = "" } = await searchParams;
  const db = bd();

  const creador = aliasedTable(usuarioPanel, "creador");
  const modificador = aliasedTable(usuarioPanel, "modificador");

  const condiciones: SQL[] = [];
  if (pruebas !== "1") condiciones.push(eq(solicitud.esPrueba, false)); // los trámites de prueba se ocultan salvo que se pidan
  const busqueda = q.trim();
  if (busqueda) {
    const posibleCurp = normalizarCurp(busqueda);
    if (posibleCurp.length === 18) condiciones.push(eq(solicitud.curpHmac, cifradorApp().huellaCurp(posibleCurp)));
    else {
      const patron = `%${busqueda.replace(/[\\%_]/g, "\\$&")}%`;
      condiciones.push(or(ilike(solicitud.folio, patron), ilike(solicitud.nombre, patron))!);
    }
  }
  if (estado in ETIQUETA_ESTADO) condiciones.push(eq(solicitud.estado, estado as (typeof solicitud.estado.enumValues)[number]));
  if (/^[0-9a-f-]{36}$/.test(asesor)) condiciones.push(eq(solicitud.creadoPor, asesor));
  if (pagado === "si") condiciones.push(eq(solicitud.pagado, true));
  if (pagado === "no") condiciones.push(eq(solicitud.pagado, false));

  const [filas, usuarios, cuentas] = await Promise.all([
    db.select({
      id: solicitud.id, folio: solicitud.folio, nombre: solicitud.nombre, curp: solicitud.curpCifrado, nss: solicitud.nssCifrado,
      estado: solicitud.estado, creadoEn: solicitud.creadoEn, modificadoEn: solicitud.modificadoEn, pagado: solicitud.pagado,
      honorarios: solicitud.honorariosCentavos,
      creadoPor: creador.nombre, modificadoPor: modificador.nombre,
      pagoFecha: pago.fechaPago, pagoMonto: pago.montoCentavos, pagoRegistradoPor: pago.registradoPor, pagoCuenta: pago.cuentaPagoId,
    })
      .from(solicitud)
      .innerJoin(creador, eq(creador.id, solicitud.creadoPor))
      .innerJoin(modificador, eq(modificador.id, solicitud.modificadoPor))
      .leftJoin(pago, and(eq(pago.solicitudId, solicitud.id), isNull(pago.anuladoEn)))
      .where(and(...condiciones))
      .orderBy(desc(solicitud.creadoEn))
      .limit(LIMITE + 1),
    db.select({ id: usuarioPanel.id, nombre: usuarioPanel.nombre }).from(usuarioPanel).orderBy(usuarioPanel.nombre),
    db.select({ id: cuentaPago.id, banco: cuentaPago.banco, clabe: cuentaPago.clabe, beneficiario: cuentaPago.beneficiario, activa: cuentaPago.activa })
      .from(cuentaPago).orderBy(cuentaPago.banco),
  ]);
  const hayMas = filas.length > LIMITE;
  const visibles = filas.slice(0, LIMITE);

  // Último enlace de cada trámite visible (el más reciente manda)
  const ultimoEnlace = new Map<string, { expira: Date; usadoEn: Date | null; canceladoEn: Date | null }>();
  if (visibles.length) {
    const tokens = await db.select({
      solicitudId: tokenEnlace.solicitudId, expira: tokenEnlace.expiraEn, usadoEn: tokenEnlace.usadoEn, canceladoEn: tokenEnlace.canceladoEn,
    }).from(tokenEnlace).where(inArray(tokenEnlace.solicitudId, visibles.map((f) => f.id))).orderBy(desc(tokenEnlace.creadoEn));
    for (const t of tokens) if (!ultimoEnlace.has(t.solicitudId)) ultimoEnlace.set(t.solicitudId, t);
  }
  // Etiqueta sin la CLABE completa: banco, últimos 4 dígitos y beneficiario
  const etiquetaCuenta = (c: (typeof cuentas)[number]) => `${c.banco} ···${c.clabe.slice(-4)} · ${c.beneficiario}`;
  const cuentasActivas = cuentas.filter((c) => c.activa).map((c) => ({ id: c.id, etiqueta: etiquetaCuenta(c) }));
  const cuentaPorId = new Map(cuentas.map((c) => [c.id, etiquetaCuenta(c)]));
  // Revisiones del equipo pendientes (no frenan al cliente) y pasos que se le deben volver a pedir (ya firmado)
  const ids = visibles.map((f) => f.id);
  const enRevisionIne = new Set<string>();
  const enRevisionRostro = new Set<string>();
  const repetir = new Map<string, string>();
  if (ids.length) {
    const [ines, rostros, faltas] = await Promise.all([
      db.select({ id: solicitud.id }).from(solicitud).where(and(inArray(solicitud.id, ids), ineEnRevision)),
      db.select({ id: verificacionFacial.solicitudId }).from(verificacionFacial)
        .where(and(inArray(verificacionFacial.solicitudId, ids), eq(verificacionFacial.estado, "pendiente"), isNull(verificacionFacial.reemplazadaEn))),
      faltantesIdentidadLote(visibles.filter((f) => f.estado === "firmada").map((f) => f.id)),
    ]);
    ines.forEach((r) => enRevisionIne.add(r.id));
    rostros.forEach((r) => enRevisionRostro.add(r.id));
    for (const [id, falta] of faltas) { // (Map id → qué falta)
      const t = [falta.ine && "INE", falta.rostro && "selfie"].filter(Boolean).join(" y ");
      if (t) repetir.set(id, t);
    }
  }

  // Último "Algo está mal" de los trámites en pausa
  const observaciones = new Map<string, string>();
  const enPausa = visibles.filter((f) => f.estado === "error_datos").map((f) => f.id);
  if (enPausa.length) {
    const obs = await db.select({ id: observacionFirmante.solicitudId, mensaje: observacionFirmante.mensaje })
      .from(observacionFirmante).where(inArray(observacionFirmante.solicitudId, enPausa)).orderBy(desc(observacionFirmante.creadoEn));
    for (const o of obs) if (!observaciones.has(o.id)) observaciones.set(o.id, o.mensaje);
  }
  const nombreDe = new Map(usuarios.map((u) => [u.id, u.nombre]));
  const hoy = fechaMx();
  const fechaCorta = (iso: string) => iso.split("-").reverse().join("/");

  const campo = "rounded border border-gris/50 px-2 py-1 text-sm";
  return (
    <>
      <div className="flex flex-wrap items-center justify-between gap-4">
        <h1 className="text-2xl font-bold">Trámites</h1>
        <Link href="/admin/nueva" className="rounded bg-verde px-4 py-2 text-lg font-semibold text-white">Nueva solicitud</Link>
      </div>

      <form className="mt-4 flex flex-wrap items-end gap-3 text-sm" method="get">
        <label className="flex flex-col font-semibold">Buscar
          <input name="q" defaultValue={q} placeholder="Folio, nombre o CURP completo" className={`${campo} w-64`} />
        </label>
        <label className="flex flex-col font-semibold">Estado
          <select name="estado" defaultValue={estado} className={campo}>
            <option value="">Todos</option>
            {Object.entries(ETIQUETA_ESTADO).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
          </select>
        </label>
        <label className="flex flex-col font-semibold">Creado por
          <select name="asesor" defaultValue={asesor} className={campo}>
            <option value="">Todos</option>
            {usuarios.map((u) => <option key={u.id} value={u.id}>{u.nombre}</option>)}
          </select>
        </label>
        <label className="flex flex-col font-semibold">Pagado
          <select name="pagado" defaultValue={pagado} className={campo}>
            <option value="">Todos</option><option value="si">Sí</option><option value="no">No</option>
          </select>
        </label>
        <label className="flex items-center gap-1.5 py-1.5 text-gris"><input type="checkbox" name="pruebas" value="1" defaultChecked={pruebas === "1"} /> Mostrar pruebas</label>
        <button className="rounded bg-azul px-4 py-1.5 font-semibold text-white">Filtrar</button>
        <Link href="/admin" className="py-1.5 text-gris underline">Limpiar</Link>
      </form>

      <div className="mt-4 overflow-x-auto">
        <table className="w-full min-w-[72rem] border-collapse text-left text-sm">
          <thead>
            <tr className="border-b-2 border-azul">
              {["Folio", "Cliente", "CURP", "NSS", "Estado", "Creado por", "Modificado por", "Pagado", "Enlace"].map((h) => (
                <th key={h} className="px-2 py-2 font-semibold">{h}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {visibles.map((f) => {
              const curp = descifrar(f.curp, f.id, "curp");
              const nss = descifrar(f.nss, f.id, "nss");
              const enlace = ultimoEnlace.get(f.id);
              return (
                <tr key={f.id} className="border-b border-gris/30 align-top">
                  <td className="px-2 py-2 font-mono"><Link href={`/admin/tramite/${f.id}`} className="underline">{f.folio}</Link></td>
                  <td className="px-2 py-2">{f.nombre}</td>
                  <td className="px-2 py-2">{curp ? <ValorCopiable solicitudId={f.id} campo="curp" valor={curp} /> : "—"}</td>
                  <td className="px-2 py-2">{nss ? <ValorCopiable solicitudId={f.id} campo="nss" valor={nss} /> : "—"}</td>
                  <td className="px-2 py-2">
                    {ETIQUETA_ESTADO[f.estado] ?? f.estado}
                    {enRevisionIne.has(f.id) && <><br /><Link href={`/admin/revision/${f.id}`} className="text-xs font-semibold underline">Revisar INE →</Link></>}
                    {enRevisionRostro.has(f.id) && <><br /><Link href={`/admin/revision/${f.id}`} className="text-xs font-semibold underline">Revisar rostro →</Link></>}
                    {f.estado === "error_datos" && (
                      <div className="mt-1 max-w-56 text-xs">
                        <p className="rounded bg-amber-50 p-1.5 text-amber-900">“{observaciones.get(f.id) ?? "Sin mensaje"}”</p>
                        <form action={reanudarTramite} className="mt-1"><input type="hidden" name="id" value={f.id} />
                          <button className="font-semibold underline">Ya lo atendí: reanudar</button></form>
                      </div>
                    )}
                  </td>
                  <td className="px-2 py-2">{f.creadoPor}<br /><span className="text-xs text-gris">{fechaHora(f.creadoEn)}</span></td>
                  <td className="px-2 py-2">{f.modificadoPor}<br /><span className="text-xs text-gris">{fechaHora(f.modificadoEn)}</span></td>
                  <td className="px-2 py-2">
                    <CeldaPago
                      id={f.id} esAdmin={sesion.rol === "admin"} usuario={sesion.nombre} hoy={hoy} cancelada={f.estado === "cancelada"} cuentas={cuentasActivas}
                      honorarios={formatoMoneda(f.honorarios)} montoSugerido={formatoMoneda(f.honorarios).replace("$", "")}
                      pago={f.pagado && f.pagoFecha && f.pagoMonto !== null && f.pagoRegistradoPor
                        ? { fecha: fechaCorta(f.pagoFecha), monto: formatoMoneda(f.pagoMonto), registradoPor: nombreDe.get(f.pagoRegistradoPor) ?? "—", cuenta: cuentaPorId.get(f.pagoCuenta ?? "") ?? "—" }
                        : null}
                    />
                  </td>
                  <td className="px-2 py-2">
                    <AccionesEnlace
                      id={f.id}
                      estado={(enlace ? estadoEnlace(enlace) : "sin_enlace") as EstadoEnlaceUI}
                      expira={enlace ? fechaHora(enlace.expira) : null}
                      puedeGenerar={f.estado !== "cancelada" && (f.estado !== "firmada" || repetir.has(f.id))}
                      repetir={repetir.get(f.id) ?? null}
                    />
                  </td>
                </tr>
              );
            })}
            {visibles.length === 0 && (
              <tr><td colSpan={9} className="px-2 py-8 text-center text-gris">No hay trámites con esos filtros.</td></tr>
            )}
          </tbody>
        </table>
      </div>
      {hayMas && <p className="mt-3 text-sm text-gris">Se muestran los {LIMITE} más recientes. Afina los filtros para ver otros.</p>}
    </>
  );
}
