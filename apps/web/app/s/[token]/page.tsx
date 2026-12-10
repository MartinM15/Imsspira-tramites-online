import Image from "next/image";
import { and, eq, isNull } from "drizzle-orm";
import { esBorrador, type EstadoEnlace } from "@imsspira/core";
import { comprobanteDomicilio, datosAdicionales, verificacionIne } from "@imsspira/db";
import { bd } from "@/lib/bd";
import { documentosDelTramite } from "@/lib/documentos-datos";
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

function pasoDe(estado: string, tieneDatos: boolean): Paso {
  if (estado === "creada" || estado === "enviada") return "consentimiento";
  if (estado === "abierta") return "ine";
  if (estado === "revision_manual") return "revision";
  if (estado === "error_datos") return "pausa";
  if (estado === "ine_ok" || estado === "rostro_ok") return tieneDatos ? "documentos" : "datos";
  return "proximos"; // datos_confirmados y siguientes: aún sin pantallas
}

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

  const db = bd();
  const [ine, [d], [comprobante]] = await Promise.all([
    db.select({ lado: verificacionIne.lado }).from(verificacionIne)
      .where(and(eq(verificacionIne.solicitudId, e.solicitudId), isNull(verificacionIne.reemplazadaEn))),
    db.select().from(datosAdicionales).where(eq(datosAdicionales.solicitudId, e.solicitudId)),
    db.select({ id: comprobanteDomicilio.id }).from(comprobanteDomicilio)
      .where(and(eq(comprobanteDomicilio.solicitudId, e.solicitudId), isNull(comprobanteDomicilio.reemplazadaEn))),
  ]);
  // Los datos son del propio firmante: se le devuelven para que pueda corregirlos.
  const datos: ValoresDatos | null = d ? {
    calle: d.calle, numExterior: d.numExterior, numInterior: d.numInterior ?? "", colonia: d.colonia, codigoPostal: d.codigoPostal,
    municipio: d.municipio, entidad: d.entidad, beneficiarioNombre: d.beneficiarioNombre, beneficiarioParentesco: d.beneficiarioParentesco,
    ref1Nombre: d.ref1Nombre, ref1Telefono: d.ref1Telefono, ref2Nombre: d.ref2Nombre, ref2Telefono: d.ref2Telefono,
  } : null;

  const paso = pasoDe(e.estado, d !== undefined);
  // La huella de lo que el firmante está a punto de revisar: al confirmar se compara con la vigente.
  const hashDocumentos = paso === "documentos" ? ((await documentosDelTramite(e.solicitudId))?.hash ?? null) : null;

  return (
    <main className="mx-auto max-w-md p-6">
      {cabecera}
      <Flujo
        token={token}
        paso={paso}
        hashDocumentos={hashDocumentos}
        comprobanteSubido={comprobante !== undefined}
        nombre={e.nombre}
        textoConsentimiento={configLegal.aviso_privacidad.texto_consentimiento}
        datos={datos}
        ineSubida={{ frente: ine.some((i) => i.lado === "frente"), reverso: ine.some((i) => i.lado === "reverso") }}
      />
    </main>
  );
}
