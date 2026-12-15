import { NextResponse } from "next/server";
import { urlBase } from "@/lib/entorno";
import { supabaseServidor } from "@/lib/supabase/servidor";

export const dynamic = "force-dynamic";

/**
 * Retorno desde Google (vía Supabase). Intercambia el código por la sesión (PKCE: solo funciona en el mismo navegador que
 * inició el proceso) y manda a /admin, que decide el resto (MFA, usuario registrado y activo). El destino es fijo: nunca
 * se redirige a una dirección que venga en la petición.
 */
export async function GET(request: Request) {
  const url = new URL(request.url);
  let base: string;
  try { base = urlBase(); } catch { base = url.origin; }
  const aLogin = (motivo: string) => NextResponse.redirect(`${base}/admin/login?error=${motivo}`);

  const problema = url.searchParams.get("error");
  if (problema) {
    const detalle = `${url.searchParams.get("error_description") ?? ""} ${url.searchParams.get("error_code") ?? ""}`;
    // Sin registro abierto, un correo que no está dado de alta es rechazado por Supabase
    return aLogin(/signup|sign-up|not allowed|not_allowed|no registrad/i.test(detalle) ? "google-sin-acceso" : problema === "access_denied" ? "google-cancelado" : "google");
  }

  const codigo = url.searchParams.get("code");
  if (!codigo) return aLogin("google");

  const supabase = await supabaseServidor();
  const { error } = await supabase.auth.exchangeCodeForSession(codigo);
  if (error) return aLogin("google");
  return NextResponse.redirect(`${base}/admin`);
}
