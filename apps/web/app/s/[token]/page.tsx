import Image from "next/image";
import { eq } from "drizzle-orm";
import { esBorrador, estadoEnlace, hashToken, type EstadoEnlace } from "@imsspira/core";
import { solicitud, tokenEnlace } from "@imsspira/db";
import { bd } from "@/lib/bd";
import { configLegal } from "@/lib/legal";

export const metadata = { title: "Firma de documentos" };
export const dynamic = "force-dynamic";

const MENSAJE: Record<Exclude<EstadoEnlace, "valido"> | "invalido", { titulo: string; texto: string }> = {
  expirado: { titulo: "Este enlace venció", texto: "Por seguridad los enlaces duran 72 horas. Pide a tu asesor que te envíe uno nuevo." },
  usado: { titulo: "Este enlace ya fue utilizado", texto: "Si necesitas hacer cambios, comunícate con tu asesor." },
  cancelado: { titulo: "Este enlace ya no está activo", texto: "Pide a tu asesor que te envíe el enlace actualizado." },
  invalido: { titulo: "Este enlace no es válido", texto: "Revisa que lo hayas copiado completo o pide uno nuevo a tu asesor." },
};

async function consultar(token: string) {
  // Los tokens son de 256 bits en base64url (43 caracteres): descarta basura sin tocar la BD.
  if (!/^[A-Za-z0-9_-]{43}$/.test(token)) return null;
  const [fila] = await bd()
    .select({ nombre: solicitud.nombre, expira: tokenEnlace.expiraEn, usadoEn: tokenEnlace.usadoEn, canceladoEn: tokenEnlace.canceladoEn })
    .from(tokenEnlace)
    .innerJoin(solicitud, eq(solicitud.id, tokenEnlace.solicitudId))
    .where(eq(tokenEnlace.tokenHash, hashToken(token)))
    .limit(1);
  return fila ?? null;
}

// Solo lectura: abrir el enlace no cambia nada (las vistas previas de WhatsApp también lo piden).
export default async function Firmante({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const fila = await consultar(token);
  const estado = fila ? estadoEnlace({ expira: fila.expira, usadoEn: fila.usadoEn, canceladoEn: fila.canceladoEn }) : "invalido";

  return (
    <main className="mx-auto max-w-md p-6">
      {esBorrador(configLegal) && (
        <p role="status" className="mb-4 rounded border border-amber-400 bg-amber-50 px-3 py-2 text-sm text-amber-900">
          <strong>Versión de prueba:</strong> los textos legales están en revisión. No firmes si no te lo indicó tu asesor.
        </p>
      )}
      <Image src="/brand/logo_fondo_azul.jpg" alt="Imsspira" width={240} height={80} priority className="h-14 w-auto rounded" />
      {fila && estado === "valido" ? (
        <>
          <h1 className="mt-6 text-2xl font-bold">Hola, {fila.nombre.trim().split(/\s+/)[0]}</h1>
          <p className="mt-2">Este es tu enlace seguro para firmar tus documentos.</p>
          <p className="mt-4 rounded border border-gris/40 bg-gris/10 px-4 py-3 text-sm text-gris">
            Estamos terminando de preparar el proceso de verificación de identidad y firma. Pronto podrás continuar desde aquí.
          </p>
        </>
      ) : (
        <>
          <h1 className="mt-6 text-2xl font-bold">{MENSAJE[estado === "valido" ? "invalido" : estado].titulo}</h1>
          <p className="mt-2">{MENSAJE[estado === "valido" ? "invalido" : estado].texto}</p>
        </>
      )}
    </main>
  );
}
