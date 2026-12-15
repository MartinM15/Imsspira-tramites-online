import "server-only";
import { renderToBuffer } from "@react-pdf/renderer";
import QRCode from "qrcode";
import { formatearCodigo, type Trazo } from "@imsspira/core";
import { almacen } from "./almacen";
import { bytesComprobante, documentosDelTramite } from "./documentos-datos";
import { urlBase } from "./entorno";
import { fechaHoraLarga } from "./etiquetas";
import { RUTA_FIRMA_REPRESENTANTE, sha256 } from "./firmado-util";
import { ConstanciaPdf, DocumentoPdf } from "./pdf/documento";


export interface EntradaFirmado {
  solicitudId: string;
  firmadoEn: Date;
  codigo: string;
  nombreEscrito: string;
  trazo: Trazo;
  aceptadoEn: Date;
  videoSha256: string;
  ip: string | null;
  dispositivo: string | null;
  /** Estado de la verificación de identidad AL MOMENTO de firmar (puede seguir en revisión). */
  identidad: { ine: string };
}

/**
 * Genera los tres PDF finales: contrato y compromiso con la fecha real, la firma del cliente, la del representante
 * (si el administrador la cargó) y el sello; y la constancia con las huellas y el QR de verificación.
 */
export async function generarDocumentosFirmados(x: EntradaFirmado) {
  const d = await documentosDelTramite(x.solicitudId, x.firmadoEn);
  if (!d) throw new Error("Faltan datos para generar los documentos");

  const firmaRep = await almacen.descargar("configuracion", RUTA_FIRMA_REPRESENTANTE).catch(() => null);
  const urlVerificacion = `${urlBase()}/verificar/${x.codigo}`;
  const firma = {
    trazo: x.trazo, nombreEscrito: x.nombreEscrito, firmaRepresentante: firmaRep ? Buffer.from(firmaRep) : null,
    codigo: x.codigo, firmadoEn: fechaHoraLarga(x.firmadoEn), url: urlVerificacion,
  };

  const anexo = d.docs.prestacion.anexo ? await bytesComprobante(x.solicitudId) : null;
  const [prestacion, compromiso] = await Promise.all([
    renderToBuffer(<DocumentoPdf modelo={d.docs.prestacion} folio={d.folio} firmanteNombre={d.nombre} firma={firma} anexoImagen={anexo} />),
    renderToBuffer(<DocumentoPdf modelo={d.docs.compromiso} folio={d.folio} firmanteNombre={d.nombre} firma={firma} />),
  ]);
  const hPrestacion = sha256(prestacion);
  const hCompromiso = sha256(compromiso);

  const qr = await QRCode.toDataURL(urlVerificacion, { margin: 1, width: 300, errorCorrectionLevel: "M" });
  const constancia = await renderToBuffer(
    <ConstanciaPdf
      c={{
        folio: d.folio, nombre: d.nombre, curp: d.curp, firmadoEn: fechaHoraLarga(x.firmadoEn), codigo: x.codigo, urlVerificacion, qr,
        versionLegal: d.docs.prestacion.versionLegal, monto: `${(d.honorarios.numero / 100).toLocaleString("es-MX", { style: "currency", currency: "MXN" })}`,
        aceptadoEn: fechaHoraLarga(x.aceptadoEn), videoSha256: x.videoSha256,
        documentos: [{ etiqueta: "del contrato", sha256: hPrestacion }, { etiqueta: "del compromiso", sha256: hCompromiso }],
        ip: x.ip, dispositivo: x.dispositivo?.slice(0, 120) ?? null, borrador: d.docs.prestacion.borrador, identidad: x.identidad,
        comprobanteSha256: d.docs.prestacion.anexo?.sha256 ?? null,
      }}
    />,
  );

  return {
    documentos: [
      { tipo: "prestacion" as const, pdf: prestacion, sha256: hPrestacion },
      { tipo: "compromiso" as const, pdf: compromiso, sha256: hCompromiso },
      { tipo: "constancia" as const, pdf: constancia, sha256: sha256(constancia) },
    ],
    folio: d.folio,
    urlVerificacion,
    codigoFormateado: formatearCodigo(x.codigo),
  };
}
