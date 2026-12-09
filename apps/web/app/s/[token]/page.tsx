import Image from "next/image";
import { and, eq, isNull } from "drizzle-orm";
import { esBorrador, type EstadoEnlace } from "@imsspira/core";
import { verificacionIne } from "@imsspira/db";
import { bd } from "@/lib/bd";
import { resolverEnlace } from "@/lib/firmante";
import { configLegal } from "@/lib/legal";
import { Flujo, type Paso } from "./flujo";

export const metadata = { title: "Firma de documentos" };
export const dynamic = "force-dynamic";
export const maxDuration = 60; // las acciones de esta ruta (OCR de la INE) pueden tardar más que el límite por defecto

const MENSAJE: Record<Exclude<EstadoEnlace, "valido"> | "invalido", { titulo: string; texto: string }> = {
  expirado: { titulo: "Este enlace venció", texto: "Por seguridad los enlaces duran 72 horas. Pide a tu asesor que te envíe uno nuevo." },
  usado: { titulo: "Este enlace ya fue utilizado", texto: "Si necesitas hacer cambios, comunícate con tu asesor." },
  cancelado: { titulo: "Este enlace ya no está activo", texto: "Pide a tu asesor que te envíe el enlace actualizado." },
  invalido: { titulo: "Este enlace no es válido", texto: "Revisa que lo hayas copiado completo o pide uno nuevo a tu asesor." },
};

function pasoDe(estado: string): Paso {
  if (estado === "creada" || estado === "enviada") return "consentimiento";
  if (estado === "abierta") return "ine";
  if (estado === "revision_manual") return "revision";
  if (estado === "error_datos") return "pausa";
  return "proximos"; // ine_ok y los estados siguientes: aún sin pantallas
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

  const ine = await bd().select({ lado: verificacionIne.lado }).from(verificacionIne)
    .where(and(eq(verificacionIne.solicitudId, e.solicitudId), isNull(verificacionIne.reemplazadaEn)));

  return (
    <main className="mx-auto max-w-md p-6">
      {cabecera}
      <Flujo
        token={token}
        paso={pasoDe(e.estado)}
        nombre={e.nombre}
        textoConsentimiento={configLegal.aviso_privacidad.texto_consentimiento}
        ineSubida={{ frente: ine.some((i) => i.lado === "frente"), reverso: ine.some((i) => i.lado === "reverso") }}
      />
    </main>
  );
}
