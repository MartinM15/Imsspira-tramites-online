import { sql } from "drizzle-orm";
import { bd } from "@/lib/bd";

export const dynamic = "force-dynamic";

// Comprobación de disponibilidad. Pública y sin detalles: no revela versiones, rutas ni errores.
export async function GET() {
  try {
    await bd().execute(sql`select 1`);
    return Response.json({ ok: true });
  } catch {
    return Response.json({ ok: false }, { status: 503 });
  }
}
