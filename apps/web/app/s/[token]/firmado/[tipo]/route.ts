import { and, eq } from "drizzle-orm";
import { hashToken } from "@imsspira/core";
import { documentoFirmado } from "@imsspira/db";
import { almacen } from "@/lib/almacen";
import { bd } from "@/lib/bd";
import { excedeLimite, resolverEnlace } from "@/lib/firmante";

export const dynamic = "force-dynamic";
const SIN_CACHE = { "Cache-Control": "no-store", "X-Robots-Tag": "noindex" };
const NOMBRES = { prestacion: "Contrato-de-prestacion-de-servicios", compromiso: "Compromiso-y-honorarios", constancia: "Constancia-de-firma" } as const;

/** Descarga de los documentos ya firmados: el enlace está "usado", pero sigue vigente para esto hasta su vencimiento original. */
export async function GET(_: Request, { params }: { params: Promise<{ token: string; tipo: string }> }) {
  const { token, tipo } = await params;
  if (tipo !== "prestacion" && tipo !== "compromiso" && tipo !== "constancia") return new Response("No encontrado", { status: 404, headers: SIN_CACHE });

  const e = await resolverEnlace(token);
  if (!e || e.estado !== "firmada" || (e.estadoEnlace !== "usado" && e.estadoEnlace !== "valido") || new Date() >= e.expira) return new Response("Enlace no válido", { status: 404, headers: SIN_CACHE });
  if (await excedeLimite(hashToken(token), "firmante_descarga", 40, 60)) return new Response("Demasiadas solicitudes", { status: 429, headers: SIN_CACHE });

  const [doc] = await bd().select().from(documentoFirmado).where(and(eq(documentoFirmado.solicitudId, e.solicitudId), eq(documentoFirmado.tipo, tipo)));
  if (!doc) return new Response("No encontrado", { status: 404, headers: SIN_CACHE });
  const bytes = await almacen.descargar("documentos", doc.ruta);
  if (!bytes) return new Response("No encontrado", { status: 404, headers: SIN_CACHE });

  return new Response(new Uint8Array(bytes), {
    headers: { ...SIN_CACHE, "Content-Type": "application/pdf", "Content-Disposition": `inline; filename="${NOMBRES[tipo]}.pdf"` },
  });
}
