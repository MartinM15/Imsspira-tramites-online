import "server-only";
import { and, desc, eq, isNull } from "drizzle-orm";
import {
  construirAceptacion, construirDocumentos, hashAceptacion, hashDocumentos, type DatosAdicionales, type DatosDocumento,
} from "@imsspira/core";
import { comprobanteDomicilio, datosAdicionales, secretoCliente, solicitud } from "@imsspira/db";
import { almacen } from "./almacen";
import { bd } from "./bd";
import { cifradorApp, contextoCampo, deBytes } from "./cifrado";
import { sha256 } from "./firmado-util";
import { configLegal } from "./legal";

/** Reúne los datos del trámite (descifrando CURP y NSS) y arma los dos documentos. null si aún faltan los datos adicionales. */
export async function documentosDelTramite(solicitudId: string, fechaFirma: Date | null = null) {
  const db = bd();
  const [[s], [d], [secreto], [foto]] = await Promise.all([
    db.select().from(solicitud).where(eq(solicitud.id, solicitudId)),
    db.select().from(datosAdicionales).where(eq(datosAdicionales.solicitudId, solicitudId)),
    db.select({ cifrado: secretoCliente.aforePasswordCifrado }).from(secretoCliente).where(eq(secretoCliente.solicitudId, solicitudId)),
    db.select({ ruta: comprobanteDomicilio.ruta, sha256: comprobanteDomicilio.sha256 }).from(comprobanteDomicilio)
      .where(and(eq(comprobanteDomicilio.solicitudId, solicitudId), isNull(comprobanteDomicilio.reemplazadaEn))).orderBy(desc(comprobanteDomicilio.creadoEn)).limit(1),
  ]);
  if (!s || !d) return null;

  const cifrador = cifradorApp();
  const adicionales: DatosAdicionales = {
    beneficiarioNombre: d.beneficiarioNombre, beneficiarioParentesco: d.beneficiarioParentesco,
    ref1Nombre: d.ref1Nombre, ref1Telefono: d.ref1Telefono, ref2Nombre: d.ref2Nombre, ref2Telefono: d.ref2Telefono,
  };
  // Huella de la foto del comprobante (anexo del contrato). Las fotos anteriores a la migración 0015 no la traen: se calcula.
  let huellaFoto = foto?.sha256 ?? null;
  if (foto && !huellaFoto) {
    const bytes = await almacen.descargar("comprobantes", foto.ruta);
    huellaFoto = bytes ? sha256(bytes) : null;
  }
  const datos: DatosDocumento = {
    nombre: s.nombre, telefono: s.telefono, afore: s.afore, saldoCentavos: s.saldoCentavos, honorariosCentavos: s.honorariosCentavos,
    curp: cifrador.descifrar(deBytes(s.curpCifrado), "datos", contextoCampo(s.id, "curp")),
    nss: cifrador.descifrar(deBytes(s.nssCifrado), "datos", contextoCampo(s.id, "nss")),
    contrasenaAforeRegistrada: Boolean(secreto?.cifrado), // solo si existe; el valor nunca sale de la BD aquí
    adicionales, comprobanteSha256: huellaFoto, fechaFirma,
  };
  const docs = construirDocumentos(configLegal, datos);
  const aceptacion = construirAceptacion(configLegal, datos);
  return {
    folio: s.folio, nombre: s.nombre, curp: datos.curp, docs, hash: hashDocumentos(docs),
    aceptacion, hashAceptacion: hashAceptacion(aceptacion),
    honorarios: { numero: datos.honorariosCentavos },
  };
}

/** Bytes de la foto vigente del comprobante de domicilio (para incrustarla como anexo del contrato). null si no hay. */
export async function bytesComprobante(solicitudId: string): Promise<Uint8Array | null> {
  const [foto] = await bd().select({ ruta: comprobanteDomicilio.ruta }).from(comprobanteDomicilio)
    .where(and(eq(comprobanteDomicilio.solicitudId, solicitudId), isNull(comprobanteDomicilio.reemplazadaEn))).orderBy(desc(comprobanteDomicilio.creadoEn)).limit(1);
  return foto ? almacen.descargar("comprobantes", foto.ruta) : null;
}
