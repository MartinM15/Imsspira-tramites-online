import { renderToBuffer } from "@react-pdf/renderer";
import { hashToken } from "@imsspira/core";
import { bytesComprobante, documentosDelTramite } from "@/lib/documentos-datos";
import { enlaceVigente, excedeLimite } from "@/lib/firmante";
import { DocumentoPdf } from "@/lib/pdf/documento";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

const NOMBRES = { prestacion: "Contrato-de-prestacion-de-servicios", compromiso: "Compromiso-y-honorarios" } as const;
const SIN_CACHE = { "Cache-Control": "no-store", "X-Robots-Tag": "noindex" };

/** PDF de vista previa para que el firmante revise sus documentos. Solo con un enlace vigente y datos completos. */
export async function GET(_: Request, { params }: { params: Promise<{ token: string; tipo: string }> }) {
  const { token, tipo } = await params;
  if (tipo !== "prestacion" && tipo !== "compromiso") return new Response("No encontrado", { status: 404, headers: SIN_CACHE });

  const e = await enlaceVigente(token);
  if (!e) return new Response("Enlace no válido", { status: 404, headers: SIN_CACHE });
  if (await excedeLimite(hashToken(token), "firmante_documento", 40, 60)) return new Response("Demasiadas solicitudes", { status: 429, headers: SIN_CACHE });

  const d = await documentosDelTramite(e.solicitudId);
  if (!d) return new Response("Aún no hay datos para generar el documento", { status: 409, headers: SIN_CACHE });

  const anexo = tipo === "prestacion" && d.docs.prestacion.anexo ? await bytesComprobante(e.solicitudId) : null;
  const pdf = await renderToBuffer(<DocumentoPdf modelo={d.docs[tipo]} folio={d.folio} firmanteNombre={d.nombre} anexoImagen={anexo} />);
  return new Response(new Uint8Array(pdf), {
    headers: { ...SIN_CACHE, "Content-Type": "application/pdf", "Content-Disposition": `inline; filename="${NOMBRES[tipo]}-${d.folio}.pdf"` },
  });
}
