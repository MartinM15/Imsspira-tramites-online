import Image from "next/image";
import { and, desc, eq, isNotNull, isNull } from "drizzle-orm";
import { esBorrador, formatearCodigo, type EstadoEnlace } from "@imsspira/core";
import { comprobanteDomicilio, cotejoIne, datosAdicionales, firma, verificacionFacial, verificacionIne } from "@imsspira/db";
import { bd } from "@/lib/bd";
import { documentosDelTramite } from "@/lib/documentos-datos";
import { faltantesIdentidad } from "@/lib/identidad";
import { resolverEnlace } from "@/lib/firmante";
import { configLegal } from "@/lib/legal";
import { Flujo, type Paso } from "./flujo";
import type { ValoresDatos } from "./datos";

export const metadata = { title: "Firma de documentos" };
export const dynamic = "force-dynamic";
export const maxDuration = 60; // las acciones de esta ruta (OCR de la INE) pueden tardar más que el límite por defecto

const MENSAJE: Record<Exclude<EstadoEnlace, "valido"> | "invalido", { titulo: string; texto: string }> = {
  expirado: { titulo: "Este enlace venció", texto: "Por seguridad los enlaces duran 72 horas. Pide a tu asesor que te envíe uno nuevo." },
  usado: { titulo: "Este enlace ya fue utilizado", texto: "Si necesitas hacer cambios, comunícate con tu asesor." },
  cancelado: { titulo: "Este enlace ya no está activo", texto: "Pide a tu asesor que te envíe el enlace actualizado." },
  invalido: { titulo: "Este enlace no es válido", texto: "Revisa que lo hayas copiado completo o pide uno nuevo a tu asesor." },
};

type Rostro = "ninguno" | "pendiente" | "aprobada";

/**
 * El cliente NUNCA espera a que el equipo revise: avanza paso a paso. Si luego se rechaza la INE o la selfie, ese paso se
 * le vuelve a pedir AL FINAL (ver la rama "firmada" de abajo). Con FIRMA_ESPERA_VERIFICACION=1 la firma espera la aprobación.
 */
function pasoDe(estado: string, tieneDatos: boolean, rostro: Rostro): Paso {
  const esperaVerificacion = process.env.FIRMA_ESPERA_VERIFICACION === "1";
  if (estado === "creada" || estado === "enviada") return "consentimiento";
  if (estado === "abierta") return "ine";
  if (estado === "error_datos") return "pausa";
  // "revision_manual" es el estado antiguo (cuando esa revisión frenaba al cliente): hoy se trata como INE ya enviada.
  if (estado === "ine_ok" || estado === "rostro_ok" || estado === "revision_manual") return tieneDatos ? "documentos" : rostro === "ninguno" ? "selfie" : "datos";
  if (estado === "datos_confirmados") return "honorarios";
  // honorarios_aceptados (el estado "firmada" se atiende aparte)
  if (esperaVerificacion) return rostro === "ninguno" ? "selfie" : rostro === "pendiente" ? "espera_rostro" : "firma";
  return "firma";
}

const DOCS_FIRMADOS = [
  { tipo: "prestacion", etiqueta: "Contrato de prestación de servicios" },
  { tipo: "compromiso", etiqueta: "Compromiso y honorarios" },
  { tipo: "constancia", etiqueta: "Constancia de firma" },
];

// Solo lectura: abrir el enlace no cambia nada (las vistas previas de WhatsApp también lo piden).
export default async function Firmante({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const e = await resolverEnlace(token);
  const clave = e ? e.estadoEnlace : "invalido";

  const cabecera = (
    <>
      {esBorrador(configLegal) && (
        <p role="status" className="mb-4 rounded border border-amber-400 bg-amber-50 px-3 py-2 text-sm text-amber-900">
          <strong>Versión de prueba:</strong> los textos legales están en revisión. No firmes si no te lo indicó tu asesor.
        </p>
      )}
      <Image src="/brand/logo_fondo_azul.jpg" alt="Imsspira" width={240} height={80} priority className="h-14 w-auto rounded" />
    </>
  );

  const db = bd();

  // Ya firmó. El enlace sigue sirviendo (hasta su vencimiento original) para descargar sus documentos y, si el equipo
  // rechazó su INE o su selfie, para REPETIR ese paso al final.
  if (e && e.estado === "firmada" && (e.estadoEnlace === "usado" || e.estadoEnlace === "valido") && new Date() < e.expira) {
    const [[f], falta, [rechazoIne], [rechazoRostro], ine] = await Promise.all([
      db.select({ codigo: firma.codigoVerificacion }).from(firma).where(eq(firma.solicitudId, e.solicitudId)),
      faltantesIdentidad(e.solicitudId),
      db.select({ motivo: cotejoIne.motivo }).from(cotejoIne)
        .where(and(eq(cotejoIne.solicitudId, e.solicitudId), eq(cotejoIne.proveedor, "revision_manual"), eq(cotejoIne.resultado, "rechazado")))
        .orderBy(desc(cotejoIne.creadoEn)).limit(1),
      db.select({ motivo: verificacionFacial.motivo }).from(verificacionFacial)
        .where(and(eq(verificacionFacial.solicitudId, e.solicitudId), eq(verificacionFacial.estado, "rechazada"), isNotNull(verificacionFacial.reemplazadaEn)))
        .orderBy(desc(verificacionFacial.revisadoEn)).limit(1),
      db.select({ lado: verificacionIne.lado }).from(verificacionIne)
        .where(and(eq(verificacionIne.solicitudId, e.solicitudId), isNull(verificacionIne.reemplazadaEn))),
    ]);
    const pendientes = [falta.ine && "las fotos de tu INE", falta.rostro && "tu selfie de verificación"].filter(Boolean) as string[];

    if (e.estadoEnlace === "valido" && pendientes.length) {
      return (
        <main className="mx-auto max-w-md p-6">
          {cabecera}
          <p role="status" className="mt-6 rounded-lg border border-green-700 bg-green-50 p-3 text-sm text-green-900">
            <strong>✔ Tus documentos ya están firmados.</strong> Solo falta repetir {pendientes.join(" y ")}: tu asesor revisó ese paso y necesita que lo vuelvas a hacer.
          </p>
          <div className="mt-4">
            <Flujo
              token={token} paso={falta.ine ? "ine" : "selfie"} hashDocumentos={null} aceptacion={null} nombre={e.nombre} datos={null}
              textoConsentimiento="" comprobanteSubido={true} motivoRostro={rechazoRostro?.motivo ?? null} motivoIne={rechazoIne?.motivo ?? null}
              ineSubida={{ frente: ine.some((i) => i.lado === "frente"), reverso: ine.some((i) => i.lado === "reverso") }}
            />
          </div>
        </main>
      );
    }

    return (
      <main className="mx-auto max-w-md p-6">
        {cabecera}
        <h1 className="mt-6 text-2xl font-bold">✔ Documentos firmados</h1>
        <p className="mt-2 text-sm">Gracias, {e.nombre.trim().split(/\s+/)[0]}. Tu firma quedó registrada. Descarga y guarda tus documentos:</p>
        {pendientes.length > 0 && (
          <p role="status" className="mt-3 rounded border border-amber-400 bg-amber-50 p-3 text-sm text-amber-900">
            Tu asesor te enviará un enlace nuevo para repetir {pendientes.join(" y ")}.
          </p>
        )}
        <div className="mt-4 grid gap-3">
          {DOCS_FIRMADOS.map((d) => (
            <a key={d.tipo} href={`/s/${token}/firmado/${d.tipo}`} target="_blank" rel="noopener noreferrer"
              className="min-h-12 rounded-lg border-2 border-azul px-4 py-3 text-center text-lg font-semibold text-azul">
              {d.etiqueta}<span className="block text-xs font-normal text-gris">Descargar PDF</span>
            </a>
          ))}
        </div>
        {f && (
          <p className="mt-5 rounded-lg bg-gris/10 p-3 text-sm">
            Código de verificación: <strong className="font-mono">{formatearCodigo(f.codigo)}</strong><br />
            <span className="text-gris">Sirve para comprobar la autenticidad de tus documentos en {process.env.APP_URL ?? ""}/verificar</span>
          </p>
        )}
        <p className="mt-4 text-xs text-gris">Estas descargas estarán disponibles unos días. Tu asesor también conserva una copia.</p>
      </main>
    );
  }

  if (!e || e.estadoEnlace !== "valido") {
    const m = MENSAJE[clave === "valido" ? "invalido" : clave];
    return (
      <main className="mx-auto max-w-md p-6">
        {cabecera}
        <h1 className="mt-6 text-2xl font-bold">{m.titulo}</h1>
        <p className="mt-2">{m.texto}</p>
      </main>
    );
  }

  const [ine, [d], [comprobante], [rostroVigente], [rostroRechazado], [ineRechazada]] = await Promise.all([
    db.select({ lado: verificacionIne.lado }).from(verificacionIne)
      .where(and(eq(verificacionIne.solicitudId, e.solicitudId), isNull(verificacionIne.reemplazadaEn))),
    db.select().from(datosAdicionales).where(eq(datosAdicionales.solicitudId, e.solicitudId)),
    db.select({ id: comprobanteDomicilio.id }).from(comprobanteDomicilio)
      .where(and(eq(comprobanteDomicilio.solicitudId, e.solicitudId), isNull(comprobanteDomicilio.reemplazadaEn))),
    db.select({ estado: verificacionFacial.estado }).from(verificacionFacial)
      .where(and(eq(verificacionFacial.solicitudId, e.solicitudId), isNull(verificacionFacial.reemplazadaEn))),
    db.select({ motivo: verificacionFacial.motivo }).from(verificacionFacial)
      .where(and(eq(verificacionFacial.solicitudId, e.solicitudId), eq(verificacionFacial.estado, "rechazada"), isNotNull(verificacionFacial.reemplazadaEn)))
      .orderBy(desc(verificacionFacial.revisadoEn)).limit(1),
    db.select({ motivo: cotejoIne.motivo }).from(cotejoIne)
      .where(and(eq(cotejoIne.solicitudId, e.solicitudId), eq(cotejoIne.proveedor, "revision_manual"), eq(cotejoIne.resultado, "rechazado")))
      .orderBy(desc(cotejoIne.creadoEn)).limit(1),
  ]);
  const rostro: Rostro = !rostroVigente ? "ninguno" : rostroVigente.estado === "aprobada" ? "aprobada" : "pendiente";
  // Los datos son del propio firmante: se le devuelven para que pueda corregirlos.
  const datos: ValoresDatos | null = d ? {
    calle: d.calle, numExterior: d.numExterior, numInterior: d.numInterior ?? "", colonia: d.colonia, codigoPostal: d.codigoPostal,
    municipio: d.municipio, entidad: d.entidad, beneficiarioNombre: d.beneficiarioNombre, beneficiarioParentesco: d.beneficiarioParentesco,
    ref1Nombre: d.ref1Nombre, ref1Telefono: d.ref1Telefono, ref2Nombre: d.ref2Nombre, ref2Telefono: d.ref2Telefono,
  } : null;

  const paso = pasoDe(e.estado, d !== undefined, rostro);
  // La huella de lo que el firmante está a punto de revisar: al confirmar se compara con la vigente.
  const necesitaDocs = paso === "documentos" || paso === "honorarios";
  const docs = necesitaDocs ? await documentosDelTramite(e.solicitudId) : null;
  const hashDocumentos = paso === "documentos" ? (docs?.hash ?? null) : null;
  const aceptacion = paso === "honorarios" && docs ? {
    titulo: docs.aceptacion.titulo, parrafos: docs.aceptacion.parrafos, casilla: docs.aceptacion.casilla, frase: docs.aceptacion.fraseVideo,
    hash: docs.hashAceptacion, monto: (docs.honorarios.numero / 100).toLocaleString("es-MX", { style: "currency", currency: "MXN" }),
  } : null;

  return (
    <main className="mx-auto max-w-md p-6">
      {cabecera}
      <Flujo
        token={token}
        paso={paso}
        hashDocumentos={hashDocumentos}
        aceptacion={aceptacion}
        motivoRostro={!rostroVigente ? (rostroRechazado?.motivo ?? null) : null}
        motivoIne={ine.length < 2 ? (ineRechazada?.motivo ?? null) : null}
        comprobanteSubido={comprobante !== undefined}
        nombre={e.nombre}
        textoConsentimiento={configLegal.aviso_privacidad.texto_consentimiento}
        datos={datos}
        ineSubida={{ frente: ine.some((i) => i.lado === "frente"), reverso: ine.some((i) => i.lado === "reverso") }}
      />
    </main>
  );
}
